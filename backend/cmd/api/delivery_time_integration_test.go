//go:build integration

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

// How long it takes to deliver (delivery-time-v1), over a vacancy made from a template with what its life left in the database.

type deliveryTimeAnswer struct {
	Total struct {
		Deliveries, Stopped int
		Median              *float64 `json:"median_business_days"`
		WithoutGoal         int      `json:"without_goal"`
	}
	Deliveries []struct {
		Vacancy  struct{ Title string }
		Template *struct{ Name string }
		Area     string
		People   []uuid.UUID
		Days     int `json:"business_days"`
		ToFirst  int `json:"business_days_to_first"`
		Stopped  int `json:"stopped_business_days"`
		Target   int
	}
	People []struct {
		Person     struct{ Name *string }
		Deliveries int
	}
	Pending []struct {
		Delivered, Target int
		Stopped           bool
	}
}

func (c *processCase) deliveryTime(t *testing.T, as draftFlowActor, more string) deliveryTimeAnswer {
	t.Helper()
	r := c.askDeliveryTime(t, as, more)
	var out deliveryTimeAnswer
	if err := json.Unmarshal(r.body, &out); err != nil || r.status != 200 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	return out
}

func (c *processCase) askDeliveryTime(t *testing.T, as draftFlowActor, more string) draftFlowResponse {
	t.Helper()
	if !strings.Contains(more, "from=") {
		more = fmt.Sprintf("&from=%s&to=%s", time.Now().AddDate(0, 0, -60).Format(time.DateOnly), time.Now().Format(time.DateOnly)) + more
	}
	return c.do(t, "GET", "/v2/me/company/metrics/delivery-time?"+more[1:], "", as.token, nil)
}

func TestDeliveryTimeReport(t *testing.T) {
	c := newProcessCase(t)
	run := func(query string, args ...any) {
		t.Helper()
		if _, err := c.pool.Exec(context.Background(), query, args...); err != nil {
			t.Fatal(err)
		}
	}
	weeks := func(n int) time.Time { return time.Now().AddDate(0, 0, -7*n) }
	run(`UPDATE vacancy_processes SET published_at=$2 WHERE id=$1`, c.id, weeks(5))
	run(`UPDATE vacancy_assignments SET started_at=$2 WHERE draft_id=$1`, c.id, weeks(5))
	run(`UPDATE vacancy_assignment_functions SET started_at=$2 WHERE draft_id=$1`, c.id, weeks(5))
	cutoff := c.read.IDs["own_2"]
	run(`INSERT INTO job_draft_delivery_configs(draft_id,version,cutoff_stage_id,target_quantity,commitment_date) VALUES($1,1,$2,2,$3)
 ON CONFLICT (draft_id) DO UPDATE SET cutoff_stage_id=$2, target_quantity=2, commitment_date=$3`, c.id, cutoff, time.Now().AddDate(0, 0, 9).Format(time.DateOnly))
	first := c.addPerson(t, c.id, c.read.IDs["new"])
	c.walked(t, first, c.read.IDs["new"], 30, [3]any{"move", cutoff, 28})

	open := c.deliveryTime(t, c.owner, "")
	if open.Total.Deliveries != 0 || len(open.Pending) != 1 || open.Pending[0].Delivered != 1 || open.Pending[0].Target != 2 || open.Pending[0].Stopped {
		t.Fatalf("one of two is not delivered: %+v", open)
	}

	// Another company, whose answer was not kept yet: June of 2026, with no holiday, all on Mondays. Delivered in four weeks, one of them paused.
	c = newProcessCase(t)
	june := func(day int) time.Time { return time.Date(2026, 6, day, 18, 0, 0, 0, time.UTC) }
	t.Cleanup(func() { run(`DELETE FROM process_delivery_fulfillments WHERE process_id=$1`, c.id) })
	run(`UPDATE vacancy_processes SET published_at=$2 WHERE id=$1`, c.id, june(1))
	run(`UPDATE vacancy_assignments SET started_at=$2 WHERE draft_id=$1`, c.id, june(1))
	run(`UPDATE vacancy_assignment_functions SET started_at=$2 WHERE draft_id=$1`, c.id, june(1))
	arrived := fmt.Sprintf(`[{"participation_id":%q,"reached_at":"2026-06-08T18:00:00Z"},{"participation_id":%q,"reached_at":"2026-06-29T18:00:00Z"}]`, uuid.NewString(), uuid.NewString())
	run(`INSERT INTO process_delivery_fulfillments(process_id,fulfilled_at,result,business_days_delta,target,delivered,cutoff_stage_id,cutoff_stage_name,commitment_date,candidates) VALUES($1,$2,'on_time',0,2,2,$3,'Terna','2026-07-01',$4)`,
		c.id, june(29), c.read.IDs["own_2"], arrived)
	for i, event := range []struct {
		action string
		at     time.Time
	}{{"pause", june(15)}, {"resume", june(22)}} {
		run(`INSERT INTO vacancy_lifecycle_events(id,process_id,lifecycle_version,action,actor_id,actor_name,created_at) VALUES($1,$2,$3,$4,$5,'Olga',$6)`, uuid.New(), c.id, 50+i, event.action, c.ownerID, event.at)
	}
	const inJune = "&from=2026-06-01&to=2026-06-30"
	got := c.deliveryTime(t, c.stakeholder, inJune)
	if got.Total.Deliveries != 1 || got.Total.Stopped != 1 || got.Total.Median == nil || *got.Total.Median != 15 || len(got.Pending) != 0 || got.Total.WithoutGoal != 0 {
		t.Fatalf("%+v", got)
	}
	one := got.Deliveries[0]
	if one.Days != 15 || one.ToFirst != 5 || one.Stopped != 5 || one.Target != 2 || one.Template == nil || one.Template.Name == "" || one.Area == "" || len(one.People) != 1 {
		t.Errorf("four weeks less the one it was paused, and the first in one: %+v", one)
	}
	if len(got.People) != 1 || got.People[0].Deliveries != 1 || got.People[0].Person.Name == nil {
		t.Errorf("%+v", got.People)
	}

	c.want(t, c.askDeliveryTime(t, c.recruiter, ""), 403, "")
	c.want(t, c.askDeliveryTime(t, c.owner, inJune+"&vacancy_id="+c.id), 422, "invalid_filter")
	if nobody := c.deliveryTime(t, c.owner, inJune+"&recruiter_id="+uuid.NewString()); nobody.Total.Deliveries != 0 || len(nobody.People) != 0 {
		t.Errorf("%+v", nobody)
	}
	other := newProcessCase(t)
	if strange := other.deliveryTime(t, other.owner, inJune); strange.Total.Deliveries != 0 {
		t.Errorf("the deliveries of another company: %+v", strange)
	}
}
