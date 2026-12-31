package main

import (
	"context"
	"errors"

	boardapp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/board"
	boardstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/postgres/board"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	automations "github.com/aldrichcode45/peopleflow-vacantes/internal/features/automations/application"
	interviews "github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/application"
	interviewshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/infrastructure/http"
	interviewsstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftjson"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func newInterviewsHandler(pool *pgxpool.Pool, board *boardstore.Store, events auditport.AuditEventRepository) *interviewshttp.Handler {
	return interviewshttp.NewHandler(interviewsstore.NewStore(pool, interviewsBoard{store: board}, events).WhenTookPlace(happened(automations.InterviewDone)).WithStageNames(notificationStageNames), draftjson.Decode)
}

// interviewsBoard lets interviews use the board's authorization without importing it.
type interviewsBoard struct{ store *boardstore.Store }

func (b interviewsBoard) Mutate(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(context.Context, pgx.Tx) error) error {
	return interviewsBoardError(b.store.Mutate(ctx, company, actor, vacancy, func(ctx context.Context, m *boardstore.Mutation) error {
		return fn(ctx, m.Tx())
	}))
}

func (b interviewsBoard) Settle(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(context.Context, pgx.Tx) error) error {
	return interviewsBoardError(b.store.Settle(ctx, company, actor, vacancy, func(ctx context.Context, m *boardstore.Mutation) error {
		return fn(ctx, m.Tx())
	}))
}

func (b interviewsBoard) Read(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(context.Context, pgx.Tx) error) error {
	return interviewsBoardError(b.store.Read(ctx, company, actor, vacancy, fn))
}

func interviewsBoardError(err error) error {
	var finished *boardapp.ProcessFinished
	if errors.As(err, &finished) {
		return &interviews.ProcessFinished{Lifecycle: finished.Lifecycle}
	}
	for _, pair := range [][2]error{
		{boardapp.ErrNotFound, interviews.ErrNotFound},
		{boardapp.ErrTeamAccessEnded, interviews.ErrTeamAccessEnded},
		{boardapp.ErrUnauthenticated, interviews.ErrUnauthenticated},
		{boardapp.ErrForbidden, interviews.ErrForbidden},
		{boardapp.ErrCompanyInactive, interviews.ErrCompanyInactive},
		{boardapp.ErrCompanyNotActive, interviews.ErrCompanyNotActive},
		{boardapp.ErrNotPublished, interviews.ErrNotPublished},
	} {
		if errors.Is(err, pair[0]) {
			return pair[1]
		}
	}
	return err
}
