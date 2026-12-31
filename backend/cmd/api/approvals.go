package main

import (
	"context"
	"errors"

	boardapp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/board"
	boardstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/postgres/board"
	approvals "github.com/aldrichcode45/peopleflow-vacantes/internal/features/approvals/application"
	approvalshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/approvals/infrastructure/http"
	approvalsstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/approvals/infrastructure/postgres"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/businesscalendar"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/postgres/draftstore"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// newApprovals is the background step that does what the answers of the team say (column-questions-v1, E6).
func newApprovals(pool *pgxpool.Pool, board *boardstore.Store, events auditport.AuditEventRepository) *approvalsstore.Effects {
	return approvalsstore.NewEffects(pool, approvalsBoard{board}, events)
}

func newApprovalsHandler(pool *pgxpool.Pool, board *boardstore.Store, events auditport.AuditEventRepository) *approvalshttp.Handler {
	return approvalshttp.NewHandler(approvalsstore.NewStore(pool, approvalsBoard{board}, events, businesscalendar.IsBusinessDay))
}

// approvalsBoard lets the approvals use the ordinary board move without either feature importing the other.
type approvalsBoard struct{ store *boardstore.Store }

func (b approvalsBoard) Mutate(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(context.Context, approvals.Vacancy) error) error {
	return approvalsBoardError(b.store.Mutate(ctx, company, actor, vacancy, func(ctx context.Context, m *boardstore.Mutation) error {
		return fn(ctx, &approvalsVacancy{mutation: m, items: map[uuid.UUID]*boardapp.Item{}})
	}))
}

func (b approvalsBoard) AsSystem(ctx context.Context, company, vacancy uuid.UUID, fn func(context.Context, approvals.Vacancy, bool) error) error {
	return approvalsBoardError(b.store.MutateAsSystem(ctx, company, vacancy, func(ctx context.Context, m *boardstore.Mutation, finished bool) error {
		return fn(ctx, &approvalsVacancy{mutation: m, items: map[uuid.UUID]*boardapp.Item{}}, finished)
	}))
}

type approvalsVacancy struct {
	mutation *boardstore.Mutation
	items    map[uuid.UUID]*boardapp.Item
}

func (v *approvalsVacancy) Tx() pgx.Tx { return v.mutation.Tx() }

func (v *approvalsVacancy) Stages() []approvals.Stage {
	stages := v.mutation.Pipeline().Stages
	out := make([]approvals.Stage, len(stages))
	for i, stage := range stages {
		out[i] = approvals.Stage{ID: stage.ID, Name: stage.Name, Placement: stage.Kind == "placement"}
	}
	return out
}

func (v *approvalsVacancy) Lock(ctx context.Context, participation uuid.UUID) (*approvals.Person, error) {
	item, err := v.mutation.Lock(ctx, participation)
	if err != nil {
		return nil, approvalsBoardError(err)
	}
	v.items[item.ID] = &item
	return &approvals.Person{ID: item.ID, StageID: item.StageID, Discarded: item.Discard != nil}, nil
}

func (v *approvalsVacancy) Move(ctx context.Context, person *approvals.Person, stage string) error {
	return v.carry(ctx, person, stage, v.mutation.Move)
}

func (v *approvalsVacancy) PutBack(ctx context.Context, person *approvals.Person, stage string) error {
	return v.carry(ctx, person, stage, v.mutation.PutBack)
}

func (v *approvalsVacancy) carry(ctx context.Context, person *approvals.Person, stage string, move func(context.Context, *boardapp.Item, string) error) error {
	item := v.items[person.ID]
	if item == nil {
		return errors.New("candidate was not locked")
	}
	if err := move(ctx, item, stage); err != nil {
		return err
	}
	person.StageID = item.StageID
	return nil
}

func (v *approvalsVacancy) Read(ctx context.Context, person *approvals.Person) (approvals.Candidate, error) {
	item := v.items[person.ID]
	if item == nil {
		return approvals.Candidate{}, errors.New("candidate was not locked")
	}
	screening, err := v.mutation.Screening(ctx, person.ID)
	if err != nil {
		return approvals.Candidate{}, err
	}
	criteria, marks, err := draftstore.ChecklistOf(ctx, v.mutation.Tx(), v.mutation.Process(), person.ID)
	if err != nil {
		return approvals.Candidate{}, err
	}
	return approvals.Candidate{Participation: item.ID, Name: item.Candidate.FullName, Profile: item.Profile, CV: item.CV.Name, Screening: screening, ScreeningAnswers: item.ScreeningAnswers, Criteria: criteria, Marks: marks}, nil
}

func (v *approvalsVacancy) File(ctx context.Context, reader uuid.UUID, person *approvals.Person) (approvals.File, error) {
	file, err := v.mutation.File(ctx, reader, person.ID)
	if err != nil {
		return approvals.File{}, approvalsBoardError(err)
	}
	return approvals.File{Name: file.Name, ContentType: file.ContentType, Size: file.Size, Reader: file.Reader}, nil
}

func approvalsBoardError(err error) error {
	var finished *boardapp.ProcessFinished
	if errors.As(err, &finished) {
		return &approvals.ProcessFinished{Lifecycle: finished.Lifecycle}
	}
	for _, pair := range [][2]error{
		{boardapp.ErrNotFound, approvals.ErrNotFound}, {boardapp.ErrTeamAccessEnded, approvals.ErrTeamAccessEnded},
		{boardapp.ErrUnauthenticated, approvals.ErrUnauthenticated}, {boardapp.ErrForbidden, approvals.ErrForbidden},
		{boardapp.ErrCompanyInactive, approvals.ErrCompanyInactive}, {boardapp.ErrCompanyNotActive, approvals.ErrCompanyNotActive},
		{boardapp.ErrNotPublished, approvals.ErrNotPublished}, {boardapp.ErrStorageUnavailable, approvals.ErrStorageUnavailable},
	} {
		if errors.Is(err, pair[0]) {
			return pair[1]
		}
	}
	return err
}
