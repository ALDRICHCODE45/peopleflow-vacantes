//go:build integration

package main

import (
	"encoding/json"
	"fmt"
	"testing"
)

// Who lacks the interview of their column (column-questions-v1 §3.2): the calendar, the board and the detail say the same.

// interviewsIn leaves columns that ask for one: `asks` by column, "old" for the purpose of before.
func (w *portalWorld) interviewsIn(t *testing.T, asks map[int]string) {
	t.Helper()
	columns := map[string]any{}
	for i, with := range asks {
		column := map[string]any{"purpose": nil, "max_days": nil}
		if with == "old" {
			column["purpose"] = "client_interview"
		} else {
			column["interview"] = map[string]any{"with": with, "minutes": 20, "mode": "phone", "message": nil}
		}
		columns[w.stages[i].ID] = column
	}
	raw, err := json.Marshal(columns)
	if err != nil {
		t.Fatal(err)
	}
	w.exec(t, `INSERT INTO job_draft_process_settings (draft_id,version,settings,template_name) VALUES ($1,1,$2,'Prueba') ON CONFLICT (draft_id) DO UPDATE SET version=job_draft_process_settings.version+1,settings=EXCLUDED.settings`,
		w.vacancy, fmt.Sprintf(`{"schema_version":1,"columns":%s,"client":{"cv":true,"requirements":false,"days":7,"auto_advance":true,"message":null},"interview":{"minutes":45,"mode":"video","message":null}}`, raw))
}

// lacks is what the board, the detail and the calendar say of somebody: with whom, and the reason of the calendar.
func (w *portalWorld) lacks(t *testing.T, pid string) string {
	t.Helper()
	type due struct {
		ID           string
		InterviewDue *struct{ With string } `json:"interview_due"`
	}
	read := func(path string, out any) {
		r := w.recruiter(t, "GET", path, "", nil)
		if err := json.Unmarshal(r.body, out); r.status != 200 || err != nil {
			t.Fatal(path, r.status, err)
		}
	}
	say := func(d due) string {
		if d.InterviewDue == nil {
			return "-"
		}
		return d.InterviewDue.With
	}
	var board struct{ Participations []due }
	var detail due
	read("/board", &board)
	read("/participations/"+pid, &detail)
	out := "nowhere"
	for _, one := range board.Participations {
		if one.ID == pid {
			out = say(one)
		}
	}
	if say(detail) != out {
		t.Errorf("the board says %s and the detail %s", out, say(detail))
	}
	reason := "-"
	for _, one := range w.calendar(t, w.actor).ToSchedule {
		if one.Candidate.Participation != pid {
			continue
		}
		reason = one.Reason
		if reason != "column" {
			if one.With != nil || one.Stage != nil {
				t.Errorf("%s with %v in %v", reason, one.With, one.Stage)
			}
			continue
		}
		if one.With == nil || *one.With != out || one.Stage == nil || one.Stage.ID != w.stage(t, pid) || one.Stage.Name == "" {
			t.Errorf("the board says %s and the calendar %+v", out, one)
		}
	}
	return out + " " + reason
}

func TestInterviewDue_FromTheColumnUntilItIsScheduled(t *testing.T) {
	w := newPortalWorld(t)
	w.interviewsIn(t, map[int]string{1: "recruiter", 2: "old"})
	pid := w.seed(t, 0)
	is := func(when, want string) {
		t.Helper()
		if got := w.lacks(t, pid); got != want {
			t.Errorf("%s: %q, want %q", when, got, want)
		}
	}
	is("in a column without one", "- -")
	w.moveTo(t, pid, w.stages[1].ID)
	is("moved to one", "recruiter column")
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, tomorrow)), 201)
	is("scheduled", "- -")
	w.met(t, w.meet(t, w.actor, "POST", "/"+out.ID+"/cancel", meeting{"version": 1}), 200)
	is("cancelled", "recruiter column")

	w.interviewed(t, pid, "no_show")
	is("nobody came", "recruiter no_show")
	w.interviewed(t, pid, "took_place")
	is("it took place", "- -")

	// One that already happened is not the one of the next column; and one for tomorrow is, though it was scheduled before.
	w.moveTo(t, pid, w.stages[2].ID)
	is("in the next column", "client column")
	w.moveTo(t, pid, w.stages[1].ID)
	is("back", "recruiter column")
	w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, tomorrow)), 201)
	w.moveTo(t, pid, w.stages[2].ID)
	is("with one still to come", "- -")
}

func TestInterviewDue_OnlyOfWhoIsInAndOfWhomFollowsThem(t *testing.T) {
	w := newPortalWorld(t)
	pid, gone := w.seed(t, 1), w.seed(t, 1)
	if got := w.lacks(t, pid); got != "- -" {
		t.Fatal(got)
	}
	// Turned on with somebody already there.
	w.interviewsIn(t, map[int]string{1: "both"})
	if got := w.lacks(t, pid); got != "both column" {
		t.Fatal(got)
	}
	for who, member := range map[string]draftFlowActor{"another of the team": w.member(t, "recruiter", "collaborator"), "outside of the team": w.member(t, "recruiter")} {
		if other := w.calendar(t, member).ToSchedule; len(other) != 0 {
			t.Errorf("%s is asked: %+v", who, other)
		}
	}
	w.discards(t, gone)
	if got := w.lacks(t, gone); got != "- -" {
		t.Errorf("discarded: %s", got)
	}
	w.exec(t, `UPDATE vacancy_processes SET status='paused',paused_at=now() WHERE id=$1`, w.vacancy)
	if got := w.lacks(t, pid); got != "both column" {
		t.Errorf("paused: %s", got)
	}
	w.exec(t, `UPDATE vacancy_processes SET status='closed',process_status='finished',paused_at=NULL WHERE id=$1`, w.vacancy)
	if got := w.lacks(t, pid); got != "- -" {
		t.Errorf("closed: %s", got)
	}
}

func TestAutomations_AnInterviewOfAColumnBeforeMovesNobody(t *testing.T) {
	w := newPortalWorld(t)
	f, pid := automationsOf(t, w.h, w.vacancy), w.seed(t, 0)
	f.rule(t, w.stages[1].ID, "interview_done", "auto", false)
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, tomorrow)), 201)
	w.exec(t, `UPDATE interviews SET starts_at=now()-interval '2 hours',created_at=now()-interval '1 day' WHERE id=$1`, out.ID)
	w.moveTo(t, pid, w.stages[1].ID)
	w.met(t, w.meet(t, w.actor, "PUT", "/"+out.ID+"/outcome", meeting{"version": 1, "outcome": "took_place"}), 200)
	f.act(t)
	if w.stage(t, pid) != w.stages[1].ID {
		t.Fatal("the interview of the column before moved them on:", f.runs(t))
	}
	w.interviewed(t, pid, "took_place")
	f.act(t)
	if w.stage(t, pid) != w.stages[2].ID {
		t.Fatal("their own did not:", f.runs(t))
	}
}
