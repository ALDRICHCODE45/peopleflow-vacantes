package board

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/board"
	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/processfield"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// PutFields writes what the company wants to know of somebody, all of it or nothing (process-fields-v1 §3). It neither moves
// them nor changes their version: who is looking at them goes on.
func (s *Store) PutFields(ctx context.Context, company, actor, id, pid uuid.UUID, body []byte) ([]app.FilledField, error) {
	// The process goes first, as in every write: two people take turns.
	tx, _, err := s.beginMutation(ctx, company, actor, id)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	var exists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM process_participations WHERE process_id=$1 AND id=$2)`, id, pid).Scan(&exists); err != nil {
		return nil, fmt.Errorf("find participation: %w", err)
	}
	if !exists {
		return nil, app.ErrNotFound
	}
	asked, err := readAsked(ctx, tx, id)
	if err != nil {
		return nil, err
	}
	raw, err := s.decode(body)
	object, ok := raw.(map[string]any)
	if err != nil || !ok || len(object) != 1 {
		return nil, app.ErrInvalidRequest
	}
	values, problems := processfield.ReadValues(object["values"], asked.fields)
	if len(problems) == 0 {
		if problems, err = wrongFiles(ctx, tx, pid, asked, values); err != nil {
			return nil, err
		}
	}
	if len(problems) > 0 {
		return nil, &app.WrongValues{Problems: problems}
	}
	var changed []string
	for _, field := range slices.Sorted(maps.Keys(values)) {
		wrote, err := writeValue(ctx, tx, actor, pid, asked.field(field), values[field])
		if err != nil {
			return nil, err
		}
		if wrote {
			changed = append(changed, field)
		}
	}
	if len(changed) > 0 {
		// Which ones, and never what they say.
		if err := s.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.Must(uuid.NewV7()), ActorType: audit.ActorTypeUser, ActorID: &actor, EventType: audit.EventParticipationFieldsWritten, EntityType: "process_participation", EntityID: pid, CompanyID: &company, VacancyID: &id, Metadata: map[string]string{"field_ids": strings.Join(changed, ",")}}); err != nil {
			return nil, fmt.Errorf("audit field values: %w", err)
		}
	}
	out, err := filled(ctx, tx, asked, pid)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit field values: %w", err)
	}
	return out, nil
}

// wrongFiles are those that are not a document of that person, or not of a format that the field accepts.
func wrongFiles(ctx context.Context, tx pgx.Tx, pid uuid.UUID, asked asked, values map[string]any) ([]processfield.Problem, error) {
	var out []processfield.Problem
	for _, id := range slices.Sorted(maps.Keys(values)) {
		document, ok := values[id].(uuid.UUID)
		if !ok {
			continue
		}
		var content string
		err := tx.QueryRow(ctx, `SELECT v.content_type FROM placement_documents d JOIN placement_document_versions v ON v.document_id=d.id WHERE d.id=$1 AND d.participation_id=$2 ORDER BY v.version DESC LIMIT 1`, document, pid).Scan(&content)
		if errors.Is(err, pgx.ErrNoRows) {
			out = append(out, processfield.Problem{Field: "values." + id, Code: "not_found"})
		} else if err != nil {
			return nil, fmt.Errorf("read document of a field: %w", err)
		} else if !asked.field(id).Accepts(content) {
			out = append(out, processfield.Problem{Field: "values." + id, Code: "invalid"})
		}
	}
	return out, nil
}

// writeValue says whether it is another one: writing the same again changes neither who wrote it nor when.
func writeValue(ctx context.Context, tx pgx.Tx, actor, pid uuid.UUID, field processfield.Field, value any) (bool, error) {
	if value == nil {
		tag, err := tx.Exec(ctx, `DELETE FROM participation_field_values WHERE participation_id=$1 AND field_id=$2`, pid, field.ID)
		if err != nil {
			return false, fmt.Errorf("empty field value: %w", err)
		}
		return tag.RowsAffected() > 0, nil
	}
	var written []byte
	document, file := value.(uuid.UUID)
	if !file {
		var err error
		if written, err = json.Marshal(value); err != nil {
			return false, fmt.Errorf("encode field value: %w", err)
		}
	}
	tag, err := tx.Exec(ctx, `INSERT INTO participation_field_values AS v (participation_id,field_id,type,value,document_id,written_by,written_at) VALUES ($1,$2,$3,$4,CASE WHEN $5 THEN $6::uuid END,$7,clock_timestamp())
 ON CONFLICT (participation_id,field_id) DO UPDATE SET type=EXCLUDED.type,value=EXCLUDED.value,document_id=EXCLUDED.document_id,written_by=EXCLUDED.written_by,written_at=EXCLUDED.written_at
 WHERE (v.type,v.value,v.document_id) IS DISTINCT FROM (EXCLUDED.type,EXCLUDED.value,EXCLUDED.document_id)`, pid, field.ID, field.Type, written, file, document, actor)
	if err != nil {
		return false, fmt.Errorf("write field value: %w", err)
	}
	return tag.RowsAffected() > 0, nil
}

// filled are the fields of the vacancy with what was written of one person. Nil when it has none.
func filled(ctx context.Context, tx pgx.Tx, asked asked, pid uuid.UUID) ([]app.FilledField, error) {
	if len(asked.fields) == 0 {
		return nil, nil
	}
	rows, err := tx.Query(ctx, `SELECT v.field_id::text,COALESCE(v.value,jsonb_build_object('document_id',d.id,'name',d.name,'size',f.size,'content_type',f.content_type)),u.id,u.full_name,v.written_at
 FROM participation_field_values v JOIN users u ON u.id=v.written_by LEFT JOIN placement_documents d ON d.id=v.document_id
 LEFT JOIN LATERAL (SELECT size,content_type FROM placement_document_versions WHERE document_id=d.id ORDER BY version DESC LIMIT 1) f ON true
 WHERE v.participation_id=$1`, pid)
	if err != nil {
		return nil, fmt.Errorf("read field values: %w", err)
	}
	values := map[string]app.FilledField{}
	var id string
	var value []byte
	var by app.FieldAuthor
	var at time.Time
	if _, err := pgx.ForEachRow(rows, []any{&id, &value, &by.ID, &by.Name, &at}, func() error {
		author, when := by, at.UTC()
		values[id] = app.FilledField{Value: slices.Clone(value), WrittenBy: &author, WrittenAt: &when}
		return nil
	}); err != nil {
		return nil, fmt.Errorf("read field values: %w", err)
	}
	out := make([]app.FilledField, len(asked.fields))
	for i, field := range asked.fields {
		out[i] = values[field.ID]
		out[i].Field, out[i].Asked = field, asked.where(field.ID)
		if out[i].Value == nil {
			out[i].Value = json.RawMessage("null")
		}
	}
	return out, nil
}
