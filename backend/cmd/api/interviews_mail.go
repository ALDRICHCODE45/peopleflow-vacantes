package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	interviews "github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/guest"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/mail"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftjson"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/sender"
	runtimeconfig "github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/config"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// newInterviewMailer composes the emails about interviews (interviews-v1 §4). They leave through the same provider, sender
// address and pace as the notifications. With the mailer off nothing is sent; the purge still runs.
func newInterviewMailer(ctx context.Context, pool *pgxpool.Pool, cfg runtimeconfig.NotificationsEmailConfig, pace sender.Throttle, logger *slog.Logger) (*mail.Mailer, error) {
	if !cfg.Enabled() {
		return mail.NewMailer(pool, nil), nil
	}
	mailer, err := newNotificationMailer(ctx, cfg, logger)
	if err != nil {
		return nil, err
	}
	renderer, err := email.NewInterviewRenderer(notificationRendererSettings(cfg))
	if err != nil {
		return nil, err
	}
	return mail.NewMailer(pool, interviewPost{renderer, mailer, pace}), nil
}

// interviewPost lets the interviews send emails without importing the notifications.
type interviewPost struct {
	renderer *email.InterviewRenderer
	mailer   email.Mailer
	pace     sender.Throttle
}

func (p interviewPost) Deliver(ctx context.Context, l mail.Letter) (string, error) {
	message, err := p.renderer.Render(interviewView(l), time.Now())
	if err != nil {
		return "", fmt.Errorf("%w: %w", mail.ErrPermanent, err)
	}
	if err := p.pace.Wait(ctx); err != nil {
		return "", err
	}
	provider, err := p.mailer.Send(ctx, message)
	if errors.Is(err, email.ErrPermanent) {
		return "", fmt.Errorf("%w: %w", mail.ErrPermanent, err)
	}
	return provider, err
}

func interviewView(l mail.Letter) email.InterviewView {
	message := l.Message
	if l.Kind == mail.Cancelled {
		message = l.CancelMessage
	}
	return email.InterviewView{DeliveryID: l.DeliveryID, InterviewID: l.ID, Kind: email.InterviewKind(l.Kind), To: l.GuestEmail, Name: l.GuestName, ForCandidate: l.ForCandidate,
		Recruiter: l.Recruiter, RecruiterEmail: l.RecruiterEmail, Agency: l.Agency, Vacancy: l.VacancyTitle, Client: l.ClientName, Candidate: l.CandidateName, With: l.With,
		Sequence: l.Revision, Minutes: l.Minutes, StartsAt: l.StartsAt, Before: l.Before, Mode: l.Mode, Place: text(l.Place), Message: text(message), Answered: l.Answered, LinkToken: l.Link}
}

// newInterviewGuestHandler opens the page of whoever is invited (interviews-v1 §3).
func newInterviewGuestHandler(pool *pgxpool.Pool, cfg runtimeconfig.NotificationsEmailConfig, events auditport.AuditEventRepository) (*guest.Handler, error) {
	if !cfg.Enabled() {
		// Without emails nobody holds a link, and there is no sender to name in a calendar file.
		return guest.NewHandler(guest.NewStore(pool, events), draftjson.Decode, func(guest.View, string, time.Time) (string, error) {
			return "", errors.New("emails are off")
		}), nil
	}
	renderer, err := email.NewInterviewRenderer(notificationRendererSettings(cfg))
	if err != nil {
		return nil, err
	}
	return guest.NewHandler(guest.NewStore(pool, events), draftjson.Decode, func(v guest.View, link string, now time.Time) (string, error) {
		with := []string{}
		for _, other := range v.Others {
			if other.Kind != interviews.KindCandidate {
				with = append(with, other.Name)
			}
		}
		file, err := renderer.Calendar(email.InterviewView{DeliveryID: uuid.New(), InterviewID: v.ID, Kind: email.InterviewInvitation, To: v.Email, Name: v.Guest.Name, ForCandidate: v.Guest.Kind == interviews.KindCandidate,
			Recruiter: v.Recruiter, RecruiterEmail: v.RecruiterEmail, Vacancy: v.Vacancy, Candidate: v.Candidate, With: with, Sequence: v.Revision, Minutes: v.Minutes, StartsAt: v.StartsAt,
			Place: text(v.Place), Message: text(v.Message), LinkToken: link}, now)
		if err != nil {
			return "", err
		}
		return file.Content, nil
	}), nil
}

func text(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}
