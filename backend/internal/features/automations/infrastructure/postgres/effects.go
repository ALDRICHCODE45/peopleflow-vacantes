package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"runtime/debug"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/automations/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/columninterview"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	interval = 5 * time.Second
	perTick  = 100
	// One that fails waits this long, so that it neither blocks the others nor fills the log.
	retry = time.Minute
)

// Effects does what the rules have to do (automations-v1 §4). Every instance runs one: the vacancy lock makes them take turns,
// and the second one finds the work done.
type Effects struct {
	pool    *pgxpool.Pool
	board   app.Board
	wanted  app.Wanted
	waiting map[uuid.UUID]time.Time
}

func NewEffects(pool *pgxpool.Pool, board app.Board, wanted app.Wanted) *Effects {
	return &Effects{pool: pool, board: board, wanted: wanted, waiting: map[uuid.UUID]time.Time{}}
}

// Run works until ctx ends. Nothing escapes a round, not an error and not a panic.
func (e *Effects) Run(ctx context.Context) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for ctx.Err() == nil {
		e.round(ctx)
		select {
		case <-ctx.Done():
		case <-ticker.C:
		}
	}
}

func (e *Effects) round(ctx context.Context) {
	defer func() {
		// What it panicked with may quote a person: the place is enough.
		if recover() != nil {
			slog.Error("automations round failed", "cause", "panic", "stack", string(debug.Stack()))
		}
	}()
	if _, err := e.Tick(ctx); err != nil && ctx.Err() == nil {
		slog.Error("automations round failed", "code_class", "internal_error", "error", err)
	}
}

func (e *Effects) postponed() []uuid.UUID {
	out := make([]uuid.UUID, 0, len(e.waiting))
	for id, until := range e.waiting {
		if time.Now().After(until) {
			delete(e.waiting, id)
			continue
		}
		out = append(out, id)
	}
	return out
}

type due struct{ id, company, vacancy uuid.UUID }

// Tick does what is due, oldest first, and says how many.
func (e *Effects) Tick(ctx context.Context) (int, error) {
	done := 0
	var failed []error
	for range perTick {
		var next due
		// Read without a lock on purpose: the vacancy goes first, as in every other write, and apply looks again.
		err := e.pool.QueryRow(ctx, `SELECT id,company_id,process_id FROM automation_runs WHERE outcome IS NULL AND due_at<=clock_timestamp() AND id<>ALL($1) ORDER BY due_at,id LIMIT 1`, e.postponed()).Scan(&next.id, &next.company, &next.vacancy)
		if errors.Is(err, pgx.ErrNoRows) {
			break
		}
		if err != nil {
			return done, fmt.Errorf("find due automations: %w", err)
		}
		if err := e.apply(ctx, next); err != nil {
			if ctx.Err() != nil {
				return done, ctx.Err()
			}
			e.waiting[next.id] = time.Now().Add(retry)
			failed = append(failed, fmt.Errorf("automation %s: %w", next.id, err))
			continue
		}
		done++
	}
	return done, errors.Join(failed...)
}

func (e *Effects) apply(ctx context.Context, next due) error {
	return e.board.AsSystem(ctx, next.company, next.vacancy, func(ctx context.Context, v app.Vacancy, finished bool) error {
		tx := v.Tx()
		var participation uuid.UUID
		var stage, trigger string
		err := tx.QueryRow(ctx, `SELECT participation_id,stage_id,trigger FROM automation_runs WHERE id=$1 AND outcome IS NULL FOR UPDATE`, next.id).Scan(&participation, &stage, &trigger)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil // Done by another instance while this waited its turn.
		}
		if err != nil {
			return fmt.Errorf("lock automation: %w", err)
		}
		outcome, reason, err := e.act(ctx, v, next.vacancy, participation, stage, trigger, finished)
		if err != nil {
			return err
		}
		if outcome == app.Skipped {
			_, err = tx.Exec(ctx, `UPDATE automation_runs SET outcome=$2,reason=$3,acted_at=clock_timestamp() WHERE id=$1`, next.id, outcome, reason)
		} else {
			var history uuid.UUID
			if history, err = lastHistory(ctx, tx, participation); err != nil {
				return err
			}
			_, err = tx.Exec(ctx, `UPDATE automation_runs SET outcome=$2,history_id=$3,acted_at=clock_timestamp() WHERE id=$1`, next.id, outcome, history)
		}
		if err != nil {
			return fmt.Errorf("write automation outcome: %w", err)
		}
		return nil
	})
}

// act looks at everything again before moving anybody (A4).
func (e *Effects) act(ctx context.Context, v app.Vacancy, vacancy, participation uuid.UUID, stage, trigger string, finished bool) (outcome, reason string, err error) {
	if finished {
		return app.Skipped, app.VacancyClosed, nil
	}
	rule, err := ruleOf(ctx, v.Tx(), vacancy, stage)
	if err != nil {
		return "", "", err
	}
	if rule == nil || rule.Off || rule.When != trigger {
		return app.Skipped, app.TurnedOff, nil
	}
	person, err := v.Lock(ctx, participation)
	if err != nil && !errors.Is(err, app.ErrNotFound) {
		return "", "", err
	}
	target, reason := app.Next(v.Stages(), stage, person)
	if reason != "" {
		return app.Skipped, reason, nil
	}
	met, err := e.met(ctx, v, vacancy, person, trigger)
	if err != nil {
		return "", "", err
	}
	if !met {
		return app.Skipped, app.NotMet, nil
	}
	if rule.Mode == app.ModePropose {
		return app.Proposed, "", nil
	}
	if err := v.Move(ctx, person, target); err != nil {
		return "", "", fmt.Errorf("advance candidate: %w", err)
	}
	return app.Moved, "", nil
}

// met is whether what the rule waits for is still so.
func (e *Effects) met(ctx context.Context, v app.Vacancy, vacancy uuid.UUID, person *app.Person, trigger string) (bool, error) {
	tx, participation := v.Tx(), person.ID
	var met bool
	var err error
	switch trigger {
	case app.AnswersWanted:
		return e.answered(ctx, tx, vacancy, participation)
	case app.ChecklistDone:
		return v.ChecklistDone(ctx, person)
	case app.TestFinished:
		err = tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM psychometric_invitations WHERE participation_id=$1 AND finished_at IS NOT NULL)`, participation).Scan(&met)
	case app.InterviewDone:
		// The answer may have changed: the last interview is the one that says it. One of a column before does not take them out of this one.
		err = tx.QueryRow(ctx, `SELECT COALESCE((SELECT i.outcome='took_place' AND `+columninterview.OfThisColumn+` FROM interviews i JOIN process_participations p ON p.id=i.participation_id
 WHERE i.participation_id=$1 AND i.status='scheduled' ORDER BY i.starts_at DESC,i.id DESC LIMIT 1),FALSE)`, participation).Scan(&met)
	default:
		return false, fmt.Errorf("nobody knows how to look at %q", trigger)
	}
	if err != nil {
		return false, fmt.Errorf("look at %s: %w", trigger, err)
	}
	return met, nil
}

func (e *Effects) answered(ctx context.Context, tx pgx.Tx, vacancy, participation uuid.UUID) (bool, error) {
	wanted, err := e.wanted(ctx, tx, vacancy)
	if err != nil {
		return false, err
	}
	var questions, answers []byte
	if err := tx.QueryRow(ctx, `SELECT questions_snapshot,answers_snapshot FROM process_participations WHERE id=$1`, participation).Scan(&questions, &answers); err != nil {
		return false, fmt.Errorf("read answers: %w", err)
	}
	var asked []struct {
		ID string `json:"id"`
	}
	var given []app.Answer
	if err := errors.Join(json.Unmarshal(questions, &asked), json.Unmarshal(answers, &given)); err != nil {
		return false, fmt.Errorf("decode answers: %w", err)
	}
	ids := make([]string, len(asked))
	for i, question := range asked {
		ids[i] = question.ID
	}
	return app.AnsweredAsWanted(wanted, ids, given), nil
}
