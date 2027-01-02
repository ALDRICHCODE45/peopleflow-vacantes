package application

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

var (
	bimbo = &Requester{Kind: "client", ID: ptr(uuid.MustParse("00000000-0000-4000-8000-0000000000c1")), Name: ptr("Bimbo")}
	marea = &Requester{Kind: "client", ID: ptr(uuid.MustParse("00000000-0000-4000-8000-0000000000c2")), Name: ptr("Marea")}
	rrhh  = &Requester{Kind: "internal_area", ID: ptr(uuid.MustParse("00000000-0000-4000-8000-0000000000c3")), Name: ptr("RR. HH.")}
)

// askedBy is a vacancy of somebody, open since a day of October, that belongs to Lucía.
func askedBy(who *Requester, title string, published int) *DeliveryVacancy {
	return &DeliveryVacancy{Vacancy: &Vacancy{ID: uuid.New(), Title: title, PublishedAt: day(published), Requester: who, Headcount: ptr(2),
		Tramos:    []Tramo{{UserID: lucia.UserID, Start: day(published)}},
		Functions: []Function{{UserID: lucia.UserID, Function: "responsible", Start: day(published)}}}, Open: true, Area: "logistics"}
}

func (v *DeliveryVacancy) closed(on int, reason string) *DeliveryVacancy {
	v.Open, v.Closes = false, []Close{{At: day(on), Reason: &reason}}
	return v
}

func answered(who *Requester, sent, back int, yes bool, reason string) Sending {
	return Sending{Client: who, SentAt: day(sent), AnsweredAt: ptr(day(back)), Yes: yes, Reason: reason}
}

func clientsOf(t *testing.T, query string, vacancies ...*DeliveryVacancy) *ClientsReport {
	t.Helper()
	store := &deliveryStore{pipelineStore: &pipelineStore{}, data: &DeliveryTimeData{Vacancies: vacancies, People: map[uuid.UUID]Person{}}}
	r, err := NewService(store, everyDay, func() time.Time { return day(31) }).Clients(context.Background(), uuid.New(), query)
	if err != nil {
		t.Fatal(err)
	}
	return r
}

func lane(c *ClientFigure) string {
	out := []string{}
	for _, v := range c.Vacancies {
		out = append(out, v.Vacancy.Title)
	}
	return strings.Join(out, ",")
}

func TestClients_WhatWasAskedAndHowItEnded(t *testing.T) {
	replacement := askedBy(bimbo, "Replacement", 12)
	replacement.Kind = KindReplacement
	silent := askedBy(bimbo, "No seats nor area", 9).closed(20, "cancelled")
	silent.Headcount, silent.Area = nil, ""
	sales := askedBy(bimbo, "Sales", 3).closed(15, "filled")
	sales.Area = "sales"
	r := clientsOf(t, october, askedBy(marea, "One", 5), askedBy(bimbo, "Open", 10), sales, silent, askedBy(bimbo, "Old and alive", -10), askedBy(bimbo, "Old and gone", -60).closed(-40, "filled"), replacement, askedBy(nil, "Nobody's", 4), askedBy(rrhh, "Inside", 2))
	equal(t, 4, len(r.Clients))
	c := r.Clients[0]
	equal(t, "Bimbo", *c.Requester.Name, "who asks for more goes first")
	equal(t, [6]int{3, 1, 1, 1, 2, 1}, [6]int{c.Asked, c.Open, c.Filled, c.Closed, c.OpenNow, c.Replacements}, "three add up to what was asked; the old one is only open")
	equal(t, 4, c.Seats, "one that does not say it adds nothing")
	equal(t, []string{"logistics", "sales"}, c.Areas)
	equal(t, "Old and alive,Sales,No seats nor area,Open", lane(c), "alive in the period, the oldest first")
	equal(t, [2]bool{false, true}, [2]bool{c.Vacancies[0].Asked, c.Vacancies[1].Asked})
	equal(t, "filled", c.Vacancies[1].State)
	equal(t, day(15), *c.Vacancies[1].EndedAt)
	equal(t, true, c.Vacancies[3].EndedAt == nil && c.Vacancies[3].State == "open")
	equal(t, [2]int{6, 10}, [2]int{r.Total.Asked, r.Total.Seats})
	for _, one := range r.Clients {
		equal(t, true, one.Answers == nil, "nobody was sent to them")
	}
}

func TestClients_MoreOrLess(t *testing.T) {
	// October against September: one asked for before and nothing now is still told.
	r := clientsOf(t, october, askedBy(bimbo, "a", 2), askedBy(bimbo, "b", 30), askedBy(bimbo, "c", -5), askedBy(marea, "d", -6).closed(-2, "filled"), askedBy(marea, "e", -70).closed(-50, "filled"))
	equal(t, Dates{"2026-10-01", "2026-10-31"}, r.Stretches.Recent)
	equal(t, "2026-09-30", r.Stretches.Before.To)
	equal(t, 2, len(r.Clients))
	equal(t, [2]int{2, 1}, [2]int{r.Clients[0].Recent, r.Clients[0].Before})
	equal(t, [3]int{0, 0, 1}, [3]int{r.Clients[1].Asked, r.Clients[1].Recent, r.Clients[1].Before})
	equal(t, 0, len(r.Clients[1].Vacancies))
}

func TestClients_HowTheyAnswer(t *testing.T) {
	v := askedBy(bimbo, "v", 1)
	v.Sendings = []Sending{
		answered(bimbo, 2, 4, true, ""), answered(bimbo, 2, 4, false, "wrong_profile"), answered(bimbo, 2, 2, false, "wrong_profile"), answered(bimbo, 3, 9, false, "other"), answered(bimbo, -9, -2, true, ""),
		{Client: bimbo, SentAt: day(20), Waiting: true}, {Client: bimbo, SentAt: day(25), Waiting: true}, {Client: bimbo, SentAt: day(8)},
	}
	// It was sent to somebody else when the vacancy was theirs.
	v.Sendings = append(v.Sendings, answered(marea, 5, 6, true, ""))
	other := askedBy(bimbo, "other", 2)
	other.Sendings = []Sending{{Client: bimbo, SentAt: day(11), Waiting: true}}
	r := clientsOf(t, october, v, other)
	a := r.Clients[0].Answers
	equal(t, [3]int{4, 1, 3}, [3]int{a.Total, a.Yes, a.Waiting}, "only what was answered in the period, and what is awaited today")
	equal(t, 2.0, *a.Median)
	equal(t, []AnswerDays{{0, 1}, {2, 2}, {6, 1}}, a.Days)
	equal(t, []AnswerReason{{"wrong_profile", 2}, {"other", 1}}, a.Reasons)
	equal(t, "Marea", *r.Clients[1].Requester.Name)
	equal(t, [2]int{1, 0}, [2]int{r.Clients[1].Answers.Total, r.Clients[1].Asked})
	equal(t, 5, r.Total.Answers)
	equal(t, 2, len(r.Waiting))
	equal(t, "other", r.Waiting[0].Vacancy.Title, "the longest first")
	equal(t, [2]int{2, 11}, [2]int{r.Waiting[1].Candidates, r.Waiting[1].Days}, "since the first one sent")
	inside := askedBy(rrhh, "inside", 2)
	inside.Sendings = []Sending{answered(rrhh, 3, 5, true, "")}
	equal(t, 1, clientsOf(t, october, inside).Clients[0].Answers.Yes, "an area of the company answers too")
	// What is awaited does not depend on the period.
	old := clientsOf(t, "from=2026-01-01&to=2026-01-31", v, other)
	equal(t, 2, len(old.Waiting))
	equal(t, [2]int{0, 3}, [2]int{old.Clients[0].Asked, old.Clients[0].Answers.Waiting})
}

func TestClients_HowItGoesWithThem(t *testing.T) {
	quick, late := deliveredBy(lucia, "quick", 1, 2, 5), deliveredBy(lucia, "late", 2, 5, 20)
	replacement := deliveredBy(lucia, "replacement", 3, 4, 9)
	replacement.Kind = KindReplacement
	all := []*DeliveryVacancy{quick, late, replacement, deliveredBy(rafa, "before", -20, -15, -2)}
	for _, v := range all {
		v.Requester = bimbo
	}
	quick.Credits = []Credit{{HiredAt: day(8), Status: "active"}, {HiredAt: day(9), Status: "did_not_hold"}, {HiredAt: day(-3), Status: "active"}}
	r := clientsOf(t, october, all...)
	c := r.Clients[0]
	equal(t, [2]int{3, 2}, [2]int{c.Delivery.Deliveries, c.Delivery.OnTime})
	equal(t, [2]int{2, 1}, [2]int{c.Hired, c.Left})
	same := deliveryTimes(t, october, all...).Kinds.Requester[0]
	equal(t, same.Median, *c.Delivery.Median, "the same figure as the delivery time")
	equal(t, same.Deliveries, c.Delivery.Deliveries)
	equal(t, *c.Delivery.Median, *r.Total.ToDeliver)
}

func TestClients_Filters(t *testing.T) {
	mine, theirs := askedBy(bimbo, "mine", 2), askedBy(marea, "theirs", 3)
	theirs.Tramos[0].UserID, theirs.Functions[0].UserID = rafa.UserID, rafa.UserID
	theirs.TemplateID, theirs.TemplateName = ptr(uuid.New()), "Operativos"
	mine.Sendings = []Sending{answered(bimbo, 3, 4, true, ""), {Client: bimbo, SentAt: day(5), Waiting: true}}
	theirs.Sendings = []Sending{answered(marea, 4, 6, true, ""), {Client: marea, SentAt: day(5), Waiting: true}}
	theirs.Credits = []Credit{{HiredAt: day(8), Status: "active", Recipients: []Recipient{{UserID: lucia.UserID}}}}
	names := func(more string) string {
		r := clientsOf(t, october+more, mine, theirs, askedBy(rrhh, "inside", 4))
		out := []string{}
		for _, c := range r.Clients {
			waiting := 0
			if c.Answers != nil {
				waiting = c.Answers.Waiting
			}
			equal(t, waiting, len(slices.DeleteFunc(slices.Clone(r.Waiting), func(a Awaited) bool { return *a.Requester.ID != *c.Requester.ID })))
			out = append(out, *c.Requester.Name)
		}
		return strings.Join(out, ",")
	}
	equal(t, "Bimbo,Marea,RR. HH.", names(""))
	equal(t, "Bimbo,Marea", names("&requester_kind=client"))
	equal(t, "RR. HH.", names("&requester_kind=internal_area"))
	equal(t, "Marea", names("&requester_kind=client&requester_id="+marea.ID.String()))
	equal(t, "Marea", names("&recruiter_id="+rafa.UserID.String()))
	equal(t, "Marea", names("&template="+theirs.TemplateID.String()))
	lucias := clientsOf(t, october+"&recruiter_id="+lucia.UserID.String(), mine, theirs)
	equal(t, 2, len(lucias.Clients), "Marea only because of the placement credited to her")
	equal(t, [3]int{0, 0, 1}, [3]int{lucias.Clients[1].Asked, lucias.Clients[1].OpenNow, lucias.Clients[1].Hired})
	equal(t, 2, len(lucias.Choices.Processes), "choosing never hides the other processes")

	_, err := NewService(&deliveryStore{pipelineStore: &pipelineStore{}, data: &DeliveryTimeData{}}, everyDay, nil).Clients(context.Background(), uuid.New(), october+"&process_kind=original")
	var invalid *InvalidFilter
	equal(t, true, errors.As(err, &invalid))
}

func TestClients_NothingIsNull(t *testing.T) {
	raw, err := json.Marshal(clientsOf(t, october))
	if err != nil {
		t.Fatal(err)
	}
	for _, list := range []string{`"clients":[]`, `"waiting":[]`, `"processes":[]`} {
		if !strings.Contains(string(raw), list) {
			t.Errorf("%s is missing in %s", list, raw)
		}
	}
}
