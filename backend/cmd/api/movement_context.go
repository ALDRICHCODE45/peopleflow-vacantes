package main

import (
	"context"
	"encoding/json"
	"errors"
	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/board"
	intake "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/v2"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/drafts"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/postgres/draftstore"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"time"
)

// Composition bridge keeps participation views independent of jobs internals.
type movementContext struct{ store *draftstore.Store }

func (m movementContext) Lifecycle(ctx context.Context, tx pgx.Tx, id uuid.UUID) (json.RawMessage, error) {
	return m.store.LifecycleView(ctx, tx, id)
}

func (m movementContext) Screening(fields []byte) (intake.Screening, error) {
	return (participationRules{}).Screening(fields)
}

func (m movementContext) RecordDelivery(ctx context.Context, tx pgx.Tx, id, actor, stage uuid.UUID, at time.Time) error {
	return m.store.RecordDelivery(ctx, tx, id, actor, stage, at)
}
func (m movementContext) DeliverySummary(ctx context.Context, tx pgx.Tx, id uuid.UUID) (string, int64, int64, error) {
	return m.store.DeliverySummary(ctx, tx, id)
}

func movementContextError(err error) error {
	for _, pair := range [][2]error{
		{drafts.ErrTeamAccessEnded, app.ErrTeamAccessEnded},
		{drafts.ErrNotFound, app.ErrNotFound}, {drafts.ErrUnauthenticated, app.ErrUnauthenticated},
		{drafts.ErrForbidden, app.ErrForbidden}, {drafts.ErrCompanyInactive, app.ErrCompanyInactive},
		{drafts.ErrCompanyNotActive, app.ErrCompanyNotActive},
	} {
		if errors.Is(err, pair[0]) {
			return pair[1]
		}
	}
	return err
}

func (m movementContext) Load(ctx context.Context, tx pgx.Tx, company, actor, id uuid.UUID) (app.Pipeline, error) {
	c, required, err := m.store.MovementContext(ctx, tx, company, actor, id)
	return movementPipeline(c, required, err)
}

func (m movementContext) LoadSystem(ctx context.Context, tx pgx.Tx, company, id uuid.UUID) (app.Pipeline, error) {
	c, required, err := m.store.SystemMovementContext(ctx, tx, company, id)
	return movementPipeline(c, required, err)
}

func movementPipeline(c pipelineconfig.Configuration, required *int64, err error) (app.Pipeline, error) {
	if err != nil {
		return app.Pipeline{}, movementContextError(err)
	}
	out := app.Pipeline{Required: required, Stages: make([]app.Stage, len(c.Stages)), Exit: app.Stage{ID: c.Exit.ID, Kind: c.Exit.Kind, Name: c.Exit.Name}}
	out.Retired = make([]app.RetiredStage, len(c.Retired))
	for i, r := range c.Retired {
		out.Retired[i] = app.RetiredStage{ID: r.ID, Kind: r.Kind, Name: r.Name, Position: r.Position}
	}
	for i, s := range c.Stages {
		out.Stages[i] = app.Stage{ID: s.ID, Kind: s.Kind, Name: s.Name}
	}
	return out, nil
}

func (m movementContext) MayEditProcess(ctx context.Context, tx pgx.Tx, company, actor, vacancy uuid.UUID) (bool, error) {
	return m.store.MayEditProcess(ctx, tx, company, actor, vacancy)
}

func (m movementContext) ChecklistsDone(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID, items []*app.Item) (map[uuid.UUID]bool, error) {
	return draftstore.ChecklistsDone(ctx, tx, vacancy, reviewedPeople(items)...)
}

func (m movementContext) ChecklistsAnswered(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID, items []*app.Item) (map[uuid.UUID]bool, error) {
	return draftstore.ChecklistsAnswered(ctx, tx, vacancy, reviewedPeople(items)...)
}

func reviewedPeople(items []*app.Item) []draftstore.Reviewed {
	people := make([]draftstore.Reviewed, len(items))
	for i, item := range items {
		people[i] = draftstore.Reviewed{ID: item.ID, Stage: item.StageID, Person: reviewed(item)}
	}
	return people
}
