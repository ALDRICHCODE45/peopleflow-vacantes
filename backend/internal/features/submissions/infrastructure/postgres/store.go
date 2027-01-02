// Package postgres stores what a company sends to its clients.
package postgres

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/stageneeds"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type Store struct {
	board   app.Board
	audit   auditport.AuditEventRepository
	enabled bool
}

var (
	_ app.Sender = (*Store)(nil)
	_ app.Desk   = (*Store)(nil)
)

// NewStore builds the sender. enabled is the privacy switch: while it is off nothing is read or written.
func NewStore(board app.Board, audit auditport.AuditEventRepository, enabled bool) *Store {
	return &Store{board: board, audit: audit, enabled: enabled}
}

// Send moves every candidate and records what the client will see, or does nothing at all (client-approval-v1 §3). The
// board holds the vacancy's process lock from the start, so two sends of one vacancy run one after the other.
func (s *Store) Send(ctx context.Context, company, actor, vacancy uuid.UUID, batch app.Batch) (app.Result, error) {
	if !s.enabled {
		return app.Result{}, app.ErrDisabled
	}
	hash, err := batch.Hash()
	if err != nil {
		return app.Result{}, err
	}
	var result app.Result
	err = s.board.Mutate(ctx, company, actor, vacancy, func(ctx context.Context, v app.Vacancy) error {
		replay, err := replayed(ctx, v.Tx(), company, vacancy, batch.ID, hash)
		if err != nil || replay != nil {
			if replay != nil {
				result = *replay
			}
			return err
		}
		if err := checkRecipients(ctx, v.Tx(), company, vacancy, batch); err != nil {
			return err
		}
		checklist, err := readChecklist(ctx, v.Tx(), vacancy)
		if err != nil {
			return err
		}
		plans, err := plan(ctx, v, company, batch, checklist)
		if err != nil {
			return err
		}
		result, err = s.write(ctx, v, company, actor, vacancy, batch, hash, plans)
		return err
	})
	return result, err
}

// Preview reads through the same path as Send, so what the recruiter sees before sending is what would be stored.
func (s *Store) Preview(ctx context.Context, company, actor, vacancy uuid.UUID, participations []uuid.UUID) ([]app.Preview, error) {
	out := []app.Preview{}
	// In one order, as Send does: two of them can never wait for each other.
	ids := slices.Clone(participations)
	slices.SortFunc(ids, func(a, b uuid.UUID) int { return bytes.Compare(a[:], b[:]) })
	err := s.board.Mutate(ctx, company, actor, vacancy, func(ctx context.Context, v app.Vacancy) error {
		for _, id := range slices.Compact(ids) {
			candidate, err := v.Lock(ctx, id)
			if errors.Is(err, app.ErrNotFound) {
				continue
			}
			if err != nil {
				return err
			}
			if !candidate.Discarded {
				out = append(out, app.Preview{ParticipationID: id, Disclosed: disclose(candidate.Person, app.BatchCandidate{}, app.Share{Contact: true}), HasCV: candidate.Person.CV != nil})
			}
		}
		return nil
	})
	return out, err
}

// replayed returns the stored result when this exact batch was already sent.
func replayed(ctx context.Context, tx pgx.Tx, company, vacancy, id uuid.UUID, hash []byte) (*app.Result, error) {
	var stored []byte
	err := tx.QueryRow(ctx, `SELECT content_hash FROM client_batches WHERE id=$1 AND company_id=$2 AND vacancy_id=$3`, id, company, vacancy).Scan(&stored)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read batch: %w", err)
	}
	if !bytes.Equal(stored, hash) {
		return nil, app.ErrBatchExists
	}
	rows, err := tx.Query(ctx, `SELECT id,participation_id,status,sent_from_stage,awaiting_stage_id FROM client_submissions WHERE batch_id=$1 ORDER BY participation_id`, id)
	if err != nil {
		return nil, fmt.Errorf("read batch submissions: %w", err)
	}
	sent, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (app.Sent, error) {
		var out app.Sent
		return out, row.Scan(&out.ID, &out.ParticipationID, &out.Status, &out.SentFromStageID, &out.AwaitingStageID)
	})
	if err != nil {
		return nil, fmt.Errorf("read batch submissions: %w", err)
	}
	return &app.Result{BatchID: id, Submissions: sent}, nil
}

// checkRecipients accepts only the vacancy's own requester and its active contacts, and keeps them from being disabled
// until the batch commits.
func checkRecipients(ctx context.Context, tx pgx.Tx, company, vacancy uuid.UUID, batch app.Batch) error {
	var client uuid.UUID
	err := tx.QueryRow(ctx, `SELECT c.requester_id FROM job_drafts d JOIN clients c ON c.requester_id=d.requester_id AND c.company_id=d.company_id
 WHERE d.id=$1 AND d.company_id=$2 AND c.requester_id=$3`, vacancy, company, batch.ClientID).Scan(&client)
	if errors.Is(err, pgx.ErrNoRows) {
		return app.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("read client: %w", err)
	}
	rows, err := tx.Query(ctx, `SELECT can_decide FROM client_contacts WHERE company_id=$1 AND client_id=$2 AND id=ANY($3) AND disabled_at IS NULL ORDER BY id FOR SHARE`, company, client, batch.ContactIDs)
	if err != nil {
		return fmt.Errorf("lock contacts: %w", err)
	}
	decide, err := pgx.CollectRows(rows, pgx.RowTo[bool])
	if err != nil {
		return fmt.Errorf("lock contacts: %w", err)
	}
	if len(decide) != len(batch.ContactIDs) {
		return &app.Invalid{Fields: []app.Field{{Field: "contact_ids", Code: "invalid"}}}
	}
	if !slices.Contains(decide, true) {
		return &app.Invalid{Fields: []app.Field{{Field: "contact_ids", Code: "no_decider"}}}
	}
	return nil
}

type criterion struct {
	ID         uuid.UUID `json:"id"`
	Label      string    `json:"label"`
	Importance string    `json:"importance"`
}

func readChecklist(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID) ([]criterion, error) {
	var raw []byte
	err := tx.QueryRow(ctx, `SELECT checklist->'criteria' FROM job_draft_checklists WHERE draft_id=$1`, vacancy).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read checklist: %w", err)
	}
	var out []criterion
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("decode checklist: %w", err)
	}
	return out, nil
}

type planned struct {
	candidate *app.Candidate
	input     app.BatchCandidate
	target    string
	checklist []app.SnapshotItem
}

// plan locks every candidate in id order and collects all the reasons before anything is written.
func plan(ctx context.Context, v app.Vacancy, company uuid.UUID, batch app.Batch, checklist []criterion) ([]planned, error) {
	ids := make([]uuid.UUID, len(batch.Candidates))
	for i, candidate := range batch.Candidates {
		ids[i] = candidate.ParticipationID
	}
	var rejected []app.Rejection
	plans := make([]planned, 0, len(ids))
	for _, input := range batch.Candidates {
		reject := func(reason string) {
			rejected = append(rejected, app.Rejection{ParticipationID: input.ParticipationID, Reason: reason})
		}
		candidate, err := v.Lock(ctx, input.ParticipationID)
		if errors.Is(err, app.ErrNotFound) {
			reject(app.ReasonNotFound)
			continue
		}
		if err != nil {
			return nil, err
		}
		if candidate.Discarded {
			reject(app.ReasonDiscarded)
			continue
		}
		target, reason := app.Target(v.Stages(), candidate.StageID, batch.TargetStage)
		if reason != "" {
			reject(reason)
			continue
		}
		snapshot, known, err := snapshotChecklist(ctx, v.Tx(), input, checklist)
		if err != nil {
			return nil, err
		}
		if !known {
			reject(app.ReasonChecklistItem)
			continue
		}
		plans = append(plans, planned{candidate: candidate, input: input, target: target, checklist: snapshot})
	}
	rows, err := v.Tx().Query(ctx, `SELECT participation_id FROM client_submissions WHERE client_id=$1 AND purpose=$2 AND status=$3 AND participation_id=ANY($4) ORDER BY participation_id`, batch.ClientID, app.Purpose(), app.StatusSent, ids)
	if err != nil {
		return nil, fmt.Errorf("read open submissions: %w", err)
	}
	open, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("read open submissions: %w", err)
	}
	for _, id := range open {
		if !slices.ContainsFunc(rejected, func(r app.Rejection) bool { return r.ParticipationID == id }) {
			rejected = append(rejected, app.Rejection{ParticipationID: id, Reason: app.ReasonAlreadySent})
		}
	}
	// Nobody reviews themselves: neither with the address the company sees now nor, for who applied, with that of their account.
	ownRows, err := v.Tx().Query(ctx, `SELECT p.id FROM process_participations p
 LEFT JOIN company_candidates cc ON cc.id=p.company_candidate_id AND cc.company_id=$1
 LEFT JOIN users u ON u.id=p.candidate_id
 LEFT JOIN company_candidate_corrections o ON o.user_id=p.candidate_id AND o.company_id=$1
 WHERE p.id=ANY($3) AND EXISTS (SELECT 1 FROM client_contacts c WHERE c.company_id=$1 AND c.id=ANY($2) AND c.disabled_at IS NULL
  AND c.email_normalized IN (lower(trim(cc.email)),lower(trim(u.email)),lower(trim(o.corrections->>'email'))))
 ORDER BY p.id`, company, batch.ContactIDs, ids)
	if err != nil {
		return nil, fmt.Errorf("check own contacts: %w", err)
	}
	ownMatches, err := pgx.CollectRows(ownRows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("check own contacts: %w", err)
	}
	for _, id := range ownMatches {
		if !slices.ContainsFunc(rejected, func(r app.Rejection) bool { return r.ParticipationID == id }) {
			rejected = append(rejected, app.Rejection{ParticipationID: id, Reason: app.ReasonOwnContact})
		}
	}
	if len(rejected) > 0 {
		return nil, &app.Rejected{Items: rejected}
	}
	return plans, nil
}

// snapshotChecklist keeps the vacancy's order and words. A recruiter's mark wins over the result the screen computed, and
// its note travels only when the recruiter chose to share it. known is false when a criterion is no longer there.
func snapshotChecklist(ctx context.Context, tx pgx.Tx, input app.BatchCandidate, checklist []criterion) (items []app.SnapshotItem, known bool, err error) {
	if len(input.Checklist) == 0 {
		return nil, true, nil
	}
	type mark struct {
		verdict string
		note    *string
	}
	marks := map[uuid.UUID]mark{}
	rows, err := tx.Query(ctx, `SELECT criterion_id,verdict,note FROM participation_checklist_marks WHERE participation_id=$1`, input.ParticipationID)
	if err != nil {
		return nil, false, fmt.Errorf("read checklist marks: %w", err)
	}
	var id uuid.UUID
	var m mark
	if _, err := pgx.ForEachRow(rows, []any{&id, &m.verdict, &m.note}, func() error { marks[id] = m; m.note = nil; return nil }); err != nil {
		return nil, false, fmt.Errorf("read checklist marks: %w", err)
	}
	for _, c := range checklist {
		i := slices.IndexFunc(input.Checklist, func(item app.ChecklistItem) bool { return item.ID == c.ID })
		if i < 0 {
			continue
		}
		out := app.SnapshotItem{ID: c.ID, Label: c.Label, Importance: c.Importance, Result: input.Checklist[i].Result}
		if m, marked := marks[c.ID]; marked {
			out.Result = m.verdict
			if input.Checklist[i].ShareNote {
				out.Note = m.note
			}
		}
		items = append(items, out)
	}
	return items, len(items) == len(input.Checklist), nil
}

func disclose(person app.Person, input app.BatchCandidate, share app.Share) app.Disclosed {
	out := app.Disclosed{FullName: person.FullName, Title: person.Title, Company: person.Company, Location: person.Location, Years: person.Years, CanStart: input.CanStart, Salary: input.Salary}
	if share.Contact {
		out.Phone, out.Email = person.Phone, person.Email
	}
	return out
}

func (s *Store) write(ctx context.Context, v app.Vacancy, company, actor, vacancy uuid.UUID, batch app.Batch, hash []byte, plans []planned) (app.Result, error) {
	tx, now := v.Tx(), time.Now().UTC()
	if _, err := tx.Exec(ctx, `INSERT INTO client_batches(id,company_id,vacancy_id,client_id,message,due_at,auto_advance,sent_by,sent_at,created_at,content_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10)`,
		batch.ID, company, vacancy, batch.ClientID, batch.Message, batch.DueAt, batch.AutoAdvance, actor, now, hash); err != nil {
		// The id belongs to another vacancy or company: answered like any reused id, without saying whose it is.
		if violates(err, "client_batches_pkey") {
			return app.Result{}, app.ErrBatchExists
		}
		return app.Result{}, fmt.Errorf("insert batch: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO client_batch_recipients(batch_id,contact_id) SELECT $1,unnest($2::uuid[])`, batch.ID, batch.ContactIDs); err != nil {
		return app.Result{}, fmt.Errorf("insert recipients: %w", err)
	}
	// Whoever receives candidates sees their vacancy from then on, also when they had been taken out of it (client-portal-v1 P1).
	if _, err := tx.Exec(ctx, `INSERT INTO vacancy_client_contacts(vacancy_id,contact_id,company_id,added_at) SELECT $1,unnest($2::uuid[]),$3,$4
 ON CONFLICT (vacancy_id,contact_id) DO UPDATE SET added_by=NULL,added_at=EXCLUDED.added_at,removed_at=NULL WHERE vacancy_client_contacts.removed_at IS NOT NULL`, vacancy, batch.ContactIDs, company, now); err != nil {
		return app.Result{}, fmt.Errorf("share vacancy with recipients: %w", err)
	}
	if err := db.New(tx).EnqueueClientInvitations(ctx, batch.ID); err != nil {
		return app.Result{}, fmt.Errorf("queue invitations: %w", err)
	}
	result := app.Result{BatchID: batch.ID, Submissions: make([]app.Sent, 0, len(plans))}
	ids := make([]string, 0, len(plans))
	var held []app.Rejection
	for _, p := range plans {
		values, err := json.Marshal(disclose(p.candidate.Person, p.input, batch.Share))
		if err != nil {
			return app.Result{}, err
		}
		var checklist []byte
		if p.checklist != nil {
			if checklist, err = json.Marshal(p.checklist); err != nil {
				return app.Result{}, err
			}
		}
		var cvSource *string
		var cvID *uuid.UUID
		if cv := p.candidate.Person.CV; batch.Share.CV && cv != nil {
			cvSource, cvID = &cv.Source, &cv.ID
		}
		from, err := uuid.Parse(p.candidate.StageID)
		if err != nil {
			return app.Result{}, err
		}
		if p.target != p.candidate.StageID {
			var pending *stageneeds.Pending
			if err := v.Move(ctx, p.candidate, p.target); errors.As(err, &pending) {
				held = append(held, app.Rejection{ParticipationID: p.candidate.ID, Reason: app.ReasonNeedsPending})
				continue
			} else if err != nil {
				return app.Result{}, fmt.Errorf("move candidate: %w", err)
			}
		}
		awaiting, err := uuid.Parse(p.target)
		if err != nil {
			return app.Result{}, err
		}
		sent := app.Sent{ID: uuid.Must(uuid.NewV7()), ParticipationID: p.candidate.ID, Status: app.StatusSent, SentFromStageID: from, AwaitingStageID: awaiting}
		if _, err := tx.Exec(ctx, `INSERT INTO client_submissions(id,company_id,vacancy_id,client_id,participation_id,batch_id,purpose,status,disclosed,checklist_snapshot,cv_source,cv_version_ref,recruiter_note,consent_basis,sent_from_stage,awaiting_stage_id,created_at,updated_at,position)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$17,$18)`,
			sent.ID, company, vacancy, batch.ClientID, sent.ParticipationID, batch.ID, app.Purpose(), sent.Status, values, checklist, cvSource, cvID, p.input.Note, batch.ConsentBasis, from, awaiting, now, p.input.Position); err != nil {
			return app.Result{}, fmt.Errorf("insert submission: %w", err)
		}
		result.Submissions = append(result.Submissions, sent)
		ids = append(ids, sent.ParticipationID.String())
	}
	// Everybody is looked at before saying no, so that whoever sends hears it once. Nothing of this is kept.
	if len(held) > 0 {
		return app.Result{}, &app.Rejected{Items: held}
	}
	metadata := map[string]any{"batch_id": batch.ID.String(), "vacancy_id": vacancy.String(), "client_id": batch.ClientID.String(), "participation_ids": ids, "consent_basis": batch.ConsentBasis}
	if batch.TargetStage != nil {
		metadata["target_stage_id"] = *batch.TargetStage
	}
	if err := s.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.New(), ActorType: audit.ActorTypeUser, ActorID: &actor, EventType: audit.EventSubmissionSent, EntityType: audit.EntityClientSubmission, EntityID: batch.ID, CompanyID: &company, VacancyID: &vacancy, StructuredMetadata: metadata}); err != nil {
		return app.Result{}, fmt.Errorf("audit batch: %w", err)
	}
	return result, nil
}

func violates(err error, constraint string) bool {
	var pg *pgconn.PgError
	return errors.As(err, &pg) && pg.Code == "23505" && pg.ConstraintName == constraint
}
