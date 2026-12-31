// Package application is the yes or no of somebody of the company about each person of a column (column-questions-v1 §2).
package application

import (
	"context"
	"errors"
	"io"
	"slices"
	"strings"
	"time"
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

	SideApprover  = "approver"
	SideRecruiter = "recruiter"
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
	// ErrStorageUnavailable is that the CV cannot be opened now.
	ErrStorageUnavailable = errors.New("cv storage unavailable")
	ErrNotAsked           = errors.New("nobody approves in that column")
	ErrClosed             = errors.New("approval is closed")
	ErrCannotUndo         = errors.New("approval cannot be undone")
	ErrMessageConflict    = errors.New("message id already used")
)

// ProcessFinished carries how the vacancy ended, as the board says it.
type ProcessFinished struct{ Lifecycle any }

func (*ProcessFinished) Error() string { return "vacancy process is finished" }

// Answered says who was first (E7).
type Answered struct{ By, Decision string }

func (*Answered) Error() string { return "approval already answered" }

type Stage struct {
	ID, Name  string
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
	// PutBack undoes a move: it may go over several columns, which Move refuses.
	PutBack(ctx context.Context, person *Person, stage string) error
	// Read is what whoever answers sees of somebody locked. Never how to reach them nor what they want to earn (§2.3).
	Read(ctx context.Context, person *Person) (Candidate, error)
	// File opens the CV of somebody and records who reads it.
	File(ctx context.Context, reader uuid.UUID, person *Person) (File, error)
}

// Candidate is a person as whoever answers sees them. The board and the checklist own the shapes inside.
type Candidate struct {
	Participation    uuid.UUID `json:"participation_id"`
	Name             string    `json:"full_name"`
	Profile          any       `json:"profile"`
	CV               string    `json:"cv_name"`
	Screening        any       `json:"screening"`
	ScreeningAnswers any       `json:"screening_answers"`
	Criteria         any       `json:"criteria"`
	Marks            any       `json:"marks"`
}

type File struct {
	Name, ContentType string
	Size              int64
	Reader            io.ReadCloser
}

// Reading is one request, whole.
type Reading struct {
	ID      uuid.UUID `json:"id"`
	Status  string    `json:"status"`
	Vacancy struct {
		ID     uuid.UUID `json:"id"`
		Title  string    `json:"title"`
		Client *string   `json:"client_name"`
	} `json:"vacancy"`
	Stage     string    `json:"stage_name"`
	Candidate Candidate `json:"candidate"`
	Note      *string   `json:"note"`
	AskedBy   *string   `json:"asked_by_name"`
	AskedAt   time.Time `json:"asked_at"`
	DueAt     time.Time `json:"due_at"`
	Late      bool      `json:"late"`
	Answer    *struct {
		Decision string    `json:"decision"`
		Reason   *string   `json:"reason_code"`
		Comment  *string   `json:"comment"`
		By       string    `json:"by_name"`
		At       time.Time `json:"at"`
		ActsAt   time.Time `json:"acts_at"`
		// Outcome is what it did; null until it takes effect.
		Outcome *string `json:"outcome"`
	} `json:"answer"`
	CanUndo  bool             `json:"can_undo"`
	Messages []ReadingMessage `json:"messages"`
}

// ReadingMessage is one question or reply, as whoever reads it sees it.
type ReadingMessage struct {
	ID        uuid.UUID `json:"id"`
	Side      string    `json:"side"`
	Author    string    `json:"author_name"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"created_at"`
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

// Body is a required text, trimmed. Empty or over the limit is not ok.
func Body(raw string) (string, bool) {
	clean := strings.TrimSpace(raw)
	if clean == "" {
		return "", false
	}
	return clean, utf8.ValidString(clean) && !strings.ContainsRune(clean, 0) && utf8.RuneCountInString(clean) <= MaxText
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
