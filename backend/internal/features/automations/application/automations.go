// Package application is what a column does by itself when something happens to somebody in it (automations-v1).
package application

import (
	"context"
	"errors"
	"slices"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// What may happen to somebody in a column. The client's yes has its own way (A9).
const (
	AnswersWanted = "answers_wanted"
	ChecklistDone = "checklist_done"
	TestFinished  = "test_finished"
	InterviewDone = "interview_done"

	ModePropose = "propose"

	Moved    = "moved"
	Proposed = "proposed"
	Skipped  = "skipped"

	Accepted  = "accepted"
	Dismissed = "dismissed"
	Undone    = "undone"
)

// Why a rule did nothing.
const (
	AlreadyMoved  = "already_moved"
	Discarded     = "discarded"
	NotMet        = "not_met"
	TurnedOff     = "turned_off"
	NotApplicable = "not_applicable"
	VacancyClosed = "vacancy_closed"
)

var (
	ErrNotFound         = errors.New("vacancy or automation not found")
	ErrUnauthenticated  = errors.New("user is not active")
	ErrForbidden        = errors.New("member may not move candidates")
	ErrTeamAccessEnded  = errors.New("team access ended")
	ErrCompanyInactive  = errors.New("company was deleted")
	ErrCompanyNotActive = errors.New("company is not active")
	ErrNotPublished     = errors.New("vacancy has no process")
	ErrAlreadySolved    = errors.New("automation already solved")
	ErrCannotUndo       = errors.New("automation cannot be undone")
	// ErrNeedsForbidden is skipping what a column needs without answering for the vacancy.
	ErrNeedsForbidden = errors.New("cannot skip what the column needs")
)

// ProcessFinished carries how the vacancy ended, as the board says it.
type ProcessFinished struct{ Lifecycle any }

func (*ProcessFinished) Error() string { return "vacancy process is finished" }

type Stage struct {
	ID        string
	Placement bool
}

// Person is somebody of the process, locked.
type Person struct {
	ID        uuid.UUID
	StageID   string
	Discarded bool
}

// Vacancy is one open for writing, with the locks of the board.
type Vacancy interface {
	Tx() pgx.Tx
	Stages() []Stage
	Lock(ctx context.Context, participation uuid.UUID) (*Person, error)
	Move(ctx context.Context, person *Person, stage string) error
	// Pass moves somebody who may lack what their column needs, saying why (process-locks-v1 K4).
	Pass(ctx context.Context, person *Person, stage, reason string) error
	// ChecklistDone is whether somebody locked meets everything required, in a column that reviews the checklist.
	ChecklistDone(ctx context.Context, person *Person) (bool, error)
}

type Board interface {
	Mutate(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(ctx context.Context, v Vacancy) error) error
	// AsSystem has nobody to authorize. A finished process is told to fn, which must not move anybody in it.
	AsSystem(ctx context.Context, company, vacancy uuid.UUID, fn func(ctx context.Context, v Vacancy, finished bool) error) error
}

// Wanted are the wanted answers of the vacancy's questions, by question.
type Wanted func(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID) (map[string][]string, error)

// Next is where somebody goes from a column, or why nowhere (A1, A6).
func Next(stages []Stage, from string, person *Person) (target, reason string) {
	switch {
	case person == nil || person.StageID != from:
		return "", AlreadyMoved
	case person.Discarded:
		return "", Discarded
	}
	here := slices.IndexFunc(stages, func(stage Stage) bool { return stage.ID == from })
	if here < 0 || here+1 >= len(stages) || stages[here+1].Placement {
		return "", NotApplicable
	}
	return stages[here+1].ID, ""
}

// Answer is one of an application. Option is empty when it was written.
type Answer struct {
	Question string `json:"question_id"`
	Option   string `json:"option_id"`
}

// AnsweredAsWanted is whether every question that has a wanted answer got it. Only those that the person was asked count, and
// at least one: a vacancy that no longer wants anything moves nobody. Any of the wanted options counts.
func AnsweredAsWanted(wanted map[string][]string, asked []string, answers []Answer) bool {
	some := false
	for question, options := range wanted {
		same := func(id string) bool { return strings.EqualFold(id, question) }
		if !slices.ContainsFunc(asked, same) {
			continue
		}
		if !slices.ContainsFunc(answers, func(a Answer) bool {
			return same(a.Question) && slices.ContainsFunc(options, func(opt string) bool { return strings.EqualFold(a.Option, opt) })
		}) {
			return false
		}
		some = true
	}
	return some
}
