// Package application is the yes or no of somebody of the company about each person of a column (column-questions-v1 §2).
package application

import (
	"context"
	"errors"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	Waiting  = "waiting"
	Approved = "approved"
	Rejected = "rejected"
	Closed   = "closed"

	Moved    = "moved"
	Proposed = "proposed"
	Returned = "returned"
	Stayed   = "stayed"
	Undone   = "undone"

	ModeAuto = "auto"

	MaxText = 1000
)

// Reasons are the ones that a client may give: both answers are read together.
var Reasons = []string{"lacks_experience", "wrong_profile", "location_availability", "already_have_someone", "other"}

var (
	ErrNotFound         = errors.New("vacancy or approval not found")
	ErrUnauthenticated  = errors.New("user is not active")
	ErrForbidden        = errors.New("member may not move candidates")
	ErrTeamAccessEnded  = errors.New("team access ended")
	ErrCompanyInactive  = errors.New("company was deleted")
	ErrCompanyNotActive = errors.New("company is not active")
	ErrNotPublished     = errors.New("vacancy has no process")
	ErrNotAsked         = errors.New("nobody approves in that column")
	ErrClosed           = errors.New("approval is closed")
	ErrCannotUndo       = errors.New("approval cannot be undone")
)

// ProcessFinished carries how the vacancy ended, as the board says it.
type ProcessFinished struct{ Lifecycle any }

func (*ProcessFinished) Error() string { return "vacancy process is finished" }

// Answered says who was first (E7).
type Answered struct{ By, Decision string }

func (*Answered) Error() string { return "approval already answered" }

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
}

type Board interface {
	Mutate(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(ctx context.Context, v Vacancy) error) error
	// AsSystem has nobody to authorize: fn does it. A finished process is told to fn, which must not move anybody in it.
	AsSystem(ctx context.Context, company, vacancy uuid.UUID, fn func(ctx context.Context, v Vacancy, finished bool) error) error
}

// Column is what a column of the vacancy says of its approval now.
type Column struct {
	Purpose  string `json:"purpose"`
	Approval *struct {
		Mode string `json:"mode"`
		Days int    `json:"days"`
		Off  bool   `json:"off"`
	} `json:"approval"`
	OnNo *struct {
		To  string `json:"to"`
		Off bool   `json:"off"`
	} `json:"on_no"`
}

func (c Column) Asks() bool {
	return c.Purpose == "internal_validation" && c.Approval != nil && !c.Approval.Off
}

type Answer struct {
	Decision string  `json:"decision"`
	Reason   *string `json:"reason_code"`
	Comment  *string `json:"comment"`
}

// Text is what a person wrote, trimmed. Nothing but spaces is nothing.
func Text(raw *string) (text *string, ok bool) {
	if raw == nil {
		return nil, true
	}
	clean := strings.TrimSpace(*raw)
	if clean == "" {
		return nil, true
	}
	return &clean, utf8.ValidString(clean) && !strings.ContainsRune(clean, 0) && utf8.RuneCountInString(clean) <= MaxText
}

// Check cleans the answer and says which field is wrong, or "".
func (a *Answer) Check() string {
	if a.Decision != Approved && a.Decision != Rejected {
		return "decision"
	}
	if a.Reason != nil && (a.Decision != Rejected || !slices.Contains(Reasons, *a.Reason)) {
		return "reason_code"
	}
	var ok bool
	if a.Comment, ok = Text(a.Comment); !ok {
		return "comment"
	}
	return ""
}

// Outcome is what an answer does with somebody who is still in the column (E6). Target is empty when nobody moves.
func Outcome(decision string, column Column, stages []Stage, from string) (outcome, target string) {
	here := slices.IndexFunc(stages, func(stage Stage) bool { return stage.ID == from })
	if decision == Rejected {
		if column.OnNo != nil && !column.OnNo.Off {
			if back := slices.IndexFunc(stages, func(stage Stage) bool { return stage.ID == column.OnNo.To }); back >= 0 && back < here {
				return Returned, stages[back].ID
			}
		}
		return Stayed, ""
	}
	// Hiring is always somebody's decision, and so is moving when the approval was turned off meanwhile.
	if here < 0 || here+1 >= len(stages) || stages[here+1].Placement || !column.Asks() || column.Approval.Mode != ModeAuto {
		return Proposed, ""
	}
	return Moved, stages[here+1].ID
}
