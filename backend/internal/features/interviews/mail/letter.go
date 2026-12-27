// Package mail sends interview emails: invitation, changed, cancelled, reminders and nudge (interviews-v1 §4).
// It reads the outbox every few seconds and delivers what is due, with its own link for each guest.
package mail

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
)

// Kind is why an email is sent; the values are those of interview_emails.kind.
type Kind string

const (
	Invitation Kind = "invitation"
	Changed    Kind = "changed"
	Cancelled  Kind = "cancelled"
	DayBefore  Kind = "day_before"
	Soon       Kind = "soon"
	Nudge      Kind = "nudge"
)

// Letter is what one email may say. Link is the only copy of a secret that is stored nowhere: a Letter must not be logged.
type Letter struct {
	// ID is the interview; DeliveryID the email.
	ID, DeliveryID uuid.UUID
	Kind           Kind
	GuestName      string
	GuestEmail     string
	ForCandidate   bool
	Recruiter      string
	RecruiterEmail string
	Agency         string
	VacancyTitle   string
	CandidateName  string
	// ClientName is empty when an internal area asks; With is who else comes, without the candidate.
	ClientName string
	With       []string
	// Before is the hour the last email to this guest said, if any.
	Before *time.Time
	// Revision grows with every email of an interview: a calendar only obeys a file newer than the one it has.
	Revision      int
	Minutes       int
	StartsAt      time.Time
	Mode          string
	Place         *string
	Message       *string
	CancelMessage *string
	// Answered is that they already said yes.
	Answered bool
	Link     string
}

// ErrPermanent marks a letter that trying again cannot deliver.
var ErrPermanent = errors.New("interview email cannot be delivered")

// Post writes and sends a letter, and returns the provider's id for it. A failure that no retry can cure wraps ErrPermanent.
type Post interface {
	Deliver(ctx context.Context, letter Letter) (string, error)
}
