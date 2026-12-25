// Package clientportal lets a client contact in with a link, without a password (client-approval-v1 §6).
package clientportal

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

const (
	tokenBytes      = 32
	linkLifetime    = 14 * 24 * time.Hour
	sessionIdle     = 30 * 24 * time.Hour
	sessionAbsolute = 90 * 24 * time.Hour
)

var (
	// ErrUnknown covers everything a caller must not tell apart: a wrong token, a disabled contact, a suspended company.
	ErrUnknown = errors.New("unknown portal token")
	// ErrLinkUnavailable is a real link that was used, expired or revoked.
	ErrLinkUnavailable = errors.New("portal link unavailable")
)

// newToken returns a secret and the only form of it that is stored.
func newToken() (secret string, hash []byte) {
	raw := make([]byte, tokenBytes)
	_, _ = rand.Read(raw) // never fails: crypto/rand aborts the process instead
	secret = base64.RawURLEncoding.EncodeToString(raw)
	hash, _ = hashToken(secret)
	return secret, hash
}

// hashToken refuses anything that cannot be a token before it reaches the database.
func hashToken(secret string) ([]byte, bool) {
	if raw, err := base64.RawURLEncoding.DecodeString(secret); err != nil || len(raw) != tokenBytes {
		return nil, false
	}
	sum := sha256.Sum256([]byte(secret))
	return sum[:], true
}

// CreateLink adds a link for one recipient of a batch inside the caller's transaction and returns its secret, which is
// shown this once and never stored. It is the only place that creates links.
func CreateLink(ctx context.Context, tx pgx.Tx, events auditport.AuditEventRepository, contact, batch uuid.UUID) (string, error) {
	secret, hash := newToken()
	id := uuid.Must(uuid.NewV7())
	company, err := db.New(tx).InsertClientAccessLink(ctx, db.InsertClientAccessLinkParams{ID: id, TokenSha256: hash, Lifetime: interval(linkLifetime), BatchID: batch, ContactID: contact})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrUnknown
	}
	if err != nil {
		return "", fmt.Errorf("insert portal link: %w", err)
	}
	if err := events.Append(ctx, tx, audit.AuditEvent{ID: uuid.New(), ActorType: audit.ActorTypeSystem, EventType: audit.EventClientAccessLinkCreated, EntityType: audit.EntityClientAccessLink, EntityID: id, CompanyID: &company,
		Metadata: map[string]string{"contact_id": contact.String(), "purpose": "submission_batch"}}); err != nil {
		return "", fmt.Errorf("audit portal link: %w", err)
	}
	return secret, nil
}

func interval(d time.Duration) pgtype.Interval {
	return pgtype.Interval{Microseconds: d.Microseconds(), Valid: true}
}
