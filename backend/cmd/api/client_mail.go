package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"

	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/sender"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/clientmail"
	runtimeconfig "github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/config"
	"github.com/jackc/pgx/v5/pgxpool"
)

// newClientMailer composes the emails to the people of a client (client-approval-v1 §8). They leave through the same
// provider, sender address and pace as the notifications. With the mailer off nothing is sent; the purge still runs.
func newClientMailer(ctx context.Context, pool *pgxpool.Pool, cfg runtimeconfig.NotificationsEmailConfig, pace sender.Throttle, events auditport.AuditEventRepository, logger *slog.Logger) (*clientmail.Mailer, error) {
	if !cfg.Enabled() {
		return clientmail.NewMailer(pool, nil, events), nil
	}
	mailer, err := newNotificationMailer(ctx, cfg, logger)
	if err != nil {
		return nil, err
	}
	renderer, err := email.NewClientRenderer(notificationRendererSettings(cfg))
	if err != nil {
		return nil, err
	}
	return clientmail.NewMailer(pool, clientPost{renderer, mailer, pace}, events), nil
}

// clientPost lets the submissions send emails without importing the notifications.
type clientPost struct {
	renderer *email.ClientRenderer
	mailer   email.Mailer
	pace     sender.Throttle
}

func (p clientPost) Deliver(ctx context.Context, letter clientmail.Letter) (string, error) {
	message, err := p.renderer.Render(email.ClientView{DeliveryID: letter.ID, Kind: email.ClientKind(letter.Kind), To: letter.To, Recruiter: letter.Recruiter, RecruiterEmail: letter.RecruiterEmail,
		Agency: letter.Agency, Vacancy: letter.Vacancy, Message: letter.Message, DueAt: letter.DueAt, Total: letter.Total, Remaining: letter.Remaining, LinkToken: letter.Link})
	if err != nil {
		return "", fmt.Errorf("%w: %w", clientmail.ErrPermanent, err)
	}
	if err := p.pace.Wait(ctx); err != nil {
		return "", err
	}
	provider, err := p.mailer.Send(ctx, message)
	if errors.Is(err, email.ErrPermanent) {
		return "", fmt.Errorf("%w: %w", clientmail.ErrPermanent, err)
	}
	return provider, err
}
