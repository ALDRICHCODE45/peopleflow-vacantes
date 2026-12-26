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

	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/businessdays"
	"github.com/google/uuid"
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

	ResultAnswered  = "answered"
	ResultAdvanced  = "advanced"
	ResultMoved     = "moved"
	ResultDiscarded = "discarded"

	DefaultLimit = 25
	MaxLimit     = 50
	// DoneDays is how long what was solved stays in sight.
	DoneDays = 14
	MaxDone  = 100
	// MaxSnooze is the farthest somebody may postpone.
	MaxSnooze = 60 * 24 * time.Hour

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
	Sent     []Sent
	// Idle are the active candidates of open vacancies that no client has.
	Idle    []Person
	Done    []Item
	Snoozes map[string]Snooze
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
	for _, person := range w.Idle {
		if _, stalled := w.Calendar.Stalled(person.EnteredStage, w.Now, person.Stage.Placement); stalled && person.Mine && !busy[person.Participation] {
			add(KindStalled+":"+person.Vacancy.ID.String()+":"+person.Stage.ID, KindStalled, person.EnteredStage, person, nil)
		}
	}
	out := map[string][]Item{ViewTodo: {}, ViewWaiting: {}, ViewSnoozed: {}, ViewDone: w.Done}
	for id, item := range matters {
		slices.SortFunc(item.Candidates, func(a, b Candidate) int {
			return cmp.Or(cmp.Compare(b.BusinessDaysInStage, a.BusinessDaysInStage), strings.Compare(a.FullName, b.FullName), strings.Compare(a.ParticipationID.String(), b.ParticipationID.String()))
		})
		item.CandidatesTotal = len(item.Candidates)
		item.Candidates = item.Candidates[:min(len(item.Candidates), maxCandidates)]
		view := ViewTodo
		if item.Kind == KindWaiting {
			view = ViewWaiting
		} else {
			item.Late = item.Kind == KindOverdue || item.Kind == KindStalled || w.Calendar.BetweenInstants(item.At, w.Now) >= lateAfter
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
			if b.Late {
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
	Limit  int
	after  *key
}

// NewQuery refuses a view that does not exist and a cursor that this feature did not write.
func NewQuery(view, cursor string, client *uuid.UUID, limit int) (Query, error) {
	out := Query{View: cmp.Or(view, ViewTodo), Client: client, Limit: limit}
	if !slices.Contains([]string{ViewTodo, ViewWaiting, ViewSnoozed, ViewDone}, out.View) || limit < 1 || limit > MaxLimit {
		return Query{}, ErrInvalidRequest
	}
	if cursor != "" {
		raw, err := base64.RawURLEncoding.DecodeString(cursor)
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

type ClientCount struct {
	Client
	Count int `json:"count"`
}

type Page struct {
	Counts     Counts        `json:"counts"`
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
	out := Page{Counts: Counts{Todo: count(ViewTodo), Waiting: count(ViewWaiting), Snoozed: count(ViewSnoozed)}, Clients: []ClientCount{}, Items: []Item{}}
	for view, items := range views {
		for _, item := range items {
			if item.Client == nil || view == ViewDone && q.View != ViewDone {
				continue
			}
			at := slices.IndexFunc(out.Clients, func(c ClientCount) bool { return c.ID == item.Client.ID })
			if at < 0 {
				at = len(out.Clients)
				out.Clients = append(out.Clients, ClientCount{Client: *item.Client})
			}
			if view == q.View {
				out.Clients[at].Count++
			}
		}
	}
	slices.SortFunc(out.Clients, func(a, b ClientCount) int {
		return cmp.Or(strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name)), strings.Compare(a.ID.String(), b.ID.String()))
	})
	for _, item := range views[q.View] {
		if !of(item) || q.after != nil && keyOf(q.View, item).compare(q.View, *q.after) <= 0 {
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
	for _, item := range slices.Concat(views[ViewTodo], views[ViewSnoozed]) {
		if item.ID == id {
			return item, nil
		}
	}
	return Item{}, ErrNotFound
}
