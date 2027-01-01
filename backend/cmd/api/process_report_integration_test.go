//go:build integration

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

// The report of the process (process-report-v1) over a vacancy made from a template, with its history in the database.

type reportAnswer struct {
	Processes []struct {
		TemplateID *string `json:"template_id"`
		Name       string
		Vacancies  int
		People     int
	}
	Total   struct{ Vacancies, People int }
	Columns []reportedColumn
}

type leavingReason struct {
	Code string `json:"key"`
}

type reportedColumn struct {
	Key, Name, Kind              string
	Arrived, Left, Here, Stalled int
	MovedOn                      int      `json:"moved_on"`
	MovedBack                    int      `json:"moved_back"`
	HereNow                      int      `json:"here_now"`
	Median                       *float64 `json:"median_business_days"`
	Reasons                      []leavingReason
	Steps                        []struct {
		Name   string
		People int
	}
}

func (a reportAnswer) column(t *testing.T, name string) int {
	t.Helper()
	for i, c := range a.Columns {
		if c.Name == name {
			return i
		}
	}
	t.Fatalf("no column %q in %+v", name, a.Columns)
	return 0
}

// walked writes the history of somebody: each step is «column:days ago», «step:name:days ago» or «out:days ago».
func (c *processCase) walked(t *testing.T, person uuid.UUID, from string, daysAgo int, next ...[3]any) {
	t.Helper()
	run := func(query string, args ...any) {
		t.Helper()
		if _, err := c.pool.Exec(context.Background(), query, args...); err != nil {
			t.Fatal(err)
		}
	}
	ago := func(days int) time.Time { return time.Now().AddDate(0, 0, -days) }
	run(`UPDATE participation_stage_history SET created_at=$2 WHERE participation_id=$1`, person, ago(daysAgo))
	run(`UPDATE process_participations SET created_at=$2 WHERE id=$1`, person, ago(daysAgo))
	at := from
	for _, n := range next {
		when := ago(n[2].(int))
		switch n[0] {
		case "move":
			to := n[1].(string)
			run(`INSERT INTO participation_stage_history(id,participation_id,stage_id,from_stage_id,actor_id,actor_kind,event_kind,hire,departure,created_at) VALUES($1,$2,$3,$4,$5,'recruiter','move',false,false,$6)`, uuid.New(), person, to, at, c.ownerID, when)
			run(`UPDATE process_participations SET stage_id=$2 WHERE id=$1`, person, to)
			at = to
		case "step":
			run(`INSERT INTO participation_stage_history(id,participation_id,stage_id,actor_id,actor_kind,event_kind,hire,departure,to_substate_id,to_substate_name,created_at) VALUES($1,$2,$3,$4,'recruiter','substate',false,false,$5,$6,$7)`, uuid.New(), person, at, c.ownerID, uuid.New(), n[1], when)
		case "arrives in": // the step is written in the same instant as the arrival, and its row may sort before it
			run(`INSERT INTO participation_stage_history(id,participation_id,stage_id,actor_id,actor_kind,event_kind,hire,departure,to_substate_id,to_substate_name,created_at) SELECT $1,$2,$3,$4,'recruiter','substate',false,false,$5,$6,max(created_at) FROM participation_stage_history WHERE participation_id=$2`, uuid.MustParse("00000000-0000-4000-8000-000000000001"), person, at, c.ownerID, uuid.New(), n[1])
		}
	}
}

func (c *processCase) report(t *testing.T, as draftFlowActor, more string) reportAnswer {
	t.Helper()
	r := c.askReport(t, as, more)
	if r.status != 200 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	var out reportAnswer
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func (c *processCase) askReport(t *testing.T, as draftFlowActor, more string) draftFlowResponse {
	t.Helper()
	now := time.Now()
	return c.do(t, "GET", fmt.Sprintf("/v2/me/company/metrics/process?from=%s&to=%s%s", now.AddDate(0, 0, -60).Format(time.DateOnly), now.Format(time.DateOnly), more), "", as.token, nil)
}

func TestProcessReport(t *testing.T) {
	c := newProcessCase(t)
	own, later := c.read.IDs["own_1"], c.read.IDs["own_2"]
	first := c.addPerson(t, c.id, c.read.IDs["new"])
	c.walked(t, first, c.read.IDs["new"], 40, [3]any{"move", own, 38}, [3]any{"step", "Por agendar", 38}, [3]any{"move", later, 10}, [3]any{"arrives in", "Por decidir", 10})
	second := c.addPerson(t, c.id, own)
	c.walked(t, second, own, 30)
	c.discardPerson(t, c.id, second, own) // without its row in the history, as an old one
	third := c.addPerson(t, c.id, own)
	c.walked(t, third, own, 20)
	tooOld := c.addPerson(t, c.id, own)
	c.walked(t, tooOld, own, 90)

	got := c.report(t, c.owner, "")
	col := got.Columns[got.column(t, "Validación interna")]
	if col.Arrived != 3 || col.MovedOn != 1 || col.Left != 1 || col.Here != 1 || col.HereNow != 2 || col.Stalled != 2 {
		t.Errorf("who came before the period is there today, and did not arrive in it: %+v", col)
	}
	if col.Median == nil || *col.Median < 15 || len(col.Reasons) != 1 || col.Reasons[0].Code != "requirements_not_met" || len(col.Steps) != 1 || col.Steps[0].Name != "Por agendar" {
		t.Errorf("%+v", col)
	}
	if !slices.ContainsFunc(got.Columns, func(x reportedColumn) bool {
		return x.Arrived == 1 && len(x.Steps) == 1 && x.Steps[0].Name == "Por decidir"
	}) {
		t.Errorf("the step belongs to the column they arrived in: %+v", got.Columns)
	}
	if len(got.Processes) != 1 || got.Processes[0].TemplateID == nil || got.Processes[0].Name == "" || got.Total.People != 3 {
		t.Fatalf("%+v %+v", got.Processes, got.Total)
	}

	// One process: its columns in its order, and the same figures.
	template := *got.Processes[0].TemplateID
	one := c.report(t, c.stakeholder, "&template="+template)
	order := []string{}
	for _, x := range one.Columns {
		order = append(order, x.Name)
	}
	want := []string{}
	for _, x := range c.read.Definition.Columns {
		want = append(want, x.Name)
	}
	if !slices.Equal(order, want) || one.Columns[one.column(t, "Validación interna")].Arrived != 3 {
		t.Errorf("%v, and the process is %v", order, want)
	}

	// Its people, one by one, and the download: as many as the figure, and each reading written down.
	c.peopleOf(t, template, one.Columns[one.column(t, "Validación interna")].Key)

	// Renamed: the same column with its new name, in the past too. Another period, because the answer of this one is kept a minute.
	c.column("own_1").Name = "Quick Meeting"
	c.want(t, c.save(t, map[string]any{"confirm_impact": true}), 200, "")
	day := time.Now().AddDate(0, 0, -59).Format(time.DateOnly)
	r := c.do(t, "GET", "/v2/me/company/metrics/process?from="+day+"&to="+time.Now().Format(time.DateOnly)+"&template="+template, "", c.owner.token, nil)
	var renamed reportAnswer
	if err := json.Unmarshal(r.body, &renamed); err != nil {
		t.Fatal(err)
	}
	after, before := renamed.Columns[renamed.column(t, "Quick Meeting")], one.Columns[one.column(t, "Validación interna")]
	if after.Arrived != 3 || after.Key != before.Key {
		t.Errorf("%+v, and it was %+v", after, before)
	}

	// Nobody else: a recruiter does not read metrics, and another company only sees its own.
	c.want(t, c.askReport(t, c.recruiter, ""), 403, "")
	c.want(t, c.askReport(t, c.owner, "&template=mine"), 422, "invalid_filter")
	other := newProcessCase(t)
	strange := other.report(t, other.owner, "&template="+template)
	if len(strange.Columns) != 0 || strange.Total.People != 0 {
		t.Errorf("the process of another company: %+v", strange)
	}
	if theirs := other.report(t, other.owner, ""); theirs.Total.Vacancies != 1 || theirs.Total.People != 0 {
		t.Errorf("%+v", theirs.Total)
	}
}

func (c *processCase) peopleOf(t *testing.T, template, column string) {
	t.Helper()
	ask := func(as draftFlowActor, path string) draftFlowResponse {
		now := time.Now()
		return c.do(t, "GET", fmt.Sprintf("/v2/me/company/metrics/process-people%s?from=%s&to=%s&template=%s&column=%s", path, now.AddDate(0, 0, -60).Format(time.DateOnly), now.Format(time.DateOnly), template, column), "", as.token, nil)
	}
	r := ask(c.stakeholder, "")
	var list struct {
		Total          int
		Facets         struct{ What struct{ All, Left int } }
		AppliedFilters struct{ Column struct{ Name string } } `json:"applied_filters"`
		Items          []struct {
			Candidate struct {
				FullName string `json:"full_name"`
			}
			Outcome string
			To      *string
			Reason  *leavingReason
		}
	}
	if err := json.Unmarshal(r.body, &list); err != nil || r.status != 200 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	if list.Total != 3 || list.Facets.What.All != 3 || list.Facets.What.Left != 1 || list.AppliedFilters.Column.Name != "Validación interna" || list.Items[0].Candidate.FullName != "Test Person" {
		t.Errorf("%s", r.body)
	}
	outcomes := []string{}
	for _, item := range list.Items {
		outcomes = append(outcomes, item.Outcome)
	}
	if !slices.Equal(outcomes, []string{"here", "left", "moved_on"}) || list.Items[1].Reason == nil || list.Items[2].To == nil {
		t.Errorf("the last to arrive first: %v %s", outcomes, r.body)
	}
	file := ask(c.owner, "/export")
	if file.status != 200 || strings.Count(strings.TrimSpace(string(file.body)), "\n") != 3 || !strings.Contains(string(file.body), "No cumple requisitos") {
		t.Errorf("%d %s", file.status, file.body)
	}
	c.want(t, ask(c.recruiter, ""), 403, "")
	c.want(t, ask(c.recruiter, "/export"), 403, "")
	for event, rows := range map[string]string{"MetricsDetailViewed": "", "MetricsDetailExported": "3"} {
		if n := c.count(t, `SELECT count(*) FROM audit_events WHERE company_id=$1 AND event_type=$2 AND metadata->>'report'='process_people' AND COALESCE(metadata->>'row_count','')=$3 AND metadata->'filters'->>'column'=$4`, c.company, event, rows, column); n != 1 {
			t.Errorf("%d records of %s", n, event)
		}
	}
}
