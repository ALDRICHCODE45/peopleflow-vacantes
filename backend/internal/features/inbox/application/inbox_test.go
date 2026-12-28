package application

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/businessdays"
)

// Wednesday at noon in Mexico City. Monday to Friday are business days.
var now = time.Date(2027, 1, 13, 18, 0, 0, 0, time.UTC)

const day = 24 * time.Hour

func weekdays(at time.Time) bool { return at.Weekday() != time.Saturday && at.Weekday() != time.Sunday }
func ago(d time.Duration) time.Time {
	return now.Add(-d)
}
func ptr[T any](value T) *T { return &value }

var client = &Client{ID: uuid.New(), Kind: "client", Name: "Cerro Alto"}

func person(name string, entered time.Time) Person {
	return Person{Participation: uuid.New(), Name: name, Vacancy: Vacancy{ID: uuid.MustParse("99999999-9999-4999-8999-999999999999")}, Client: client, Stage: Stage{ID: "review", Name: "Revisión", Limit: 7}, EnteredStage: entered, Mine: true}
}

// sent is a submission nobody has opened, sent an hour ago.
func sent(change func(*Sent)) Sent {
	out := Sent{Person: person("Ana", ago(time.Hour)), Submission: uuid.New(), Batch: uuid.New(), Status: "sent", SentAt: ago(time.Hour), Contacts: []Contact{{FullName: "Laura"}, {FullName: "Roberto"}}}
	if change != nil {
		change(&out)
	}
	return out
}

func world(sent []Sent, idle ...Person) *World {
	return &World{Now: now, Calendar: weekdays, Sent: sent, Idle: idle, Snoozes: map[string]Snooze{}}
}

// summary is «view: kind, kind» of everything that is not empty.
func summary(w *World) string {
	views, out := w.Items(), []string{}
	for _, view := range []string{ViewTodo, ViewWaiting, ViewSnoozed, ViewDone} {
		if kinds := []string{}; len(views[view]) > 0 {
			for _, item := range views[view] {
				kinds = append(kinds, item.Kind)
			}
			out = append(out, view+": "+strings.Join(kinds, ", "))
		}
	}
	return strings.Join(out, "; ")
}

func TestKinds_TheFirstThatApplies(t *testing.T) {
	question := &Message{At: ago(time.Minute), Author: "Laura", Body: "¿Puede viajar?"}
	answered := func(status, outcome string) func(*Sent) {
		return func(s *Sent) { s.Status, s.Outcome, s.Effective = status, outcome, ptr(ago(time.Minute)) }
	}
	lost := func(s *Sent) { s.Contacts = []Contact{{Undelivered: true}, {Undelivered: true}} }
	for name, test := range map[string]struct {
		change func(*Sent)
		want   string
	}{
		"nobody answered yet":                   {nil, "waiting: waiting"},
		"one of the two did not get it":         {func(s *Sent) { s.Contacts[0].Undelivered = true }, "waiting: waiting"},
		"nobody got it":                         {lost, "todo: undelivered"},
		"nobody got it and the day passed":      {func(s *Sent) { lost(s); s.DueAt = ptr(ago(day)) }, "todo: undelivered"},
		"the day passed":                        {func(s *Sent) { s.DueAt = ptr(ago(time.Second)) }, "todo: overdue"},
		"this is the very moment":               {func(s *Sent) { s.DueAt = ptr(now) }, "waiting: waiting"},
		"they ask, and the day passed":          {func(s *Sent) { s.Question = question; s.DueAt = ptr(ago(day)) }, "todo: question"},
		"they approved and then ask":            {func(s *Sent) { answered("approved", "manual")(s); s.Question = question }, "todo: question"},
		"approved, to be moved by hand":         {answered("approved", "manual"), "todo: to_move"},
		"approved, and the next one is hired":   {answered("approved", "next_is_placement"), "todo: to_move"},
		"approved and advanced":                 {answered("approved", ""), ""},
		"approved, but already somewhere else":  {answered("approved", "already_moved"), ""},
		"approved and undone by the recruiter":  {answered("approved", "undone"), ""},
		"declined":                              {answered("rejected", "rejected"), "todo: declined"},
		"declined, and somebody acted on it":    {func(s *Sent) { answered("rejected", "rejected")(s); s.Acted = true }, ""},
		"answered, still in the ten minutes":    {func(s *Sent) { s.Status = "approved" }, ""},
		"it follows somebody else in the group": {func(s *Sent) { s.Question = question; s.Mine = false }, ""},
	} {
		if got := summary(world([]Sent{sent(test.change)})); got != test.want {
			t.Errorf("%s: %q, want %q", name, got, test.want)
		}
	}
}

func TestStalled(t *testing.T) {
	hired, theirs := person("Contratada", ago(60*day)), person("De otra", ago(60*day))
	hired.Stage.Placement, theirs.Mine = true, false
	six, seven := person("Seis", ago(8*day)), person("Siete", ago(9*day))
	if got := summary(world(nil, six, hired, theirs)); got != "" {
		t.Errorf("nobody is stalled: %q", got)
	}
	six.Stage.Limit = 6
	if got := summary(world(nil, six)); got != "todo: stalled" {
		t.Errorf("past the limit of its own column: %q", got)
	}
	six.Stage.Limit = 7
	items := world(nil, six, seven, person("Doce", ago(16*day))).Items()[ViewTodo]
	if len(items) != 1 || items[0].CandidatesTotal != 2 || items[0].Candidates[0].FullName != "Doce" || items[0].Candidates[1].BusinessDaysInStage != 7 || !items[0].Late || !items[0].At.Equal(ago(16*day)) {
		t.Fatalf("%+v", items)
	}
	if items[0].ID != "stalled:99999999-9999-4999-8999-999999999999:review" {
		t.Error(items[0].ID)
	}
	// Who already asks for something else, even from somebody else, is not asked for twice.
	asked := sent(func(s *Sent) { s.Person = seven; s.Question = &Message{At: ago(day)}; s.Mine = false })
	if got := summary(world([]Sent{asked}, seven)); got != "" {
		t.Errorf("asked for twice: %q", got)
	}
}

func TestGroups_OneMatterIsOneItem(t *testing.T) {
	batch := uuid.New()
	in := func(name string, entered time.Duration, change func(*Sent)) Sent {
		return sent(func(s *Sent) {
			s.Batch, s.Name, s.EnteredStage = batch, name, ago(entered)
			if change != nil {
				change(s)
			}
		})
	}
	group := []Sent{in("Beto", day, nil), in("Ana", 5*day, nil), in("Pregunta", day, func(s *Sent) { s.Question = &Message{At: ago(time.Minute)} })}
	views := world(group).Items()
	if len(views[ViewWaiting]) != 1 || len(views[ViewTodo]) != 1 || views[ViewTodo][0].Kind != KindQuestion {
		t.Fatalf("%+v", views)
	}
	item := views[ViewWaiting][0]
	if item.CandidatesTotal != 2 || item.Candidates[0].FullName != "Ana" || item.ID != "waiting:"+batch.String() || item.Stage == nil {
		t.Errorf("%+v", item)
	}
	group[0].Stage.ID = "other"
	if got := world(group).Items()[ViewWaiting][0].Stage; got != nil {
		t.Errorf("several stages, but it says %v", got)
	}
	many := []Sent{}
	for i := range 60 {
		many = append(many, in(fmt.Sprint(i), day, nil))
	}
	if item := world(many).Items()[ViewWaiting][0]; len(item.Candidates) != 50 || item.CandidatesTotal != 60 {
		t.Errorf("%d of %d", len(item.Candidates), item.CandidatesTotal)
	}
}

func question(name string, at time.Time) Sent {
	return sent(func(s *Sent) { s.Name = name; s.Question = &Message{At: at, Author: "Laura", Body: "?"} })
}

func names(items []Item) string {
	out := []string{}
	for _, item := range items {
		out = append(out, item.Candidates[0].FullName)
	}
	return strings.Join(out, " ")
}

func TestOrder(t *testing.T) {
	overdue := func(name string, since time.Duration) Sent {
		return sent(func(s *Sent) { s.Name = name; s.DueAt = ptr(ago(since)) })
	}
	// Late is two business days, or what is late by itself.
	todo := []Sent{question("tarde", ago(2*day)), question("ayer", ago(day)), overdue("vencida", 3*day), question("hoy", ago(time.Minute)), overdue("recien", time.Minute)}
	if got := names(world(todo).Items()[ViewTodo]); got != "vencida tarde recien hoy ayer" {
		t.Error(got)
	}
	waiting := func(name string, sentAgo time.Duration, due *time.Time) Sent {
		return sent(func(s *Sent) { s.Name = name; s.SentAt = ago(sentAgo); s.DueAt = due })
	}
	if got := names(world([]Sent{waiting("sin", time.Hour, nil), waiting("lejos", day, ptr(now.Add(5*day))), waiting("antes", 3*day, nil), waiting("cerca", time.Hour, ptr(now.Add(day)))}).Items()[ViewWaiting]); got != "cerca lejos antes sin" {
		t.Error(got)
	}
}

func TestSnooze(t *testing.T) {
	asked := question("Ana", ago(day))
	id := "question:" + asked.Submission.String()
	for name, test := range map[string]struct {
		snooze Snooze
		want   string
	}{
		"until tomorrow":          {Snooze{FactAt: ago(day), Until: now.Add(day)}, "snoozed: question"},
		"its moment came":         {Snooze{FactAt: ago(day), Until: now}, "todo: question"},
		"they asked again":        {Snooze{FactAt: ago(2 * day), Until: now.Add(day)}, "todo: question"},
		"an older one was theirs": {Snooze{FactAt: ago(time.Hour), Until: now.Add(day)}, "snoozed: question"},
	} {
		w := world([]Sent{asked})
		w.Snoozes[id] = test.snooze
		if got := summary(w); got != test.want {
			t.Errorf("%s: %q, want %q", name, got, test.want)
		}
		if _, err := w.Find(id); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
	// One more person who does not move is not news.
	w := world(nil, person("Ana", ago(20*day)))
	w.Snoozes["stalled:99999999-9999-4999-8999-999999999999:review"] = Snooze{FactAt: ago(30 * day), Until: now.Add(day)}
	if got := summary(w); got != "snoozed: stalled" {
		t.Error(got)
	}
	if _, err := world([]Sent{sent(nil)}).Find("waiting:" + sent(nil).Batch.String()); !errors.Is(err, ErrNotFound) {
		t.Errorf("what waits for the client cannot be postponed: %v", err)
	}
}

func TestPage_NoRepeatsNoGapsAndTheCountsOfTheWhole(t *testing.T) {
	facts := []Sent{}
	for i := range 7 {
		// Two at the same instant, so that the id decides.
		facts = append(facts, question(fmt.Sprint(i), ago(time.Duration(i/2)*time.Hour)))
	}
	other := &Client{ID: uuid.New(), Kind: "internal_area", Name: "Almacén"}
	facts[6].Client = other
	w := world(append(facts, sent(nil), sent(func(s *Sent) { s.Client = nil })))
	seen, cursor := map[string]bool{}, ""
	for page := range 5 {
		q, err := NewQuery(Asked{Cursor: cursor, Limit: 3})
		if err != nil {
			t.Fatal(err)
		}
		got := w.Page(q)
		if got.Counts != (Counts{Todo: 7, Waiting: 2}) || len(got.Clients) != 2 || got.Clients[0].Name != "Almacén" || got.Clients[1].Count != 6 {
			t.Fatalf("%+v", got)
		}
		for _, item := range got.Items {
			if seen[item.ID] {
				t.Errorf("%s twice", item.ID)
			}
			seen[item.ID] = true
		}
		if got.NextCursor == nil {
			if page != 2 || len(seen) != 7 {
				t.Errorf("%d items in %d pages", len(seen), page+1)
			}
			break
		}
		cursor = *got.NextCursor
	}
	q, _ := NewQuery(Asked{View: ViewTodo, Client: &other.ID, Limit: DefaultLimit})
	if got := w.Page(q); got.Counts != (Counts{Todo: 1}) || len(got.Items) != 1 || len(got.Clients) != 2 || got.Clients[1].Count != 6 {
		t.Errorf("%+v", got)
	}
}

func TestNewQuery_Refuses(t *testing.T) {
	for name, make := range map[string]func() (Query, error){
		"an unknown view":   func() (Query, error) { return NewQuery(Asked{View: "all", Limit: 5}) },
		"an unknown type":   func() (Query, error) { return NewQuery(Asked{Type: "waiting", Limit: 5}) },
		"too long a search": func() (Query, error) { return NewQuery(Asked{Search: strings.Repeat("ñ", MaxSearch+1), Limit: 5}) },
		"no limit":          func() (Query, error) { return NewQuery(Asked{}) },
		"too many":          func() (Query, error) { return NewQuery(Asked{Limit: 51}) },
		"a cursor of junk":  func() (Query, error) { return NewQuery(Asked{Cursor: "%%", Limit: 5}) },
		"a null cursor":     func() (Query, error) { return NewQuery(Asked{Cursor: "bnVsbA", Limit: 5}) },
		"an empty cursor":   func() (Query, error) { return NewQuery(Asked{Cursor: "e30", Limit: 5}) },
	} {
		if _, err := make(); !errors.Is(err, ErrInvalidRequest) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestPage_Types(t *testing.T) {
	answered := func(outcome string) Sent {
		return sent(func(s *Sent) { s.Status, s.Outcome, s.Effective = "approved", outcome, ptr(ago(time.Minute)) })
	}
	late := sent(func(s *Sent) { s.DueAt = ptr(ago(time.Hour)) })
	lost := sent(func(s *Sent) { s.Contacts = []Contact{{Undelivered: true}}; s.Client = nil })
	w := world([]Sent{question("Ana", ago(time.Hour)), answered("manual"), answered("rejected"), late, lost, sent(nil)}, person("Luis", ago(20*day)))
	for asked, want := range map[string]string{"": "", TypeQuestion: "question", TypeDecide: "declined,to_move", TypeDelivery: "overdue,undelivered", TypeStalled: "stalled"} {
		q, err := NewQuery(Asked{Type: asked, Limit: DefaultLimit})
		if err != nil {
			t.Fatal(err)
		}
		page, kinds := w.Page(q), []string{}
		for _, item := range page.Items {
			kinds = append(kinds, item.Kind)
		}
		slices.Sort(kinds)
		if got := strings.Join(kinds, ","); asked != "" && got != want || asked == "" && len(kinds) != 6 {
			t.Errorf("%q: %s", asked, got)
		}
		// What is asked for does not change what there is.
		if page.Types != (Types{Question: 1, Decide: 2, Delivery: 2, Stalled: 1}) || page.Counts != (Counts{Todo: 6, Waiting: 1}) {
			t.Errorf("%q: %+v %+v", asked, page.Types, page.Counts)
		}
		if mine := map[string]int{"": 5, TypeQuestion: 1, TypeDecide: 2, TypeDelivery: 1, TypeStalled: 1}[asked]; page.Clients[0].Count != mine {
			t.Errorf("%q: the client has %d, want %d", asked, page.Clients[0].Count, mine)
		}
	}
	// The numbers follow the client.
	q, _ := NewQuery(Asked{Client: &client.ID, Limit: DefaultLimit})
	if page := w.Page(q); page.Types.Delivery != 1 || page.Counts.Todo != 5 {
		t.Errorf("%+v", page)
	}
}

func TestPage_Search(t *testing.T) {
	one := question("Sofía Beltrán Núñez", ago(time.Hour))
	one.Vacancy.Title, one.Question.Author, one.Question.Body = "Coordinador de Logística", "Laura Méndez", "¿Puede viajar a Saltillo?"
	one.Contacts = []Contact{{FullName: "Laura Méndez"}}
	other := question("Iván Robles", ago(2*time.Hour))
	other.Client, other.Contacts = nil, []Contact{{FullName: "Roberto Salinas"}}
	crowd := []Person{}
	for i := range maxCandidates + 1 {
		crowd = append(crowd, person(fmt.Sprintf("Persona%03d", i), ago(time.Duration(40-i/10)*day)))
	}
	w := world([]Sent{one, other}, crowd...)
	for search, want := range map[string]int{
		"": 3, "   ": 3, "sofia": 1, "NUNEZ": 1, "beltrán sofía": 1, "cerro": 2, "logistica laura": 1, "saltillo": 1, "roberto": 1, "sofia roberto": 0, "nadie": 0,
		// Also who does not fit in the list of the item.
		fmt.Sprintf("persona%03d", maxCandidates): 1,
	} {
		q, err := NewQuery(Asked{Search: search, Limit: DefaultLimit})
		if err != nil {
			t.Fatal(err)
		}
		if page := w.Page(q); len(page.Items) != want || page.Counts.Todo != 3 {
			t.Errorf("%q: %d items of %d, want %d", search, len(page.Items), page.Counts.Todo, want)
		}
	}
}

func meeting(starts time.Time, change func(*Meeting)) Meeting {
	confirmed := func(name, kind string) InterviewGuest {
		return InterviewGuest{Name: name, Kind: kind, Response: "confirmed", RespondedAt: ptr(ago(5 * day))}
	}
	out := Meeting{Person: person("Ana", ago(time.Hour)), Interview: Interview{ID: uuid.New(), StartsAt: starts, Minutes: 45, Mode: "video", Place: ptr("https://meet.example/a"), Guests: []InterviewGuest{confirmed("Ana", "candidate"), confirmed("Laura", "contact")}}, Created: ago(6 * day)}
	if change != nil {
		change(&out)
	}
	return out
}

// One interview asks for one thing at a time, and stops when the fact happens (interviews-v1 §6).
func TestInterviews_WhatTheyAskFor(t *testing.T) {
	pending := func(m *Meeting) { m.Guests[1].Response, m.Guests[1].RespondedAt = "pending", nil }
	declined := func(m *Meeting) { m.Guests[0].Response, m.Guests[0].RespondedAt = "declined", ptr(ago(time.Hour)) }
	noLink := func(m *Meeting) { m.Place = nil }
	all := func(changes ...func(*Meeting)) func(*Meeting) {
		return func(m *Meeting) {
			for _, change := range changes {
				change(m)
			}
		}
	}
	said := func(outcome string) func(*Meeting) {
		return func(m *Meeting) { m.Outcome, m.OutcomeAt = outcome, ptr(ago(time.Minute)) }
	}
	for name, test := range map[string]struct {
		starts time.Time
		change func(*Meeting)
		want   string
	}{
		"everybody comes":                      {now.Add(time.Hour), nil, ""},
		"it is going on":                       {ago(10 * time.Minute), nil, ""},
		"it just ended":                        {ago(45 * time.Minute), nil, "todo: interview_how"},
		"it ended and they were moved":         {ago(2 * time.Hour), func(m *Meeting) { m.Settled = true }, ""},
		"it ended and they were discarded":     {ago(2 * time.Hour), func(m *Meeting) { m.Discarded = true }, ""},
		"it ended without everybody answering": {ago(2 * time.Hour), pending, "todo: interview_how"},
		"nobody came":                          {ago(2 * time.Hour), said("no_show"), ""},
		"it took place, and nobody asked more": {ago(2 * time.Hour), said("took_place"), ""},
		"somebody cannot, days before":         {now.Add(5 * day), declined, "todo: interview_declined"},
		"somebody cannot goes before the rest": {now.Add(time.Hour), all(declined, noLink), "todo: interview_declined"},
		"without an answer, in two days":       {now.Add(2 * day), pending, ""},
		"without an answer, a day before":      {now.Add(day), pending, "todo: interview_unconfirmed"},
		"only whoever organizes it":            {now.Add(time.Hour), all(pending, func(m *Meeting) { m.Guests[1].Me = true }), ""},
		"without a link, in two days":          {now.Add(2 * day), noLink, ""},
		"without a link, which goes first":     {now.Add(time.Hour), all(noLink, pending), "todo: interview_no_link"},
		"in person nobody needs a link":        {now.Add(time.Hour), all(noLink, func(m *Meeting) { m.Mode = "in_person" }), ""},
		"without an answer, and it started":    {ago(time.Minute), pending, ""},
		"the candidate left and it goes on":    {now.Add(5 * day), func(m *Meeting) { m.Discarded = true }, "todo: interview_left"},
		"the process ended before it":          {now.Add(5 * day), all(pending, func(m *Meeting) { m.Finished, m.FinishedAt = true, ptr(ago(time.Hour)) }), "todo: interview_left"},
		"the process ended after it":           {ago(2 * time.Hour), func(m *Meeting) { m.Finished, m.FinishedAt = true, ptr(ago(time.Hour)) }, ""},
		"it is somebody else's":                {now.Add(5 * day), all(declined, func(m *Meeting) { m.Mine = false }), ""},
	} {
		w := world(nil)
		w.Meetings = []Meeting{meeting(test.starts, test.change)}
		if got := summary(w); got != test.want {
			t.Errorf("%s: %q, want %q", name, got, test.want)
		}
	}
	w := world(nil)
	w.Meetings = []Meeting{meeting(now.Add(3*time.Hour), all(pending, func(m *Meeting) { m.Created = ago(time.Hour) }))}
	if item := w.Items()[ViewTodo][0]; !item.At.Equal(ago(time.Hour)) || item.Interview == nil || item.Interview.ID != w.Meetings[0].ID || typeOf(item.Kind) != TypeInterview {
		t.Errorf("%+v", item)
	}
	w.Meetings = []Meeting{meeting(now.Add(time.Hour), pending)}
	if item := w.Items()[ViewTodo][0]; !item.At.Equal(businessdays.StartOfDay(now)) {
		t.Errorf("what today's lacks is of today: %s", item.At)
	}
}

// Somebody with an interview pending is not stalled; what follows it can be asked for, and only then it comes.
func TestInterviews_AndWhatFollows(t *testing.T) {
	who := person("Ana", ago(20*day))
	w := world(nil, who)
	with := func(change func(*Meeting)) *World {
		w.Meetings = []Meeting{meeting(now.Add(5*day), func(m *Meeting) { m.Person = who; change(m) })}
		return w
	}
	if got := summary(with(func(*Meeting) {})); got != "" {
		t.Errorf("with an interview to come: %q", got)
	}
	took := func(m *Meeting) {
		m.StartsAt, m.Outcome, m.OutcomeAt = ago(3*time.Hour), "took_place", ptr(ago(time.Hour))
	}
	if got := summary(with(took)); got != "" {
		t.Errorf("it has just taken place: %q", got)
	}
	long := func(m *Meeting) { took(m); m.StartsAt, m.OutcomeAt = ago(16*day), ptr(ago(15*day)) }
	if got := summary(with(long)); got != "todo: stalled" {
		t.Errorf("nobody moved them since: %q", got)
	}
	soon := func(m *Meeting) { took(m); m.StartsAt, m.OutcomeAt = ago(16*day), ptr(ago(4*day)) }
	if got := summary(with(soon)); got != "" {
		t.Errorf("they still have days to decide: %q", got)
	}
	with(took)
	w.Idle = nil
	id := KindInterviewNext + ":" + w.Meetings[0].ID.String()
	if item, err := w.Find(id); err != nil || !item.At.Equal(ago(time.Hour)) {
		t.Fatalf("it can be postponed: %+v %v", item, err)
	}
	for until, want := range map[time.Time]string{now.Add(day): "snoozed: interview_next", ago(time.Minute): "todo: interview_next"} {
		w.Snoozes = map[string]Snooze{id: {FactAt: ago(time.Hour), Until: until}}
		if got := summary(w); got != want {
			t.Errorf("until %s: %q, want %q", until, got, want)
		}
	}
	w.Meetings[0].Settled = true
	if got := summary(w); got != "" {
		t.Errorf("somebody moved them: %q", got)
	}
	q, err := NewQuery(Asked{Limit: DefaultLimit})
	if err != nil {
		t.Fatal(err)
	}
	page := w.Page(q)
	if len(page.Clients) != 0 {
		t.Errorf("%+v", page.Clients)
	}
}

func TestProposed_AsksOnceAndInsteadOfWhatTheInterviewWouldAsk(t *testing.T) {
	proposed := func(change func(*Proposed)) Proposed {
		out := Proposed{Person: person("Ana", ago(30*day)), Proposal: Proposal{Run: uuid.New(), Trigger: "test_finished", Next: Stage{ID: "next", Name: "Validación"}}, At: ago(time.Hour)}
		if change != nil {
			change(&out)
		}
		return out
	}
	one := proposed(nil)
	w := world(nil, one.Person)
	w.Proposed = []Proposed{one}
	if got := summary(w); got != "todo: proposed" {
		t.Errorf("whoever is proposed is not stalled too: %q", got)
	}
	item := w.Items()[ViewTodo][0]
	if item.ID != "proposed:"+one.Run.String() || item.Proposal == nil || item.Proposal.Next.Name != "Validación" || item.Late || item.CandidatesTotal != 1 {
		t.Errorf("%+v", item)
	}
	if page := w.Page(Query{View: ViewTodo, Limit: 5}); page.Types.Decide != 1 {
		t.Errorf("%+v", page.Types)
	}
	w.Proposed[0].Mine = false
	w.Idle = nil
	if got := summary(w); got != "" {
		t.Errorf("of somebody else: %q", got)
	}
	m := meeting(ago(3*time.Hour), func(m *Meeting) { m.Outcome, m.OutcomeAt = "took_place", ptr(ago(time.Hour)) })
	about := proposed(func(p *Proposed) { p.Person = m.Person })
	w = world(nil)
	w.Meetings, w.Snoozes = []Meeting{m}, map[string]Snooze{"interview_next:" + m.ID.String(): {FactAt: *m.OutcomeAt, Until: ago(time.Minute)}}
	if got := summary(w); got != "todo: interview_next" {
		t.Fatal(got)
	}
	w.Proposed = []Proposed{about}
	if got := summary(w); got != "todo: proposed" {
		t.Errorf("one interview asks for one thing: %q", got)
	}
}

func TestArrivals_AreOneMatterPerColumn(t *testing.T) {
	arrival := func(name string, at time.Duration) Arrival {
		return Arrival{Person: person(name, ago(at)), Text: "Revisa su perfil", At: ago(at)}
	}
	last, first := arrival("Bruno", time.Hour), arrival("Ana", 3*time.Hour)
	last.Text = "Llama hoy"
	w := world(nil)
	w.Arrivals = []Arrival{last, first}
	items := w.Items()[ViewTodo]
	if len(items) != 1 || items[0].Kind != KindArrived || items[0].CandidatesTotal != 2 || !items[0].At.Equal(last.At) || *items[0].Text != "Llama hoy" || !strings.HasPrefix(items[0].ID, "arrived:99999999") {
		t.Fatalf("%+v", items)
	}
	// Postponed, the next one to come brings it back.
	w.Snoozes[items[0].ID] = Snooze{FactAt: items[0].At, Until: now.Add(day)}
	if got := summary(w); got != "snoozed: arrived" {
		t.Error(got)
	}
	w.Arrivals = append(w.Arrivals, arrival("Carla", time.Minute))
	if got := summary(w); got != "todo: arrived" {
		t.Error(got)
	}
	// Once somebody has been there too long, being stalled says it. The rest of the team only knows of the arrival.
	long := arrival("Dora", 30*day)
	w = world(nil, long.Person)
	w.Arrivals = []Arrival{long}
	if got := summary(w); got != "todo: stalled" {
		t.Error(got)
	}
	long.Mine = false
	w = world(nil)
	w.Arrivals = []Arrival{long}
	if got := summary(w); got != "todo: arrived" {
		t.Error(got)
	}
}
