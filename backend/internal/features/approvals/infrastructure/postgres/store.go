// Package postgres keeps the approvals of the team and does what they say (column-questions-v1 §2.3).
package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/approvals/application"
	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/businessdays"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Store struct {
	pool     *pgxpool.Pool
	board    app.Board
	audit    auditport.AuditEventRepository
	calendar businessdays.Calendar
}

func NewStore(pool *pgxpool.Pool, board app.Board, events auditport.AuditEventRepository, calendar businessdays.Calendar) *Store {
	return &Store{pool: pool, board: board, audit: events, calendar: calendar}
}

// Entered asks for the approval of whoever comes into a column that wants it (E4), in the transaction where they do.
func Entered(ctx context.Context, tx pgx.Tx, calendar businessdays.Calendar, process, participation, stage uuid.UUID) error {
	column, err := columnOf(ctx, tx, process, stage.String())
	if err != nil || !column.Asks() {
		return err
	}
	_, _, err = ask(ctx, tx, calendar, column, participation, stage, nil, nil)
	return err
}

// columnOf is what the vacancy says of a column now. One that says nothing asks for nothing.
func columnOf(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID, stage string) (app.Column, error) {
	var out app.Column
	var raw []byte
	err := tx.QueryRow(ctx, `SELECT settings #> ARRAY['columns',$2::text] FROM job_draft_process_settings WHERE draft_id=$1`, vacancy, stage).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) || err == nil && raw == nil {
		return out, nil
	}
	if err != nil {
		return out, fmt.Errorf("read approval column: %w", err)
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return out, fmt.Errorf("decode approval column: %w", err)
	}
	return out, nil
}

// ask writes the one that waits, or only its note when there is one already.
func ask(ctx context.Context, tx pgx.Tx, calendar businessdays.Calendar, column app.Column, participation, stage uuid.UUID, by *uuid.UUID, note *string) (id uuid.UUID, isNew bool, err error) {
	err = tx.QueryRow(ctx, `INSERT INTO team_approvals (id,company_id,process_id,participation_id,stage_id,asked_by,note,due_at)
 SELECT $1,v.company_id,v.id,p.id,$3,$4,$5,$6 FROM process_participations p JOIN vacancy_processes v ON v.id=p.process_id WHERE p.id=$2
 ON CONFLICT (participation_id) WHERE status='waiting' DO UPDATE SET note=COALESCE(EXCLUDED.note,team_approvals.note),asked_by=COALESCE(EXCLUDED.asked_by,team_approvals.asked_by)
 RETURNING id,id=$1`, uuid.New(), participation, stage, by, note, calendar.After(time.Now(), column.Approval.Days)).Scan(&id, &isNew)
	if err != nil {
		return id, false, fmt.Errorf("ask for approval: %w", err)
	}
	return id, isNew, nil
}

// Ask asks by hand for whoever was already in the column, or writes the note of the one that waits (E4, E5).
func (s *Store) Ask(ctx context.Context, company, actor, vacancy, participation uuid.UUID, note *string) (id uuid.UUID, isNew bool, err error) {
	err = s.board.Mutate(ctx, company, actor, vacancy, func(ctx context.Context, v app.Vacancy) error {
		person, err := v.Lock(ctx, participation)
		if err != nil {
			return err
		}
		column, err := columnOf(ctx, v.Tx(), vacancy, person.StageID)
		if err != nil {
			return err
		}
		if person.Discarded || !column.Asks() {
			return app.ErrNotAsked
		}
		// One that was just answered is about to move them.
		var by, decision string
		err = v.Tx().QueryRow(ctx, `SELECT a.status,COALESCE(u.full_name,'') FROM team_approvals a LEFT JOIN users u ON u.id=a.answered_by
 WHERE a.participation_id=$1 AND a.stage_id=$2 AND a.status IN ('approved','rejected') AND a.outcome IS NULL`, participation, person.StageID).Scan(&decision, &by)
		if err == nil {
			return &app.Answered{By: by, Decision: decision}
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("read recent approval: %w", err)
		}
		if id, isNew, err = ask(ctx, v.Tx(), s.calendar, column, participation, uuid.MustParse(person.StageID), &actor, note); err != nil {
			return err
		}
		if !isNew {
			return nil
		}
		return s.record(ctx, v.Tx(), audit.EventTeamApprovalAsked, actor, approval{id: id, company: company, vacancy: vacancy, participation: participation, stage: person.StageID}, "")
	})
	return id, isNew, err
}

type approval struct {
	id, company, vacancy, participation uuid.UUID
	stage, status                       string
	answeredBy, history                 *uuid.UUID
	outcome                             *string
}

// open runs fn with the vacancy and the approval locked, in the order of always. Whoever answers may not be of the team, so
// that it is the store who authorizes them.
func (s *Store) open(ctx context.Context, company, id uuid.UUID, fn func(ctx context.Context, v app.Vacancy, a approval, finished bool) error) error {
	a := approval{id: id, company: company}
	err := s.pool.QueryRow(ctx, `SELECT process_id FROM team_approvals WHERE id=$1 AND company_id=$2`, id, company).Scan(&a.vacancy)
	if errors.Is(err, pgx.ErrNoRows) {
		return app.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("find approval: %w", err)
	}
	return s.board.AsSystem(ctx, company, a.vacancy, func(ctx context.Context, v app.Vacancy, finished bool) error {
		err := v.Tx().QueryRow(ctx, `SELECT participation_id,stage_id::text,status,answered_by,outcome,history_id FROM team_approvals WHERE id=$1 FOR UPDATE`, id).
			Scan(&a.participation, &a.stage, &a.status, &a.answeredBy, &a.outcome, &a.history)
		if errors.Is(err, pgx.ErrNoRows) {
			return app.ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("lock approval: %w", err)
		}
		return fn(ctx, v, a, finished)
	})
}

// authorize lets the one chosen in the vacancy answer while they are an owner or a recruiter, and always an owner (E3, E7).
func authorize(ctx context.Context, tx pgx.Tx, company, actor, vacancy uuid.UUID) error {
	var may bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM company_members m JOIN users u ON u.id=m.user_id AND u.deleted_at IS NULL WHERE m.company_id=$1 AND m.user_id=$2
 AND (m.role='owner' OR m.role='recruiter' AND EXISTS (SELECT 1 FROM vacancy_approvers a WHERE a.draft_id=$3 AND a.user_id=$2)))`, company, actor, vacancy).Scan(&may); err != nil {
		return fmt.Errorf("authorize approval: %w", err)
	}
	if !may {
		return app.ErrNotFound
	}
	return nil
}

// Answer keeps what they say. It takes effect ten seconds later (E6).
func (s *Store) Answer(ctx context.Context, company, actor, id uuid.UUID, answer app.Answer) error {
	return s.open(ctx, company, id, func(ctx context.Context, v app.Vacancy, a approval, finished bool) error {
		if err := authorize(ctx, v.Tx(), company, actor, a.vacancy); err != nil {
			return err
		}
		switch {
		case a.status == app.Approved || a.status == app.Rejected:
			if a.answeredBy != nil && *a.answeredBy == actor && a.status == answer.Decision {
				return nil
			}
			first := &app.Answered{Decision: a.status}
			if err := v.Tx().QueryRow(ctx, `SELECT full_name FROM users WHERE id=$1`, a.answeredBy).Scan(&first.By); err != nil {
				return fmt.Errorf("read who answered: %w", err)
			}
			return first
		case a.status != app.Waiting || finished:
			return app.ErrClosed
		}
		if _, err := v.Tx().Exec(ctx, `UPDATE team_approvals SET status=$2,reason_code=$3,comment=$4,answered_by=$5,answered_at=clock_timestamp(),acts_at=clock_timestamp()+interval '10 seconds' WHERE id=$1`,
			id, answer.Decision, answer.Reason, answer.Comment, actor); err != nil {
			return fmt.Errorf("answer approval: %w", err)
		}
		return s.record(ctx, v.Tx(), audit.EventTeamApprovalAnswered, actor, a, answer.Decision)
	})
}

// Undo takes back an answer while nothing else happened: they are where they were, and it is asked again with its note. Who
// answered stays written (E10). It says what waits now: nil when the column no longer asks.
func (s *Store) Undo(ctx context.Context, company, actor, id uuid.UUID) (*uuid.UUID, error) {
	var again *uuid.UUID
	err := s.open(ctx, company, id, func(ctx context.Context, v app.Vacancy, a approval, finished bool) error {
		if err := authorize(ctx, v.Tx(), company, actor, a.vacancy); err != nil {
			return err
		}
		if a.outcome != nil && *a.outcome == app.Undone {
			// Pressed twice: what was asked the first time.
			var waiting uuid.UUID
			err := v.Tx().QueryRow(ctx, `SELECT id FROM team_approvals WHERE participation_id=$1 AND status='waiting'`, a.participation).Scan(&waiting)
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			if err != nil {
				return fmt.Errorf("read approval asked again: %w", err)
			}
			again = &waiting
			return nil
		}
		if a.status != app.Approved && a.status != app.Rejected || finished {
			return app.ErrCannotUndo
		}
		person, err := v.Lock(ctx, a.participation)
		if err != nil {
			return err
		}
		last, err := lastHistory(ctx, v.Tx(), a.participation)
		if err != nil {
			return err
		}
		if !undoable(a, person, v.Stages(), last) {
			return app.ErrCannotUndo
		}
		if _, err := v.Tx().Exec(ctx, `UPDATE team_approvals SET outcome='undone' WHERE id=$1`, id); err != nil {
			return fmt.Errorf("undo approval: %w", err)
		}
		if person.StageID != a.stage {
			if err := v.PutBack(ctx, person, a.stage); err != nil {
				return fmt.Errorf("take back candidate: %w", err)
			}
		}
		column, err := columnOf(ctx, v.Tx(), a.vacancy, a.stage)
		if err != nil {
			return err
		}
		if column.Asks() {
			var by *uuid.UUID
			var note *string
			if err := v.Tx().QueryRow(ctx, `SELECT asked_by,note FROM team_approvals WHERE id=$1`, id).Scan(&by, &note); err != nil {
				return fmt.Errorf("read note of approval: %w", err)
			}
			asked, _, err := ask(ctx, v.Tx(), s.calendar, column, a.participation, uuid.MustParse(a.stage), by, note)
			if err != nil {
				return err
			}
			again = &asked
		}
		return s.record(ctx, v.Tx(), audit.EventTeamApprovalUndone, actor, a, "")
	})
	if err != nil {
		return nil, err
	}
	return again, nil
}

// undoable is whether nothing happened after the answer. Before it acts, they only have to be there still.
func undoable(a approval, person *app.Person, stages []app.Stage, last uuid.UUID) bool {
	if person.Discarded || !slices.ContainsFunc(stages, func(stage app.Stage) bool { return stage.ID == a.stage }) {
		return false
	}
	if a.outcome == nil {
		return person.StageID == a.stage
	}
	return *a.outcome != app.Undone && a.history != nil && *a.history == last
}

func lastHistory(ctx context.Context, tx pgx.Tx, participation uuid.UUID) (uuid.UUID, error) {
	var id uuid.UUID
	if err := tx.QueryRow(ctx, `SELECT id FROM participation_stage_history WHERE participation_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1`, participation).Scan(&id); err != nil {
		return uuid.Nil, fmt.Errorf("read last history: %w", err)
	}
	return id, nil
}

// SendMessage writes a question or a reply, under the row lock that answering uses: a message and an answer cannot both win. The
// same one twice is written once, even when it was answered in between.
func (s *Store) SendMessage(ctx context.Context, company, actor, id, message uuid.UUID, side, body string) error {
	return s.open(ctx, company, id, func(ctx context.Context, v app.Vacancy, a approval, finished bool) error {
		may := authorize
		if side == app.SideRecruiter {
			may = authorizeFollower
		}
		if err := may(ctx, v.Tx(), company, actor, a.vacancy); err != nil {
			return err
		}
		var same bool
		switch err := v.Tx().QueryRow(ctx, `SELECT approval_id=$2 AND author_id=$3 AND side=$4 AND body=$5 FROM team_approval_messages WHERE id=$1`, message, id, actor, side, body).Scan(&same); {
		case err == nil && same:
			return nil
		case err == nil:
			return app.ErrMessageConflict
		case !errors.Is(err, pgx.ErrNoRows):
			return fmt.Errorf("find message: %w", err)
		}
		switch {
		case a.status == app.Approved || a.status == app.Rejected:
			first := &app.Answered{Decision: a.status}
			if err := v.Tx().QueryRow(ctx, `SELECT full_name FROM users WHERE id=$1`, a.answeredBy).Scan(&first.By); err != nil {
				return fmt.Errorf("read who answered: %w", err)
			}
			return first
		case a.status != app.Waiting || finished:
			return app.ErrClosed
		}
		// Only a reply gives them the days again (E13): writing without being asked does not move the date.
		if side == app.SideRecruiter {
			column, err := columnOf(ctx, v.Tx(), a.vacancy, a.stage)
			if err != nil {
				return err
			}
			if column.Asks() {
				if _, err := v.Tx().Exec(ctx, `UPDATE team_approvals SET due_at=$2 WHERE id=$1 AND 'approver'=(SELECT m.side FROM team_approval_messages m WHERE m.approval_id=$1 ORDER BY m.created_at DESC,m.id DESC LIMIT 1)`,
					id, s.calendar.After(time.Now(), column.Approval.Days)); err != nil {
					return fmt.Errorf("give the days again: %w", err)
				}
			}
		}
		if _, err := v.Tx().Exec(ctx, `INSERT INTO team_approval_messages (id,approval_id,author_id,side,body) VALUES ($1,$2,$3,$4,$5)`, message, id, actor, side, body); err != nil {
			return fmt.Errorf("write message: %w", err)
		}
		metadata := map[string]any{"approval_id": id.String(), "message_id": message.String(), "vacancy_id": a.vacancy.String(), "side": side}
		if err := s.audit.Append(ctx, v.Tx(), audit.AuditEvent{ID: uuid.Must(uuid.NewV7()), ActorType: audit.ActorTypeUser, ActorID: &actor, EventType: audit.EventTeamApprovalQuestionSent, EntityType: "process_participation", EntityID: a.participation,
			CompanyID: &a.company, VacancyID: &a.vacancy, StructuredMetadata: metadata}); err != nil {
			return fmt.Errorf("audit message: %w", err)
		}
		return nil
	})
}

// Latest is what was last asked about somebody in a vacancy: whoever follows it knows the person, not the request.
func (s *Store) Latest(ctx context.Context, company, vacancy, participation uuid.UUID) (uuid.UUID, error) {
	var id uuid.UUID
	err := s.pool.QueryRow(ctx, `SELECT id FROM team_approvals WHERE company_id=$1 AND process_id=$2 AND participation_id=$3 ORDER BY asked_at DESC,id DESC LIMIT 1`, company, vacancy, participation).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, app.ErrNotFound
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("find approval of a person: %w", err)
	}
	return id, nil
}

// authorizeFollower lets whoever follows the vacancy (team or owner) write a reply.
func authorizeFollower(ctx context.Context, tx pgx.Tx, company, actor, vacancy uuid.UUID) error {
	var may bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM company_members m JOIN users u ON u.id=m.user_id AND u.deleted_at IS NULL WHERE m.company_id=$1 AND m.user_id=$2
 AND (m.role='owner' OR m.role='recruiter' AND EXISTS (SELECT 1 FROM vacancy_assignments va WHERE va.draft_id=$3 AND va.user_id=$2 AND va.ended_at IS NULL)))`, company, actor, vacancy).Scan(&may); err != nil {
		return fmt.Errorf("authorize follower: %w", err)
	}
	if !may {
		return app.ErrNotFound
	}
	return nil
}

// record audits what a person did, by ids and closed values: never what they wrote.
func (s *Store) record(ctx context.Context, tx pgx.Tx, event string, actor uuid.UUID, a approval, decision string) error {
	metadata := map[string]any{"approval_id": a.id.String(), "stage_id": a.stage}
	if decision != "" {
		metadata["decision"] = decision
	}
	if err := s.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.Must(uuid.NewV7()), ActorType: audit.ActorTypeUser, ActorID: &actor, EventType: event, EntityType: "process_participation", EntityID: a.participation,
		CompanyID: &a.company, VacancyID: &a.vacancy, StructuredMetadata: metadata}); err != nil {
		return fmt.Errorf("audit approval: %w", err)
	}
	return nil
}
