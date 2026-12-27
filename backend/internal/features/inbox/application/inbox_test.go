package application

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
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
	return Person{Participation: uuid.New(), Name: name, Vacancy: Vacancy{ID: uuid.MustParse("99999999-9999-4999-8999-999999999999")}, Client: client, Stage: Stage{ID: "review", Name: "Revisión"}, EnteredStage: entered, Mine: true}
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
