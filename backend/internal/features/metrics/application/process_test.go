package application

import (
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/businessdays"
	"github.com/google/uuid"
)

// The process report (process-report-v1 §1) over a small world whose answers are known beforehand. Every day is a
// business day here, so the days are those of the calendar.

func equal(t *testing.T, want, got any, why ...any) {
	t.Helper()
	if !reflect.DeepEqual(want, got) {
		t.Errorf("want %+v, got %+v %s", want, got, fmt.Sprint(why...))
	}
}

func holds(t *testing.T, ok bool, why ...any) {
	t.Helper()
	if !ok {
		t.Error("it does not hold", fmt.Sprint(why...))
	}
}

var everyDay = businessdays.Calendar(func(time.Time) bool { return true })

func day(n int) time.Time { return time.Date(2026, 10, n, 18, 0, 0, 0, time.UTC) }

type journeyBuilder struct {
	j ProcessJourney
	v *ProcessVacancy
}

func processVacancy(template *uuid.UUID, name string, created int, columns ...PipelineStage) *ProcessVacancy {
	v := &ProcessVacancy{Vacancy: &Vacancy{ID: uuid.New(), Title: name + " vacancy"}, CreatedAt: day(created), Open: true, TemplateID: template, TemplateName: name}
	for i := range columns {
		columns[i].ID = uuid.New()
	}
	v.Pipeline = Pipeline{Stages: columns, Exit: uuid.New(), ExitName: "Descartados"}
	return v
}

func (v *ProcessVacancy) column(name string) uuid.UUID {
	for _, s := range append(append([]PipelineStage{}, v.Pipeline.Stages...), v.Pipeline.Retired...) {
		if s.Name == name {
			return s.ID
		}
	}
	panic("no column " + name)
}

func (v *ProcessVacancy) person(name, column string, at int) *journeyBuilder {
	b := &journeyBuilder{v: v, j: ProcessJourney{ID: uuid.New(), Candidate: Candidate{FullName: name}, CreatedAt: day(at)}}
	return b.add("intake", column, at)
}

func (b *journeyBuilder) add(kind, column string, at int) *journeyBuilder {
	b.j.Moves = append(b.j.Moves, ProcessMove{Kind: kind, StageID: b.v.column(column), At: day(at)})
	return b
}
func (b *journeyBuilder) move(column string, at int) *journeyBuilder {
	return b.add("move", column, at)
}
func (b *journeyBuilder) step(name string, at int) *journeyBuilder {
	last := b.j.Moves[len(b.j.Moves)-1].StageID
	b.j.Moves = append(b.j.Moves, ProcessMove{Kind: "substate", StageID: last, At: day(at), Step: &name})
	return b
}
func (b *journeyBuilder) leave(code string, at int) *journeyBuilder {
	group := "recruiter"
	gone := day(at)
	b.j.DiscardedAt = &gone
	b.j.Moves = append(b.j.Moves, ProcessMove{Kind: "discard", StageID: b.v.Pipeline.Exit, At: day(at), ReasonGroup: &group, ReasonCode: &code})
	return b
}
func (b *journeyBuilder) done() {
	b.v.Journeys = append(b.v.Journeys, b.j)
}

func report(t *testing.T, template *TemplateFilter, asOf int, vacancies ...*ProcessVacancy) *ProcessReport {
	t.Helper()
	p, err := NewPeriod("2026-10-01", "2026-10-31")
	holds(t, err == nil, err)
	return buildProcess(vacancies, p, template, day(asOf), everyDay)
}

func columnOf(t *testing.T, r *ProcessReport, name string) ProcessColumn {
	t.Helper()
	for _, c := range r.Columns {
		if c.Name == name {
			return c
		}
	}
	t.Fatalf("no column %q in %v", name, names(r))
	return ProcessColumn{}
}

func names(r *ProcessReport) []string {
	out := []string{}
	for _, c := range r.Columns {
		out = append(out, c.Name)
	}
	return out
}

func agencyColumns() []PipelineStage {
	return []PipelineStage{{Kind: "new", Key: "new", Name: "Nuevos"}, {Kind: "custom", Key: "own_1", Name: "Quick Meeting"}, {Kind: "custom", Key: "own_2", Name: "Terna al cliente"}, {Kind: "placement", Key: "placement", Name: "Placement"}}
}

func TestProcess_WhatHappenedWithEachStay(t *testing.T) {
	template := uuid.New()
	v := processVacancy(&template, "Mandos medios", 1, agencyColumns()...)
	v.Pipeline.Limits = businessdays.Limits{v.column("Quick Meeting").String(): 4}
	v.person("Goes all the way", "Nuevos", 2).move("Quick Meeting", 4).move("Terna al cliente", 10).move("Placement", 12).done()
	v.person("Leaves", "Nuevos", 2).move("Quick Meeting", 3).leave("salary", 6).done()
	v.person("Stays", "Nuevos", 5).move("Quick Meeting", 7).done()
	v.person("Comes back", "Nuevos", 2).move("Quick Meeting", 3).move("Terna al cliente", 5).move("Quick Meeting", 18).done()
	v.person("Before the period", "Nuevos", -20).done()

	r := report(t, &TemplateFilter{ID: template}, 20, v)
	equal(t, []string{"Nuevos", "Quick Meeting", "Terna al cliente", "Placement"}, names(r), "in the order of the process")

	quick := columnOf(t, r, "Quick Meeting")
	equal(t, 4, quick.Arrived, "each person once, by the last stay")
	equal(t, [6]int{1, 0, 1, 2, 0, 0}, fates(quick), "on, back, left, here, ended, hired")
	equal(t, 1, quick.CameBack)
	equal(t, LimitRange{4, 4}, quick.Limit)
	equal(t, 2, quick.HereNow)
	equal(t, 1, quick.Stalled, "thirteen days against a limit of four; the one who came back has two")
	// The finished ones: six days (4 to 10) and three (3 to 6).
	equal(t, 4.5, *quick.Median)
	equal(t, 1, quick.OverLimit)
	equal(t, []DayBucket{{Days: 0}, {Days: 1}, {Days: 2}, {Days: 3, People: 1}, {Days: 4}, {Days: 5}, {Days: 6, People: 1}}, quick.Days)
	equal(t, []ReasonFigure{{Group: "recruiter", Code: "salary", People: 1}}, quick.Reasons)

	client := columnOf(t, r, "Terna al cliente")
	equal(t, [6]int{1, 1, 0, 0, 0, 0}, fates(client), "one went back to Quick Meeting")

	last := columnOf(t, r, "Placement")
	equal(t, [6]int{0, 0, 0, 0, 0, 1}, fates(last))
	holds(t, last.Median == nil)
	equal(t, 0, last.Stalled, "nobody is stalled where the process ends")

	equal(t, 5, columnOf(t, r, "Nuevos").Arrived+1, "who arrived before the period does not count")
	equal(t, 1, columnOf(t, r, "Nuevos").HereNow, "but is there today")
	equal(t, 4, r.Total.People)
	equal(t, 1, r.Total.Hired)
	equal(t, 10.0, *r.Total.MedianToHire)
	for _, c := range r.Columns {
		o := fates(c)
		equal(t, c.Arrived, o[0]+o[1]+o[2]+o[3]+o[4]+o[5], c.Name)
		holds(t, regexp.MustCompile(`^c_[0-9a-f]{16}$`).MatchString(c.Key), c.Key)
	}
}

func fates(c ProcessColumn) [6]int {
	return [6]int{c.MovedOn, c.MovedBack, c.Left, c.Here, c.Ended, c.Hired}
}

func TestProcess_AClosedVacancyHasNobodyToday(t *testing.T) {
	v := processVacancy(nil, "", 1, agencyColumns()...)
	v.person("Was there", "Quick Meeting", 3).done()
	v.Open = false
	c := columnOf(t, report(t, nil, 25, v), "Quick Meeting")
	equal(t, [6]int{0, 0, 0, 0, 1, 0}, fates(c))
	equal(t, 0, c.HereNow)
	equal(t, 0, c.Stalled)
	holds(t, c.Median == nil, "nobody finished")
}

func TestProcess_ADiscardThatIsNotInTheHistory(t *testing.T) {
	v := processVacancy(nil, "", 1, agencyColumns()...)
	gone, group, code := day(9), "candidate", "withdrew"
	v.person("A", "Quick Meeting", 3).done()
	v.Journeys[0].DiscardedAt, v.Journeys[0].ReasonGroup, v.Journeys[0].ReasonCode = &gone, &group, &code
	c := columnOf(t, report(t, nil, 25, v), "Quick Meeting")
	equal(t, [6]int{0, 0, 1, 0, 0, 0}, fates(c))
	equal(t, 0, c.HereNow)
	equal(t, 6.0, *c.Median)
	equal(t, []ReasonFigure{{"candidate", "withdrew", 1}}, c.Reasons)
}

func TestProcess_Steps(t *testing.T) {
	v := processVacancy(nil, "", 1, agencyColumns()...)
	v.person("One", "Quick Meeting", 2).step("Por agendar", 2).step("Agendada", 6).move("Terna al cliente", 8).done()
	v.person("Two", "Quick Meeting", 2).step("por agendar ", 3).done()
	c := columnOf(t, report(t, nil, 20, v), "Quick Meeting")
	equal(t, 2, len(c.Steps))
	equal(t, "Por agendar", c.Steps[0].Name)
	equal(t, 2, c.Steps[0].People, "the same name written in another way")
	equal(t, 4.0, *c.Steps[0].Median, "only who already left it says how long")
	equal(t, 2.0, *c.Steps[1].Median)
	equal(t, 1, c.Arrived-c.MovedOn, "a step is never a new stay")
}

func TestProcess_TheSameColumnOfSeveralVacancies(t *testing.T) {
	template := uuid.New()
	old := processVacancy(&template, "Mandos medios", 1, agencyColumns()...)
	renamed := agencyColumns()
	renamed[1].Name = "Primera llamada"
	renamed = append(renamed[:2], append([]PipelineStage{{Kind: "custom", Name: "Referencias"}}, renamed[2:]...)...)
	recent := processVacancy(&template, "Mandos medios", 5, renamed...)
	byHand := agencyColumns()
	byHand = append(byHand[:3], append([]PipelineStage{{Kind: "custom", Name: " referencias"}}, byHand[3:]...)...)
	other := processVacancy(&template, "Mandos medios", 2, byHand...)
	old.person("A", "Quick Meeting", 3).done()
	recent.person("B", "Primera llamada", 6).done()
	recent.person("C", "Referencias", 6).done()
	other.person("D", " referencias", 6).done()

	r := report(t, &TemplateFilter{ID: template}, 20, old, other, recent)
	equal(t, []string{"Nuevos", "Primera llamada", "Referencias", "Terna al cliente", "Placement"}, names(r), "the newest one names them and gives the order")
	equal(t, 2, columnOf(t, r, "Primera llamada").Arrived, "renamed in one of them, and the same column")
	equal(t, 2, columnOf(t, r, "Referencias").Arrived, "added by hand in two of them")
	equal(t, 3, columnOf(t, r, "Primera llamada").Vacancies)
}

func TestProcess_AllTogether(t *testing.T) {
	a, b := uuid.New(), uuid.New()
	one := processVacancy(&a, "Mandos medios", 1, agencyColumns()...)
	sales := agencyColumns()
	sales[2].Name, sales[1].Name = "QUICK MEETING", "Filtro"
	two := processVacancy(&b, "Ventas", 2, sales...)
	hand := processVacancy(nil, "", 3, agencyColumns()...)
	one.person("A", "Quick Meeting", 3).move("Terna al cliente", 9).done()
	two.person("B", "QUICK MEETING", 3).move("Placement", 5).done()
	two.person("C", "Filtro", 3).done()
	hand.person("D", "Quick Meeting", 3).done()

	r := report(t, nil, 20, one, two, hand)
	quick := r.Columns[0]
	equal(t, "Quick Meeting", quick.Name, "the most used first, named as in the newest one")
	equal(t, 3, quick.Arrived)
	equal(t, 4.0, *quick.Median)
	got := map[string]string{}
	for _, p := range quick.Processes {
		got[p.Name] = fmt.Sprintf("%d %v", p.Arrived, p.Median != nil)
	}
	equal(t, map[string]string{"Mandos medios": "1 true", "Ventas": "1 true", "": "1 false"}, got)
	equal(t, 3, len(r.Processes))
	holds(t, r.Total.Slowest == nil)

	only := report(t, &TemplateFilter{None: true}, 20, one, two, hand)
	equal(t, 1, columnOf(t, only, "Quick Meeting").Arrived)
	equal(t, 3, len(only.Processes), "the list of processes does not follow the one chosen")
	equal(t, 0, len(only.Columns[0].Processes))
}

// What only an older vacancy has goes where it was there, not at the end.
func TestProcess_AColumnOfAnOlderVacancyKeepsItsPlace(t *testing.T) {
	with := agencyColumns()
	with = append(with[:2], append([]PipelineStage{{Kind: "custom", Name: "Examen"}}, with[2:]...)...)
	r := report(t, nil, 20, processVacancy(nil, "", 1, with...), processVacancy(nil, "", 5, agencyColumns()...))
	one := report(t, &TemplateFilter{None: true}, 20, processVacancy(nil, "", 1, with...), processVacancy(nil, "", 5, agencyColumns()...))
	equal(t, []string{"Nuevos", "Quick Meeting", "Examen", "Terna al cliente", "Placement"}, names(one))
	equal(t, 5, len(r.Columns))
}

// The name is that of the newest vacancy that has the column, not of the process with the newest vacancy.
func TestProcess_TheNameOfAJoinedColumn(t *testing.T) {
	a, b := uuid.New(), uuid.New()
	old := processVacancy(&a, "A", 1, PipelineStage{Kind: "custom", Name: "quick meeting"})
	newest := processVacancy(&a, "A", 9, PipelineStage{Kind: "custom", Name: "Otra"})
	between := processVacancy(&b, "B", 5, PipelineStage{Kind: "custom", Name: "Quick Meeting"})
	equal(t, []string{"Otra", "Quick Meeting"}, names(report(t, nil, 20, old, newest, between)))
}

// A column of their own called like a built-in one is another column of the process.
func TestProcess_TwoColumnsWithOneName(t *testing.T) {
	v := processVacancy(nil, "", 1, PipelineStage{Kind: "screening", Key: "screening", Name: "Filtro"}, PipelineStage{Kind: "custom", Name: "Filtro"})
	v.Journeys = []ProcessJourney{{ID: uuid.New(), Moves: []ProcessMove{{Kind: "intake", StageID: v.Pipeline.Stages[0].ID, At: day(2)}, {Kind: "move", StageID: v.Pipeline.Stages[1].ID, At: day(4)}}}}
	r := report(t, &TemplateFilter{None: true}, 20, v)
	equal(t, 2, len(r.Columns))
	equal(t, [6]int{1, 0, 0, 0, 0, 0}, fates(r.Columns[0]))
	equal(t, [6]int{0, 0, 0, 1, 0, 0}, fates(r.Columns[1]))
}

func TestProcess_ARowIntoTheSameColumnIsTheSameStay(t *testing.T) {
	v := processVacancy(nil, "", 1, agencyColumns()...)
	v.person("A", "Quick Meeting", 2).move("Quick Meeting", 5).move("Terna al cliente", 8).done()
	equal(t, 6.0, *columnOf(t, report(t, nil, 20, v), "Quick Meeting").Median)
}

func TestProcess_WhereItIsSlow(t *testing.T) {
	template := uuid.New()
	v := processVacancy(&template, "Mandos medios", 1, agencyColumns()...)
	v.Pipeline.Limits = businessdays.Limits{v.column("Quick Meeting").String(): 3, v.column("Terna al cliente").String(): 1}
	for i := range 5 {
		v.person(fmt.Sprint(i), "Quick Meeting", 2).move("Terna al cliente", 8).move("Placement", 10).done()
	}
	r := report(t, &TemplateFilter{ID: template}, 20, v)
	equal(t, "Quick Meeting", r.Total.Slowest.Name, "three days over its limit, and the other only one")
	equal(t, 6.0, r.Total.Slowest.Median)
	equal(t, 3, r.Total.Slowest.Limit)
	equal(t, columnOf(t, r, "Quick Meeting").Key, r.Total.Slowest.Key)

	v.Journeys = v.Journeys[:4]
	holds(t, report(t, &TemplateFilter{ID: template}, 20, v).Total.Slowest == nil, "four people are not enough to say it")
}

func TestProcess_ARemovedColumn(t *testing.T) {
	v := processVacancy(nil, "", 1, agencyColumns()...)
	v.Pipeline.Retired = []PipelineStage{{ID: uuid.New(), Kind: "custom", Name: "Examen médico", Position: 1}, {ID: uuid.New(), Kind: "custom", Name: "Nunca usada", Position: 1}}
	v.person("A", "Nuevos", 2).move("Examen médico", 3).move("Terna al cliente", 5).move("Examen médico", 6).move("Nuevos", 7).done()
	r := report(t, nil, 20, v)
	exam := columnOf(t, r, "Examen médico")
	holds(t, exam.Retired)
	equal(t, [6]int{0, 1, 0, 0, 0, 0}, fates(exam), "its last stay went back to Nuevos")
	holds(t, !strings.Contains(strings.Join(names(r), "|"), "Nunca usada"))

	one := &TemplateFilter{None: true}
	equal(t, []string{"Nuevos", "Examen médico", "Quick Meeting"}, names(report(t, one, 20, v))[:3], "it keeps its place")
	v.Pipeline.Retired[0].Position = 40
	last := names(report(t, one, 20, v))
	equal(t, []string{"Examen médico", "Placement"}, last[len(last)-2:], "and never goes after the last one")
}

func TestProcess_TheLongOnesShareTheLastBucket(t *testing.T) {
	v := processVacancy(nil, "", 1, agencyColumns()...)
	v.person("A", "Quick Meeting", 1).move("Terna al cliente", 16).done()
	v.person("B", "Quick Meeting", 1).move("Terna al cliente", 28).done()
	days := columnOf(t, report(t, nil, 30, v), "Quick Meeting").Days
	equal(t, 16, len(days))
	equal(t, DayBucket{Days: 15, People: 2, Open: true}, days[15])
}

func TestProcess_NobodyIsAReportToo(t *testing.T) {
	body, err := json.Marshal(report(t, nil, 20))
	holds(t, err == nil, err)
	holds(t, strings.Contains(string(body), `"processes":[]`), string(body))
	holds(t, strings.Contains(string(body), `"columns":[]`), string(body))
	holds(t, !strings.Contains(string(body), "null,null"), string(body))
	v := processVacancy(nil, "", 1, agencyColumns()...)
	equal(t, []string{"Nuevos", "Quick Meeting", "Terna al cliente", "Placement"}, names(report(t, &TemplateFilter{None: true}, 20, v)), "the columns are there before anybody arrives")
}

func TestProcess_Filter(t *testing.T) {
	for _, q := range []string{"template=nobody", "template=", "template=none&template=none"} {
		_, err := ParseQuery("from=2026-10-01&to=2026-10-31&"+q, RouteProcess)
		var invalid *InvalidFilter
		holds(t, errors.As(err, &invalid), q)
	}
	_, err := ParseQuery("from=2026-10-01&to=2026-10-31&template=none", RoutePipeline)
	holds(t, err != nil, "the other routes do not take it")
	q, err := ParseQuery("from=2026-10-01&to=2026-10-31&template=none&vacancy_id="+uuid.NewString(), RouteProcess)
	holds(t, err == nil, err)
	holds(t, q.Template.None)
	holds(t, q.VacancyID != nil)
}
