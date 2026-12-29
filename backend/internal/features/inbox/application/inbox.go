// Package application holds the recruiter's inbox (recruiter-inbox-v1): what depends on one person in all their
// vacancies. It is a reading of facts that other features record; only what somebody postponed is its own.
package application

import (
	"cmp"
	"encoding/base64"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/businessdays"
	"github.com/google/uuid"
	"golang.org/x/text/unicode/norm"
)

const (
	ViewTodo    = "todo"
	ViewWaiting = "waiting"
	ViewSnoozed = "snoozed"
	ViewDone    = "done"

	KindQuestion    = "question"
	KindUndelivered = "undelivered"
	KindOverdue     = "overdue"
	KindWaiting     = "waiting"
	KindDeclined    = "declined"
	KindToMove      = "to_move"
	KindStalled     = "stalled"

	// About an interview (interviews-v1 §6).
	KindInterviewHow         = "interview_how"
	KindInterviewDeclined    = "interview_declined"
	KindInterviewNoLink      = "interview_no_link"
	KindInterviewUnconfirmed = "interview_unconfirmed"
	KindInterviewLeft        = "interview_left"
	KindInterviewNext        = "interview_next"

	// What a rule proposes, and who came into a column that tells somebody (automations-v1 §5).
	KindProposed = "proposed"
	KindArrived  = "arrived"

	// The yes or no of the team (column-questions-v1 §2.4): asked to whoever answers; and for who follows the vacancy, waiting
	// for it, a no that left somebody where they were, and a yes that did not move them.
	KindApproval         = "approval"
	KindApprovalWaiting  = "approval_waiting"
	KindApprovalQuestion = "approval_question"
	KindTeamDeclined     = "team_declined"
	KindTeamApproved     = "team_approved"

	TypeQuestion = "question"
	TypeDecide   = "decide"
	TypeDelivery = "delivery"
	TypeStalled  = "stalled"

	TypeInterview = "interview"

	ResultAnswered  = "answered"
	ResultAdvanced  = "advanced"
	ResultMoved     = "moved"
	ResultDiscarded = "discarded"
	ResultReturned  = "returned"
	ResultApproved  = "approved"
	ResultRejected  = "rejected"

	DefaultLimit = 25
	MaxLimit     = 50
	// DoneDays is how long what was solved stays in sight.
	DoneDays = 14
	MaxDone  = 100
	// MaxSnooze is the farthest somebody may postpone.
	MaxSnooze = 60 * 24 * time.Hour

	// InterviewSoon is when an interview without a link or without an answer starts to matter.
	InterviewSoon = 24 * time.Hour
	// NextInterview is how long before it the app is told, to say it ten minutes before.
	NextInterview = 15 * time.Minute

	// viewHidden is what exists only once somebody asks to be told.
	viewHidden = "hidden"

	maxCandidates = 50
	// lateAfter is when something that only needed a moment is late, in business days.
	lateAfter = 2
)

var (
	ErrInvalidRequest = errors.New("invalid inbox request")
	ErrNotFound       = errors.New("inbox item not found")
)

type Vacancy struct {
	ID    uuid.UUID `json:"id"`
	Title string    `json:"title"`
}

type Client struct {
	ID   uuid.UUID `json:"id"`
	Kind string    `json:"kind"`
	Name string    `json:"name"`
}

type Stage struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Placement bool   `json:"-"`
	// Limit is how many business days somebody may stay there.
	Limit int `json:"-"`
	// Next is the column that follows, when a rule may take somebody there.
	Next string `json:"-"`
}

type Candidate struct {
	ParticipationID     uuid.UUID  `json:"participation_id"`
	FullName            string     `json:"full_name"`
	SubmissionID        *uuid.UUID `json:"submission_id"`
	BusinessDaysInStage int        `json:"business_days_in_stage"`
}

type Contact struct {
	ID          uuid.UUID  `json:"contact_id"`
	FullName    string     `json:"full_name"`
	OpenedAt    *time.Time `json:"opened_at"`
	Undelivered bool       `json:"undelivered"`
}

type Done struct {
	At     time.Time `json:"at"`
	ByName *string   `json:"by_name"`
	Result string    `json:"result"`
}

// Item is one matter, with everybody it is about.
type Item struct {
	ID              string      `json:"id"`
	Kind            string      `json:"kind"`
	Late            bool        `json:"late"`
	At              time.Time   `json:"at"`
	Vacancy         Vacancy     `json:"vacancy"`
	Client          *Client     `json:"client"`
	Stage           *Stage      `json:"stage"`
	Candidates      []Candidate `json:"candidates"`
	CandidatesTotal int         `json:"candidates_total"`
	Contacts        []Contact   `json:"contacts"`
	ContactName     *string     `json:"contact_name"`
	Text            *string     `json:"text"`
	ReasonCode      *string     `json:"reason_code"`
	SentAt          *time.Time  `json:"sent_at"`
	DueAt           *time.Time  `json:"due_at"`
	RemindersSent   int         `json:"reminders_sent"`
	SnoozedUntil    *time.Time  `json:"snoozed_until"`
	Done            *Done       `json:"done"`
	// Interview is the one an item of that type is about.
	Interview *Interview `json:"interview"`
	// Proposal is what a rule proposes, in an item of that kind.
	Proposal *Proposal `json:"proposal"`
	// Approval is the request that an item of those kinds is about.
	Approval *Approval `json:"approval"`
	// names are all its candidates, also those that Candidates leaves out.
	names []string
}

// Approval is what is asked to the team about somebody. Who asks or who answers is in the contact name of the item.
type Approval struct {
	ID uuid.UUID `json:"id"`
	// Asked is that whoever has to answer asked something, and nobody has replied (E13).
	Asked bool `json:"asked,omitempty"`
}

// Decision is one of them, with what decides who sees it and as what.
type Decision struct {
	Person
	ID      uuid.UUID
	Status  string
	AskedAt time.Time
	DueAt   time.Time
	// Answers says whether it is whoever reads who has to answer.
	Answers bool
	// AskedBy is who sends the person, and Answerer who has to answer. Null: the owners.
	AskedBy, Answerer *string
	Note              *string
	AnsweredBy        *string
	AnsweredAt        *time.Time
	ReasonCode        *string
	Comment           *string
	// Settled is that the answer took effect and left them where they were, with nothing after it.
	Settled bool
	// Asked is what whoever answers asked, while nobody replies (E13); RepliedAt, when the last reply came.
	Asked     *Doubt
	RepliedAt *time.Time
}

// Doubt is a question of whoever answers, that waits for a reply.
type Doubt struct {
	By         uuid.UUID
	Name, Body string
	At         time.Time
}

// Proposal is moving somebody to the column that follows, because of what happened.
type Proposal struct {
	Run     uuid.UUID `json:"run_id"`
	Trigger string    `json:"trigger"`
	Next    Stage     `json:"next_stage"`
}

// Proposed is somebody that a rule proposes to move, while nothing else has happened to them.
type Proposed struct {
	Person
	Proposal
	At time.Time
}

// Arrival is somebody who came into a column that tells whoever asks, and nobody has said that it is done.
type Arrival struct {
	Person
	Text string
	At   time.Time
}

// typeOf groups the kinds by what they ask of the recruiter (C10). What waits for somebody else has none.
// Interview is what the inbox says of one; the calendar has the rest.
type Interview struct {
	ID       uuid.UUID        `json:"id"`
	StartsAt time.Time        `json:"starts_at"`
	Minutes  int              `json:"duration_minutes"`
	Mode     string           `json:"mode"`
	Place    *string          `json:"place"`
	Guests   []InterviewGuest `json:"guests"`
	// Finished is that the process of its vacancy ended.
	Finished bool `json:"process_finished"`
}

func (i Interview) endsAt() time.Time { return i.StartsAt.Add(time.Duration(i.Minutes) * time.Minute) }

type InterviewGuest struct {
	Name        string     `json:"name"`
	Kind        string     `json:"kind"`
	Response    string     `json:"response"`
	RespondedAt *time.Time `json:"responded_at"`
	Note        *string    `json:"note"`
	// Me is whoever reads.
	Me bool `json:"me"`
}

// Meeting is an interview with what decides whether it asks for something.
type Meeting struct {
	Person
	Interview
	Created time.Time
	// Discarded is that the candidate is out of the process.
	Discarded bool
	// FinishedAt is when the process ended, and is never null then.
	FinishedAt *time.Time
	Outcome    string
	OutcomeAt  *time.Time
	// Settled is that somebody did something with the candidate after it: a move, a discard, another interview.
	Settled bool
}

// kindOf is the first thing an interview asks for, and since when.
func (m *Meeting) kindOf(now time.Time) (kind string, at time.Time) {
	switch {
	case m.Finished:
		// Nobody works on that vacancy any more: all that matters is that nobody goes to an interview that is off.
		if m.Outcome != "" || !m.endsAt().After(now) {
			return "", time.Time{}
		}
		return KindInterviewLeft, *m.FinishedAt
	case m.Outcome == "took_place" && !m.Settled && !m.Discarded:
		return KindInterviewNext, *m.OutcomeAt
	case m.Outcome != "":
		return "", time.Time{}
	case !m.endsAt().After(now):
		if m.Settled || m.Discarded {
			return "", time.Time{}
		}
		return KindInterviewHow, m.endsAt()
	case m.Discarded:
		return KindInterviewLeft, m.Created
	}
	var declined *time.Time
	pending := false
	for _, guest := range m.Guests {
		if guest.Response == "declined" && guest.RespondedAt != nil && (declined == nil || guest.RespondedAt.After(*declined)) {
			declined = guest.RespondedAt
		}
		// Whoever organizes it and comes does not have to be asked.
		pending = pending || guest.Response == "pending" && !guest.Me
	}
	if declined != nil {
		return KindInterviewDeclined, *declined
	}
	soon := m.StartsAt.Add(-InterviewSoon)
	if soon.After(now) || !m.StartsAt.After(now) {
		return "", time.Time{}
	}
	// What today's interview lacks is a matter of today, and one scheduled this morning for this afternoon asks since it exists.
	if today := businessdays.StartOfDay(now); today.After(soon) {
		soon = today
	}
	if m.Created.After(soon) {
		soon = m.Created
	}
	switch {
	case m.Mode == "video" && m.Place == nil:
		return KindInterviewNoLink, soon
	case pending:
		return KindInterviewUnconfirmed, soon
	}
	return "", time.Time{}
}

// Next is the interview about to start for whoever asks.
type Next struct {
	ID        uuid.UUID `json:"id"`
	Vacancy   uuid.UUID `json:"vacancy_id"`
	Candidate string    `json:"candidate_name"`
	StartsAt  time.Time `json:"starts_at"`
	Mode      string    `json:"mode"`
	Place     *string   `json:"place"`
}

func typeOf(kind string) string {
	switch kind {
	case KindQuestion:
		return TypeQuestion
	case KindToMove, KindDeclined, KindProposed, KindArrived, KindApproval, KindApprovalQuestion, KindTeamDeclined, KindTeamApproved:
		return TypeDecide
	case KindUndelivered, KindOverdue:
		return TypeDelivery
	case KindStalled:
		return TypeStalled
	case KindInterviewHow, KindInterviewDeclined, KindInterviewNoLink, KindInterviewUnconfirmed, KindInterviewLeft, KindInterviewNext:
		return TypeInterview
	}
	return ""
}

// fold makes «Sofía», «SOFIA» and «sofia» the same.
func fold(text string) string {
	return strings.Map(func(r rune) rune {
		if unicode.Is(unicode.Mn, r) {
			return -1
		}
		return unicode.ToLower(r)
	}, norm.NFD.String(text))
}

// says reports whether the item has every word, wherever it is written (C11).
func (i Item) says(words []string) bool {
	if len(words) == 0 {
		return true
	}
	parts := append([]string{i.Vacancy.Title}, i.names...)
	for _, candidate := range i.Candidates {
		parts = append(parts, candidate.FullName)
	}
	for _, contact := range i.Contacts {
		parts = append(parts, contact.FullName)
	}
	if i.Client != nil {
		parts = append(parts, i.Client.Name)
	}
	if i.Interview != nil {
		for _, guest := range i.Interview.Guests {
			parts = append(parts, guest.Name)
		}
	}
	for _, text := range []*string{i.ContactName, i.Text} {
		if text != nil {
			parts = append(parts, *text)
		}
	}
	all := fold(strings.Join(parts, "\n"))
	return !slices.ContainsFunc(words, func(word string) bool { return !strings.Contains(all, word) })
}

// Person is one candidate of a vacancy this recruiter can open.
type Person struct {
	Participation uuid.UUID
	Name          string
	Vacancy       Vacancy
	Client        *Client
	Stage         Stage
	EnteredStage  time.Time
	// Mine says whether this follows the person who asks (C1).
	Mine bool
}

// Sent is the latest submission of a candidate, not withdrawn.
type Sent struct {
	Person
	Submission, Batch uuid.UUID
	Status            string
	SentAt            time.Time
	DueAt             *time.Time
	Reminders         int
	Contacts          []Contact
	// Question is the client's last message while nobody has answered it.
	Question   *Message
	DecidedBy  *string
	ReasonCode *string
	Comment    *string
	Effective  *time.Time
	// Outcome is empty until the answer took effect.
	Outcome string
	// Acted says that somebody did something with the candidate after the answer.
	Acted bool
}

type Message struct {
	At     time.Time
	Author string
	Body   string
}

// Snooze is what this person postponed: FactAt is the date the item had then.
type Snooze struct{ FactAt, Until time.Time }

// World is everything one person can see, at one moment.
type World struct {
	Now      time.Time
	Calendar businessdays.Calendar
	UserID   uuid.UUID
	Sent     []Sent
	// Idle are the active candidates of open vacancies that no client has.
	Idle []Person
	// Meetings are the interviews that may ask for something.
	Meetings  []Meeting
	Proposed  []Proposed
	Arrivals  []Arrival
	Decisions []Decision
	Done      []Item
	Snoozes   map[string]Snooze
}

// kindOf is what a submission asks of the recruiter, the first that applies (C2). Empty when it asks for nothing.
func (s *Sent) kindOf(now time.Time) (kind string, at time.Time) {
	switch {
	case s.Question != nil:
		return KindQuestion, s.Question.At
	case s.Status == "sent":
		switch {
		case len(s.Contacts) > 0 && !slices.ContainsFunc(s.Contacts, func(c Contact) bool { return !c.Undelivered }):
			return KindUndelivered, s.SentAt
		case s.DueAt != nil && s.DueAt.Before(now):
			return KindOverdue, *s.DueAt
		}
		return KindWaiting, s.SentAt
	case s.Effective == nil || s.Acted:
		return "", time.Time{}
	case s.Outcome == "rejected":
		return KindDeclined, *s.Effective
	case s.Outcome == "manual" || s.Outcome == "next_is_placement":
		return KindToMove, *s.Effective
	}
	return "", time.Time{}
}

// Items gives every view its items, in order.
func (w *World) Items() map[string][]Item {
	matters := map[string]*Item{}
	add := func(id, kind string, at time.Time, person Person, sent *Sent) {
		candidate := Candidate{ParticipationID: person.Participation, FullName: person.Name, BusinessDaysInStage: w.Calendar.BetweenInstants(person.EnteredStage, w.Now)}
		if sent != nil {
			candidate.SubmissionID = &sent.Submission
		}
		item := matters[id]
		if item == nil {
			stage := person.Stage
			item = &Item{ID: id, Kind: kind, At: at, Vacancy: person.Vacancy, Client: person.Client, Stage: &stage, Contacts: []Contact{}}
			if sent != nil {
				item.Contacts, item.SentAt, item.DueAt, item.RemindersSent = sent.Contacts, &sent.SentAt, sent.DueAt, sent.Reminders
			}
			matters[id] = item
		}
		if item.Stage != nil && item.Stage.ID != person.Stage.ID {
			item.Stage = nil
		}
		if at.Before(item.At) {
			item.At = at
		}
		item.Candidates = append(item.Candidates, candidate)
	}
	busy := map[uuid.UUID]bool{}
	for i := range w.Sent {
		s := &w.Sent[i]
		kind, at := s.kindOf(w.Now)
		if kind == "" {
			continue
		}
		busy[s.Participation] = true
		if !s.Mine {
			continue
		}
		switch kind {
		case KindUndelivered, KindOverdue, KindWaiting:
			add(kind+":"+s.Batch.String(), kind, at, s.Person, s)
		default:
			id := kind + ":" + s.Submission.String()
			add(id, kind, at, s.Person, s)
			if item := matters[id]; kind == KindQuestion {
				item.ContactName, item.Text = &s.Question.Author, &s.Question.Body
			} else {
				item.ContactName, item.Text, item.ReasonCode = s.DecidedBy, s.Comment, s.ReasonCode
			}
		}
	}
	proposed := map[uuid.UUID]bool{}
	for i := range w.Proposed {
		p := &w.Proposed[i]
		busy[p.Participation], proposed[p.Participation] = true, true
		if p.Mine {
			id := KindProposed + ":" + p.Run.String()
			add(id, KindProposed, p.At, p.Person, nil)
			matters[id].Proposal = &p.Proposal
		}
	}
	paused := map[string]bool{}
	for i := range w.Decisions {
		d := &w.Decisions[i]
		busy[d.Participation] = true
		// Somebody of the team has to reply, and it is not who asks (E12).
		if d.Status == "waiting" && d.Asked != nil && d.Mine && d.Asked.By != w.UserID {
			id := KindApprovalQuestion + ":" + d.ID.String()
			add(id, KindApprovalQuestion, d.Asked.At, d.Person, nil)
			matters[id].Approval, matters[id].ContactName, matters[id].Text = &Approval{ID: d.ID}, &d.Asked.Name, &d.Asked.Body
		}
		kind, at, name := "", d.AskedAt, d.AskedBy
		switch {
		case d.Status == "waiting" && d.Answers:
			kind = KindApproval
			paused[kind+":"+d.ID.String()] = d.Asked != nil
			if d.RepliedAt != nil {
				at = *d.RepliedAt // Something new: it comes back, also if it was put off.
			}
		case !d.Mine, d.Status == "waiting" && d.Asked != nil:
			continue // Nothing of whoever reads; or what they asked says it already.
		case d.Status == "waiting":
			kind, name = KindApprovalWaiting, d.Answerer
		case !d.Settled:
			continue // It is about to take effect.
		default:
			kind, at, name = KindTeamDeclined, *d.AnsweredAt, d.AnsweredBy
			if d.Status == "approved" {
				kind = KindTeamApproved
			}
		}
		id := kind + ":" + d.ID.String()
		add(id, kind, at, d.Person, nil)
		item := matters[id]
		item.Approval, item.ContactName, item.Text = &Approval{ID: d.ID, Asked: paused[id]}, name, d.Note
		if d.Status == "waiting" {
			item.SentAt, item.DueAt = &d.AskedAt, &d.DueAt
		} else {
			item.Text, item.ReasonCode = d.Comment, d.ReasonCode
		}
	}
	for i := range w.Meetings {
		m := &w.Meetings[i]
		// Whoever has an interview to come, or one nobody has said how it went, is not stalled; and once somebody says it,
		// they have as many days to decide as anybody who has just arrived (interviews-v1 S5.2).
		if !m.Settled && (m.Outcome == "" || w.Calendar.BetweenInstants(*m.OutcomeAt, w.Now) < m.Person.Stage.Limit) {
			busy[m.Participation] = true
		}
		kind, at := m.kindOf(w.Now)
		// One interview asks for one thing at a time: what the rule proposes already says it.
		if kind == "" || !m.Mine || kind == KindInterviewNext && proposed[m.Participation] {
			continue
		}
		add(kind+":"+m.ID.String(), kind, at, m.Person, nil)
		matters[kind+":"+m.ID.String()].Interview = &m.Interview
	}
	stalled := func(person Person) bool {
		_, long := w.Calendar.Stalled(person.EnteredStage, w.Now, person.Stage.Placement, person.Stage.Limit)
		return long && person.Mine && !busy[person.Participation]
	}
	slices.SortStableFunc(w.Arrivals, func(a, b Arrival) int { return a.At.Compare(b.At) })
	for i := range w.Arrivals {
		a := &w.Arrivals[i]
		// Whoever has been there too long is already asked for.
		if stalled(a.Person) {
			continue
		}
		// Those who came for the same are one matter, as old as the last one: the next to come brings it back.
		id := KindArrived + ":" + a.Vacancy.ID.String() + ":" + a.Stage.ID
		add(id, KindArrived, a.At, a.Person, nil)
		matters[id].At, matters[id].Text = a.At, &a.Text
	}
	for _, person := range w.Idle {
		if stalled(person) {
			add(KindStalled+":"+person.Vacancy.ID.String()+":"+person.Stage.ID, KindStalled, person.EnteredStage, person, nil)
		}
	}
	out := map[string][]Item{ViewTodo: {}, ViewWaiting: {}, ViewSnoozed: {}, ViewDone: w.Done}
	for id, item := range matters {
		slices.SortFunc(item.Candidates, func(a, b Candidate) int {
			return cmp.Or(cmp.Compare(b.BusinessDaysInStage, a.BusinessDaysInStage), strings.Compare(a.FullName, b.FullName), strings.Compare(a.ParticipationID.String(), b.ParticipationID.String()))
		})
		item.CandidatesTotal = len(item.Candidates)
		if item.CandidatesTotal > maxCandidates {
			for _, candidate := range item.Candidates {
				item.names = append(item.names, candidate.FullName)
			}
		}
		item.Candidates = item.Candidates[:min(len(item.Candidates), maxCandidates)]
		view := ViewTodo
		switch item.Kind {
		case KindWaiting, KindApprovalWaiting:
			view = ViewWaiting
			item.Late = item.Kind == KindApprovalWaiting && item.DueAt.Before(w.Now)
		case KindInterviewNext:
			// It is there for whoever said when to think of it: until then it waits, and from then on it asks.
			switch snooze, ok := w.Snoozes[id]; {
			case !ok || item.At.After(snooze.FactAt):
				view = viewHidden
			case snooze.Until.After(w.Now):
				view, item.SnoozedUntil = ViewSnoozed, &snooze.Until
			default:
				item.At = snooze.Until
				item.Late = w.Calendar.BetweenInstants(item.At, w.Now) >= lateAfter
			}
		default:
			if paused[id] {
				view = ViewWaiting
			} else {
				item.Late = item.Kind == KindOverdue || item.Kind == KindStalled || item.Kind == KindApproval && item.DueAt.Before(w.Now) || item.Kind != KindApproval && w.Calendar.BetweenInstants(item.At, w.Now) >= lateAfter
			}
			// Something new about the same matter brings it back before its time (C8); one more stalled person does not.
			if snooze, ok := w.Snoozes[id]; ok && snooze.Until.After(w.Now) && (item.Kind == KindStalled || !item.At.After(snooze.FactAt)) {
				view, item.SnoozedUntil = ViewSnoozed, &snooze.Until
			}
		}
		out[view] = append(out[view], *item)
	}
	for view, items := range out {
		slices.SortFunc(items, func(a, b Item) int { return keyOf(view, a).compare(view, keyOf(view, b)) })
	}
	out[ViewDone] = out[ViewDone][:min(len(out[ViewDone]), MaxDone)]
	return out
}

// key is the place of an item in its view (C4), and what a cursor carries.
type key struct {
	Late bool       `json:"l,omitempty"`
	At   time.Time  `json:"a"`
	Due  *time.Time `json:"d,omitempty"`
	ID   string     `json:"i"`
}

func keyOf(view string, item Item) key {
	switch view {
	case ViewDone:
		return key{At: item.Done.At, ID: item.ID}
	case ViewWaiting:
		return key{At: item.At, Due: item.DueAt, ID: item.ID}
	}
	return key{Late: item.Late, At: item.At, ID: item.ID}
}

func (a key) compare(view string, b key) int {
	order := a.At.Compare(b.At)
	switch view {
	case ViewWaiting:
		switch {
		case a.Due != nil && b.Due != nil:
			order = cmp.Or(a.Due.Compare(*b.Due), order)
		case a.Due != nil:
			return -1
		case b.Due != nil:
			return 1
		}
	case ViewDone:
		order = -order
	default:
		if a.Late != b.Late {
			if a.Late {
				return -1
			}
			return 1
		}
		if !a.Late {
			order = -order
		}
	}
	return cmp.Or(order, strings.Compare(a.ID, b.ID))
}

// Query is what a page asks for.
type Query struct {
	View   string
	Client *uuid.UUID
	// Type is empty for all of them.
	Type  string
	Limit int
	words []string
	after *key
}

// MaxSearch is how long a search may be, in characters.
const MaxSearch = 100

// Asked is a query as it arrives.
type Asked struct {
	View, Type, Search, Cursor string
	Client                     *uuid.UUID
	Limit                      int
}

// NewQuery refuses a view or a type that do not exist, and a cursor that this feature did not write.
func NewQuery(asked Asked) (Query, error) {
	out := Query{View: cmp.Or(asked.View, ViewTodo), Client: asked.Client, Type: asked.Type, Limit: asked.Limit, words: strings.Fields(fold(asked.Search))}
	if !slices.Contains([]string{ViewTodo, ViewWaiting, ViewSnoozed, ViewDone}, out.View) || !slices.Contains([]string{"", TypeQuestion, TypeDecide, TypeDelivery, TypeStalled, TypeInterview}, out.Type) ||
		out.Limit < 1 || out.Limit > MaxLimit || utf8.RuneCountInString(asked.Search) > MaxSearch {
		return Query{}, ErrInvalidRequest
	}
	if asked.Cursor != "" {
		raw, err := base64.RawURLEncoding.DecodeString(asked.Cursor)
		if err != nil || json.Unmarshal(raw, &out.after) != nil || out.after == nil || out.after.ID == "" {
			return Query{}, ErrInvalidRequest
		}
	}
	return out, nil
}

type Counts struct {
	Todo    int `json:"todo"`
	Waiting int `json:"waiting"`
	Snoozed int `json:"snoozed"`
}

// Types are the parts of «todo» (C10).
type Types struct {
	Question int `json:"question"`
	Decide   int `json:"decide"`
	Delivery int `json:"delivery"`
	Stalled  int `json:"stalled"`

	Interview int `json:"interview"`
}

func (t *Types) add(kind string) {
	switch typeOf(kind) {
	case TypeQuestion:
		t.Question++
	case TypeDecide:
		t.Decide++
	case TypeDelivery:
		t.Delivery++
	case TypeStalled:
		t.Stalled++
	case TypeInterview:
		t.Interview++
	}
}

type ClientCount struct {
	Client
	Count int `json:"count"`
}

type Page struct {
	Counts     Counts        `json:"counts"`
	Types      Types         `json:"types"`
	Clients    []ClientCount `json:"clients"`
	Items      []Item        `json:"items"`
	NextCursor *string       `json:"next_cursor"`
}

// Page answers one query (C4, C6).
func (w *World) Page(q Query) Page {
	views := w.Items()
	of := func(item Item) bool { return q.Client == nil || item.Client != nil && item.Client.ID == *q.Client }
	count := func(view string) (n int) {
		for _, item := range views[view] {
			if of(item) {
				n++
			}
		}
		return n
	}
	typed := func(item Item) bool { return q.Type == "" || typeOf(item.Kind) == q.Type }
	out := Page{Counts: Counts{Todo: count(ViewTodo), Waiting: count(ViewWaiting), Snoozed: count(ViewSnoozed)}, Clients: []ClientCount{}, Items: []Item{}}
	for _, item := range views[ViewTodo] {
		if of(item) {
			out.Types.add(item.Kind)
		}
	}
	for view, items := range views {
		for _, item := range items {
			if view == viewHidden || item.Client == nil || view == ViewDone && q.View != ViewDone {
				continue
			}
			at := slices.IndexFunc(out.Clients, func(c ClientCount) bool { return c.ID == item.Client.ID })
			if at < 0 {
				at = len(out.Clients)
				out.Clients = append(out.Clients, ClientCount{Client: *item.Client})
			}
			if view == q.View && typed(item) {
				out.Clients[at].Count++
			}
		}
	}
	slices.SortFunc(out.Clients, func(a, b ClientCount) int {
		return cmp.Or(strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name)), strings.Compare(a.ID.String(), b.ID.String()))
	})
	for _, item := range views[q.View] {
		if !of(item) || !typed(item) || !item.says(q.words) || q.after != nil && keyOf(q.View, item).compare(q.View, *q.after) <= 0 {
			continue
		}
		if len(out.Items) == q.Limit {
			raw, _ := json.Marshal(keyOf(q.View, out.Items[q.Limit-1]))
			next := base64.RawURLEncoding.EncodeToString(raw)
			out.NextCursor = &next
			break
		}
		out.Items = append(out.Items, item)
	}
	return out
}

// Find is an item this person may postpone: one of theirs, still to be solved.
func (w *World) Find(id string) (Item, error) {
	views := w.Items()
	for _, item := range slices.Concat(views[ViewTodo], views[ViewSnoozed], views[viewHidden]) {
		if item.ID == id {
			return item, nil
		}
	}
	return Item{}, ErrNotFound
}
