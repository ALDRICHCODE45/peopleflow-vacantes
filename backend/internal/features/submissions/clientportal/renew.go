package clientportal

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/mail"
	"strings"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/ratelimit"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	renewBodyBytes = 1024
	maxEmailBytes  = 320
)

// Renew queues a new link for the holder of an old one, or for a typed address. It never says whether there was
// anybody to send it to.
func (s *Store) Renew(ctx context.Context, link, email string) error {
	q := db.New(s.pool)
	if hash, ok := hashToken(link); ok {
		if err := q.EnqueueClientRenewalByLink(ctx, hash); err != nil {
			return fmt.Errorf("queue link renewal: %w", err)
		}
		return nil
	}
	if email == "" {
		return nil
	}
	if err := q.EnqueueClientRenewalByEmail(ctx, email); err != nil {
		return fmt.Errorf("queue link renewal: %w", err)
	}
	return nil
}

// StopReminders is asked from an email, so any link of the contact is enough, also a used or an expired one.
func (s *Store) StopReminders(ctx context.Context, link string) (struct{}, error) {
	none := struct{}{}
	hash, ok := hashToken(link)
	if !ok {
		return none, ErrUnknown
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return none, err
	}
	defer tx.Rollback(ctx)
	row, err := db.New(tx).StopClientReminders(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return none, ErrUnknown
	}
	if err != nil {
		return none, fmt.Errorf("stop reminders: %w", err)
	}
	if !row.Stopped {
		return none, nil
	}
	if err := s.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.New(), ActorType: audit.ActorTypeClientContact, ActorID: &row.ID, EventType: audit.EventClientReminderUnsubscribed, EntityType: audit.EntityClientContact, EntityID: row.ID, CompanyID: &row.CompanyID,
		Metadata: map[string]string{"contact_id": row.ID.String()}}); err != nil {
		return none, fmt.Errorf("audit reminders stopped: %w", err)
	}
	return none, tx.Commit(ctx)
}

// renew answers the same for every well-formed request, known or not. Asking has its own limit per address, because
// each request may send an email to somebody who did not ask for it.
func (h *Handler) renew(w http.ResponseWriter, r *http.Request) {
	address := ratelimit.ClientKey(r)
	if wait := h.limit.renewals.Admit(address); wait > 0 {
		httpjson.WriteRateLimited(w, wait)
		return
	}
	link, email := r.Header.Get(headerLink), ""
	if link == "" {
		var ok bool
		if email, ok = h.typedEmail(w, r); !ok {
			httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidRequest))
			return
		}
	}
	if err := h.store.Renew(r.Context(), link, email); err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
		return
	}
	w.WriteHeader(http.StatusAccepted)
}

func (h *Handler) typedEmail(w http.ResponseWriter, r *http.Request) (string, bool) {
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, renewBodyBytes))
	if err != nil {
		return "", false
	}
	decoded, err := h.strict(raw)
	fields, isObject := decoded.(map[string]any)
	if err != nil || !isObject || len(fields) != 1 {
		return "", false
	}
	email, _ := fields["email"].(string)
	email = strings.TrimSpace(email)
	parsed, err := mail.ParseAddress(email)
	return email, err == nil && parsed.Address == email && len(email) <= maxEmailBytes
}

func (h *Handler) stopReminders(w http.ResponseWriter, r *http.Request) {
	if _, ok := use(h, w, r, r.Header.Get(headerLink), httpjson.CodeNotFound, h.store.StopReminders); ok {
		w.WriteHeader(http.StatusNoContent)
	}
}
