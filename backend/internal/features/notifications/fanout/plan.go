// Package fanout turns captured notification_events into per-recipient
// notifications (notifications-v1 D4–D11): an ordered rule-based recipient
// resolver over current data, the candidate-visible status rule, group keys in
// the America/Mexico_City date, and the in-process claim loop.
package fanout

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"
	_ "time/tzdata" // America/Mexico_City must resolve in minimal containers

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/domain"
	"github.com/google/uuid"
)

// TimeZone is the business time zone of grouped dates (D11).
const TimeZone = "America/Mexico_City"

// RelationRole is the reserved stage-3 relation (D5): every company member
// with Rule.Role, in-app only. Stage 1 enables no role rule.
const RelationRole domain.Relation = "role"

// ErrRelationNotEnabled: a rule names a relation stage 1 does not resolve.
var ErrRelationNotEnabled = errors.New("notification relation not enabled")

// Event is one claimed notification_events row (ids/enums only).
type Event struct {
	ID              uuid.UUID
	CompanyID       uuid.UUID
	EventType       string
	ActorUserID     *uuid.UUID
	JobID           uuid.UUID
	ParticipationID *uuid.UUID
	SubjectUserID   *uuid.UUID
	Payload         map[string]any
	OccurredAt      time.Time
}

// Notification is one row to insert (immediate type, D21 dedupe).
type Notification struct {
	ID              uuid.UUID
	RecipientUserID uuid.UUID
	RecipientKind   domain.RecipientKind
	Reason          domain.Relation
	CompanyID       *uuid.UUID // nil for candidate recipients
	Type            domain.Type
	GroupKey        string
	JobID           uuid.UUID
	ParticipationID *uuid.UUID
	ActorUserID     *uuid.UUID
	SourceEventID   uuid.UUID
	Payload         map[string]any
}

// Directory reads current data inside the fan-out tx (§Recipients). Member
// answers are already filtered to non-stakeholder members of the event's
// company with the company not deleted (D6).
type Directory interface {
	Team(ctx context.Context, company, job uuid.UUID) ([]uuid.UUID, error)
	ActiveAssignee(ctx context.Context, company, job, user uuid.UUID) (bool, error)
	Member(ctx context.Context, company, user uuid.UUID) (bool, error)
	// Candidate is the account of the participation; nil for a manual one.
	Candidate(ctx context.Context, job, participation uuid.UUID) (*uuid.UUID, error)
	// Sender returns the batch sender (subject_user_id) when they can still
	// open the vacancy, or the active responsible as fallback, or nil.
	Sender(ctx context.Context, company, job, subject uuid.UUID) (*uuid.UUID, error)
	// MoveCause says whose answer made the system move somebody (column-questions-v1 §2.6): whoever is in charge, or the
	// client, with who had sent them. Neither: a rule.
	MoveCause(ctx context.Context, participation, to uuid.UUID, at time.Time) (MoveCause, error)
	// Approver returns the chosen one of the vacancy while they are an active owner or recruiter, or every active owner
	// when nobody is chosen (§2.5).
	Approver(ctx context.Context, company, job uuid.UUID) ([]uuid.UUID, error)
	// WaitingApproval is what waits for a yes or a no about somebody in a column; nil, nothing.
	WaitingApproval(ctx context.Context, participation, stage uuid.UUID) (*uuid.UUID, error)
}

// MoveCause is why the system moved somebody.
type MoveCause struct {
	Team bool
	// SentBy is who sent them to the client that answered; nil when it was not the client.
	SentBy *uuid.UUID
}

// VisibleStatus is the candidate-visible status (`submitted | in_process |
// closed`) of a stage of the job: CandidateStatus with the process's initial
// stage, injected by the composition root (D7).
type VisibleStatus interface {
	Status(job, stage uuid.UUID, discarded bool) string
}

// Rule is one ordered (type → relation) resolver rule (D5). Role is used only
// by RelationRole.
type Rule struct {
	Type     domain.Type
	Relation domain.Relation
	Role     string
}

// Stage1Rules is one rule per captured type, with the relation of the type
// table (scheduled types are resolved by the scheduler).
func Stage1Rules() []Rule {
	var out []Rule
	for _, s := range domain.Types() {
		if !s.Scheduled {
			out = append(out, Rule{Type: s.Type, Relation: s.Relation})
		}
	}
	return out
}

// Planner computes the notifications of one event.
type Planner struct {
	Rules    []Rule
	Status   VisibleStatus
	Location *time.Location
	NewID    func() uuid.UUID
}

// NewPlanner builds the stage-1 planner.
func NewPlanner(status VisibleStatus) Planner {
	loc, err := time.LoadLocation(TimeZone)
	if err != nil {
		panic(err) // tzdata is embedded
	}
	return Planner{Rules: Stage1Rules(), Status: status, Location: loc, NewID: func() uuid.UUID { return uuid.Must(uuid.NewV7()) }}
}

// Plan returns the rows for e: for each notification type the event yields,
// every rule of that type in order, actor excluded, recipients de-duplicated
// per type (the first rule gives the reason). A non-notifiable event or one
// without recipients yields nothing.
func (p Planner) Plan(ctx context.Context, dir Directory, e Event) ([]Notification, error) {
	yields, err := p.yields(ctx, dir, e)
	if err != nil {
		return nil, err
	}
	var out []Notification
	for _, y := range yields {
		spec, ok := domain.Lookup(y.typ)
		if !ok {
			return nil, fmt.Errorf("unknown notification type %s", y.typ)
		}
		seen := map[uuid.UUID]bool{}
		for _, rule := range p.Rules {
			if rule.Type != y.typ {
				continue
			}
			users, err := p.resolve(ctx, dir, rule, e)
			if err != nil {
				return nil, fmt.Errorf("resolve %s/%s: %w", rule.Type, rule.Relation, err)
			}
			for _, u := range users {
				if seen[u] || (e.ActorUserID != nil && *e.ActorUserID == u) || slices.Contains(y.exclude, u) {
					continue
				}
				seen[u] = true
				out = append(out, p.row(e, spec, rule.Relation, u, y.payload))
			}
		}
	}
	return out, nil
}

type yield struct {
	typ     domain.Type
	payload map[string]any
	exclude []uuid.UUID // skipped beyond the actor
}

// yields maps the event to its notification types and their payloads
// (§Capture, §GET payload per type): ids/enums only.
func (p Planner) yields(ctx context.Context, dir Directory, e Event) ([]yield, error) {
	str := func(k string) (string, bool) { v, ok := e.Payload[k].(string); return v, ok && v != "" }
	pick := func(keys ...string) map[string]any {
		out := map[string]any{}
		for _, k := range keys {
			if v, ok := str(k); ok {
				out[k] = v
			}
		}
		return out
	}
	switch e.EventType {
	case audit.EventVacancyApplicationSubmitted:
		return []yield{{typ: domain.TypeApplicationReceived, payload: map[string]any{}}}, nil
	case audit.EventVacancyTeamCreated:
		return []yield{{typ: domain.TypeVacancyAssigned, payload: map[string]any{}}}, nil
	case audit.EventVacancyTeamMemberAdded:
		return []yield{{typ: domain.TypeVacancyTeamAdded, payload: pick("function")}}, nil
	case audit.EventVacancyResponsibleReassigned:
		unassigned := pick("reason")
		if e.SubjectUserID != nil {
			unassigned["to_user_id"] = e.SubjectUserID.String()
		}
		return []yield{{typ: domain.TypeVacancyReassigned, payload: pick("from_user_id", "reason")}, {typ: domain.TypeVacancyUnassigned, payload: unassigned}}, nil
	case audit.EventPsychometricAssessmentFinished:
		return []yield{{typ: domain.TypePsychometricCompleted, payload: pick("invitation_id")}}, nil
	case audit.EventPsychometricInvitationCreated:
		return []yield{{typ: domain.TypePsychometricPending, payload: pick("invitation_id")}, {typ: domain.TypeCandidateTestPending, payload: pick("invitation_id")}}, nil
	case audit.EventParticipationDiscarded:
		// D8: one bell item; the message text stays in the application read model.
		var candidateYield yield
		if has, _ := e.Payload["has_message"].(bool); has {
			candidateYield = yield{typ: domain.TypeCandidateMessageReceived, payload: map[string]any{"status": "closed"}}
		} else {
			candidateYield = yield{typ: domain.TypeCandidateStatusChanged, payload: map[string]any{"status": "closed"}}
		}
		return []yield{candidateYield, {typ: domain.TypeCandidateMoved, payload: map[string]any{"change": "discarded"}}}, nil
	case audit.EventParticipationRecovered:
		to, err := p.stage(e, "to_stage_id")
		if err != nil {
			return nil, err
		}
		return p.asks(ctx, dir, e, to, []yield{{typ: domain.TypeCandidateStatusChanged, payload: map[string]any{"status": p.Status.Status(e.JobID, to, false)}}},
			&yield{typ: domain.TypeCandidateMoved, payload: map[string]any{"change": "recovered", "to_stage_id": to.String()}})
	case audit.EventParticipationMoved:
		return p.yieldsMoved(ctx, dir, e)
	case audit.EventSubmissionAnswersNotified:
		return []yield{{typ: domain.TypeClientAnswered, payload: pick("batch_id", "contact_id", "approved", "rejected")}}, nil
	case audit.EventSubmissionMessageSent:
		return []yield{{typ: domain.TypeClientQuestion, payload: pick("contact_id")}}, nil
	case audit.EventTeamApprovalTookEffect:
		return []yield{{typ: domain.TypeTeamAnswered, payload: pick("decision", "outcome", "reason_code", "to_stage_id")}}, nil
	case audit.EventTeamApprovalAsked:
		return []yield{{typ: domain.TypeApprovalAsked, payload: map[string]any{"change": "asked", "approval_id": pick("approval_id")["approval_id"]}}}, nil
	case audit.EventTeamApprovalQuestionSent:
		side, _ := str("side")
		id := pick("approval_id")
		if side == "recruiter" {
			return []yield{{typ: domain.TypeApprovalAsked, payload: map[string]any{"change": "replied", "approval_id": id["approval_id"]}}}, nil
		}
		return []yield{{typ: domain.TypeApprovalQuestion, payload: map[string]any{"approval_id": id["approval_id"]}}}, nil
	}
	return nil, nil
}

// yieldsMoved handles ParticipationMoved: candidate_status_changed for the
// candidate (only when visible status changes) and candidate_moved for the
// team (always, unless caused by team_approvals).
func (p Planner) yieldsMoved(ctx context.Context, dir Directory, e Event) ([]yield, error) {
	from, err := p.stage(e, "from_stage_id")
	if err != nil {
		return nil, err
	}
	to, err := p.stage(e, "to_stage_id")
	if err != nil {
		return nil, err
	}
	var out []yield
	before, after := p.Status.Status(e.JobID, from, false), p.Status.Status(e.JobID, to, false)
	if before != after {
		out = append(out, yield{typ: domain.TypeCandidateStatusChanged, payload: map[string]any{"status": after}})
	}
	moved := yield{typ: domain.TypeCandidateMoved, payload: map[string]any{"change": "moved", "to_stage_id": to.String()}}
	// One fact, one notice: what an answer did is already told by the answer.
	if e.ActorUserID == nil && e.ParticipationID != nil {
		cause, err := dir.MoveCause(ctx, *e.ParticipationID, to, e.OccurredAt)
		if err != nil {
			return nil, fmt.Errorf("read who moved them: %w", err)
		}
		if cause.Team {
			return p.asks(ctx, dir, e, to, out, nil)
		}
		if cause.SentBy != nil {
			// The same person that client_answered tells: who sent them, or the responsible when that one is gone.
			sender, err := dir.Sender(ctx, e.CompanyID, e.JobID, *cause.SentBy)
			if err != nil {
				return nil, err
			}
			if sender != nil {
				moved.exclude = []uuid.UUID{*sender}
			}
		}
	}
	return p.asks(ctx, dir, e, to, out, &moved)
}

// asks adds that somebody has to say yes or no to whoever has just come to a column that asks for it. They are told that, and
// not also that somebody moved: it is the same fact.
func (p Planner) asks(ctx context.Context, dir Directory, e Event, to uuid.UUID, out []yield, moved *yield) ([]yield, error) {
	if e.ParticipationID != nil {
		approval, err := dir.WaitingApproval(ctx, *e.ParticipationID, to)
		if err != nil {
			return nil, fmt.Errorf("read what is asked about them: %w", err)
		}
		if approval != nil {
			out = append(out, yield{typ: domain.TypeApprovalAsked, payload: map[string]any{"change": "asked", "approval_id": approval.String()}})
			if moved != nil {
				who, err := dir.Approver(ctx, e.CompanyID, e.JobID)
				if err != nil {
					return nil, fmt.Errorf("read who answers: %w", err)
				}
				moved.exclude = append(moved.exclude, who...)
			}
		}
	}
	if moved != nil {
		out = append(out, *moved)
	}
	return out, nil
}

func (p Planner) stage(e Event, key string) (uuid.UUID, error) {
	raw, _ := e.Payload[key].(string)
	id, err := uuid.Parse(raw)
	if err != nil {
		return uuid.Nil, fmt.Errorf("%s: malformed %s", e.EventType, key)
	}
	return id, nil
}

func (p Planner) resolve(ctx context.Context, dir Directory, rule Rule, e Event) ([]uuid.UUID, error) {
	one := func(u uuid.UUID, ok bool, err error) ([]uuid.UUID, error) {
		if err != nil || !ok {
			return nil, err
		}
		return []uuid.UUID{u}, nil
	}
	switch rule.Relation {
	case domain.RelationTeam:
		return dir.Team(ctx, e.CompanyID, e.JobID)
	case domain.RelationAssignee:
		if e.SubjectUserID == nil {
			return nil, nil
		}
		ok, err := dir.ActiveAssignee(ctx, e.CompanyID, e.JobID, *e.SubjectUserID)
		return one(*e.SubjectUserID, ok, err)
	case domain.RelationPreviousAssignee:
		raw, _ := e.Payload["from_user_id"].(string)
		from, err := uuid.Parse(raw)
		if err != nil || from == uuid.Nil {
			return nil, nil
		}
		ok, err := dir.Member(ctx, e.CompanyID, from)
		return one(from, ok, err)
	case domain.RelationCandidate:
		if e.ParticipationID == nil {
			return nil, nil
		}
		c, err := dir.Candidate(ctx, e.JobID, *e.ParticipationID)
		if err != nil || c == nil {
			return nil, err
		}
		return []uuid.UUID{*c}, nil
	case domain.RelationSender:
		if e.SubjectUserID == nil {
			return nil, nil
		}
		c, err := dir.Sender(ctx, e.CompanyID, e.JobID, *e.SubjectUserID)
		if err != nil || c == nil {
			return nil, err
		}
		return []uuid.UUID{*c}, nil
	case domain.RelationApprover:
		return dir.Approver(ctx, e.CompanyID, e.JobID)
	}
	return nil, fmt.Errorf("%w: %s", ErrRelationNotEnabled, rule.Relation)
}

func (p Planner) row(e Event, spec domain.Spec, reason domain.Relation, user uuid.UUID, payload map[string]any) Notification {
	n := Notification{ID: p.NewID(), RecipientUserID: user, RecipientKind: spec.RecipientKind, Reason: reason, Type: spec.Type,
		JobID: e.JobID, ParticipationID: e.ParticipationID, ActorUserID: e.ActorUserID, SourceEventID: e.ID, Payload: clone(payload)}
	if spec.RecipientKind == domain.RecipientMember {
		company := e.CompanyID
		n.CompanyID = &company
	} else {
		// A candidate never receives the acting member's id (D19, D24).
		n.ActorUserID = nil
	}
	about := e.JobID
	if spec.Group == domain.GroupApprovals {
		// One item per person: what was decided goes away on its own, and each one leads to who it is about.
		if id, err := uuid.Parse(fmt.Sprint(payload["approval_id"])); err == nil {
			about = id
		}
	}
	n.GroupKey = GroupKey(spec.Group, about, e.OccurredAt.In(p.Location), n.ID)
	return n
}

// GroupKey is the D11 key: `<rule>:<job_id>:<YYYY-MM-DD>` for grouped types (approvals, by the approval)
// (local is already in America/Mexico_City), `n:<notification_id>` otherwise.
func GroupKey(rule domain.GroupRule, job uuid.UUID, local time.Time, id uuid.UUID) string {
	if rule == domain.GroupSingle {
		return "n:" + id.String()
	}
	return string(rule) + ":" + job.String() + ":" + local.Format(time.DateOnly)
}

func clone(m map[string]any) map[string]any {
	out := make(map[string]any, len(m))
	for k, v := range m {
		out[k] = v
	}
	return out
}
