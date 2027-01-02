package postgres

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"runtime/debug"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/approvals/application"
	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/stageneeds"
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

// Effects does what the answers say (E6). Every instance runs one: the vacancy lock makes them take turns, and the second one
// finds the work done.
type Effects struct {
	pool    *pgxpool.Pool
	board   app.Board
	audit   auditport.AuditEventRepository
	waiting map[uuid.UUID]time.Time
}

func NewEffects(pool *pgxpool.Pool, board app.Board, events auditport.AuditEventRepository) *Effects {
	return &Effects{pool: pool, board: board, audit: events, waiting: map[uuid.UUID]time.Time{}}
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
			slog.Error("approvals round failed", "cause", "panic", "stack", string(debug.Stack()))
		}
	}()
	if _, err := e.Tick(ctx); err != nil && ctx.Err() == nil {
		slog.Error("approvals round failed", "code_class", "internal_error", "error", err)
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

// Tick does what is due, oldest first, and says how many.
func (e *Effects) Tick(ctx context.Context) (int, error) {
	done := 0
	var failed []error
	for range perTick {
		var id, company, vacancy uuid.UUID
		// Read without a lock on purpose: the vacancy goes first, as in every other write, and apply looks again.
		err := e.pool.QueryRow(ctx, `SELECT id,company_id,process_id FROM team_approvals WHERE outcome IS NULL AND acts_at<=clock_timestamp() AND id<>ALL($1) ORDER BY acts_at,id LIMIT 1`, e.postponed()).Scan(&id, &company, &vacancy)
		if errors.Is(err, pgx.ErrNoRows) {
			break
		}
		if err != nil {
			return done, fmt.Errorf("find due approvals: %w", err)
		}
		if err := e.apply(ctx, id, company, vacancy); err != nil {
			if ctx.Err() != nil {
				return done, ctx.Err()
			}
			e.waiting[id] = time.Now().Add(retry)
			failed = append(failed, fmt.Errorf("approval %s: %w", id, err))
			continue
		}
		done++
	}
	return done, errors.Join(failed...)
}

func (e *Effects) apply(ctx context.Context, id, company, vacancy uuid.UUID) error {
	return e.board.AsSystem(ctx, company, vacancy, func(ctx context.Context, v app.Vacancy, finished bool) error {
		tx := v.Tx()
		var participation, answeredBy uuid.UUID
		var stage, decision string
		var reason *string
		err := tx.QueryRow(ctx, `SELECT participation_id,stage_id::text,status,answered_by,reason_code FROM team_approvals WHERE id=$1 AND outcome IS NULL AND acts_at<=clock_timestamp() FOR UPDATE`, id).Scan(&participation, &stage, &decision, &answeredBy, &reason)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil // Undone, or done by another instance, while this waited its turn.
		}
		if err != nil {
			return fmt.Errorf("lock approval: %w", err)
		}
		outcome, target, gone, err := act(ctx, v, vacancy, participation, stage, decision, finished)
		if err != nil {
			return err
		}
		history, err := lastHistory(ctx, tx, participation)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE team_approvals SET outcome=$2,history_id=$3 WHERE id=$1`, id, outcome, history); err != nil {
			return fmt.Errorf("write approval outcome: %w", err)
		}
		// Told now and not when it was said, because until now it could be undone.
		metadata := map[string]any{"approval_id": id.String(), "vacancy_id": vacancy.String(), "decision": decision, "outcome": outcome, "stage_id": stage}
		if outcome == app.Stayed && gone {
			metadata["outcome"] = "left" // Nothing is left to decide: somebody had already moved them.
		}
		if reason != nil {
			metadata["reason_code"] = *reason
		}
		if target != "" {
			metadata["to_stage_id"] = target
		}
		if err := e.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.Must(uuid.NewV7()), ActorType: audit.ActorTypeUser, ActorID: &answeredBy, EventType: audit.EventTeamApprovalTookEffect, EntityType: "process_participation", EntityID: participation,
			CompanyID: &company, VacancyID: &vacancy, StructuredMetadata: metadata}); err != nil {
			return fmt.Errorf("audit approval effect: %w", err)
		}
		return nil
	})
}

// act looks at everything again before moving anybody: whoever is no longer there stays where they are. It says what happened
// and to which column they went, if they did; gone, that somebody else had moved them before.
func act(ctx context.Context, v app.Vacancy, vacancy, participation uuid.UUID, stage, decision string, finished bool) (outcome, target string, gone bool, err error) {
	person, err := v.Lock(ctx, participation)
	if err != nil {
		return "", "", false, err
	}
	if finished || person.Discarded || person.StageID != stage {
		return app.Stayed, "", true, nil
	}
	column, err := columnOf(ctx, v.Tx(), vacancy, stage)
	if err != nil {
		return "", "", false, err
	}
	outcome, target = app.Outcome(decision, column, v.Stages(), stage)
	if target == "" {
		return outcome, "", false, nil
	}
	// The system skips nothing: their yes is proposed to the recruiter (process-locks-v1 K5).
	var pending *stageneeds.Pending
	if err := v.Move(ctx, person, target); errors.As(err, &pending) {
		return app.Proposed, "", false, nil
	} else if err != nil {
		return "", "", false, fmt.Errorf("move answered candidate: %w", err)
	}
	return outcome, target, false, nil
}
