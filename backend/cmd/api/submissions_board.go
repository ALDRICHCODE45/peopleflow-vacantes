package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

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
		awaits, err := readClientColumns(ctx, m.Tx(), m.Process())
		if err != nil {
			return err
		}
		return fn(ctx, &submissionsVacancy{mutation: m, items: map[uuid.UUID]*boardapp.Item{}, awaits: awaits})
	}))
}

func (b submissionsBoard) Read(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(context.Context, pgx.Tx) error) error {
	return submissionsBoardError(b.store.Read(ctx, company, actor, vacancy, fn))
}

// AsSystem is the board opened by nobody: what a client's approval does on its own (client-approval-v1 §4).
func (b submissionsBoard) AsSystem(ctx context.Context, company, vacancy uuid.UUID, fn func(context.Context, submissions.Vacancy, bool) error) error {
	return submissionsBoardError(b.store.MutateAsSystem(ctx, company, vacancy, func(ctx context.Context, m *boardstore.Mutation, finished bool) error {
		returns, err := readReturnTargets(ctx, m.Tx(), m.Process(), m.Pipeline().Stages)
		if err != nil {
			return err
		}
		return fn(ctx, &submissionsVacancy{mutation: m, items: map[uuid.UUID]*boardapp.Item{}, returns: returns}, finished)
	}))
}

// onNo is what happens to whom the client rejects: the column they go back to, or the step where they stay.
type onNo struct{ to, step string }

// readReturnTargets says it for each column, by what the vacancy says now (column-questions-v1, N2, N5, ST5).
func readReturnTargets(ctx context.Context, tx pgx.Tx, process uuid.UUID, stages []boardapp.Stage) (map[string]onNo, error) {
	var raw []byte
	err := tx.QueryRow(ctx, `SELECT settings FROM job_draft_process_settings WHERE draft_id=$1`, process).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read return targets: %w", err)
	}
	var settings struct {
		Columns map[string]struct {
			Purpose *string `json:"purpose"`
			OnNo    *struct {
				To   string `json:"to"`
				Step string `json:"step"`
				Off  bool   `json:"off"`
			} `json:"on_no"`
		} `json:"columns"`
	}
	if err := json.Unmarshal(raw, &settings); err != nil {
		return nil, fmt.Errorf("decode return targets: %w", err)
	}
	pos := make(map[string]int, len(stages))
	for i, stage := range stages {
		pos[stage.ID] = i
	}
	out := map[string]onNo{}
	for id, column := range settings.Columns {
		if column.OnNo == nil || column.OnNo.Off {
			continue
		}
		if column.Purpose == nil || *column.Purpose != "client_approval" {
			continue
		}
		if column.OnNo.Step != "" {
			out[id] = onNo{step: column.OnNo.Step}
			continue
		}
		from, listed := pos[id]
		to, known := pos[column.OnNo.To]
		if listed && known && to < from {
			out[id] = onNo{to: column.OnNo.To}
		}
	}
	return out, nil
}

// readClientColumns are the columns of the vacancy where people wait for the client's answer.
func readClientColumns(ctx context.Context, tx pgx.Tx, process uuid.UUID) ([]string, error) {
	rows, err := tx.Query(ctx, `SELECT c.stage FROM job_draft_process_settings s, jsonb_each(COALESCE(s.settings->'columns','{}')) c(stage,says) WHERE s.draft_id=$1 AND c.says->>'purpose'='client_approval'`, process)
	if err != nil {
		return nil, fmt.Errorf("read client columns: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("read client columns: %w", err)
	}
	return out, nil
}

type submissionsVacancy struct {
	mutation *boardstore.Mutation
	items    map[uuid.UUID]*boardapp.Item
	returns  map[string]onNo
	awaits   []string
}

func (v *submissionsVacancy) Tx() pgx.Tx { return v.mutation.Tx() }

func (v *submissionsVacancy) Stages() []submissions.Stage {
	stages := v.mutation.Pipeline().Stages
	out := make([]submissions.Stage, len(stages))
	for i, stage := range stages {
		out[i] = submissions.Stage{ID: stage.ID, Placement: stage.Kind == "placement", ReturnTo: v.returns[stage.ID].to, StayIn: v.returns[stage.ID].step, AwaitsClient: slices.Contains(v.awaits, stage.ID)}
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
	return v.carry(ctx, candidate, stage, v.mutation.Move)
}

func (v *submissionsVacancy) PutBack(ctx context.Context, candidate *submissions.Candidate, stage string) error {
	return v.carry(ctx, candidate, stage, v.mutation.PutBack)
}

func (v *submissionsVacancy) Step(ctx context.Context, candidate *submissions.Candidate, step string) error {
	item := v.items[candidate.ID]
	if item == nil {
		return errors.New("candidate was not locked")
	}
	return v.mutation.Step(ctx, item, step)
}

func (v *submissionsVacancy) carry(ctx context.Context, candidate *submissions.Candidate, stage string, move func(context.Context, *boardapp.Item, string) error) error {
	item := v.items[candidate.ID]
	if item == nil {
		return errors.New("candidate was not locked")
	}
	if err := move(ctx, item, stage); err != nil {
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
