package postgres

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	auditentities "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditrepositories "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/clients/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/clients/domain"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Store struct {
	pool      *pgxpool.Pool
	auditRepo auditrepositories.AuditEventRepository
}

func NewStore(pool *pgxpool.Pool, auditRepo auditrepositories.AuditEventRepository) *Store {
	return &Store{pool: pool, auditRepo: auditRepo}
}

func (s *Store) ListClients(ctx context.Context, companyID uuid.UUID, req application.ListClientsRequest) (application.ClientPage, error) {
	q := db.New(s.pool)
	limit := req.Limit
	if limit <= 0 || limit > 50 {
		limit = 20
	}

	params := db.ListClientsParams{
		CompanyID: companyID,
		PageLimit: int32(limit + 1),
	}
	if req.AfterNameKey != nil && req.AfterID != nil {
		params.AfterNameKey = pgtype.Text{String: *req.AfterNameKey, Valid: true}
		params.AfterID = pgtype.UUID{Bytes: *req.AfterID, Valid: true}
	}

	rows, err := q.ListClients(ctx, params)
	if err != nil {
		return application.ClientPage{}, fmt.Errorf("list clients: %w", err)
	}

	hasMore := len(rows) > limit
	if hasMore {
		rows = rows[:limit]
	}

	items := make([]domain.Client, 0, len(rows))
	for _, r := range rows {
		items = append(items, domain.Client{
			ID:             r.ID,
			Kind:           r.Kind,
			Name:           r.Name,
			ActiveContacts: r.ActiveContacts,
		})
	}

	page := application.ClientPage{Items: items}
	if hasMore && len(rows) > 0 {
		last := rows[len(rows)-1]
		page.NextCursor = EncodeCursor(last.NameKey, last.ID)
	}
	return page, nil
}

func (s *Store) GetClient(ctx context.Context, companyID, requesterID uuid.UUID) (domain.Client, error) {
	q := db.New(s.pool)
	r, err := q.GetClient(ctx, db.GetClientParams{
		RequesterID: requesterID,
		CompanyID:   companyID,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Client{}, domain.ErrNotFound
		}
		return domain.Client{}, fmt.Errorf("get client: %w", err)
	}
	return domain.Client{
		ID:             r.ID,
		Kind:           r.Kind,
		Name:           r.Name,
		ActiveContacts: r.ActiveContacts,
	}, nil
}

func (s *Store) ListContacts(ctx context.Context, companyID, clientID uuid.UUID) ([]domain.Contact, error) {
	exists, err := db.New(s.pool).ClientRequesterExists(ctx, db.ClientRequesterExistsParams{
		RequesterID: clientID,
		CompanyID:   companyID,
	})
	if err != nil {
		return nil, fmt.Errorf("check requester: %w", err)
	}
	if !exists {
		return nil, domain.ErrNotFound
	}

	rows, err := db.New(s.pool).ListClientContacts(ctx, db.ListClientContactsParams{
		ClientID:  clientID,
		CompanyID: companyID,
	})
	if err != nil {
		return nil, fmt.Errorf("list contacts: %w", err)
	}
	contacts := make([]domain.Contact, 0, len(rows))
	for _, r := range rows {
		contact := rowToContact(r)
		contact.Delivery = &domain.Delivery{Bounced: r.EmailBounced, RemindersOff: r.RemindersOff}
		contacts = append(contacts, contact)
	}
	return contacts, nil
}

func (s *Store) CreateContact(ctx context.Context, companyID, clientID, actorID uuid.UUID, input domain.CreateContactInput) (domain.Contact, error) {
	if err := domain.ValidateCreateContact(&input); err != nil {
		return domain.Contact{}, err
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.Contact{}, fmt.Errorf("begin tx: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := lockActor(ctx, tx, companyID, actorID); err != nil {
		return domain.Contact{}, err
	}

	q := db.New(tx)

	exists, err := q.ClientRequesterExists(ctx, db.ClientRequesterExistsParams{
		RequesterID: clientID,
		CompanyID:   companyID,
	})
	if err != nil {
		return domain.Contact{}, fmt.Errorf("check requester: %w", err)
	}
	if !exists {
		return domain.Contact{}, domain.ErrNotFound
	}

	inserted, err := q.InsertClient(ctx, db.InsertClientParams{
		RequesterID: clientID,
		CompanyID:   companyID,
	})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return domain.Contact{}, fmt.Errorf("insert client: %w", err)
	}
	clientCreated := err == nil && inserted

	if clientCreated {
		if err := s.auditRepo.Append(ctx, tx, auditentities.AuditEvent{
			ID:         uuid.New(),
			ActorType:  auditentities.ActorTypeUser,
			ActorID:    &actorID,
			EventType:  auditentities.EventClientCreated,
			EntityType: auditentities.EntityClient,
			EntityID:   clientID,
			CompanyID:  &companyID,
			Metadata:   map[string]string{"requester_id": clientID.String()},
		}); err != nil {
			return domain.Contact{}, fmt.Errorf("audit client created: %w", err)
		}
	}

	contactID := uuid.New()
	emailNorm := domain.NormalizeEmail(input.Email)

	var phone pgtype.Text
	if input.Phone != nil {
		phone = pgtype.Text{String: *input.Phone, Valid: true}
	}

	row, err := q.InsertClientContact(ctx, db.InsertClientContactParams{
		ID:              contactID,
		CompanyID:       companyID,
		ClientID:        clientID,
		FullName:        input.FullName,
		Email:           input.Email,
		EmailNormalized: emailNorm,
		Phone:           phone,
		CanDecide:       input.CanDecide,
	})
	if err != nil {
		if isUniqueViolation(err) {
			return domain.Contact{}, domain.ErrEmailDuplicate
		}
		return domain.Contact{}, fmt.Errorf("insert contact: %w", err)
	}

	if err := s.auditRepo.Append(ctx, tx, auditentities.AuditEvent{
		ID:         uuid.New(),
		ActorType:  auditentities.ActorTypeUser,
		ActorID:    &actorID,
		EventType:  auditentities.EventClientContactCreated,
		EntityType: auditentities.EntityClientContact,
		EntityID:   contactID,
		CompanyID:  &companyID,
		Metadata:   map[string]string{"client_id": clientID.String(), "contact_id": contactID.String(), "can_decide": fmt.Sprintf("%t", input.CanDecide)},
	}); err != nil {
		return domain.Contact{}, fmt.Errorf("audit contact created: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.Contact{}, fmt.Errorf("commit: %w", err)
	}
	return rowToContact(insertToListRow(row)), nil
}

func (s *Store) UpdateContact(ctx context.Context, companyID, clientID, contactID, actorID uuid.UUID, input domain.UpdateContactInput) (domain.Contact, error) {
	if err := domain.ValidateUpdateContact(&input); err != nil {
		return domain.Contact{}, err
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.Contact{}, fmt.Errorf("begin tx: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := lockActor(ctx, tx, companyID, actorID); err != nil {
		return domain.Contact{}, err
	}

	q := db.New(tx)

	existing, err := q.GetClientContactForClient(ctx, db.GetClientContactForClientParams{
		ContactID: contactID,
		ClientID:  clientID,
		CompanyID: companyID,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Contact{}, domain.ErrNotFound
		}
		return domain.Contact{}, fmt.Errorf("get contact: %w", err)
	}
	if existing.DisabledAt.Valid {
		return domain.Contact{}, domain.ErrContactDisabled
	}

	var changed []string
	if existing.FullName != input.FullName {
		changed = append(changed, "full_name")
	}
	existingPhone := ""
	if existing.Phone.Valid {
		existingPhone = existing.Phone.String
	}
	newPhone := ""
	if input.Phone != nil {
		newPhone = *input.Phone
	}
	phoneChanged := (existing.Phone.Valid != (input.Phone != nil)) || existingPhone != newPhone
	if phoneChanged {
		changed = append(changed, "phone")
	}
	if existing.CanDecide != input.CanDecide {
		changed = append(changed, "can_decide")
	}

	if len(changed) == 0 {
		if err := tx.Commit(ctx); err != nil {
			return domain.Contact{}, fmt.Errorf("commit: %w", err)
		}
		return rowToContact(getForClientToListRow(existing)), nil
	}

	var phone pgtype.Text
	if input.Phone != nil {
		phone = pgtype.Text{String: *input.Phone, Valid: true}
	}

	row, err := q.UpdateClientContact(ctx, db.UpdateClientContactParams{
		ContactID: contactID,
		ClientID:  clientID,
		CompanyID: companyID,
		FullName:  input.FullName,
		Phone:     phone,
		CanDecide: input.CanDecide,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Contact{}, domain.ErrNotFound
		}
		return domain.Contact{}, fmt.Errorf("update contact: %w", err)
	}

	changedStr := ""
	for i, f := range changed {
		if i > 0 {
			changedStr += ","
		}
		changedStr += f
	}

	if err := s.auditRepo.Append(ctx, tx, auditentities.AuditEvent{
		ID:         uuid.New(),
		ActorType:  auditentities.ActorTypeUser,
		ActorID:    &actorID,
		EventType:  auditentities.EventClientContactUpdated,
		EntityType: auditentities.EntityClientContact,
		EntityID:   contactID,
		CompanyID:  &companyID,
		Metadata:   map[string]string{"contact_id": contactID.String(), "field_changed": changedStr},
	}); err != nil {
		return domain.Contact{}, fmt.Errorf("audit contact updated: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.Contact{}, fmt.Errorf("commit: %w", err)
	}
	return rowToContact(updateToListRow(row)), nil
}

func (s *Store) DisableContact(ctx context.Context, companyID, clientID, contactID, actorID uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := lockActor(ctx, tx, companyID, actorID); err != nil {
		return err
	}

	q := db.New(tx)

	existing, err := q.GetClientContactForClient(ctx, db.GetClientContactForClientParams{
		ContactID: contactID,
		ClientID:  clientID,
		CompanyID: companyID,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		return fmt.Errorf("get contact: %w", err)
	}

	if existing.DisabledAt.Valid {
		return tx.Commit(ctx)
	}

	_, err = q.DisableClientContact(ctx, db.DisableClientContactParams{
		ContactID: contactID,
		ClientID:  clientID,
		CompanyID: companyID,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return tx.Commit(ctx)
		}
		return fmt.Errorf("disable contact: %w", err)
	}

	if err := s.auditRepo.Append(ctx, tx, auditentities.AuditEvent{
		ID:         uuid.New(),
		ActorType:  auditentities.ActorTypeUser,
		ActorID:    &actorID,
		EventType:  auditentities.EventClientContactDisabled,
		EntityType: auditentities.EntityClientContact,
		EntityID:   contactID,
		CompanyID:  &companyID,
		Metadata:   map[string]string{"contact_id": contactID.String(), "client_id": clientID.String()},
	}); err != nil {
		return fmt.Errorf("audit contact disabled: %w", err)
	}

	return tx.Commit(ctx)
}

type cursor struct {
	NameKey string    `json:"k"`
	ID      uuid.UUID `json:"i"`
}

func EncodeCursor(nameKey string, id uuid.UUID) string {
	c := cursor{NameKey: nameKey, ID: id}
	b, _ := json.Marshal(c)
	return base64.RawURLEncoding.EncodeToString(b)
}

func DecodeCursor(token string) (*string, *uuid.UUID, error) {
	b, err := base64.RawURLEncoding.DecodeString(token)
	if err != nil {
		return nil, nil, fmt.Errorf("invalid cursor")
	}
	var c cursor
	if err := json.Unmarshal(b, &c); err != nil {
		return nil, nil, fmt.Errorf("invalid cursor")
	}
	if c.NameKey == "" || c.ID == uuid.Nil {
		return nil, nil, fmt.Errorf("invalid cursor")
	}
	return &c.NameKey, &c.ID, nil
}

func rowToContact(r db.ListClientContactsRow) domain.Contact {
	c := domain.Contact{
		ID:        r.ID,
		ClientID:  r.ClientID,
		FullName:  r.FullName,
		Email:     r.Email,
		CanDecide: r.CanDecide,
		CreatedAt: r.CreatedAt.Time,
	}
	if r.Phone.Valid {
		p := r.Phone.String
		c.Phone = &p
	}
	if r.DisabledAt.Valid {
		t := r.DisabledAt.Time
		c.DisabledAt = &t
	}
	return c
}

func insertToListRow(r db.InsertClientContactRow) db.ListClientContactsRow {
	return db.ListClientContactsRow{
		ID: r.ID, ClientID: r.ClientID, FullName: r.FullName, Email: r.Email,
		Phone: r.Phone, CanDecide: r.CanDecide, DisabledAt: r.DisabledAt, CreatedAt: r.CreatedAt,
	}
}

func updateToListRow(r db.UpdateClientContactRow) db.ListClientContactsRow {
	return db.ListClientContactsRow{
		ID: r.ID, ClientID: r.ClientID, FullName: r.FullName, Email: r.Email,
		Phone: r.Phone, CanDecide: r.CanDecide, DisabledAt: r.DisabledAt, CreatedAt: r.CreatedAt,
	}
}

func getForClientToListRow(r db.GetClientContactForClientRow) db.ListClientContactsRow {
	return db.ListClientContactsRow{
		ID: r.ID, ClientID: r.ClientID, FullName: r.FullName, Email: r.Email,
		Phone: r.Phone, CanDecide: r.CanDecide, DisabledAt: r.DisabledAt, CreatedAt: r.CreatedAt,
	}
}

// lockActor re-checks, inside the write's transaction, what the route gates checked before it: a live user, an active
// company and a member who may write. Same order and locks as the draft store (user, company, membership).
func lockActor(ctx context.Context, tx pgx.Tx, companyID, actorID uuid.UUID) error {
	var user uuid.UUID
	err := tx.QueryRow(ctx, `SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL FOR SHARE`, actorID).Scan(&user)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrUnauthenticated
	}
	if err != nil {
		return fmt.Errorf("lock user: %w", err)
	}
	var status string
	var deletedAt pgtype.Timestamptz
	err = tx.QueryRow(ctx, `SELECT status, deleted_at FROM companies WHERE id = $1 FOR SHARE`, companyID).Scan(&status, &deletedAt)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && deletedAt.Valid) {
		return domain.ErrCompanyInactive
	}
	if err != nil {
		return fmt.Errorf("lock company: %w", err)
	}
	if status != "active" {
		return domain.ErrCompanyNotActive
	}
	var role string
	err = tx.QueryRow(ctx, `SELECT role FROM company_members WHERE user_id = $1 AND company_id = $2 FOR SHARE`, actorID, companyID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && role != "owner" && role != "recruiter") {
		return domain.ErrForbidden
	}
	if err != nil {
		return fmt.Errorf("lock membership: %w", err)
	}
	return nil
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}
