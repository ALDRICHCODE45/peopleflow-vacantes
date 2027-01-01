package draftstore

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ProcessTemplateStore keeps how a company works (process-templates-v1). Who may write is decided by the route.
type ProcessTemplateStore struct {
	pool  *pgxpool.Pool
	audit auditport.AuditEventRepository
}

func NewProcessTemplateStore(pool *pgxpool.Pool, events auditport.AuditEventRepository) *ProcessTemplateStore {
	return &ProcessTemplateStore{pool: pool, audit: events}
}

type ProcessTemplate struct {
	ID         uuid.UUID       `json:"id"`
	Name       string          `json:"name"`
	Version    int64           `json:"version"`
	Definition json.RawMessage `json:"definition"`
	UpdatedAt  time.Time       `json:"updated_at"`
	Default    bool            `json:"company_default"`
	Clients    []TemplateUser  `json:"clients"`
}

// TemplateUser is a client, or an internal area, whose vacancies start with a template.
type TemplateUser struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
}

type ProcessTemplates struct {
	Items         []ProcessTemplate `json:"items"`
	RecommendedID *uuid.UUID        `json:"recommended_id"`
}

var (
	ErrTemplateNotFound  = errors.New("process template not found")
	ErrTemplateNameTaken = errors.New("process template name taken")
	ErrTemplateExists    = errors.New("process template id already used")
	ErrTemplateLimit     = errors.New("process template limit reached")
)

// TemplateChanged carries the template as somebody else left it.
type TemplateChanged struct{ Current ProcessTemplate }

func (*TemplateChanged) Error() string { return "process template changed" }

// List makes the two ready ones the first time, so it writes.
func (s *ProcessTemplateStore) List(ctx context.Context, company, actor uuid.UUID) (ProcessTemplates, error) {
	out := ProcessTemplates{}
	err := s.within(ctx, func(tx pgx.Tx) error {
		if err := ensureReadyTemplates(ctx, tx, company, actor); err != nil {
			return err
		}
		var err error
		if out.Items, err = readTemplates(ctx, tx, company, nil); err != nil {
			return err
		}
		var recommended uuid.UUID
		err = tx.QueryRow(ctx, `SELECT id FROM process_templates WHERE company_id=$1 AND origin='direct' AND archived_at IS NULL`, company).Scan(&recommended)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("read recommended template: %w", err)
		}
		out.RecommendedID = &recommended
		return nil
	})
	return out, err
}

// Create answers the same when the same request arrives twice, and says whether this one made it.
func (s *ProcessTemplateStore) Create(ctx context.Context, company, actor, id uuid.UUID, name string, definition []byte) (ProcessTemplate, bool, error) {
	var out ProcessTemplate
	created := false
	err := s.within(ctx, func(tx pgx.Tx) error {
		if err := ensureReadyTemplates(ctx, tx, company, actor); err != nil {
			return err
		}
		encoded, err := decodeTemplate(ctx, tx, definition)
		if err != nil {
			return err
		}
		var owner uuid.UUID
		var oldName string
		var old []byte
		var archived bool
		err = tx.QueryRow(ctx, `SELECT company_id,name,definition,archived_at IS NOT NULL FROM process_templates WHERE id=$1`, id).Scan(&owner, &oldName, &old, &archived)
		switch {
		case err == nil && (owner != company || archived || oldName != name || !processtemplate.Same(old, encoded)):
			return ErrTemplateExists
		case err == nil:
			out, err = oneTemplate(ctx, tx, company, id)
			return err
		case !errors.Is(err, pgx.ErrNoRows):
			return fmt.Errorf("read template: %w", err)
		}
		var count int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM process_templates WHERE company_id=$1 AND archived_at IS NULL`, company).Scan(&count); err != nil {
			return fmt.Errorf("count templates: %w", err)
		}
		if count >= processtemplate.MaxTemplates {
			return ErrTemplateLimit
		}
		if _, err := tx.Exec(ctx, `INSERT INTO process_templates (id,company_id,name,definition,created_by) VALUES ($1,$2,$3,$4,$5)`, id, company, name, encoded, actor); err != nil {
			return templateWriteError(err)
		}
		if err := s.record(ctx, tx, audit.EventProcessTemplateCreated, company, actor, id, map[string]any{"template_id": id.String(), "version": 1}); err != nil {
			return err
		}
		created = true
		out, err = oneTemplate(ctx, tx, company, id)
		return err
	})
	return out, created, err
}

// Change moves no vacancy: each one has its copy (T2).
func (s *ProcessTemplateStore) Change(ctx context.Context, company, actor, id uuid.UUID, version int64, name string, definition []byte) (ProcessTemplate, error) {
	var out ProcessTemplate
	err := s.within(ctx, func(tx pgx.Tx) error {
		before, err := holdTemplate(ctx, tx, company, id)
		if err != nil {
			return err
		}
		if before.Version != version {
			return &TemplateChanged{Current: before}
		}
		encoded, err := decodeTemplate(ctx, tx, definition)
		if err != nil {
			return err
		}
		if before.Name == name && processtemplate.Same(before.Definition, encoded) {
			out = before
			return nil
		}
		if _, err := tx.Exec(ctx, `UPDATE process_templates SET name=$2,definition=$3,version=version+1,updated_at=now() WHERE id=$1`, id, name, encoded); err != nil {
			return templateWriteError(err)
		}
		if err := s.record(ctx, tx, audit.EventProcessTemplateChanged, company, actor, id, map[string]any{"template_id": id.String(), "version": int(version + 1)}); err != nil {
			return err
		}
		out, err = oneTemplate(ctx, tx, company, id)
		return err
	})
	return out, err
}

// Archive also takes it away from whoever used it: they go back to the next one of T5.
func (s *ProcessTemplateStore) Archive(ctx context.Context, company, actor, id uuid.UUID) error {
	return s.within(ctx, func(tx pgx.Tx) error {
		if _, err := holdTemplate(ctx, tx, company, id); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM process_template_uses WHERE template_id=$1`, id); err != nil {
			return fmt.Errorf("take template away: %w", err)
		}
		if _, err := tx.Exec(ctx, `UPDATE process_templates SET archived_at=now(),updated_at=now() WHERE id=$1`, id); err != nil {
			return fmt.Errorf("archive template: %w", err)
		}
		return s.record(ctx, tx, audit.EventProcessTemplateArchived, company, actor, id, map[string]any{"template_id": id.String()})
	})
}

// Assign says what the vacancies of a client start with, or those of the whole company when there is no client. Without a
// template it takes away the one there was.
func (s *ProcessTemplateStore) Assign(ctx context.Context, company, actor uuid.UUID, client, template *uuid.UUID) error {
	return s.within(ctx, func(tx pgx.Tx) error {
		if err := ensureReadyTemplates(ctx, tx, company, actor); err != nil {
			return err
		}
		if client != nil {
			var known bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM job_draft_requesters WHERE company_id=$1 AND id=$2)`, company, *client).Scan(&known); err != nil {
				return fmt.Errorf("check client: %w", err)
			}
			if !known {
				return ErrTemplateNotFound
			}
		}
		if template != nil {
			if _, err := holdTemplate(ctx, tx, company, *template); err != nil {
				return err
			}
		}
		var before *uuid.UUID
		err := tx.QueryRow(ctx, `DELETE FROM process_template_uses WHERE company_id=$1 AND client_id IS NOT DISTINCT FROM $2 RETURNING template_id`, company, client).Scan(&before)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("take template away: %w", err)
		}
		if template != nil {
			if _, err := tx.Exec(ctx, `INSERT INTO process_template_uses (company_id,client_id,template_id) VALUES ($1,$2,$3)`, company, client, *template); err != nil {
				return fmt.Errorf("assign template: %w", err)
			}
		}
		if before == nil && template == nil || before != nil && template != nil && *before == *template {
			return nil
		}
		// The event is about the template: the new one, or the one that was taken away.
		about, metadata := before, map[string]any{}
		if template != nil {
			about = template
			metadata["template_id"] = template.String()
		}
		if client != nil {
			metadata["client_id"] = client.String()
		}
		return s.record(ctx, tx, audit.EventProcessTemplateAssigned, company, actor, *about, metadata)
	})
}

func (s *ProcessTemplateStore) within(ctx context.Context, fn func(pgx.Tx) error) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin process templates: %w", err)
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	if err := fn(tx); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit process templates: %w", err)
	}
	return nil
}

func (s *ProcessTemplateStore) record(ctx context.Context, tx pgx.Tx, event string, company, actor, template uuid.UUID, metadata map[string]any) error {
	if err := s.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.Must(uuid.NewV7()), ActorType: audit.ActorTypeUser, ActorID: &actor, EventType: event, EntityType: "process_template", EntityID: template,
		CompanyID: &company, StructuredMetadata: metadata}); err != nil {
		return fmt.Errorf("audit process template: %w", err)
	}
	return nil
}

// ensureReadyTemplates makes the two ready ones once (T6), and holds the templates of the company until the end: two people
// at once neither pass the limit nor make them twice.
func ensureReadyTemplates(ctx context.Context, tx pgx.Tx, company, actor uuid.UUID) error {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('process_templates:'||$1::text,0))`, company); err != nil {
		return fmt.Errorf("hold process templates: %w", err)
	}
	for _, ready := range processtemplate.Ready() {
		encoded, err := json.Marshal(ready.Definition)
		if err != nil {
			return fmt.Errorf("encode ready template: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO process_templates (id,company_id,name,definition,origin,created_by)
 SELECT $1,$2,$3,$4,$5,$6 WHERE NOT EXISTS (SELECT 1 FROM process_templates WHERE company_id=$2 AND origin=$5)`, uuid.Must(uuid.NewV7()), company, ready.Name, encoded, ready.Origin, actor); err != nil {
			return fmt.Errorf("make ready template: %w", err)
		}
	}
	return nil
}

func decodeTemplate(ctx context.Context, tx pgx.Tx, body []byte) ([]byte, error) {
	definition, err := processtemplate.Decode(body, checklistGeo{ctx: ctx, tx: tx})
	if err != nil {
		return nil, err
	}
	encoded, err := json.Marshal(definition)
	if err != nil {
		return nil, fmt.Errorf("encode template: %w", err)
	}
	return encoded, nil
}

// holdTemplate locks one that is not archived.
func holdTemplate(ctx context.Context, tx pgx.Tx, company, id uuid.UUID) (ProcessTemplate, error) {
	if _, err := tx.Exec(ctx, `SELECT 1 FROM process_templates WHERE id=$1 AND company_id=$2 FOR UPDATE`, id, company); err != nil {
		return ProcessTemplate{}, fmt.Errorf("hold template: %w", err)
	}
	return oneTemplate(ctx, tx, company, id)
}

func oneTemplate(ctx context.Context, tx pgx.Tx, company, id uuid.UUID) (ProcessTemplate, error) {
	found, err := readTemplates(ctx, tx, company, &id)
	if err != nil {
		return ProcessTemplate{}, err
	}
	if len(found) == 0 {
		return ProcessTemplate{}, ErrTemplateNotFound
	}
	return found[0], nil
}

// readTemplates reads those not archived, by name, or only one of them.
func readTemplates(ctx context.Context, tx pgx.Tx, company uuid.UUID, id *uuid.UUID) ([]ProcessTemplate, error) {
	rows, err := tx.Query(ctx, `SELECT t.id,t.name,t.version,t.definition,t.updated_at,
  EXISTS(SELECT 1 FROM process_template_uses u WHERE u.template_id=t.id AND u.client_id IS NULL),
  COALESCE((SELECT jsonb_agg(jsonb_build_object('id',r.id,'name',r.name) ORDER BY lower(r.name),r.id) FROM process_template_uses u JOIN job_draft_requesters r ON r.id=u.client_id WHERE u.template_id=t.id),'[]')
 FROM process_templates t WHERE t.company_id=$1 AND t.archived_at IS NULL AND ($2::uuid IS NULL OR t.id=$2) ORDER BY lower(t.name),t.id`, company, id)
	if err != nil {
		return nil, fmt.Errorf("read templates: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (ProcessTemplate, error) {
		var t ProcessTemplate
		err := row.Scan(&t.ID, &t.Name, &t.Version, &t.Definition, &t.UpdatedAt, &t.Default, &t.Clients)
		if err != nil {
			return t, err
		}
		t.UpdatedAt = t.UpdatedAt.UTC()
		t.Definition, err = processtemplate.Modern(t.Definition)
		return t, err
	})
	if err != nil {
		return nil, fmt.Errorf("read templates: %w", err)
	}
	return out, nil
}

func templateWriteError(err error) error {
	var failure *pgconn.PgError
	if errors.As(err, &failure) && failure.Code == "23505" {
		if failure.ConstraintName == "process_templates_name_unique" {
			return ErrTemplateNameTaken
		}
		return ErrTemplateExists
	}
	return fmt.Errorf("write template: %w", err)
}
