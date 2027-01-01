package application

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

// processStore serves the vacancies of the process report and keeps what was audited.
type processStore struct {
	*pipelineStore
	data    *ProcessData
	audited []DetailAudit
	fail    error
}

func (s *processStore) LoadProcess(context.Context, uuid.UUID, Period) (*ProcessData, error) {
	return s.data, nil
}

func (s *processStore) RecordDetail(_ context.Context, a DetailAudit) error {
	if s.fail != nil {
		return s.fail
	}
	s.audited = append(s.audited, a)
	return nil
}

func (s *processStore) Names(context.Context, uuid.UUID, NameQuery) (Names, error) {
	return Names{People: map[uuid.UUID]Person{}}, nil
}

func processService(vacancies ...*ProcessVacancy) (*Service, *processStore) {
	store := &processStore{pipelineStore: &pipelineStore{}, data: &ProcessData{Vacancies: vacancies, People: map[uuid.UUID]Person{}}}
	return NewService(store, everyDay, func() time.Time { return day(25) }), store
}

func busy(template *uuid.UUID, name string) *ProcessVacancy {
	v := processVacancy(template, name, 1, agencyColumns()...)
	v.person("Zoe", "Nuevos", 2).move("Quick Meeting", 4).step("Por agendar", 5).move("Terna al cliente", 12).done()
	v.person("Ana", "Quick Meeting", 3).leave("salary_expectation", 6).done()
	v.person("Luis", "Quick Meeting", 10).step("Agendada", 11).done()
	v.person("Eva", "Quick Meeting", 20).done()
	v.person("Iván", "Terna al cliente", 3).move("Quick Meeting", 9).done()
	v.person("Old", "Quick Meeting", -20).done()
	v.person("Sol", "Quick Meeting", 3).move("Placement", 12).done()
	v.person("Mar", "Terna al cliente", 4).move("Quick Meeting", 6).move("Nuevos", 7).done()
	return v
}

const october = "from=2026-10-01&to=2026-10-31"

// The list of each filter has as many people as the figure, by process and all together.
func TestProcessPeople_AreTheFigures(t *testing.T) {
	template := uuid.New()
	s, _ := processService(busy(&template, "A"), busy(&template, "A"), busy(nil, ""))
	company, actor := uuid.New(), uuid.New()
	for _, which := range []string{"", "&template=" + template.String(), "&template=none"} {
		r, err := s.Process(context.Background(), company, october+which)
		holds(t, err == nil, err)
		for _, col := range r.Columns {
			figures := []int{col.Arrived, col.MovedOn, col.MovedBack, col.Left, col.Here, col.Ended, col.Hired, col.OverLimit, col.HereNow, col.Stalled}
			for i, what := range append([]string{""}, processWhats...) {
				ask := october + which + "&column=" + col.Key
				if what != "" {
					ask += "&what=" + what
				}
				l, err := s.ListProcessPeople(context.Background(), company, actor, ask)
				if err != nil {
					t.Fatal(err)
				}
				if l.Total != figures[i] {
					t.Errorf("%s %q of %s: %d people, and the figure is %d", which, what, col.Name, l.Total, figures[i])
				}
				f := l.Facets.What
				equal(t, figures, []int{f.All, f.MovedOn, f.MovedBack, f.Left, f.Here, f.Ended, f.Hired, f.OverLimit, f.HereNow, f.Stalled})
				equal(t, ColumnFilter{col.Key, col.Name, col.Kind, col.Limit}, l.AppliedFilters["column"])
			}
		}
	}
}

func TestProcessPeople_Rows(t *testing.T) {
	s, store := processService(busy(nil, ""))
	r, err := s.Process(context.Background(), uuid.New(), october+"&template=none")
	holds(t, err == nil, err)
	quick := columnOf(t, r, "Quick Meeting").Key
	l, err := s.ListProcessPeople(context.Background(), uuid.New(), uuid.New(), october+"&template=none&sort=candidate&column="+quick)
	holds(t, err == nil, err)
	got := []string{}
	for _, p := range l.Items {
		reason, n := "", "-"
		if p.Reason != nil {
			reason = p.Reason.Code
		}
		if p.BusinessDays != nil {
			n = fmt.Sprint(*p.BusinessDays)
		}
		got = append(got, strings.Join([]string{p.Candidate.FullName, n, p.Outcome, text(p.To), reason, text(p.Step), fmt.Sprint(p.TooLong), fmt.Sprint(p.CameBack)}, "|"))
	}
	equal(t, []string{"Ana|3|left||salary_expectation||false|false", "Eva|5|here||||false|false", "Iván|16|here||||true|true", "Luis|15|here|||Agendada|true|false",
		"Mar|1|moved_back|Nuevos|||false|true", "Sol|9|moved_on|Placement|||true|false", "Zoe|8|moved_on|Terna al cliente||Por agendar|true|false"}, got)
	equal(t, 1, len(store.audited))
	equal(t, "process_people", store.audited[0].Report)
	equal(t, any("none"), store.audited[0].Filters["template"])
	equal(t, any(quick), store.audited[0].Filters["column"])

	store.fail = errors.New("no audit")
	_, err = s.ListProcessPeople(context.Background(), uuid.New(), uuid.New(), october+"&column="+quick)
	holds(t, err != nil, "without its record nothing is served")
}

func TestProcessPeople_PagesExportAndWhatIsNotThere(t *testing.T) {
	s, store := processService(busy(nil, ""))
	company := uuid.New()
	base := october + "&template=none"
	r, _ := s.Process(context.Background(), company, base)
	ask := base + "&sort=business_days&column=" + columnOf(t, r, "Quick Meeting").Key
	seen, cursor := []string{}, ""
	for range 9 {
		l, err := s.ListProcessPeople(context.Background(), company, uuid.New(), ask+"&limit=3"+cursor)
		if err != nil {
			t.Fatal(err)
		}
		for _, p := range l.Items {
			seen = append(seen, p.Candidate.FullName)
		}
		if l.NextCursor == nil {
			break
		}
		cursor = "&cursor=" + *l.NextCursor
	}
	equal(t, []string{"Iván", "Luis", "Sol", "Zoe", "Eva", "Ana", "Mar"}, seen)

	store.audited = nil
	e, err := s.Export(context.Background(), company, uuid.New(), "process-people", ask)
	if err != nil {
		t.Fatal(err)
	}
	equal(t, 7, e.Len())
	equal(t, "metricas-personas-por-columna-2026-10-01-2026-10-31.csv", e.Filename)
	equal(t, []string{"15", "Sí", "Sigue ahí", "", "", "Agendada", "No", "Original"}, e.Record(1)[8:])
	equal(t, []string{"3", "No", "Salió", "", "Expectativa salarial", "", "No", "Original"}, e.Record(5)[8:])
	equal(t, len(processPersonHeader), len(e.Record(0)))
	holds(t, len(store.audited) == 1 && store.audited[0].Exported && store.audited[0].RowCount == 7)

	l, err := s.ListProcessPeople(context.Background(), company, uuid.New(), base+"&column=c_0000000000000000")
	holds(t, err == nil && l.Total == 0, "a column that is not there any more")
	for _, bad := range []string{"", "&column=x", "&column=c_0000000000000000&what=nothing"} {
		var invalid *InvalidFilter
		_, err := s.ListProcessPeople(context.Background(), company, uuid.New(), base+bad)
		holds(t, errors.As(err, &invalid), bad)
	}
}

func TestProcess_WhatCanBeChosen(t *testing.T) {
	template := uuid.New()
	a, b, c := busy(&template, "B"), busy(&template, "A"), busy(nil, "C")
	s, _ := processService(a, b, c)
	r, err := s.Process(context.Background(), uuid.New(), october+"&template="+template.String()+"&vacancy_id="+a.ID.String())
	holds(t, err == nil, err)
	equal(t, []string{"A vacancy", "B vacancy"}, []string{r.Choices.Vacancies[0].Title, r.Choices.Vacancies[1].Title})
	equal(t, 2, len(r.Choices.Vacancies))
	equal(t, 1, r.Total.Vacancies, "and only the chosen one is counted")
	equal(t, 1, len(r.Processes), "the same in the comparison")
	equal(t, 2, len(r.Choices.Processes), "but another process can still be chosen")
}
