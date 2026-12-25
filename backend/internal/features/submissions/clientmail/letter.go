// Package clientmail writes to the people of a client: the invitation with their link, at most two reminders, a new link
// when they ask for one, and the news that the recruiter answered (client-approval-v1 §8).
package clientmail

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
)

// Kind is why an email is sent; the values are those of client_email_deliveries.kind.
type Kind string

const (
	Invitation Kind = "invitation"
	Reminder   Kind = "reminder"
	Renewal    Kind = "renewal"
	Reply      Kind = "reply"
)

// Letter is what one email may say. It never names a candidate, and Link is the only copy of a secret that is stored
// nowhere: a Letter must not be logged.
type Letter struct {
	ID                        uuid.UUID
	Kind                      Kind
	To, Contact               string
	Recruiter, RecruiterEmail string
	Agency, Vacancy           string
	Message                   string
	DueAt                     *time.Time
	Total, Remaining          int
	Link                      string
}

// ErrPermanent marks a letter that trying again cannot deliver.
var ErrPermanent = errors.New("client email cannot be delivered")

// Post writes and sends a letter, and returns the provider's id for it. A failure that no retry can cure wraps
// ErrPermanent.
type Post interface {
	Deliver(ctx context.Context, letter Letter) (string, error)
}
