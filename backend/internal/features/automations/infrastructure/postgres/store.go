// Package postgres keeps what the rules of a vacancy have to do, and does it (automations-v1 §4).
package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/automations/application"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Happened writes that something happened to somebody, inside the transaction where it did, and only if a rule of the column
// where they are waits for it (A4). It acts 10 seconds after the last time (A5).
func Happened(ctx context.Context, tx pgx.Tx, participation uuid.UUID, trigger string) error {
	if _, err := tx.Exec(ctx, `INSERT INTO automation_runs (id,company_id,process_id,participation_id,stage_id,trigger,due_at)
 SELECT $1,v.company_id,p.process_id,p.id,p.stage_id,$3,clock_timestamp()+interval '10 seconds'
 FROM process_participations p JOIN vacancy_processes v ON v.id=p.process_id JOIN job_draft_process_settings s ON s.draft_id=p.process_id
 WHERE p.id=$2 AND s.settings #>> ARRAY['columns',p.stage_id::text,'advance','when']=$3 AND s.settings #>> ARRAY['columns',p.stage_id::text,'advance','off'] IS DISTINCT FROM 'true'
 ON CONFLICT (participation_id,stage_id,trigger) WHERE outcome IS DISTINCT FROM 'skipped' DO UPDATE SET due_at=EXCLUDED.due_at WHERE automation_runs.outcome IS NULL`, uuid.New(), participation, trigger); err != nil {
		return fmt.Errorf("record what happened: %w", err)
	}
	return nil
}

// Store is what a person answers to what a rule did or proposed.
type Store struct{ board app.Board }

func NewStore(board app.Board) *Store { return &Store{board: board} }

type run struct {
	participation     uuid.UUID
	stage             string
	outcome, answered *string
	history           *uuid.UUID
}

func (r run) is(outcome string) bool { return r.outcome != nil && *r.outcome == outcome }

func (s *Store) answer(ctx context.Context, company, actor, vacancy, id uuid.UUID, as string, fn func(ctx context.Context, v app.Vacancy, r run) error) error {
	return s.board.Mutate(ctx, company, actor, vacancy, func(ctx context.Context, v app.Vacancy) error {
		var r run
		err := v.Tx().QueryRow(ctx, `SELECT participation_id,stage_id,outcome,answered,history_id FROM automation_runs WHERE company_id=$1 AND process_id=$2 AND id=$3 FOR UPDATE`, company, vacancy, id).
			Scan(&r.participation, &r.stage, &r.outcome, &r.answered, &r.history)
		// One that did nothing is of nobody's interest.
		if errors.Is(err, pgx.ErrNoRows) || err == nil && !r.is(app.Moved) && !r.is(app.Proposed) {
			return app.ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("lock automation: %w", err)
		}
		if r.answered != nil && *r.answered == as {
			return nil
		}
		if err := fn(ctx, v, r); err != nil {
			return err
		}
		if _, err := v.Tx().Exec(ctx, `UPDATE automation_runs SET answered=$2,answered_by=$3,answered_at=clock_timestamp() WHERE id=$1`, id, as, actor); err != nil {
			return fmt.Errorf("answer automation: %w", err)
		}
		return nil
	})
}

// Accept moves somebody that was proposed. It is a move of whoever accepts, who may say why to skip what they lack.
func (s *Store) Accept(ctx context.Context, company, actor, vacancy, id uuid.UUID, skip string) error {
	return s.answer(ctx, company, actor, vacancy, id, app.Accepted, func(ctx context.Context, v app.Vacancy, r run) error {
		if !r.is(app.Proposed) || r.answered != nil {
			return app.ErrAlreadySolved
		}
		person, err := untouched(ctx, v, r)
		if err != nil {
			return err
		}
		target, reason := app.Next(v.Stages(), r.stage, person)
		if reason != "" {
			return app.ErrAlreadySolved
		}
		if err := v.Pass(ctx, person, target, skip); err != nil {
			return fmt.Errorf("move proposed candidate: %w", err)
		}
		return nil
	})
}

// Dismiss leaves somebody where they are, and does not ask again (A3).
func (s *Store) Dismiss(ctx context.Context, company, actor, vacancy, id uuid.UUID) error {
	return s.answer(ctx, company, actor, vacancy, id, app.Dismissed, func(_ context.Context, _ app.Vacancy, r run) error {
		if !r.is(app.Proposed) || r.answered != nil {
			return app.ErrAlreadySolved
		}
		return nil
	})
}

// Undo takes somebody back to where a rule moved them from, while nothing else has happened since. An email, a test already
// sent and a delivery already counted stay.
func (s *Store) Undo(ctx context.Context, company, actor, vacancy, id uuid.UUID) error {
	return s.answer(ctx, company, actor, vacancy, id, app.Undone, func(ctx context.Context, v app.Vacancy, r run) error {
		if !r.is(app.Moved) {
			return app.ErrCannotUndo
		}
		person, err := untouched(ctx, v, r)
		if err != nil {
			return err
		}
		listed := false
		for _, stage := range v.Stages() {
			listed = listed || stage.ID == r.stage
		}
		if person == nil || person.Discarded || !listed {
			return app.ErrCannotUndo
		}
		if err := v.Move(ctx, person, r.stage); err != nil {
			return fmt.Errorf("undo automation: %w", err)
		}
		return nil
	})
}

// untouched is the person when nothing has happened to them since the rule acted, or nil.
func untouched(ctx context.Context, v app.Vacancy, r run) (*app.Person, error) {
	person, err := v.Lock(ctx, r.participation)
	if err != nil {
		return nil, err
	}
	last, err := lastHistory(ctx, v.Tx(), r.participation)
	if err != nil {
		return nil, err
	}
	if r.history == nil || *r.history != last {
		return nil, nil
	}
	return person, nil
}

func lastHistory(ctx context.Context, tx pgx.Tx, participation uuid.UUID) (uuid.UUID, error) {
	var id uuid.UUID
	if err := tx.QueryRow(ctx, `SELECT id FROM participation_stage_history WHERE participation_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1`, participation).Scan(&id); err != nil {
		return uuid.Nil, fmt.Errorf("read last history: %w", err)
	}
	return id, nil
}

type rule struct {
	When string `json:"when"`
	Mode string `json:"mode"`
	Off  bool   `json:"off"`
}

// ruleOf is the rule of a column as it is now, or nil.
func ruleOf(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID, stage string) (*rule, error) {
	var raw []byte
	err := tx.QueryRow(ctx, `SELECT settings #> ARRAY['columns',$2::text,'advance'] FROM job_draft_process_settings WHERE draft_id=$1`, vacancy, stage).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) || err == nil && raw == nil {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read rule: %w", err)
	}
	var out *rule
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("decode rule: %w", err)
	}
	return out, nil
}
