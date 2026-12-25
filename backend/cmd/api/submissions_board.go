package main

import (
	"context"
	"errors"

	boardapp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/board"
	boardstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/postgres/board"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftjson"
	submissions "github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/application"
	submissionshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/infrastructure/http"
	submissionsstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/infrastructure/postgres"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// newClientAnswers is the background step that carries out the clients' answers (client-approval-v1 §2, §4).
func newClientAnswers(pool *pgxpool.Pool, board *boardstore.Store, events auditport.AuditEventRepository) *submissionsstore.Effects {
	return submissionsstore.NewEffects(pool, submissionsBoard{store: board}, events)
}

func newSubmissionsHandler(board *boardstore.Store, events auditport.AuditEventRepository, enabled bool) *submissionshttp.Handler {
	store := submissionsstore.NewStore(submissionsBoard{board}, events, enabled)
	return submissionshttp.NewHandler(store, store, draftjson.Decode)
}

// submissionsBoard lets the send use the ordinary board move without either feature importing the other.
type submissionsBoard struct{ store *boardstore.Store }

func (b submissionsBoard) Mutate(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(context.Context, submissions.Vacancy) error) error {
	return submissionsBoardError(b.store.Mutate(ctx, company, actor, vacancy, func(ctx context.Context, m *boardstore.Mutation) error {
		return fn(ctx, &submissionsVacancy{mutation: m, items: map[uuid.UUID]*boardapp.Item{}})
	}))
}

func (b submissionsBoard) Read(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(context.Context, pgx.Tx) error) error {
	return submissionsBoardError(b.store.Read(ctx, company, actor, vacancy, fn))
}

// AsSystem is the board opened by nobody: what a client's approval does on its own (client-approval-v1 §4).
func (b submissionsBoard) AsSystem(ctx context.Context, company, vacancy uuid.UUID, fn func(context.Context, submissions.Vacancy, bool) error) error {
	return submissionsBoardError(b.store.MutateAsSystem(ctx, company, vacancy, func(ctx context.Context, m *boardstore.Mutation, finished bool) error {
		return fn(ctx, &submissionsVacancy{mutation: m, items: map[uuid.UUID]*boardapp.Item{}}, finished)
	}))
}

type submissionsVacancy struct {
	mutation *boardstore.Mutation
	items    map[uuid.UUID]*boardapp.Item
}

func (v *submissionsVacancy) Tx() pgx.Tx { return v.mutation.Tx() }

func (v *submissionsVacancy) Stages() []submissions.Stage {
	stages := v.mutation.Pipeline().Stages
	out := make([]submissions.Stage, len(stages))
	for i, stage := range stages {
		out[i] = submissions.Stage{ID: stage.ID, Placement: stage.Kind == "placement"}
	}
	return out
}

func (v *submissionsVacancy) Lock(ctx context.Context, participation uuid.UUID) (*submissions.Candidate, error) {
	item, err := v.mutation.Lock(ctx, participation)
	if err != nil {
		return nil, submissionsBoardError(err)
	}
	details, err := v.mutation.Details(ctx, item)
	if err != nil {
		return nil, err
	}
	v.items[item.ID] = &item
	person := submissions.Person{FullName: item.Candidate.FullName, Title: item.Profile.ProfessionalTitle, Company: details.CurrentCompany, Years: item.Profile.YearsOfExperience, Email: details.Contact.Email, Phone: details.Contact.Phone}
	if location := item.Profile.Location; location != nil {
		person.Location = &location.Label
	}
	switch {
	case item.Candidate.Kind == "manual" || item.CV.Source == "company":
		// The board calls a manual candidate's first CV "candidate"; it is still a company file.
		if item.CV.ID != uuid.Nil {
			person.CV = &submissions.CV{Source: submissions.CVSourceCompany, ID: item.CV.ID}
		}
	case details.ApplicationCV != nil:
		person.CV = &submissions.CV{Source: submissions.CVSourceCandidate, ID: *details.ApplicationCV}
	}
	return &submissions.Candidate{ID: item.ID, StageID: item.StageID, Discarded: item.Discard != nil, Person: person}, nil
}

func (v *submissionsVacancy) Move(ctx context.Context, candidate *submissions.Candidate, stage string) error {
	item := v.items[candidate.ID]
	if item == nil {
		return errors.New("candidate was not locked")
	}
	if err := v.mutation.Move(ctx, item, stage); err != nil {
		return err
	}
	candidate.StageID = item.StageID
	return nil
}

func submissionsBoardError(err error) error {
	var finished *boardapp.ProcessFinished
	if errors.As(err, &finished) {
		return &submissions.ProcessFinished{Lifecycle: finished.Lifecycle}
	}
	for _, pair := range [][2]error{
		{boardapp.ErrNotFound, submissions.ErrNotFound}, {boardapp.ErrTeamAccessEnded, submissions.ErrTeamAccessEnded},
		{boardapp.ErrUnauthenticated, submissions.ErrUnauthenticated}, {boardapp.ErrForbidden, submissions.ErrForbidden},
		{boardapp.ErrCompanyInactive, submissions.ErrCompanyInactive}, {boardapp.ErrCompanyNotActive, submissions.ErrCompanyNotActive},
		{boardapp.ErrNotPublished, submissions.ErrNotPublished},
	} {
		if errors.Is(err, pair[0]) {
			return pair[1]
		}
	}
	return err
}
