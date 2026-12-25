// Package application sends candidates to a company's client (client-approval-v1 §3).
package application

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var (
	ErrDisabled         = errors.New("client submissions are disabled")
	ErrInvalidRequest   = errors.New("invalid submission request")
	ErrNotFound         = errors.New("vacancy or client not found")
	ErrBatchExists      = errors.New("batch id already used with other content")
	ErrUnauthenticated  = errors.New("user is not active")
	ErrForbidden        = errors.New("member may not send")
	ErrTeamAccessEnded  = errors.New("team access ended")
	ErrCompanyInactive  = errors.New("company was deleted")
	ErrCompanyNotActive = errors.New("company is not active")
	ErrNotPublished     = errors.New("vacancy has no process")
)

// ProcessFinished carries the vacancy's own lifecycle view, as the board does.
type ProcessFinished struct {
	Lifecycle json.RawMessage `json:"lifecycle"`
}

func (e *ProcessFinished) Error() string { return "process finished" }

type Field struct{ Field, Code string }

// Invalid names every request field that failed.
type Invalid struct{ Fields []Field }

func (e *Invalid) Error() string { return "invalid submission fields" }

// Reasons a candidate stops the whole batch.
const (
	ReasonNotFound       = "not_found"
	ReasonDiscarded      = "discarded"
	ReasonAlreadySent    = "submission_open"
	ReasonStageSkip      = "stage_skip"
	ReasonPlacement      = "placement"
	ReasonInvalidStage   = "invalid_stage"
	ReasonChecklistItem  = "checklist_changed"
	StatusSent           = "sent"
	ConsentInformed      = "candidate_informed"
	ConsentExplicit      = "explicit_consent"
	CVSourceCandidate    = "candidate"
	CVSourceCompany      = "company"
	purposeApproval      = "approval"
	maxContacts          = 20
	maxCandidates        = 50
	maxChecklistCriteria = 50
)

type Rejection struct {
	ParticipationID uuid.UUID `json:"participation_id"`
	Reason          string    `json:"reason"`
}

// Rejected is an all-or-nothing send that wrote nothing.
type Rejected struct{ Items []Rejection }

func (e *Rejected) Error() string { return "some candidates cannot be sent" }

type Stage struct {
	ID        string
	Placement bool
}

type CV struct {
	Source string
	ID     uuid.UUID
}

// Person is what the company knows about a candidate. It never comes from the request.
type Person struct {
	FullName                                      string
	Title, Company, Location, Years, Email, Phone *string
	CV                                            *CV
}

type Candidate struct {
	ID        uuid.UUID
	StageID   string
	Discarded bool
	Person    Person
}

// Vacancy is one locked vacancy inside the board's transaction.
type Vacancy interface {
	Tx() pgx.Tx
	Stages() []Stage
	// Lock returns ErrNotFound for a participation of another process.
	Lock(ctx context.Context, participation uuid.UUID) (*Candidate, error)
	// Move is the ordinary board move: history, delivery, audit and notifications included.
	Move(ctx context.Context, candidate *Candidate, stage string) error
}

// Board opens the vacancy with the board's own authorization and locks, and commits when fn returns nil.
type Board interface {
	Mutate(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(context.Context, Vacancy) error) error
}

type Sent struct {
	ID              uuid.UUID `json:"id"`
	ParticipationID uuid.UUID `json:"participation_id"`
	Status          string    `json:"status"`
	SentFromStageID uuid.UUID `json:"sent_from_stage_id"`
	AwaitingStageID uuid.UUID `json:"awaiting_stage_id"`
}

type Result struct {
	BatchID     uuid.UUID `json:"batch_id"`
	Submissions []Sent    `json:"submissions"`
}

type Sender interface {
	Send(ctx context.Context, company, actor, vacancy uuid.UUID, batch Batch) (Result, error)
}

// Purpose is the only one delivery 1 sends.
func Purpose() string { return purposeApproval }
