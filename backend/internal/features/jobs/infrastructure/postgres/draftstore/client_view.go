package draftstore

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"time"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// ErrContactNotFound is a contact of another client, disabled, or that never was.
var ErrContactNotFound = errors.New("contact is not of the client of the vacancy")

// ClientView is who sees a vacancy in the portal of its client, and what (client-portal-v1 §6).
type ClientView struct {
	Contacts []ClientContact `json:"contacts"`
	// View is null in a vacancy from before: it shows nothing until somebody chooses.
	View       *processtemplate.Portal `json:"view"`
	Version    int64                   `json:"version"`
	Agreements []struct{}              `json:"agreements"`
}

type ClientContact struct {
	ID         uuid.UUID  `json:"id"`
	FullName   string     `json:"full_name"`
	CanDecide  bool       `json:"can_decide"`
	Sees       bool       `json:"sees"`
	LastSeenAt *time.Time `json:"last_seen_at"`
}

func (s *Store) ReadClientView(ctx context.Context, company, actor, id uuid.UUID) (ClientView, error) {
	out := ClientView{Agreements: []struct{}{}}
	err := s.withinDraft(ctx, company, actor, id, false, func(tx pgx.Tx) error {
		current, err := readVacancyTemplate(ctx, tx, id)
		if err != nil {
			return err
		}
		out.View, out.Version = current.Settings.Client.Portal, current.Version
		// An internal area is also who asks for a vacancy, with its own contacts.
		rows, err := tx.Query(ctx, `SELECT c.id,c.full_name,c.can_decide,EXISTS (SELECT 1 FROM vacancy_client_contacts s WHERE s.vacancy_id=d.id AND s.contact_id=c.id AND s.removed_at IS NULL),
 (SELECT max(p.last_seen_at) FROM client_portal_sessions p WHERE p.contact_id=c.id)
 FROM job_drafts d JOIN client_contacts c ON c.company_id=d.company_id AND c.client_id=d.requester_id AND c.disabled_at IS NULL WHERE d.id=$1 ORDER BY c.full_name,c.id`, id)
		if err != nil {
			return fmt.Errorf("list client contacts: %w", err)
		}
		if out.Contacts, err = pgx.CollectRows(rows, pgx.RowToStructByPos[ClientContact]); err != nil {
			return fmt.Errorf("list client contacts: %w", err)
		}
		for _, contact := range out.Contacts {
			if contact.LastSeenAt != nil {
				*contact.LastSeenAt = contact.LastSeenAt.UTC()
			}
		}
		return nil
	})
	return out, err
}

// ShareWithContact says whether a contact sees a vacancy. Saying the same again changes nothing.
func (s *Store) ShareWithContact(ctx context.Context, company, actor, id, contact uuid.UUID, sees bool) error {
	return s.withinDraft(ctx, company, actor, id, true, func(tx pgx.Tx) error {
		var theirs bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM job_drafts d JOIN client_contacts c ON c.company_id=d.company_id AND c.client_id=d.requester_id AND c.disabled_at IS NULL WHERE d.id=$1 AND c.id=$2)`, id, contact).Scan(&theirs); err != nil {
			return fmt.Errorf("read client contact: %w", err)
		}
		if !theirs {
			return ErrContactNotFound
		}
		event, query, args := audit.EventClientVacancyUnshared, `UPDATE vacancy_client_contacts SET removed_at=now() WHERE vacancy_id=$1 AND contact_id=$2 AND removed_at IS NULL`, []any{id, contact}
		if sees {
			event, args = audit.EventClientVacancyShared, append(args, company, actor)
			query = `INSERT INTO vacancy_client_contacts (vacancy_id,contact_id,company_id,added_by,added_at) VALUES ($1,$2,$3,$4,now())
 ON CONFLICT (vacancy_id,contact_id) DO UPDATE SET added_by=EXCLUDED.added_by,added_at=EXCLUDED.added_at,removed_at=NULL WHERE vacancy_client_contacts.removed_at IS NOT NULL`
		}
		changed, err := tx.Exec(ctx, query, args...)
		if err != nil {
			return fmt.Errorf("share vacancy with contact: %w", err)
		}
		if changed.RowsAffected() == 0 {
			return nil
		}
		return s.auditClientView(ctx, tx, company, actor, id, event, map[string]any{"vacancy_id": id.String(), "contact_id": contact.String()})
	})
}

// ChangeClientView says what the client sees of a vacancy. One from before templates had no settings until now.
func (s *Store) ChangeClientView(ctx context.Context, company, actor, id uuid.UUID, version int64, portal processtemplate.Portal) (VacancyTemplate, error) {
	var out VacancyTemplate
	err := s.withinDraft(ctx, company, actor, id, true, func(tx pgx.Tx) error {
		if err := requireActiveProcess(ctx, tx, id); err != nil {
			return err
		}
		before, err := describeVacancyTemplate(ctx, tx, id)
		if err != nil {
			return err
		}
		out = before
		if before.Version != version {
			return processtemplate.ErrSettingsChanged
		}
		if reflect.DeepEqual(before.Settings.Client.Portal, &portal) {
			return nil
		}
		next := before.Settings
		next.Client.Portal = &portal
		settings, err := json.Marshal(next)
		if err != nil {
			return fmt.Errorf("encode vacancy settings: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO job_draft_process_settings (draft_id,version,settings) VALUES ($1,1,$2)
 ON CONFLICT (draft_id) DO UPDATE SET version=job_draft_process_settings.version+1,settings=EXCLUDED.settings`, id, settings); err != nil {
			return fmt.Errorf("change client view: %w", err)
		}
		if err := s.auditClientView(ctx, tx, company, actor, id, audit.EventClientViewChanged, map[string]any{"vacancy_id": id.String()}); err != nil {
			return err
		}
		out, err = describeVacancyTemplate(ctx, tx, id)
		return err
	})
	return out, err
}

func (s *Store) auditClientView(ctx context.Context, tx pgx.Tx, company, actor, id uuid.UUID, event string, metadata map[string]any) error {
	if err := s.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.Must(uuid.NewV7()), ActorType: audit.ActorTypeUser, ActorID: &actor, EventType: event, EntityType: audit.EntityJobDraft, EntityID: id,
		CompanyID: &company, VacancyID: &id, StructuredMetadata: metadata}); err != nil {
		return fmt.Errorf("audit client view: %w", err)
	}
	return nil
}
