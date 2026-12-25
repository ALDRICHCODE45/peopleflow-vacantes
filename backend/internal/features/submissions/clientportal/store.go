package clientportal

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Store struct {
	pool  *pgxpool.Pool
	audit auditport.AuditEventRepository
	files Storage
}

// NewStore takes the private CV storage; nil turns off only the CV.
func NewStore(pool *pgxpool.Pool, events auditport.AuditEventRepository, files Storage) *Store {
	return &Store{pool: pool, audit: events, files: files}
}

// Entry is the screen before entering. It names nobody but the reader and the recruiter.
type Entry struct {
	State            string    `json:"state"`
	BatchID          uuid.UUID `json:"batch_id"`
	ContactFirstName string    `json:"contact_first_name"`
	RecruiterName    string    `json:"recruiter_name"`
	AgencyName       string    `json:"agency_name"`
	VacancyTitle     string    `json:"vacancy_title"`
	Count            int64     `json:"count"`
	MaskedEmail      string    `json:"masked_email"`
}

type NewSession struct {
	Token     string    `json:"session_token"`
	ExpiresAt time.Time `json:"expires_at"`
	BatchID   uuid.UUID `json:"batch_id"`
}

// Session is who is inside the portal.
type Session struct {
	ID, ContactID, ClientID, CompanyID uuid.UUID
	ContactName, AgencyName            string
	CanDecide                          bool
}

// Entry reads a link and changes nothing: mail filters open links on their own.
func (s *Store) Entry(ctx context.Context, link string) (Entry, error) {
	hash, ok := hashToken(link)
	if !ok {
		return Entry{}, ErrUnknown
	}
	row, err := db.New(s.pool).GetPortalEntry(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return Entry{}, ErrUnknown
	}
	if err != nil {
		return Entry{}, fmt.Errorf("read portal link: %w", err)
	}
	first, _, _ := strings.Cut(row.ContactName, " ")
	return Entry{State: row.State, BatchID: row.BatchID, ContactFirstName: first, RecruiterName: row.RecruiterName, AgencyName: row.AgencyName, VacancyTitle: row.VacancyTitle, Count: row.Count, MaskedEmail: maskEmail(row.ContactEmail)}, nil
}

// Enter consumes the link and opens a session: both or neither. Two at once wait for each other and only one enters.
func (s *Store) Enter(ctx context.Context, link string) (NewSession, error) {
	hash, ok := hashToken(link)
	if !ok {
		return NewSession{}, ErrUnknown
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return NewSession{}, err
	}
	defer tx.Rollback(ctx)
	q := db.New(tx)
	row, err := q.LockPortalLink(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return NewSession{}, ErrUnknown
	}
	if err != nil {
		return NewSession{}, fmt.Errorf("lock portal link: %w", err)
	}
	if !row.Usable {
		return NewSession{}, ErrLinkUnavailable
	}
	if err := q.ConsumePortalLink(ctx, row.ID); err != nil {
		return NewSession{}, fmt.Errorf("consume portal link: %w", err)
	}
	secret, sessionHash := newToken()
	id := uuid.Must(uuid.NewV7())
	expires, err := q.InsertPortalSession(ctx, db.InsertPortalSessionParams{ID: id, ContactID: row.ContactID, LinkID: row.ID, TokenSha256: sessionHash, Idle: interval(sessionIdle), Absolute: interval(sessionAbsolute)})
	if err != nil {
		return NewSession{}, fmt.Errorf("insert portal session: %w", err)
	}
	if err := s.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.New(), ActorType: audit.ActorTypeClientContact, ActorID: &row.ContactID, EventType: audit.EventClientSessionCreated, EntityType: audit.EntityClientPortalSession, EntityID: id, CompanyID: &row.CompanyID,
		Metadata: map[string]string{"contact_id": row.ContactID.String()}}); err != nil {
		return NewSession{}, fmt.Errorf("audit portal session: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return NewSession{}, err
	}
	return NewSession{Token: secret, ExpiresAt: expires.Time.UTC(), BatchID: row.BatchID}, nil
}

func (s *Store) Session(ctx context.Context, token string) (Session, error) {
	hash, ok := hashToken(token)
	if !ok {
		return Session{}, ErrUnknown
	}
	q := db.New(s.pool)
	row, err := q.GetPortalSession(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return Session{}, ErrUnknown
	}
	if err != nil {
		return Session{}, fmt.Errorf("read portal session: %w", err)
	}
	if row.Stale {
		if err := q.TouchPortalSession(ctx, db.TouchPortalSessionParams{ID: row.ID, Idle: interval(sessionIdle)}); err != nil {
			return Session{}, fmt.Errorf("extend portal session: %w", err)
		}
	}
	return Session{ID: row.ID, ContactID: row.ContactID, ClientID: row.ClientID, CompanyID: row.CompanyID, ContactName: row.ContactName, AgencyName: row.AgencyName, CanDecide: row.CanDecide}, nil
}

// Leave ends a session. One that is not open is left as it is and reported as ErrUnknown.
func (s *Store) Leave(ctx context.Context, token string) error {
	hash, ok := hashToken(token)
	if !ok {
		return ErrUnknown
	}
	revoked, err := db.New(s.pool).RevokePortalSession(ctx, hash)
	if err != nil {
		return fmt.Errorf("revoke portal session: %w", err)
	}
	if revoked == 0 {
		return ErrUnknown
	}
	return nil
}

// maskEmail keeps the first letter and the domain, enough for its owner to recognise it.
func maskEmail(email string) string {
	local, domain, found := strings.Cut(email, "@")
	if !found || local == "" {
		return "•••"
	}
	_, size := utf8.DecodeRuneInString(local)
	return local[:size] + "•••••@" + domain
}
