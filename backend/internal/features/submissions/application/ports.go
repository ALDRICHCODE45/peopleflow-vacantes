// Package application sends candidates to a company's client (client-approval-v1 §3).
package application

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var (
	ErrDisabled            = errors.New("client submissions are disabled")
	ErrInvalidRequest      = errors.New("invalid submission request")
	ErrNotFound            = errors.New("vacancy or client not found")
	ErrBatchExists         = errors.New("batch id already used with other content")
	ErrUnauthenticated     = errors.New("user is not active")
	ErrForbidden           = errors.New("member may not send")
	ErrTeamAccessEnded     = errors.New("team access ended")
	ErrCompanyInactive     = errors.New("company was deleted")
	ErrCompanyNotActive    = errors.New("company is not active")
	ErrNotPublished        = errors.New("vacancy has no process")
	ErrWithdrawNotAllowed  = errors.New("submission cannot be withdrawn")
	ErrSubmissionWithdrawn = errors.New("submission is withdrawn")
	ErrUndoNotPossible     = errors.New("something happened after the advance")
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
	ReasonOwnContact     = "own_contact"
	ReasonNeedsPending   = "needs_pending" // They lack what their column needs. Sending skips nothing (process-locks-v1 K9).
	StatusSent           = "sent"
	StatusWithdrawn      = "withdrawn"
	AuthorRecruiter      = "recruiter"
	ConsentInformed      = "candidate_informed"
	ConsentExplicit      = "explicit_consent"
	CVSourceCandidate    = "candidate"
	CVSourceCompany      = "company"
	purposeApproval      = "approval"
	maxContacts          = 20
	MaxCandidates        = 50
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
	// AwaitsClient is a column where people wait for the client: whoever is already there is sent without moving.
	AwaitsClient bool
	// ReturnTo is the earlier column where somebody goes when the client says no. Empty: they stay.
	ReturnTo string
	// StayIn is the step where they stay when the client says no. Empty: the one they had.
	StayIn string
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
	// PutBack undoes a move: it may go over several columns, which Move refuses.
	PutBack(ctx context.Context, candidate *Candidate, stage string) error
	// Step leaves them in a step of their column, when it is still there.
	Step(ctx context.Context, candidate *Candidate, step string) error
}

// Board opens the vacancy with the board's own authorization and locks, and commits when fn returns nil.
type Board interface {
	Mutate(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(context.Context, Vacancy) error) error
	// Read opens it with the same authorization and writes nothing; a finished process can still be read.
	Read(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(context.Context, pgx.Tx) error) error
}

// Automation opens a vacancy for what the system does on its own, with the board's locks and no person to authorize.
// A finished process is reported to fn, which must not move anybody in it.
type Automation interface {
	AsSystem(ctx context.Context, company, vacancy uuid.UUID, fn func(ctx context.Context, v Vacancy, finished bool) error) error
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

// Preview is what the client would read about one candidate if everything were shared. The recruiter decides what is.
type Preview struct {
	ParticipationID uuid.UUID `json:"participation_id"`
	Disclosed       Disclosed `json:"disclosed"`
	HasCV           bool      `json:"has_cv"`
}

type Sender interface {
	// Preview writes nothing. Candidates that are not of this vacancy, or are discarded, are left out.
	Preview(ctx context.Context, company, actor, vacancy uuid.UUID, participations []uuid.UUID) ([]Preview, error)
	Send(ctx context.Context, company, actor, vacancy uuid.UUID, batch Batch) (Result, error)
}

// Desk is the recruiter's side of what was already sent.
type Desk interface {
	List(ctx context.Context, company, actor, vacancy uuid.UUID) (Overview, error)
	Detail(ctx context.Context, company, actor, vacancy, submission uuid.UUID) (SubmissionDetail, error)
	Withdraw(ctx context.Context, company, actor, vacancy, submission uuid.UUID) (SubmissionDetail, error)
	UndoAdvance(ctx context.Context, company, actor, vacancy, submission uuid.UUID) (SubmissionDetail, error)
	Messages(ctx context.Context, company, actor, vacancy, submission uuid.UUID) ([]Message, error)
	SendMessage(ctx context.Context, company, actor, vacancy, submission uuid.UUID, body string) (Message, error)
}

// Client is who asked for the vacancy: a client or an internal area.
type Client struct {
	ID   uuid.UUID `json:"id"`
	Kind string    `json:"kind"`
	Name string    `json:"name"`
}

// Overview is everything the board needs to offer a send and to follow the earlier ones.
type Overview struct {
	Items []SubmissionItem `json:"items"`
	// Client is nil when the vacancy does not say who asked for it: nothing can be sent until it does.
	Client         *Client `json:"client"`
	SendingEnabled bool    `json:"sending_enabled"`
}

// SubmissionItem is one submission in the list.
type SubmissionItem struct {
	ID               uuid.UUID       `json:"id"`
	ParticipationID  uuid.UUID       `json:"participation_id"`
	BatchID          uuid.UUID       `json:"batch_id"`
	Status           string          `json:"status"`
	CandidateName    string          `json:"candidate_name"`
	SentBy           uuid.UUID       `json:"sent_by"`
	SentByName       string          `json:"sent_by_name"`
	SentAt           time.Time       `json:"sent_at"`
	DueAt            *time.Time      `json:"due_at"`
	Recipients       []Recipient     `json:"recipients"`
	FirstViewedAt    *time.Time      `json:"first_viewed_at"`
	DecidedByContact *uuid.UUID      `json:"decided_by_contact"`
	DecidedByName    *string         `json:"decided_by_name"`
	DecidedAt        *time.Time      `json:"decided_at"`
	ReasonCode       *string         `json:"decision_reason_code"`
	Comment          *string         `json:"decision_comment"`
	EffectiveAt      *time.Time      `json:"effective_at"`
	Outcome          json.RawMessage `json:"outcome"`
	HasUnanswered    bool            `json:"has_unanswered_messages"`
	// What the client said about the whole group.
	AvailabilityDays []string `json:"availability_days"`
	ClientNote       *string  `json:"client_note"`
	AutoAdvance      bool     `json:"auto_advance"`
}

type Recipient struct {
	ContactID     uuid.UUID  `json:"contact_id"`
	FullName      string     `json:"full_name"`
	FirstViewedAt *time.Time `json:"first_viewed_at"`
	// Undelivered: the invitation bounced or could not be sent, and they have not come in any other way.
	Undelivered bool `json:"undelivered"`
}

// SubmissionDetail adds the full data to SubmissionItem.
type SubmissionDetail struct {
	SubmissionItem
	Disclosed         json.RawMessage `json:"disclosed"`
	ChecklistSnapshot json.RawMessage `json:"checklist_snapshot"`
	RecruiterNote     *string         `json:"recruiter_note"`
	Version           int64           `json:"version"`
}

type Message struct {
	ID         uuid.UUID `json:"id"`
	AuthorKind string    `json:"author_kind"`
	AuthorID   uuid.UUID `json:"author_id"`
	AuthorName string    `json:"author_name"`
	Body       string    `json:"body"`
	CreatedAt  time.Time `json:"created_at"`
}

// Purpose is the only one delivery 1 sends.
func Purpose() string { return purposeApproval }
