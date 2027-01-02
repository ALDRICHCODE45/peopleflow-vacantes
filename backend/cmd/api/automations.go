package main

import (
	"context"
	"errors"

	boardapp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/board"
	boardstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/postgres/board"
	approvalsstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/approvals/infrastructure/postgres"
	automations "github.com/aldrichcode45/peopleflow-vacantes/internal/features/automations/application"
	automationshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/automations/infrastructure/http"
	automationsstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/automations/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/businesscalendar"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/checklist"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/postgres/draftstore"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// newAutomations is the background step that does what the rules of the vacancies say (automations-v1 §4).
func newAutomations(pool *pgxpool.Pool, board *boardstore.Store) *automationsstore.Effects {
	return automationsstore.NewEffects(pool, automationsBoard{board}, draftstore.WantedAnswers)
}

func newAutomationsHandler(board *boardstore.Store) *automationshttp.Handler {
	return automationshttp.NewHandler(automationsstore.NewStore(automationsBoard{board}))
}

// happened tells the rules of a vacancy that something happened to somebody.
func happened(trigger string) func(ctx context.Context, tx pgx.Tx, participation uuid.UUID) error {
	return func(ctx context.Context, tx pgx.Tx, participation uuid.UUID) error {
		return automationsstore.Happened(ctx, tx, participation, trigger)
	}
}

// entered adds, to what already happens when somebody comes into a column, what the vacancy does by itself.
type entered struct {
	next interface {
		OnStageEntered(ctx context.Context, tx pgx.Tx, process, participation, stage uuid.UUID, kind string) error
	}
}

func (e entered) OnStageEntered(ctx context.Context, tx pgx.Tx, process, participation, stage uuid.UUID, kind string) error {
	if err := e.next.OnStageEntered(ctx, tx, process, participation, stage, kind); err != nil {
		return err
	}
	if err := automationsstore.Arrived(ctx, tx, participation, stage); err != nil {
		return err
	}
	if err := approvalsstore.Entered(ctx, tx, businesscalendar.IsBusinessDay, process, participation, stage); err != nil {
		return err
	}
	if kind != "apply" {
		return nil
	}
	return automationsstore.Happened(ctx, tx, participation, automations.AnswersWanted)
}

// automationsBoard lets the rules use the ordinary board move without either feature importing the other.
type automationsBoard struct{ store *boardstore.Store }

func (b automationsBoard) Mutate(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(context.Context, automations.Vacancy) error) error {
	return automationsBoardError(b.store.Mutate(ctx, company, actor, vacancy, func(ctx context.Context, m *boardstore.Mutation) error {
		return fn(ctx, &automationsVacancy{mutation: m, items: map[uuid.UUID]*boardapp.Item{}})
	}))
}

func (b automationsBoard) AsSystem(ctx context.Context, company, vacancy uuid.UUID, fn func(context.Context, automations.Vacancy, bool) error) error {
	return automationsBoardError(b.store.MutateAsSystem(ctx, company, vacancy, func(ctx context.Context, m *boardstore.Mutation, finished bool) error {
		return fn(ctx, &automationsVacancy{mutation: m, items: map[uuid.UUID]*boardapp.Item{}}, finished)
	}))
}

type automationsVacancy struct {
	mutation *boardstore.Mutation
	items    map[uuid.UUID]*boardapp.Item
}

func (v *automationsVacancy) Tx() pgx.Tx { return v.mutation.Tx() }

func (v *automationsVacancy) Stages() []automations.Stage {
	stages := v.mutation.Pipeline().Stages
	out := make([]automations.Stage, len(stages))
	for i, stage := range stages {
		out[i] = automations.Stage{ID: stage.ID, Placement: stage.Kind == "placement"}
	}
	return out
}

func (v *automationsVacancy) Lock(ctx context.Context, participation uuid.UUID) (*automations.Person, error) {
	item, err := v.mutation.Lock(ctx, participation)
	if err != nil {
		return nil, automationsBoardError(err)
	}
	v.items[item.ID] = &item
	return &automations.Person{ID: item.ID, StageID: item.StageID, Discarded: item.Discard != nil}, nil
}

func (v *automationsVacancy) Move(ctx context.Context, person *automations.Person, stage string) error {
	return v.Pass(ctx, person, stage, "")
}

func (v *automationsVacancy) Pass(ctx context.Context, person *automations.Person, stage, reason string) error {
	item := v.items[person.ID]
	if item == nil {
		return errors.New("candidate was not locked")
	}
	if err := v.mutation.Pass(ctx, item, stage, reason); err != nil {
		return err
	}
	person.StageID = item.StageID
	return nil
}

func (v *automationsVacancy) ChecklistDone(ctx context.Context, person *automations.Person) (bool, error) {
	item := v.items[person.ID]
	if item == nil {
		return false, errors.New("candidate was not locked")
	}
	done, err := draftstore.ChecklistsDone(ctx, v.mutation.Tx(), v.mutation.Process(), draftstore.Reviewed{ID: item.ID, Stage: item.StageID, Person: reviewed(item)})
	return done[item.ID], err
}

// reviewed is what the checklist looks at of somebody, as the board shows it.
func reviewed(item *boardapp.Item) checklist.Person {
	profile := item.Profile
	out := checklist.Person{Years: profile.YearsOfExperience, Seniority: profile.Seniority, Studied: profile.Education.HighestCompleted, Studying: profile.Education.InProgress, Skills: profile.Skills}
	if at := profile.Location; at != nil {
		out.Country = at.Country.ID
		if at.State != nil {
			out.State = at.State.ID
		}
	}
	for _, language := range profile.Languages {
		out.Languages = append(out.Languages, checklist.Language{Code: language.Code, Level: language.Level})
	}
	for _, answer := range item.ScreeningAnswers {
		out.Answers = append(out.Answers, checklist.Answer{Question: answer.QuestionID, Option: answer.OptionID})
	}
	return out
}

func automationsBoardError(err error) error {
	var finished *boardapp.ProcessFinished
	if errors.As(err, &finished) {
		return &automations.ProcessFinished{Lifecycle: finished.Lifecycle}
	}
	for _, pair := range [][2]error{
		{boardapp.ErrNotFound, automations.ErrNotFound}, {boardapp.ErrTeamAccessEnded, automations.ErrTeamAccessEnded},
		{boardapp.ErrUnauthenticated, automations.ErrUnauthenticated}, {boardapp.ErrForbidden, automations.ErrForbidden},
		{boardapp.ErrCompanyInactive, automations.ErrCompanyInactive}, {boardapp.ErrCompanyNotActive, automations.ErrCompanyNotActive},
		{boardapp.ErrNotPublished, automations.ErrNotPublished}, {boardapp.ErrStageNeedsForbidden, automations.ErrNeedsForbidden},
	} {
		if errors.Is(err, pair[0]) {
			return pair[1]
		}
	}
	return err
}
