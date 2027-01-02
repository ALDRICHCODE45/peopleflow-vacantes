// Package board owns recruiter participation views and stage movement rules.
package board

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"strconv"
	"strings"
	"time"

	intake "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/v2"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/processfield"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/stageneeds"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var (
	ErrNotFound             = errors.New("participation not found")
	ErrTeamAccessEnded      = errors.New("team access ended")
	ErrInvalidRequest       = errors.New("invalid movement request")
	ErrValidation           = errors.New("invalid stage movement")
	ErrPreconditionRequired = errors.New("participation precondition required")
	ErrVersionConflict      = errors.New("participation version conflict")
	ErrVersionOverflow      = errors.New("participation version overflow")
	ErrUnauthenticated      = errors.New("unauthenticated")
	ErrForbidden            = errors.New("forbidden")
	ErrCompanyInactive      = errors.New("company inactive")
	ErrCompanyNotActive     = errors.New("company not active")
	ErrStageSkip            = errors.New("stage skip not allowed")
	ErrPlacementExit        = errors.New("placement exit reason required")
	ErrNotPublished         = errors.New("vacancy not published")
	ErrTooLarge             = errors.New("board too large")
	ErrStorageUnavailable   = errors.New("CV storage unavailable")
	// ErrStageNeedsForbidden is skipping what a column needs without answering for the vacancy (process-locks-v1 K4).
	ErrStageNeedsForbidden = errors.New("cannot skip what the column needs")
)

type Stage struct {
	ID    string `json:"id"`
	Kind  string `json:"kind"`
	Name  string `json:"name"`
	Count int    `json:"count"`
}
type RetiredStage struct {
	ID       string `json:"id"`
	Kind     string `json:"kind"`
	Name     string `json:"name"`
	Position int    `json:"-"`
}

// ProcessFinished carries the jobs-owned view without importing that feature.
type ProcessFinished struct {
	Lifecycle json.RawMessage `json:"lifecycle"`
}

func (e *ProcessFinished) Error() string { return "process finished" }

type Pipeline struct {
	Retired  []RetiredStage
	Stages   []Stage
	Exit     Stage
	Required *int64
}

// StageKind is the kind of a progression stage of this pipeline, "" for any other id (the exit stage included).
func (p Pipeline) StageKind(id string) string {
	for _, stage := range p.Stages {
		if stage.ID == id {
			return stage.Kind
		}
	}
	return ""
}

// VacancyContext holds the authoring row lock until the surrounding transaction
// ends, sharing the same authorization and configuration rules as draft saves.
type VacancyContext interface {
	Lifecycle(context.Context, pgx.Tx, uuid.UUID) (json.RawMessage, error)
	Screening([]byte) (intake.Screening, error)
	DeliverySummary(context.Context, pgx.Tx, uuid.UUID) (string, int64, int64, error)
	RecordDelivery(context.Context, pgx.Tx, uuid.UUID, uuid.UUID, uuid.UUID, time.Time) error
	Load(context.Context, pgx.Tx, uuid.UUID, uuid.UUID, uuid.UUID) (Pipeline, error)
	// LoadSystem takes the same vacancy lock for a write of the system, which belongs to no team.
	LoadSystem(context.Context, pgx.Tx, uuid.UUID, uuid.UUID) (Pipeline, error)
	// MayEditProcess is the owner, the responsible or, in a shared team, any of its recruiters.
	MayEditProcess(ctx context.Context, tx pgx.Tx, company, actor, vacancy uuid.UUID) (bool, error)
	// ChecklistsDone is who meets everything required, of those in a column that reviews the checklist. The others are not in it.
	ChecklistsDone(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID, items []*Item) (map[uuid.UUID]bool, error)
	// ChecklistsAnswered is who has a definitive verdict for everything required: met or not met, never unknown.
	ChecklistsAnswered(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID, items []*Item) (map[uuid.UUID]bool, error)
}
type Person struct {
	ID       uuid.UUID `json:"id"`
	FullName string    `json:"full_name"`
}
type Candidate struct {
	ID       uuid.UUID `json:"id"`
	FullName string    `json:"full_name"`
	Kind     string    `json:"kind"`
}
type AddedBy struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
}
type CV struct {
	ID     uuid.UUID `json:"id"`
	Name   string    `json:"name"`
	Source string    `json:"source"`
}

type CVMetadata struct {
	FileName   string    `json:"file_name"`
	UploadedAt time.Time `json:"uploaded_at"`
}
type Substate struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	// StageID is the column that it belongs to.
	StageID string `json:"stage_id"`
}

// ItemProfile is the board's profile: the shared snapshot projection plus the
// professional title frozen at application time (live company record for
// manual intakes; company corrections win; null for legacy copies). The talent
// base keeps the title top-level instead, so it does not use this type.
type ItemProfile struct {
	Profile
	ProfessionalTitle *string `json:"professional_title"`
}

type Item struct {
	CorrectedFields  []string          `json:"corrected_fields"`
	Profile          ItemProfile       `json:"profile"`
	ScreeningAnswers []ScreeningAnswer `json:"screening_answers"`
	SubstateID       *string           `json:"substate_id"`
	ID               uuid.UUID         `json:"id"`
	StageID          string            `json:"stage_id"`
	Version          string            `json:"version"`
	ETag             string            `json:"etag"`
	Candidate        Candidate         `json:"candidate"`
	AddedBy          *AddedBy          `json:"added_by"`
	AppliedAt        time.Time         `json:"applied_at"`
	Source           string            `json:"source"`
	CV               CV                `json:"cv"`
	MovedAt          time.Time         `json:"moved_at"`
	Discard          *Discard          `json:"discard"`
	// CarriedFromParticipationID is the source participation of a row carried into a
	// replacement (replacement-processes-v1, «Carried candidates»); null for any other row.
	CarriedFromParticipationID *uuid.UUID          `json:"carried_from_participation_id"`
	ExpectedSalary             *ItemExpectedSalary `json:"expected_salary"`
	// recruiter-inbox-v1 C9: the rule of the metrics, in the board and the detail; the answer to a write has neither.
	BusinessDaysInStage int `json:"business_days_in_stage"`
	// StageSince is when they came to the column where they are. MovedAt is the last thing somebody did to them: a change of step
	// counts there and does not count here (column-questions-v1 §4). Absent for whoever left and in the answer to a write.
	StageSince *time.Time `json:"stage_since,omitempty"`
	Stalled    bool       `json:"stalled"`
	// column-questions-v1 N7. The answer to a write says it only when it is so.
	SeenByClient bool `json:"seen_by_client"`
	// TeamDeclined is the no that brought them back to this column, while nobody did anything else. Absent otherwise.
	TeamDeclined *ItemDeclined `json:"team_declined,omitempty"`
	// column-questions-v1 §2.4. Absent when nothing is asked of the team in this stay; the answer to a write has none.
	Approval *ItemApproval `json:"approval,omitempty"`
	// column-questions-v1 §3.2. Absent when their column has no interview or they already have it; the answer to a write has none.
	InterviewDue *InterviewDue `json:"interview_due,omitempty"`
	// process-locks-v1 K7. Absent when nothing is needed to leave their column.
	Needs []stageneeds.Need `json:"needs,omitempty"`
}

// Since orders a column: a change of step leaves everybody where they were.
func (i Item) Since() time.Time {
	if i.StageSince != nil {
		return *i.StageSince
	}
	return i.MovedAt
}

// InterviewDue is the interview that the column asks for and nobody has put a time to.
type InterviewDue struct {
	With string `json:"with"`
}

// ItemApproval is what is asked to the team about somebody, or what was answered.
type ItemApproval struct {
	ID     uuid.UUID `json:"id"`
	Status string    `json:"status"`
	// Answerer is who was chosen and may answer. Null: the owners.
	Answerer *string   `json:"answerer_name"`
	Note     *string   `json:"note"`
	AskedAt  time.Time `json:"asked_at"`
	DueAt    time.Time `json:"due_at"`
	Late     bool      `json:"late"`
	// Settled is that the answer already took effect: until then they may be about to move.
	Settled    bool    `json:"settled"`
	AnsweredBy *string `json:"answered_by_name"`
	ReasonCode *string `json:"reason_code"`
	Comment    *string `json:"comment"`
	// Question is true while the approver asked something and nobody replied yet (§2.5).
	Question bool `json:"question,omitempty"`
	// Messages are the questions and replies (§2.5), only in the detail, where they are always a list.
	Messages []ApprovalMessage `json:"messages,omitzero"`
}

// ApprovalMessage is one question or reply, as the detail shows it.
type ApprovalMessage struct {
	ID        uuid.UUID `json:"id"`
	Side      string    `json:"side"`
	Author    string    `json:"author_name"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"created_at"`
}

// ItemDeclined is who of the team said no, and why.
type ItemDeclined struct {
	ApprovalID uuid.UUID `json:"approval_id"`
	By         string    `json:"by_name"`
	Reason     *string   `json:"reason_code"`
	Comment    *string   `json:"comment"`
}

// TeamAnswer is whose yes or no moved somebody.
type TeamAnswer struct {
	Decision string `json:"decision"`
	By       string `json:"by_name"`
	// Why, for whoever follows them: the reason only with a no, the comment with either.
	Reason  *string `json:"reason_code"`
	Comment *string `json:"comment"`
}

type ItemExpectedSalary struct {
	Amount   int    `json:"amount"`
	Currency string `json:"currency"`
	Period   string `json:"period"`
	Basis    string `json:"basis"`
}
type Coverage struct {
	Covered               int64      `json:"covered"`
	Required              *int64     `json:"required"`
	FullCoverageReachedAt *time.Time `json:"full_coverage_reached_at"`
}
type Delivery struct {
	State     string `json:"state"`
	Delivered int64  `json:"delivered"`
	Target    int64  `json:"target"`
}
type Board struct {
	Lifecycle        json.RawMessage   `json:"lifecycle"`
	ScreeningFilters []ScreeningFilter `json:"screening_filters"`
	RetiredStages    []RetiredStage    `json:"retired_stages"`
	Delivery         Delivery          `json:"delivery"`
	Substates        []Substate        `json:"substates"`
	Stages           []Stage           `json:"stages"`
	Exit             Stage             `json:"exit"`
	Coverage         Coverage          `json:"coverage"`
	Participations   []Item            `json:"participations"`
	// ApprovalStageIDs are the columns that ask somebody of the team (column-questions-v1 §2). Absent when there is none.
	ApprovalStageIDs []string `json:"approval_stage_ids,omitempty"`
	// ClientStageIDs are the columns where people wait for the client: whoever is there and was not sent has to be. Absent when there is none.
	ClientStageIDs []string `json:"client_stage_ids,omitempty"`
	// CanSkipNeeds is whether who looks may move somebody without what their column needs (process-locks-v1 K4). Absent when no or nothing is needed.
	CanSkipNeeds bool `json:"can_skip_needs,omitempty"`
	// What the company writes of each person here: only what they are, never a value (process-fields-v1 §4).
	Fields []processfield.Field `json:"fields,omitempty"`
}
type Move struct {
	ToStageID           string
	PlacementExitReason string
	// SkipReason is why they move without what their column needs. Ignored when they lack nothing.
	SkipReason string
	// PutsBack is an undo: they return to the column they were taken from, however far it is. No request can say it.
	PutsBack bool
	// Configured: their column stopped being in the process, and somebody chose this one for them (vacancy-process-v1 P5).
	Configured bool
}
type Moved struct {
	Delivery Delivery `json:"delivery"`
	Item
	Coverage Coverage `json:"coverage"`
	// Lifecycle is the process view after a Placement departure (replacement-processes-v1 D7); absent otherwise.
	Lifecycle json.RawMessage `json:"lifecycle,omitempty"`
}

// Actor of a history entry. The system has no id: ID is null in JSON.
type Actor struct {
	Kind     string     `json:"kind"`
	ID       *uuid.UUID `json:"id"`
	FullName string     `json:"full_name"`
}
type Entry struct {
	FromSubstateID   *string   `json:"from_substate_id"`
	FromSubstateName *string   `json:"from_substate_name"`
	ToSubstateID     *string   `json:"to_substate_id"`
	ToSubstateName   *string   `json:"to_substate_name"`
	Kind             string    `json:"kind"`
	FromStageID      *string   `json:"from_stage_id"`
	ToStageID        string    `json:"to_stage_id"`
	Hire             bool      `json:"hire"`
	Departure        bool      `json:"departure"`
	Actor            Actor     `json:"actor"`
	At               time.Time `json:"at"`
	// Automation is the rule that moved them, when it was one (automations-v1 §5).
	Automation       *Automation `json:"-"`
	Reason           *Reason     `json:"-"`
	Comment          *string     `json:"-"`
	CandidateMessage *string     `json:"-"`
	ClientAnswer     *string     `json:"-"`
	TeamAnswer       *TeamAnswer `json:"-"`
	Skipped          *Skipped    `json:"-"`
}

// Skipped is what they lacked when somebody moved them anyway, and why (process-locks-v1 §3).
type Skipped struct {
	Needs  []string `json:"needs"`
	Reason string   `json:"reason"`
}
type Automation struct {
	RunID   string `json:"run_id"`
	Trigger string `json:"trigger"`
	// CanUndo is false once anything else happened to them.
	CanUndo bool `json:"can_undo"`
}
type History struct {
	Items []Entry `json:"items"`
}
type Answer struct {
	OptionID string  `json:"option_id,omitempty"`
	Label    string  `json:"label,omitempty"`
	Text     *string `json:"text,omitempty"`
}
type Screening struct {
	QuestionID string `json:"question_id"`
	Prompt     string `json:"prompt"`
	Type       string `json:"type"`
	Answer     Answer `json:"answer"`
}
type Detail struct {
	Item
	PlacementCredit  *PlacementCredit   `json:"placement_credit"`
	Can              CreditCapabilities `json:"can"`
	Screening        []Screening        `json:"screening"`
	Comment          *string            `json:"comment"`
	CandidateMessage *string            `json:"candidate_message"`
	Contact          Contact            `json:"contact"`
	Original         json.RawMessage    `json:"original"`
	OriginalCV       *CVMetadata        `json:"original_cv"`
	// Record is what the company wrote about a candidate it added; null for whoever applied, whose own profile is not read.
	Record json.RawMessage `json:"record"`
	// What the company writes of them here, with what it says (process-fields-v1 §4).
	Fields []FilledField `json:"fields,omitempty"`
}

// Contact is every available way to reach the candidate, shown only on the
// participation detail: the company record for manual candidates, the account
// email and profile phone with company corrections for organic ones (including reuse).
type Contact struct {
	Email *string `json:"email"`
	Phone *string `json:"phone"`
}
type File struct {
	// CompanyCorrected is internal download provenance, never a public filename or key.
	CompanyCorrected  bool
	Name, ContentType string
	Size              int64
	Reader            io.ReadCloser
}
type Store interface {
	SetSubstate(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, uuid.UUID, string, bool, []byte) (Moved, error)
	Board(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) (Board, error)
	Move(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, uuid.UUID, string, bool, []byte) (Moved, error)
	Discard(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, uuid.UUID, string, bool, []byte) (Moved, error)
	Recover(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, uuid.UUID, string, bool, []byte) (Moved, error)
	History(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, uuid.UUID) (History, error)
	Detail(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, uuid.UUID) (Detail, error)
	File(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, uuid.UUID) (File, error)
}

// OriginalFileReader is separate so existing read-only adapters remain usable.
type OriginalFileReader interface {
	OriginalFile(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, uuid.UUID) (File, error)
}
type JSONDecoder func([]byte) (any, error)

func DecodeMove(body []byte, decode JSONDecoder) (Move, error) {
	value, err := decode(body)
	if err != nil {
		return Move{}, ErrInvalidRequest
	}
	root, ok := value.(map[string]any)
	if !ok {
		return Move{}, ErrInvalidRequest
	}
	for k := range root {
		if k != "to_stage_id" && k != "placement_exit_reason" && k != "skip_reason" {
			return Move{}, ErrInvalidRequest
		}
	}
	target, ok := root["to_stage_id"].(string)
	if !ok {
		return Move{}, ErrInvalidRequest
	}
	id, err := uuid.Parse(target)
	if err != nil || id == uuid.Nil {
		return Move{}, ErrInvalidRequest
	}
	m := Move{ToStageID: id.String()}
	m.PlacementExitReason, err = decodePlacementExitReason(root)
	if err != nil {
		return Move{}, err
	}
	if raw, present := root["skip_reason"]; present {
		text, _ := raw.(string)
		var ok bool
		if m.SkipReason, ok = stageneeds.Reason(text); !ok {
			return Move{}, ErrInvalidRequest
		}
	}
	return m, nil
}
func ValidateMove(stages []Stage, from string, m Move) (hire, departure bool, err error) {
	current, target := -1, -1
	for i, s := range stages {
		if s.ID == from {
			current = i
		}
		if s.ID == m.ToStageID {
			target = i
		}
	}
	if current >= 0 && (stages[current].Kind != "placement" || current == target) && m.PlacementExitReason != "" {
		return false, false, ErrInvalidRequest
	}
	if m.Configured {
		if current >= 0 || target < 0 || stages[target].Kind == "placement" {
			return false, false, ErrValidation
		}
		return false, false, nil
	}
	if current < 0 || target < 0 || current == target {
		return false, false, ErrValidation
	}
	if target > current+1 && !m.PutsBack {
		return false, false, ErrStageSkip
	}
	if err := ValidatePlacementExit(stages[current].Kind == "placement", m.PlacementExitReason); err != nil {
		return false, false, err
	}
	return stages[target].Kind == "placement", stages[current].Kind == "placement", nil
}

// ValidatePlacementExit is shared by moves and discard. The decoded reason
// reaches the store request for transactional credit exit handling.
func ValidatePlacementExit(leaving bool, reason string) error {
	if leaving && reason == "" {
		return ErrPlacementExit
	}
	if !leaving && reason != "" {
		return ErrInvalidRequest
	}
	if reason != "" && reason != "moved_by_mistake" && reason != "candidate_left" {
		return ErrInvalidRequest
	}
	return nil
}
func decodePlacementExitReason(root map[string]any) (string, error) {
	raw, present := root["placement_exit_reason"]
	if !present {
		return "", nil
	}
	reason, ok := raw.(string)
	if !ok || reason != "moved_by_mistake" && reason != "candidate_left" {
		return "", ErrInvalidRequest
	}
	return reason, nil
}
func ETag(id uuid.UUID, version int64) string {
	digest := sha256.Sum256([]byte("process-participation:r1:" + id.String() + ":" + strconv.FormatInt(version, 10)))
	return `"pm1-` + base64.RawURLEncoding.EncodeToString(digest[:]) + `"`
}
func CheckIfMatch(issued, value string, present bool) error {
	if !present {
		return ErrPreconditionRequired
	}
	raw := strings.Trim(value, " \t")
	if len(raw) < 3 || raw[0] != '"' || raw[len(raw)-1] != '"' {
		return ErrInvalidRequest
	}
	for i := 1; i < len(raw)-1; i++ {
		if raw[i] < 0x21 || raw[i] == '"' || raw[i] == 0x7f || raw[i] == ',' {
			return ErrInvalidRequest
		}
	}
	if raw != issued {
		return ErrVersionConflict
	}
	return nil
}
