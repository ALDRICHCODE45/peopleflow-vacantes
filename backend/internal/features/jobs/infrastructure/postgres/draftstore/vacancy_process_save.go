package draftstore

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"slices"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/deliveryconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/fulfillment"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/substatecatalog"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/vacancyprocess"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/columninterview"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// ColumnMover takes one person out of a column that the process does not have any more (vacancy-process-v1 P5). It is the move
// of the board, that belongs to another feature: it writes in the transaction it is given.
type ColumnMover func(ctx context.Context, tx pgx.Tx, company, actor, process, participation uuid.UUID, to string) error

// WithColumnMover supplies it. Without one, a column with people is never taken away.
func (s *Store) WithColumnMover(move ColumnMover) *Store {
	s.moveOut = move
	return s
}

// ProcessImpact is whom a request would touch (vacancy-process-v1 §3).
type ProcessImpact struct {
	Moves             []ProcessMoves    `json:"moves"`
	NotApplicable     []ProcessTouched  `json:"not_applicable"`
	Recovery          []ProcessRecovery `json:"recovery"`
	ApprovalsClosed   []ProcessTouched  `json:"approvals_closed"`
	InterviewsMissing []ProcessTouched  `json:"interviews_missing"`
	TouchesPeople     bool              `json:"touches_people"`
}

type ProcessPerson struct {
	ParticipationID string `json:"participation_id"`
	FullName        string `json:"full_name"`
}

type ProcessPlace struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type ProcessMoves struct {
	From   ProcessPlace    `json:"from"`
	People []ProcessPerson `json:"people"`
	To     []string        `json:"to"`
}

type ProcessTouched struct {
	Column string          `json:"column"`
	People []ProcessPerson `json:"people"`
}

type ProcessRecovery struct {
	From   ProcessPlace    `json:"from"`
	To     string          `json:"to"`
	People []ProcessPerson `json:"people"`
}

// processChange is a request over what the vacancy has now, with the locks of whoever writes.
type processChange struct {
	request  vacancyprocess.Request
	current  processtemplate.Vacancy
	next     vacancyprocess.Next
	impact   ProcessImpact
	marks    pipelineconfig.Impact
	people   []pipelineconfig.Participation
	occupied *pipelineconfig.Occupied
}

// PreviewProcess says whom it would touch, and writes nothing.
func (s *Store) PreviewProcess(ctx context.Context, company, actor, id uuid.UUID, body []byte) (ProcessImpact, error) {
	var out ProcessImpact
	err := s.withinDraft(ctx, company, actor, id, true, func(tx pgx.Tx) error {
		change, err := s.changeProcess(ctx, tx, company, actor, id, body)
		if err != nil {
			return err
		}
		out = change.impact
		return errProcessPreviewed
	})
	if errors.Is(err, errProcessPreviewed) {
		return out, nil
	}
	return out, err
}

// It gives the locks back without writing.
var errProcessPreviewed = errors.New("draftstore: process previewed")

// SaveProcess leaves a vacancy as the request says, all of it or nothing (P1).
func (s *Store) SaveProcess(ctx context.Context, company, actor, id uuid.UUID, body []byte) (VacancyProcess, error) {
	err := s.withinDraft(ctx, company, actor, id, true, func(tx pgx.Tx) error {
		change, err := s.changeProcess(ctx, tx, company, actor, id, body)
		if err != nil {
			return err
		}
		if change.occupied != nil {
			return change.occupied
		}
		if change.impact.TouchesPeople && !change.request.ConfirmImpact {
			return pipelineconfig.ErrImpactConfirmation
		}
		return s.writeProcess(ctx, tx, company, actor, id, change)
	})
	if err != nil {
		return VacancyProcess{}, err
	}
	return s.ReadProcess(ctx, company, actor, id)
}

func (s *Store) changeProcess(ctx context.Context, tx pgx.Tx, company, actor, id uuid.UUID, body []byte) (processChange, error) {
	var out processChange
	if err := requireActiveProcess(ctx, tx, id); err != nil {
		return out, err
	}
	if err := requireProcessEditor(ctx, tx, company, actor, id); err != nil {
		return out, err
	}
	if _, err := lockDeliveryProcess(ctx, tx, id); err != nil {
		return out, err
	}
	var err error
	if out.request, err = vacancyprocess.Decode(body); err != nil {
		return out, err
	}
	versions, err := processVersions(ctx, tx, id)
	if err != nil {
		return out, err
	}
	version := vacancyprocess.ETag(id, versions)
	if out.request.Version != version {
		return out, vacancyprocess.ErrChanged
	}
	if out.current, err = readWholeVacancy(ctx, tx, id); err != nil {
		return out, err
	}
	if out.next, err = vacancyprocess.Change(id, version, out.current, out.request); err != nil {
		return out, err
	}
	used, err := readUsedFields(ctx, tx, id)
	if err != nil {
		return out, err
	}
	if err := used.check(out.next.Settings.Fields); err != nil {
		return out, err
	}
	inUse, err := activeSubstates(ctx, tx, id)
	if err != nil {
		return out, err
	}
	gone := make(map[string]bool, len(out.next.Removed))
	for _, stage := range out.next.Removed {
		gone[stage] = true
	}
	if err := substatecatalog.CheckRemoval(out.current.Substates, out.next.Catalog, inUse, gone); err != nil {
		return out, err
	}
	if out.people, err = lockedParticipations(ctx, tx, id); err != nil {
		return out, err
	}
	result, err := vacancyprocess.Impact(out.current.Pipeline, out.next, out.people)
	if err != nil && !errors.As(err, &out.occupied) {
		return out, err
	}
	out.marks = pipelineconfig.Impact{NotApplicable: result.NotApplicable, RecoveryReassigned: result.Recovery}
	out.impact, err = s.describeImpact(ctx, tx, id, out, result)
	return out, err
}

func (s *Store) describeImpact(ctx context.Context, tx pgx.Tx, id uuid.UUID, change processChange, result vacancyprocess.ImpactResult) (ProcessImpact, error) {
	keys, names := change.next.ColumnKeys, map[string]string{}
	for _, stage := range change.current.Pipeline.Stages {
		names[stage.ID] = stage.Name
	}
	out := ProcessImpact{Moves: []ProcessMoves{}, NotApplicable: []ProcessTouched{}, Recovery: []ProcessRecovery{}, ApprovalsClosed: []ProcessTouched{}, InterviewsMissing: []ProcessTouched{}}
	for _, group := range result.Moves {
		people := make([]ProcessPerson, len(group.People))
		for i, p := range group.People {
			people[i] = ProcessPerson{p.ID, p.Candidate.FullName}
		}
		out.Moves = append(out.Moves, ProcessMoves{ProcessPlace{group.From.ID, group.From.Name}, people, group.To})
	}
	for _, mark := range result.NotApplicable {
		out.NotApplicable = touch(out.NotApplicable, keys[mark.StageID], ProcessPerson{mark.ParticipationID, mark.Candidate.FullName})
	}
	for _, one := range result.Recovery {
		person := ProcessPerson{one.ParticipationID, one.Candidate.FullName}
		if i := slices.IndexFunc(out.Recovery, func(r ProcessRecovery) bool { return r.From.ID == one.RetiredStageID }); i >= 0 {
			out.Recovery[i].People = append(out.Recovery[i].People, person)
			continue
		}
		out.Recovery = append(out.Recovery, ProcessRecovery{ProcessPlace{one.RetiredStageID, names[one.RetiredStageID]}, keys[one.DefaultStageID], []ProcessPerson{person}})
	}
	waiting, err := whoWaitsForApproval(ctx, tx, id, columnsWithoutApproval(change.current.Settings, change.next))
	if err != nil {
		return out, err
	}
	missing, err := whoLacksInterview(ctx, tx, change)
	if err != nil {
		return out, err
	}
	for _, stage := range change.next.Pipeline.Stages {
		for _, p := range change.people {
			person := ProcessPerson{p.ID, p.Candidate.FullName}
			if waiting[p.ID] == stage.ID {
				out.ApprovalsClosed = touch(out.ApprovalsClosed, keys[stage.ID], person)
			}
			if missing[p.ID] == stage.ID {
				out.InterviewsMissing = touch(out.InterviewsMissing, keys[stage.ID], person)
			}
		}
	}
	out.TouchesPeople = len(out.Moves)+len(out.NotApplicable)+len(out.Recovery)+len(out.ApprovalsClosed)+len(out.InterviewsMissing) > 0
	return out, nil
}

func touch(groups []ProcessTouched, column string, person ProcessPerson) []ProcessTouched {
	if i := slices.IndexFunc(groups, func(g ProcessTouched) bool { return g.Column == column }); i >= 0 {
		groups[i].People = append(groups[i].People, person)
		return groups
	}
	return append(groups, ProcessTouched{column, []ProcessPerson{person}})
}

// columnsWithoutApproval are those that stay and stop asking for one (P7).
func columnsWithoutApproval(before processtemplate.Settings, next vacancyprocess.Next) []string {
	out := []string{}
	asks := func(settings processtemplate.Settings, id string) bool {
		approval := settings.Columns[id].Approval
		return approval != nil && !approval.Off
	}
	for _, stage := range next.Pipeline.Stages {
		if asks(before, stage.ID) && !asks(next.Settings, stage.ID) {
			out = append(out, stage.ID)
		}
	}
	return out
}

func whoWaitsForApproval(ctx context.Context, tx pgx.Tx, id uuid.UUID, columns []string) (map[string]string, error) {
	return pairs(ctx, tx, `SELECT participation_id::text,stage_id::text FROM team_approvals WHERE process_id=$1 AND status='waiting' AND stage_id::text=ANY($2)`, id, columns)
}

// whoLacksInterview are those who will be in a column that starts to ask for an interview, and have none that counts there.
func whoLacksInterview(ctx context.Context, tx pgx.Tx, change processChange) (map[string]string, error) {
	asks := func(settings processtemplate.Settings, id string) bool {
		column := settings.Columns[id]
		return column.Interview != nil || column.Purpose != nil && *column.Purpose == "client_interview"
	}
	to := map[string]string{}
	for _, move := range change.next.Moves {
		to[move.From] = move.To
	}
	stay, arrive := []string{}, []string{}
	at := map[string]string{}
	for _, p := range change.people {
		if p.PreviousStageID != "" {
			continue
		}
		if place, moves := to[p.StageID]; moves {
			if asks(change.next.Settings, place) {
				arrive, at[p.ID] = append(arrive, p.ID), place
			}
		} else if asks(change.next.Settings, p.StageID) && !asks(change.current.Settings, p.StageID) && !slices.Contains(change.next.Removed, p.StageID) {
			stay, at[p.ID] = append(stay, p.ID), p.StageID
		}
	}
	// One that is still to come counts for whoever arrives now; for whoever is there, the rule of the calendar.
	have, err := pairs(ctx, tx, `SELECT p.id::text,'' FROM process_participations p WHERE EXISTS (SELECT 1 FROM interviews i WHERE i.participation_id=p.id AND i.status='scheduled'
 AND COALESCE(i.outcome,'') NOT IN ('no_show','to_reschedule') AND (p.id::text=ANY($1) AND i.starts_at>=now() OR p.id::text=ANY($2) AND `+columninterview.OfThisColumn+`))`, arrive, stay)
	if err != nil {
		return nil, err
	}
	for person := range have {
		delete(at, person)
	}
	return at, nil
}

func pairs(ctx context.Context, tx pgx.Tx, query string, args ...any) (map[string]string, error) {
	rows, err := tx.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("read who a process change touches: %w", err)
	}
	defer rows.Close()
	out := map[string]string{}
	for rows.Next() {
		var one, other string
		if err := rows.Scan(&one, &other); err != nil {
			return nil, fmt.Errorf("scan who a process change touches: %w", err)
		}
		out[one] = other
	}
	return out, rows.Err()
}

// writePiece writes one of the documents of a process with a new version.
func writePiece(ctx context.Context, tx pgx.Tx, id uuid.UUID, table, column string, value any) error {
	encoded, err := json.Marshal(value)
	if err != nil {
		return fmt.Errorf("encode %s: %w", table, err)
	}
	if _, err := tx.Exec(ctx, fmt.Sprintf(`INSERT INTO %[1]s (draft_id,version,%[2]s) VALUES ($1,1,$2) ON CONFLICT (draft_id) DO UPDATE SET version=%[1]s.version+1,%[2]s=EXCLUDED.%[2]s`, table, column), id, encoded); err != nil {
		return fmt.Errorf("write %s: %w", table, err)
	}
	return nil
}

// writeProcess writes only what is different, each piece with a new version, and then moves whoever has to.
func (s *Store) writeProcess(ctx context.Context, tx pgx.Tx, company, actor, id uuid.UUID, change processChange) error {
	before, next := change.current, change.next
	columns := !before.Pipeline.Equal(next.Pipeline)
	steps := !before.Substates.Equal(next.Catalog)
	settings := !reflect.DeepEqual(before.Settings, next.Settings)
	reminders := !slices.Equal(before.Checklist.ReminderStageIDs, next.Checklist.ReminderStageIDs)
	sends := !slices.Equal(before.AutoSend, next.AutoSend)
	counts := before.Cutoff != nil && *before.Cutoff != next.Cutoff
	if !(columns || steps || settings || reminders || sends || counts) {
		return nil
	}
	for _, piece := range []struct {
		changed       bool
		table, column string
		value         any
	}{
		{columns, "job_draft_pipeline_configs", "configuration", next.Pipeline},
		{reminders, "job_draft_checklists", "checklist", next.Checklist},
		{settings, "job_draft_process_settings", "settings", next.Settings},
	} {
		if !piece.changed {
			continue
		}
		if err := writePiece(ctx, tx, id, piece.table, piece.column, piece.value); err != nil {
			return err
		}
	}
	if sends {
		if err := s.writeAutoSend(ctx, tx, id, next.AutoSend); err != nil {
			return err
		}
	}
	if counts {
		if err := s.writeCutoff(ctx, tx, company, actor, id, next.Cutoff); err != nil {
			return err
		}
	}
	moved, err := s.moveOutOfColumns(ctx, tx, company, actor, id, change)
	if err != nil {
		return err
	}
	// After whoever leaves a column that goes away: their history says the name of the step they were in.
	if steps {
		if err := writePiece(ctx, tx, id, "job_draft_substate_catalogs", "catalog", next.Catalog); err != nil {
			return err
		}
	}
	if err := s.writePipelineImpact(ctx, tx, actor, change.marks); err != nil {
		return err
	}
	// Whoever is asked about somebody in a column that does not ask any more has nothing to answer.
	if _, err := tx.Exec(ctx, `UPDATE team_approvals SET status='closed' WHERE process_id=$1 AND status='waiting' AND stage_id::text=ANY($2)`, id, columnsWithoutApproval(before.Settings, next)); err != nil {
		return fmt.Errorf("close approvals: %w", err)
	}
	if columns {
		if err := s.auditColumns(ctx, tx, company, actor, id, change); err != nil {
			return err
		}
	}
	if err := s.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.Must(uuid.NewV7()), ActorType: audit.ActorTypeUser, ActorID: &actor, EventType: audit.EventVacancyProcessChanged, EntityType: audit.EntityJobDraft, EntityID: id,
		CompanyID: &company, VacancyID: &id, StructuredMetadata: map[string]any{"columns_added": len(next.Added), "columns_removed": len(next.Removed), "people_moved": moved}}); err != nil {
		return fmt.Errorf("audit vacancy process: %w", err)
	}
	return nil
}

func (s *Store) moveOutOfColumns(ctx context.Context, tx pgx.Tx, company, actor, id uuid.UUID, change processChange) (int, error) {
	to, moved := map[string]string{}, 0
	for _, move := range change.next.Moves {
		to[move.From] = move.To
	}
	for _, p := range change.people {
		place, moves := to[p.StageID]
		if !moves || p.PreviousStageID != "" {
			continue
		}
		if s.moveOut == nil {
			return moved, errors.New("draftstore: nobody moves people out of a column")
		}
		participation, err := uuid.Parse(p.ID)
		if err != nil {
			return moved, fmt.Errorf("parse participation: %w", err)
		}
		if err := s.moveOut(ctx, tx, company, actor, id, participation, place); err != nil {
			return moved, fmt.Errorf("move out of a column: %w", err)
		}
		moved++
	}
	return moved, nil
}

// writeCutoff follows the rules of the delivery (P10): one that is done does not change, and changing where it counts never
// finishes it without being asked there.
func (s *Store) writeCutoff(ctx context.Context, tx pgx.Tx, company, actor, id uuid.UUID, cutoff string) error {
	frozen, _, err := readFulfillment(ctx, tx, id)
	if err != nil {
		return err
	}
	if frozen != nil {
		return fulfillment.ErrFulfilled
	}
	previous, version, err := readDelivery(ctx, tx, id)
	if err != nil {
		return err
	}
	next := previous
	next.CutoffStageID = &cutoff
	preview, err := previewDelivery(ctx, tx, id, next)
	if err != nil {
		return err
	}
	if preview.WouldFulfill {
		return fulfillment.ErrConfirmationRequired
	}
	if _, err := tx.Exec(ctx, `UPDATE job_draft_delivery_configs SET version=version+1,cutoff_stage_id=$2 WHERE draft_id=$1`, id, cutoff); err != nil {
		return fmt.Errorf("write where the delivery counts: %w", err)
	}
	return s.auditDelivery(ctx, tx, company, actor, id, version+1, previous, next)
}

func (s *Store) auditDelivery(ctx context.Context, tx pgx.Tx, company, actor, id uuid.UUID, version int64, previous, next deliveryconfig.Configuration) error {
	before, err := json.Marshal(previous)
	if err != nil {
		return fmt.Errorf("encode previous delivery: %w", err)
	}
	after, err := json.Marshal(next)
	if err != nil {
		return fmt.Errorf("encode delivery: %w", err)
	}
	event := newDraftEvent(actor, company, audit.EventJobDraftDeliveryConfigured, id, version)
	event.Metadata["previous"], event.Metadata["new"] = string(before), string(after)
	if err := s.audit.Append(ctx, tx, event); err != nil {
		return fmt.Errorf("co-write delivery audit: %w", err)
	}
	return nil
}

// auditColumns leaves the same record as changing them from their old address.
func (s *Store) auditColumns(ctx context.Context, tx pgx.Tx, company, actor, id uuid.UUID, change processChange) error {
	_, version, err := readPipeline(ctx, tx, id)
	if err != nil {
		return err
	}
	event := newDraftEvent(actor, company, audit.EventJobDraftPipelineConfigured, id, version)
	for key, value := range map[string]any{"previous": change.current.Pipeline, "new": change.next.Pipeline, "applied_impact": change.marks} {
		encoded, err := json.Marshal(value)
		if err != nil {
			return fmt.Errorf("encode pipeline audit: %w", err)
		}
		event.Metadata[key] = string(encoded)
	}
	if err := s.audit.Append(ctx, tx, event); err != nil {
		return fmt.Errorf("co-write pipeline audit: %w", err)
	}
	return nil
}
