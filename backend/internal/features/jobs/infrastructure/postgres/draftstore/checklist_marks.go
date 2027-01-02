package draftstore

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/checklist"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/drafts"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var _ checklist.MarksStore = (*Store)(nil)

func (s *Store) GetChecklistMarks(ctx context.Context, companyID, actorID, id uuid.UUID) ([]checklist.Mark, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin checklist marks read: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := s.authorizeChecklist(ctx, tx, companyID, actorID, id); err != nil {
		return nil, err
	}
	c, _, err := readChecklist(ctx, tx, id)
	if err != nil {
		return nil, err
	}
	ids := make([]uuid.UUID, 0, len(c.Criteria))
	for _, criterion := range c.Criteria {
		ids = append(ids, uuid.MustParse(criterion.ID))
	}
	rows, err := tx.Query(ctx, `SELECT m.participation_id,m.criterion_id,m.verdict,m.note,u.id,u.full_name,m.marked_at
 FROM participation_checklist_marks m JOIN process_participations p ON p.id=m.participation_id JOIN users u ON u.id=m.marked_by
 WHERE p.process_id=$1 AND m.criterion_id=ANY($2::uuid[]) ORDER BY m.participation_id,m.criterion_id`, id, ids)
	if err != nil {
		return nil, fmt.Errorf("read checklist marks: %w", err)
	}
	defer rows.Close()
	items := []checklist.Mark{}
	for rows.Next() {
		m, err := scanChecklistMark(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, m)
	}
	return items, rows.Err()
}

// ChecklistOf is what is reviewed of one person and how it is marked, for somebody that the caller authorized.
func ChecklistOf(ctx context.Context, tx pgx.Tx, vacancy, participation uuid.UUID) ([]checklist.Criterion, []checklist.Mark, error) {
	c, _, err := readChecklist(ctx, tx, vacancy)
	if err != nil {
		return nil, nil, err
	}
	marks := []checklist.Mark{}
	for _, criterion := range c.Criteria {
		mark, found, err := readChecklistMark(ctx, tx, participation, uuid.MustParse(criterion.ID))
		if err != nil {
			return nil, nil, fmt.Errorf("read checklist mark: %w", err)
		}
		if found {
			marks = append(marks, mark)
		}
	}
	return c.Criteria, marks, nil
}

// Every mark mutation holds the draft lock before reading the process,
// checklist and participation. Concurrent replacements and mark writes thus
// serialize in the same order as lifecycle and pipeline mutations.
func (s *Store) beginChecklistMark(ctx context.Context, companyID, actorID, id, pid, cid uuid.UUID) (pgx.Tx, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin checklist mark write: %w", err)
	}
	fail := func(err error) (pgx.Tx, error) { _ = tx.Rollback(ctx); return nil, err }
	if _, err := s.authorizeChecklist(ctx, tx, companyID, actorID, id); err != nil {
		return fail(err)
	}
	if err := requireActiveProcess(ctx, tx, id); err != nil {
		return fail(err)
	}
	var exists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM process_participations WHERE process_id=$1 AND id=$2)`, id, pid).Scan(&exists); err != nil {
		return fail(err)
	}
	if !exists {
		return fail(drafts.ErrNotFound)
	}
	c, _, err := readChecklist(ctx, tx, id)
	if err != nil {
		return fail(err)
	}
	if !c.Has(cid.String()) {
		return fail(drafts.ErrNotFound)
	}
	return tx, nil
}

func (s *Store) PutChecklistMark(ctx context.Context, companyID, actorID, id, pid, cid uuid.UUID, body []byte) (checklist.Mark, error) {
	tx, err := s.beginChecklistMark(ctx, companyID, actorID, id, pid, cid)
	if err != nil {
		return checklist.Mark{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	input, err := checklist.DecodeMark(body)
	if err != nil {
		return checklist.Mark{}, err
	}
	previous, found, err := readChecklistMark(ctx, tx, pid, cid)
	if err != nil {
		return checklist.Mark{}, err
	}
	if found && previous.Verdict == input.Verdict && equalChecklistNote(previous.Note, input.Note) {
		return previous, nil
	}
	if _, err := tx.Exec(ctx, `INSERT INTO participation_checklist_marks(participation_id,criterion_id,verdict,note,marked_by,marked_at)
 VALUES($1,$2,$3,$4,$5,clock_timestamp()) ON CONFLICT(participation_id,criterion_id)
 DO UPDATE SET verdict=EXCLUDED.verdict,note=EXCLUDED.note,marked_by=EXCLUDED.marked_by,marked_at=EXCLUDED.marked_at`, pid, cid, input.Verdict, input.Note, actorID); err != nil {
		return checklist.Mark{}, fmt.Errorf("write checklist mark: %w", err)
	}
	if err := s.auditChecklistMark(ctx, tx, companyID, actorID, id, pid, cid, previous, found, &input); err != nil {
		return checklist.Mark{}, err
	}
	if s.marked != nil && input.Verdict == checklist.VerdictMet {
		if err := s.marked(ctx, tx, pid); err != nil {
			return checklist.Mark{}, err
		}
	}
	result, _, err := readChecklistMark(ctx, tx, pid, cid)
	if err != nil {
		return checklist.Mark{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return checklist.Mark{}, fmt.Errorf("commit checklist mark: %w", err)
	}
	return result, nil
}

func (s *Store) DeleteChecklistMark(ctx context.Context, companyID, actorID, id, pid, cid uuid.UUID) error {
	tx, err := s.beginChecklistMark(ctx, companyID, actorID, id, pid, cid)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	previous, found, err := readChecklistMark(ctx, tx, pid, cid)
	if err != nil {
		return err
	}
	if !found {
		return nil
	}
	if _, err := tx.Exec(ctx, `DELETE FROM participation_checklist_marks WHERE participation_id=$1 AND criterion_id=$2`, pid, cid); err != nil {
		return fmt.Errorf("delete checklist mark: %w", err)
	}
	if err := s.auditChecklistMark(ctx, tx, companyID, actorID, id, pid, cid, previous, true, nil); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func scanChecklistMark(row pgx.Row) (checklist.Mark, error) {
	var m checklist.Mark
	err := row.Scan(&m.ParticipationID, &m.CriterionID, &m.Verdict, &m.Note, &m.MarkedBy.ID, &m.MarkedBy.FullName, &m.MarkedAt)
	return m, err
}
func readChecklistMark(ctx context.Context, tx pgx.Tx, pid, cid uuid.UUID) (checklist.Mark, bool, error) {
	m, err := scanChecklistMark(tx.QueryRow(ctx, `SELECT m.participation_id,m.criterion_id,m.verdict,m.note,u.id,u.full_name,m.marked_at FROM participation_checklist_marks m JOIN users u ON u.id=m.marked_by WHERE m.participation_id=$1 AND m.criterion_id=$2`, pid, cid))
	if errors.Is(err, pgx.ErrNoRows) {
		return checklist.Mark{}, false, nil
	}
	return m, err == nil, err
}
func equalChecklistNote(a, b *string) bool {
	return a == nil && b == nil || a != nil && b != nil && *a == *b
}

func (s *Store) auditChecklistMark(ctx context.Context, tx pgx.Tx, companyID, actorID, id, pid, cid uuid.UUID, previous checklist.Mark, found bool, next *checklist.MarkInput) error {
	// The note is free text about a person: the audit keeps whether one is
	// set, never its text (audit-log-v1 §7).
	type snapshot struct {
		Verdict string `json:"verdict"`
		HasNote bool   `json:"has_note"`
	}
	var old, newValue *snapshot
	if found {
		old = &snapshot{previous.Verdict, previous.Note != nil}
	}
	if next != nil {
		newValue = &snapshot{next.Verdict, next.Note != nil}
	}
	oldJSON, err := json.Marshal(old)
	if err != nil {
		return err
	}
	newJSON, err := json.Marshal(newValue)
	if err != nil {
		return err
	}
	event := audit.AuditEvent{ID: uuid.Must(uuid.NewV7()), ActorType: audit.ActorTypeUser, ActorID: &actorID, EventType: audit.EventParticipationChecklistMarked, EntityType: "process_participation", EntityID: pid, CompanyID: &companyID, VacancyID: &id, Metadata: map[string]string{"vacancy_id": id.String(), "criterion_id": cid.String(), "previous": string(oldJSON), "new": string(newJSON)}}
	if err := s.audit.Append(ctx, tx, event); err != nil {
		return fmt.Errorf("co-write checklist mark audit: %w", err)
	}
	return nil
}

// Reviewed is somebody of a vacancy, and the column where they are.
type Reviewed struct {
	ID     uuid.UUID
	Stage  string
	Person checklist.Person
}

// checklistsOf reads the checklist and marks of people in columns that review it, when something is required.
func checklistsOf(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID, people []Reviewed) (checklist.Checklist, []Reviewed, map[uuid.UUID]map[string]string, error) {
	c, _, err := readChecklist(ctx, tx, vacancy)
	if err != nil || !c.AsksSomething() {
		return c, nil, nil, err
	}
	people = slices.DeleteFunc(slices.Clone(people), func(one Reviewed) bool { return !slices.Contains(c.ReminderStageIDs, one.Stage) })
	marks, ids := map[uuid.UUID]map[string]string{}, make([]uuid.UUID, len(people))
	for i, one := range people {
		ids[i], marks[one.ID] = one.ID, map[string]string{}
	}
	rows, err := tx.Query(ctx, `SELECT participation_id,criterion_id::text,verdict FROM participation_checklist_marks WHERE participation_id=ANY($1)`, ids)
	if err != nil {
		return c, nil, nil, fmt.Errorf("read marks: %w", err)
	}
	var id uuid.UUID
	var criterion, verdict string
	if _, err := pgx.ForEachRow(rows, []any{&id, &criterion, &verdict}, func() error { marks[id][criterion] = verdict; return nil }); err != nil {
		return c, nil, nil, fmt.Errorf("read marks: %w", err)
	}
	return c, people, marks, nil
}

// ChecklistsDone is who meets everything required, of those whose column reviews the checklist. The others are not in it, and
// neither is anybody when nothing is required: there is nothing to finish.
func ChecklistsDone(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID, people ...Reviewed) (map[uuid.UUID]bool, error) {
	c, people, marks, err := checklistsOf(ctx, tx, vacancy, people)
	if err != nil || people == nil {
		return nil, err
	}
	out := make(map[uuid.UUID]bool, len(people))
	for _, one := range people {
		if out[one.ID], err = c.Done(one.Person, marks[one.ID]); err != nil {
			return nil, err
		}
	}
	return out, nil
}

// ChecklistsAnswered is who has a definitive verdict for everything required: met or not met, never unknown.
func ChecklistsAnswered(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID, people ...Reviewed) (map[uuid.UUID]bool, error) {
	c, people, marks, err := checklistsOf(ctx, tx, vacancy, people)
	if err != nil || people == nil {
		return nil, err
	}
	out := make(map[uuid.UUID]bool, len(people))
	for _, one := range people {
		if out[one.ID], err = c.Answered(one.Person, marks[one.ID]); err != nil {
			return nil, err
		}
	}
	return out, nil
}
