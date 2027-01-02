package board

import (
	"context"
	"encoding/json"
	"strconv"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/board"
	poolapp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/pool"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Mutation is one open board write that another feature completes with its own rows: both commit or neither does. It holds
// the same authorization and locks as Move (draft, then process), so writes to one vacancy stay serialized.
type Mutation struct {
	store                   *Store
	tx                      pgx.Tx
	pipeline                app.Pipeline
	company, actor, process uuid.UUID
}

// Read runs fn inside the board's authorization and locks (begin plus rollback, as History does). A finished process
// can still be read.
func (s *Store) Read(ctx context.Context, company, actor, process uuid.UUID, fn func(context.Context, pgx.Tx) error) error {
	tx, _, err := s.begin(ctx, company, actor, process)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	return fn(ctx, tx)
}

// Profiles are those of some people of a process, as the board shows them.
func Profiles(ctx context.Context, tx pgx.Tx, process uuid.UUID, people []uuid.UUID) (map[uuid.UUID]app.ItemProfile, error) {
	rows, err := tx.Query(ctx, itemSQL+`WHERE p.process_id=$1 AND p.id=ANY($2)`, process, people)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make(map[uuid.UUID]app.ItemProfile, len(people))
	for rows.Next() {
		item, _, err := readItem(rows)
		if err != nil {
			return nil, err
		}
		out[item.ID] = item.Profile
	}
	return out, rows.Err()
}

// Mutate runs fn inside one board write and commits when it returns nil. A finished process refuses it.
func (s *Store) Mutate(ctx context.Context, company, actor, process uuid.UUID, fn func(context.Context, *Mutation) error) error {
	return s.mutate(ctx, company, actor, process, false, fn)
}

// Settle is Mutate for what a finished process still accepts: closing something that was left open in it, never a move.
func (s *Store) Settle(ctx context.Context, company, actor, process uuid.UUID, fn func(context.Context, *Mutation) error) error {
	return s.mutate(ctx, company, actor, process, true, fn)
}

func (s *Store) mutate(ctx context.Context, company, actor, process uuid.UUID, settling bool, fn func(context.Context, *Mutation) error) error {
	tx, pipeline, finished, err := s.beginMutationState(ctx, company, actor, process)
	if err == nil && finished != nil && !settling {
		_ = tx.Rollback(ctx)
		return finished
	}
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := fn(ctx, &Mutation{store: s, tx: tx, pipeline: pipeline, company: company, actor: actor, process: process}); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// MutateAsSystem is Mutate for what the system does on its own: the same locks in the same order, and no person to
// authorize. A finished process is handed to fn as finished instead of refused, so that the caller can record why
// nothing moved.
func (s *Store) MutateAsSystem(ctx context.Context, company, process uuid.UUID, fn func(ctx context.Context, m *Mutation, finished bool) error) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	pipeline, err := s.vacancy.LoadSystem(ctx, tx, company, process)
	tx, pipeline, err = lockProcess(ctx, tx, company, process, pipeline, err)
	tx, pipeline, finished, err := s.processState(ctx, tx, process, pipeline, err)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := fn(ctx, &Mutation{store: s, tx: tx, pipeline: pipeline, company: company, actor: system, process: process}, finished != nil); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (m *Mutation) Tx() pgx.Tx { return m.tx }

func (m *Mutation) Pipeline() app.Pipeline { return m.pipeline }

func (m *Mutation) Process() uuid.UUID { return m.process }

// Lock reads one participation of the process, with company corrections applied, and holds it until the end.
func (m *Mutation) Lock(ctx context.Context, participation uuid.UUID) (app.Item, error) {
	item, _, err := readItem(m.tx.QueryRow(ctx, itemSQL+`WHERE p.process_id=$1 AND p.id=$2 FOR UPDATE OF p`, m.process, participation))
	return item, err
}

// Move applies the ordinary stage move to a locked item. It cannot leave Placement, which needs a reason.
func (m *Mutation) Move(ctx context.Context, item *app.Item, stage string) error {
	return m.move(ctx, item, app.Move{ToStageID: stage})
}

// Pass is a Move of somebody who may lack what their column needs, saying why (process-locks-v1 K4).
func (m *Mutation) Pass(ctx context.Context, item *app.Item, stage, reason string) error {
	return m.move(ctx, item, app.Move{ToStageID: stage, SkipReason: reason})
}

// PutBack undoes a move of the system: unlike Move it may go over the columns they had gone back.
func (m *Mutation) PutBack(ctx context.Context, item *app.Item, stage string) error {
	return m.move(ctx, item, app.Move{ToStageID: stage, PutsBack: true})
}

// Step leaves a locked item in a step of its column. One that is not there any more, or of another column, changes nothing.
func (m *Mutation) Step(ctx context.Context, item *app.Item, step string) error {
	steps, err := readSubstates(ctx, m.tx, m.process, m.pipeline)
	if err != nil {
		return err
	}
	if app.CheckStep(steps, *item, &step) != nil || sameSubstate(item.SubstateID, &step) {
		return nil
	}
	version, err := strconv.ParseInt(item.Version, 10, 64)
	if err != nil {
		return err
	}
	return m.store.step(ctx, m.tx, m.company, m.actor, m.process, item, &step, steps, version)
}

func (m *Mutation) move(ctx context.Context, item *app.Item, to app.Move) error {
	version, err := strconv.ParseInt(item.Version, 10, 64)
	if err != nil {
		return err
	}
	_, err = m.store.move(ctx, m.tx, m.pipeline, m.company, m.actor, m.process, item, version, to)
	return err
}

// Details are the effective values the company already sees and Item does not carry. An organic candidate's own current
// company is never read: only a company correction supplies it.
type Details struct {
	Contact        app.Contact
	CurrentCompany *string
	// ApplicationCV is the frozen file version of an organic application; Item.CV.ID is its library entry.
	ApplicationCV *uuid.UUID
}

func (m *Mutation) Details(ctx context.Context, item app.Item) (Details, error) {
	var out Details
	var corrections []byte
	if err := m.tx.QueryRow(ctx, `SELECT
 CASE WHEN p.company_candidate_id IS NOT NULL THEN cc.email ELSE u.email END,
 CASE WHEN p.company_candidate_id IS NOT NULL THEN cc.phone ELSE NULLIF(btrim(cp.phone),'') END,
 CASE WHEN o.corrections ? 'current_company' THEN o.corrections->>'current_company' ELSE cc.current_company END,
 COALESCE(o.corrections,'{}'::jsonb),p.cv_version_id
 FROM process_participations p
 JOIN vacancy_processes vp ON vp.id=p.process_id
 LEFT JOIN company_candidates cc ON cc.id=p.company_candidate_id AND cc.company_id=vp.company_id
 LEFT JOIN users u ON u.id=p.candidate_id
 LEFT JOIN candidate_profiles cp ON cp.user_id=p.candidate_id
 LEFT JOIN company_candidate_corrections o ON p.company_candidate_id IS NULL AND o.user_id=p.candidate_id AND o.company_id=vp.company_id
 WHERE p.process_id=$1 AND p.id=$2`, m.process, item.ID).Scan(&out.Contact.Email, &out.Contact.Phone, &out.CurrentCompany, &corrections, &out.ApplicationCV); err != nil {
		return Details{}, err
	}
	var values map[string]json.RawMessage
	if err := json.Unmarshal(corrections, &values); err != nil {
		return Details{}, err
	}
	var err error
	out.Contact, err = poolapp.CorrectedContact(out.Contact, values)
	return out, err
}

// MoveOutOfColumn takes one person from a column that the vacancy has just stopped having to the one chosen for them. It
// writes in the transaction of whoever changes the process, that already holds its locks.
func (s *Store) MoveOutOfColumn(ctx context.Context, tx pgx.Tx, company, actor, process, participation uuid.UUID, to string) error {
	pipeline, err := s.vacancy.Load(ctx, tx, company, actor, process)
	if err != nil {
		return err
	}
	item, version, err := readItem(tx.QueryRow(ctx, itemSQL+`WHERE p.process_id=$1 AND p.id=$2 FOR UPDATE OF p`, process, participation))
	if err != nil {
		return err
	}
	_, err = s.move(ctx, tx, pipeline, company, actor, process, &item, version, app.Move{ToStageID: to, Configured: true})
	return err
}
