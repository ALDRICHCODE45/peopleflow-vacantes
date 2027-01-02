package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"runtime/debug"
	"time"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/stageneeds"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	effectsInterval = 5 * time.Second
	effectsPerTick  = 100
	// An answer that fails waits this long, so that it neither blocks the others nor fills the log.
	effectsRetry = time.Minute
)

// Effects carries out the clients' answers once their ten minutes are over (client-approval-v1 §2, §4). Every instance
// runs one: the vacancy lock makes them take turns, and the second one finds the work done.
type Effects struct {
	pool    *pgxpool.Pool
	board   app.Automation
	audit   auditport.AuditEventRepository
	waiting map[uuid.UUID]time.Time
}

func NewEffects(pool *pgxpool.Pool, board app.Automation, events auditport.AuditEventRepository) *Effects {
	return &Effects{pool: pool, board: board, audit: events, waiting: map[uuid.UUID]time.Time{}}
}

// Run works until ctx ends. Nothing escapes a round, not an error and not a panic.
func (e *Effects) Run(ctx context.Context) {
	ticker := time.NewTicker(effectsInterval)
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
	for _, step := range []func(context.Context) (int, error){e.Tick, e.Notify} {
		func() {
			defer func() {
				// What it panicked with may quote a person: the place is enough.
				if recover() != nil {
					slog.Error("client answers step failed", "cause", "panic", "stack", string(debug.Stack()))
				}
			}()
			if _, err := step(ctx); err != nil && ctx.Err() == nil {
				slog.Error("client answers step failed", "code_class", "internal_error", "error", err)
			}
		}()
	}
}

// postponed are the answers and groups that failed a moment ago and still wait for their turn.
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

type due struct{ submission, company, vacancy uuid.UUID }

// Tick carries out what is due, oldest first, and says how many.
func (e *Effects) Tick(ctx context.Context) (int, error) {
	done := 0
	var failed []error
	for range effectsPerTick {
		var next due
		// Read without a lock on purpose: the vacancy goes first, as in every other write, and apply looks again.
		err := e.pool.QueryRow(ctx, `SELECT id,company_id,vacancy_id FROM client_submissions
 WHERE outcome IS NULL AND status IN ('approved','rejected') AND effective_at<=clock_timestamp() AND id<>ALL($1) ORDER BY effective_at,id LIMIT 1`, e.postponed()).Scan(&next.submission, &next.company, &next.vacancy)
		if errors.Is(err, pgx.ErrNoRows) {
			break
		}
		if err != nil {
			return done, fmt.Errorf("find due answers: %w", err)
		}
		if err := e.apply(ctx, next); err != nil {
			if ctx.Err() != nil {
				return done, ctx.Err()
			}
			e.waiting[next.submission] = time.Now().Add(effectsRetry)
			failed = append(failed, fmt.Errorf("submission %s: %w", next.submission, err))
			continue
		}
		done++
	}
	return done, errors.Join(failed...)
}

func (e *Effects) apply(ctx context.Context, next due) error {
	return e.board.AsSystem(ctx, next.company, next.vacancy, func(ctx context.Context, v app.Vacancy, finished bool) error {
		tx := v.Tx()
		var status string
		var participation, awaiting uuid.UUID
		var autoAdvance bool
		err := tx.QueryRow(ctx, `SELECT s.status,s.participation_id,s.awaiting_stage_id,b.auto_advance FROM client_submissions s
 JOIN client_batches b ON b.id=s.batch_id
 WHERE s.id=$1 AND s.outcome IS NULL AND s.status IN ('approved','rejected') AND s.effective_at<=clock_timestamp() FOR UPDATE OF s`, next.submission).Scan(&status, &participation, &awaiting, &autoAdvance)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil // Withdrawn, changed or already carried out while this waited its turn.
		}
		if err != nil {
			return fmt.Errorf("lock answer: %w", err)
		}
		outcome, err := e.move(ctx, v, status, participation, awaiting.String(), finished, autoAdvance)
		if err != nil {
			return err
		}
		if err := writeOutcome(ctx, tx, next.submission, outcome); err != nil {
			return err
		}
		if !outcome.Moved {
			return nil
		}
		event := audit.EventSubmissionAdvanced
		if outcome.Reason == app.OutcomeRejected {
			event = audit.EventSubmissionReturned
		}
		return recordAdvance(ctx, tx, e.audit, event, nil, next, participation, outcome)
	})
}

func (e *Effects) move(ctx context.Context, v app.Vacancy, status string, participation uuid.UUID, awaiting string, finished, autoAdvance bool) (app.Outcome, error) {
	if status == app.StatusRejected {
		return e.reject(ctx, v, participation, awaiting, finished)
	}
	if finished {
		return app.Outcome{Reason: app.OutcomeVacancyClosed}, nil
	}
	candidate, err := v.Lock(ctx, participation)
	if err != nil && !errors.Is(err, app.ErrNotFound) {
		return app.Outcome{}, err
	}
	target, reason := app.Advance(v.Stages(), awaiting, candidate)
	if reason != "" {
		return app.Outcome{Reason: reason}, nil
	}
	if !autoAdvance {
		return app.Outcome{Reason: app.OutcomeManual}, nil
	}
	// The system skips nothing: the recruiter moves them, as when they chose to do it themselves (process-locks-v1 K5).
	var pending *stageneeds.Pending
	if err := v.Move(ctx, candidate, target); errors.As(err, &pending) {
		return app.Outcome{Reason: app.OutcomeManual}, nil
	} else if err != nil {
		return app.Outcome{}, fmt.Errorf("advance candidate: %w", err)
	}
	history, err := lastHistory(ctx, v.Tx(), participation)
	if err != nil {
		return app.Outcome{}, err
	}
	return app.Outcome{Moved: true, FromStageID: &awaiting, ToStageID: &target, HistoryID: &history}, nil
}

// reject takes the candidate back, or leaves them in a step, when the column says so (column-questions-v1 §1 and ST5), and otherwise
// only informs.
func (e *Effects) reject(ctx context.Context, v app.Vacancy, participation uuid.UUID, awaiting string, finished bool) (app.Outcome, error) {
	if finished {
		return app.Outcome{Reason: app.OutcomeRejected}, nil
	}
	candidate, err := v.Lock(ctx, participation)
	if err != nil && !errors.Is(err, app.ErrNotFound) {
		return app.Outcome{}, err
	}
	target, step := app.Retreat(v.Stages(), awaiting, candidate)
	if step != "" {
		if err := v.Step(ctx, candidate, step); err != nil {
			return app.Outcome{}, fmt.Errorf("leave candidate in a step: %w", err)
		}
	}
	if target == "" {
		return app.Outcome{Reason: app.OutcomeRejected}, nil
	}
	if err := v.Move(ctx, candidate, target); err != nil {
		return app.Outcome{}, fmt.Errorf("return candidate: %w", err)
	}
	history, err := lastHistory(ctx, v.Tx(), participation)
	if err != nil {
		return app.Outcome{}, err
	}
	return app.Outcome{Moved: true, Reason: app.OutcomeRejected, FromStageID: &awaiting, ToStageID: &target, HistoryID: &history}, nil
}

func lastHistory(ctx context.Context, tx pgx.Tx, participation uuid.UUID) (uuid.UUID, error) {
	var id uuid.UUID
	if err := tx.QueryRow(ctx, `SELECT id FROM participation_stage_history WHERE participation_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1`, participation).Scan(&id); err != nil {
		return uuid.Nil, fmt.Errorf("read last history: %w", err)
	}
	return id, nil
}

func writeOutcome(ctx context.Context, tx pgx.Tx, submission uuid.UUID, outcome app.Outcome) error {
	raw, err := json.Marshal(outcome)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE client_submissions SET outcome=$2,version=version+1,updated_at=clock_timestamp() WHERE id=$1`, submission, raw); err != nil {
		return fmt.Errorf("write outcome: %w", err)
	}
	return nil
}

// recordAdvance audits a move made by an answer of the client, or its undo. actor is nil for the system.
func recordAdvance(ctx context.Context, tx pgx.Tx, events auditport.AuditEventRepository, kind string, actor *uuid.UUID, what due, participation uuid.UUID, outcome app.Outcome) error {
	actorType := audit.ActorTypeSystem
	if actor != nil {
		actorType = audit.ActorTypeUser
	}
	if err := events.Append(ctx, tx, audit.AuditEvent{ID: uuid.New(), ActorType: actorType, ActorID: actor, EventType: kind, EntityType: "process_participation", EntityID: participation, CompanyID: &what.company, VacancyID: &what.vacancy,
		StructuredMetadata: map[string]any{"submission_id": what.submission.String(), "participation_id": participation.String(), "from_stage_id": *outcome.FromStageID, "to_stage_id": *outcome.ToStageID}}); err != nil {
		return fmt.Errorf("audit advance: %w", err)
	}
	return nil
}

// UndoAdvance takes a candidate back to where the client answered about them, while nothing else has happened since. It is an
// ordinary backward move of the recruiter: the client's answer stays, and so does a delivery it completed (DEL-2).
func (s *Store) UndoAdvance(ctx context.Context, company, actor, vacancy, submission uuid.UUID) (app.SubmissionDetail, error) {
	var out app.SubmissionDetail
	err := s.board.Mutate(ctx, company, actor, vacancy, func(ctx context.Context, v app.Vacancy) error {
		tx := v.Tx()
		var participation uuid.UUID
		var raw []byte
		err := tx.QueryRow(ctx, `SELECT participation_id,outcome FROM client_submissions WHERE company_id=$1 AND vacancy_id=$2 AND id=$3 FOR UPDATE`, company, vacancy, submission).Scan(&participation, &raw)
		if errors.Is(err, pgx.ErrNoRows) {
			return app.ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("lock submission: %w", err)
		}
		var outcome app.Outcome
		if raw != nil {
			if err := json.Unmarshal(raw, &outcome); err != nil {
				return fmt.Errorf("read outcome: %w", err)
			}
		}
		if outcome.Reason != app.OutcomeUndone {
			undoEvent := audit.EventSubmissionAdvanceUndone
			if outcome.Reason == app.OutcomeRejected {
				undoEvent = audit.EventSubmissionReturnUndone
			}
			if err := s.takeBack(ctx, v, participation, outcome); err != nil {
				return err
			}
			// The history keeps saying which answer had moved them.
			undone := app.Outcome{Reason: app.OutcomeUndone, FromStageID: outcome.ToStageID, ToStageID: outcome.FromStageID, HistoryID: outcome.HistoryID}
			if err := writeOutcome(ctx, tx, submission, undone); err != nil {
				return err
			}
			if err := recordAdvance(ctx, tx, s.audit, undoEvent, &actor, due{submission, company, vacancy}, participation, undone); err != nil {
				return err
			}
		}
		out, err = readDetail(ctx, tx, company, vacancy, submission)
		return err
	})
	return out, err
}

func (s *Store) takeBack(ctx context.Context, v app.Vacancy, participation uuid.UUID, outcome app.Outcome) error {
	if !outcome.Moved || outcome.HistoryID == nil || outcome.FromStageID == nil || outcome.ToStageID == nil {
		return app.ErrUndoNotPossible
	}
	candidate, err := v.Lock(ctx, participation)
	if err != nil {
		return err
	}
	last, err := lastHistory(ctx, v.Tx(), participation)
	if err != nil {
		return err
	}
	listed := false
	for _, stage := range v.Stages() {
		listed = listed || stage.ID == *outcome.FromStageID
	}
	if candidate.Discarded || candidate.StageID != *outcome.ToStageID || last != *outcome.HistoryID || !listed {
		return app.ErrUndoNotPossible
	}
	if err := v.PutBack(ctx, candidate, *outcome.FromStageID); err != nil {
		return fmt.Errorf("undo advance: %w", err)
	}
	return nil
}
