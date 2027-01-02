package application

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

// deliveryStore serves the vacancies of the delivery-time report.
type deliveryStore struct {
	*pipelineStore
	data *DeliveryTimeData
}

func (s *deliveryStore) LoadDeliveryTimes(context.Context, uuid.UUID) (*DeliveryTimeData, error) {
	return s.data, nil
}

var (
	lucia = Person{UserID: uuid.MustParse("00000000-0000-4000-8000-0000000000a1"), Name: ptr("Lucía")}
	rafa  = Person{UserID: uuid.MustParse("00000000-0000-4000-8000-0000000000a2"), Name: ptr("Rafa")}
)

// deliveredBy is a vacancy published on one day of October and delivered on another by somebody; the calendar of these tests counts every day.
func deliveredBy(who Person, title string, published, first, delivered int) *DeliveryVacancy {
	commitment := LocalDate(day(published + 10))
	at := day(delivered)
	v := &DeliveryVacancy{Vacancy: &Vacancy{ID: uuid.New(), Title: title, PublishedAt: day(published),
		Delivery:  DeliveryFacts{Configured: true, Commitment: &commitment, Target: ptr(3), TargetReachedAt: &at},
		Functions: []Function{{UserID: who.UserID, Function: "responsible", Start: day(published)}}}, Open: true, Area: "logistics", Level: "senior"}
	v.First = ptr(day(first))
	return v
}

func deliveryTimes(t *testing.T, query string, vacancies ...*DeliveryVacancy) *DeliveryTimeReport {
	t.Helper()
	store := &deliveryStore{pipelineStore: &pipelineStore{}, data: &DeliveryTimeData{Vacancies: vacancies, People: map[uuid.UUID]Person{lucia.UserID: lucia, rafa.UserID: rafa}}}
	r, err := NewService(store, everyDay, func() time.Time { return day(31) }).DeliveryTime(context.Background(), uuid.New(), query)
	if err != nil {
		t.Fatal(err)
	}
	return r
}

func TestDeliveryTime_TheDaysOfADelivery(t *testing.T) {
	paused := deliveredBy(lucia, "Paused", 1, 4, 20)
	paused.Stops = []Stop{{From: day(6), To: ptr(day(10))}, {From: day(15), To: ptr(day(16))}, {From: day(25)}}
	plain, before := deliveredBy(rafa, "Plain", 2, 5, 8), deliveredBy(rafa, "Before", -20, -15, -2)
	r := deliveryTimes(t, october, paused, plain, before)
	equal(t, 2, r.Total.Deliveries, "only those delivered in the period")
	equal(t, []string{"Plain", "Paused"}, []string{r.Deliveries[0].Vacancy.Title, r.Deliveries[1].Vacancy.Title})
	equal(t, [3]int{6, 3, 0}, [3]int{r.Deliveries[0].Days, r.Deliveries[0].ToFirst, r.Deliveries[0].Stopped})
	equal(t, [3]int{14, 3, 5}, [3]int{r.Deliveries[1].Days, r.Deliveries[1].ToFirst, r.Deliveries[1].Stopped}, "what it was stopped does not count, nor what came later")
	equal(t, 10.0, *r.Total.Median)
	equal(t, 3.0, *r.Total.ToFirst)
	equal(t, [2]int{1, 1}, [2]int{r.Total.OnTime, r.Total.Stopped})
	holds(t, r.Deliveries[0].Late == nil)
	equal(t, 9, *r.Deliveries[1].Late)
}

func TestDeliveryTime_WhoseItIs(t *testing.T) {
	handed := deliveredBy(lucia, "Handed over", 1, 3, 11)
	handed.Functions[0].End = ptr(day(8))
	handed.Functions = append(handed.Functions, Function{UserID: rafa.UserID, Function: "responsible", Start: day(8)})
	shared := deliveredBy(lucia, "Shared", 2, 3, 6)
	shared.Functions = []Function{{UserID: lucia.UserID, Function: "member", Start: day(2)}, {UserID: rafa.UserID, Function: "member", Start: day(2)}, {UserID: uuid.New(), Function: "collaborator", Start: day(2)}}
	r := deliveryTimes(t, october, handed, shared)
	equal(t, 2, r.Total.Deliveries, "a shared one counts once in the total")
	equal(t, 2, len(r.People))
	equal(t, [2]any{"Lucía", 1}, [2]any{*r.People[0].Person.Name, r.People[0].Deliveries}, "who takes less goes first")
	equal(t, [2]any{"Rafa", 2}, [2]any{*r.People[1].Person.Name, r.People[1].Deliveries})
	equal(t, 7.0, *r.People[1].Median)

	mine := deliveryTimes(t, october+"&recruiter_id="+lucia.UserID.String(), handed, shared)
	equal(t, 1, mine.Total.Deliveries, "the one that was handed over is not hers")
	equal(t, 1, len(mine.People), "and who shared it with her is not compared")
}

func TestDeliveryTime_ByKind(t *testing.T) {
	template, client := uuid.New(), uuid.New()
	a, b, c := deliveredBy(lucia, "A", 1, 2, 5), deliveredBy(lucia, "B", 1, 2, 9), deliveredBy(rafa, "C", 1, 2, 21)
	a.TemplateID, a.TemplateName, a.Requester = &template, "Operativos", &Requester{Kind: "client", ID: &client, Name: ptr("Bimbo")}
	c.Area, c.Level = "technology", ""
	r := deliveryTimes(t, october, a, b, c)
	equal(t, []KindFigure{{"logistics", "", 2, 6}, {"technology", "", 1, 20}}, r.Kinds.Area)
	equal(t, []KindFigure{{"senior", "", 2, 6}, {"", "", 1, 20}}, r.Kinds.Level, "a vacancy that does not say it is there too")
	equal(t, []KindFigure{{template.String(), "Operativos", 1, 4}, {"", "", 2, 14}}, r.Kinds.Template)
	equal(t, []KindFigure{{client.String(), "Bimbo", 1, 4}, {"", "", 2, 14}}, r.Kinds.Requester)
	equal(t, 1, deliveryTimes(t, october+"&template="+template.String(), a, b, c).Total.Deliveries)
	equal(t, 2, deliveryTimes(t, october+"&template=none", a, b, c).Total.Deliveries)
	equal(t, 2, len(deliveryTimes(t, october+"&template=none", a, b, c).Choices.Processes), "another process can still be chosen")
}

func TestDeliveryTime_MostlyOfOneArea(t *testing.T) {
	all := []*DeliveryVacancy{}
	for i, area := range []string{"technology", "technology", "sales", "legal"} {
		v := deliveredBy(rafa, area, 1, 2, 5+i)
		v.Area = area
		all = append(all, v)
	}
	equal(t, "technology", *deliveryTimes(t, october, all...).People[0].Mostly)
	holds(t, deliveryTimes(t, october, all[:3]...).People[0].Mostly == nil, "three are too few to say it")
	all[1].Area = "product"
	holds(t, deliveryTimes(t, october, all...).People[0].Mostly == nil, "nor when they are of everything")
}

func TestDeliveryTime_UpOrDown(t *testing.T) {
	now, last := deliveredBy(lucia, "Now", 1, 2, 9), deliveredBy(lucia, "Last month", -20, -15, -5)
	r := deliveryTimes(t, october, now, last)
	equal(t, Stretch{"2026-10-01", "2026-10-31", 1, ptr(8.0)}, r.Trend.Recent)
	equal(t, Stretch{"2026-08-31", "2026-09-30", 1, ptr(15.0)}, r.Trend.Before, "the same days, before")

	year := deliveryTimes(t, "from=2025-11-01&to=2026-10-31", now, last)
	equal(t, Stretch{"2026-08-03", "2026-10-31", 2, ptr(11.5)}, year.Trend.Recent, "of a long period, its last 90 days")
	equal(t, Stretch{"2026-05-05", "2026-08-02", 0, nil}, year.Trend.Before)
}

func TestDeliveryTime_TheLine(t *testing.T) {
	equal(t, 0, len(deliveryTimes(t, october, deliveredBy(lucia, "Alone", 1, 2, 5)).Line), "one delivery is not a line")
	r := deliveryTimes(t, "from=2025-11-01&to=2026-10-31", deliveredBy(lucia, "A", 1, 2, 5), deliveredBy(rafa, "B", 1, 2, 13), deliveredBy(rafa, "Long ago", -200, -199, -190))
	holds(t, len(r.Line) > 0 && len(r.Line) < 12, r.Line)
	for _, p := range r.Line {
		holds(t, p.Date >= "2026-08-20" && p.Median == 8, p)
	}
	equal(t, 0, len(r.People[0].Line), "hers is only one")
}

func TestDeliveryTime_NotDeliveredYet(t *testing.T) {
	out := func(title string, published, due int) *DeliveryVacancy {
		v := deliveredBy(lucia, title, published, 0, 0)
		v.Delivery.TargetReachedAt, v.First, v.Delivery.Commitment = nil, nil, ptr(LocalDate(day(due)))
		return v
	}
	late, soon, closed, paused := out("Late", 1, 28), out("Soon", 21, 33), out("Closed", 1, 2), out("Paused", 11, 40)
	late.Entries = []Entry{{ParticipationID: uuid.New(), At: day(5)}}
	closed.Open = false
	paused.Stops = []Stop{{From: day(13)}}
	r := deliveryTimes(t, october, soon, late, closed, paused)
	equal(t, 3, len(r.Pending))
	equal(t, [4]any{"Late", 30, -3, 1}, [4]any{r.Pending[0].Vacancy.Title, r.Pending[0].Days, r.Pending[0].Left, r.Pending[0].Delivered})
	equal(t, [3]any{"Soon", 10, 2}, [3]any{r.Pending[1].Vacancy.Title, r.Pending[1].Days, r.Pending[1].Left})
	equal(t, [3]any{"Paused", 2, true}, [3]any{r.Pending[2].Vacancy.Title, r.Pending[2].Days, r.Pending[2].Stopped})
	equal(t, 0, r.Total.Deliveries)
	equal(t, 3, len(deliveryTimes(t, "from=2026-01-01&to=2026-01-31", soon, late, closed, paused).Pending), "it is of today, whatever the period")
}

func TestDeliveryTime_WithoutAGoalAndNobody(t *testing.T) {
	none := deliveredBy(lucia, "No goal", 3, 3, 3)
	none.Delivery, none.First = DeliveryFacts{}, nil
	old := deliveredBy(lucia, "Old", -40, 0, 0)
	old.Delivery, old.First = DeliveryFacts{}, nil
	r := deliveryTimes(t, october, none, old)
	equal(t, 1, r.Total.WithoutGoal)
	equal(t, 0, len(r.Pending))

	body, err := json.Marshal(deliveryTimes(t, october))
	holds(t, err == nil, err)
	holds(t, !strings.Contains(string(body), `":null,"deliveries":null`) && strings.Contains(string(body), `"deliveries":[]`) && strings.Contains(string(body), `"area":[]`) && strings.Contains(string(body), `"pending":[]`), string(body))
}

func TestDeliveryTime_RefusesWhatItDoesNotKnow(t *testing.T) {
	store := &deliveryStore{pipelineStore: &pipelineStore{}, data: &DeliveryTimeData{}}
	s := NewService(store, everyDay, func() time.Time { return day(31) })
	for _, bad := range []string{"template=x", "vacancy_id=" + uuid.NewString(), "column=c_0123456789abcdef", "limit=5"} {
		_, err := s.DeliveryTime(context.Background(), uuid.New(), october+"&"+bad)
		var invalid *InvalidFilter
		holds(t, errors.As(err, &invalid), bad, err)
	}
}
