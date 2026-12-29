//go:build integration

package main

import (
	"context"
	"encoding/json"
	"fmt"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	"strings"
	"sync"
	"testing"
	"time"

	boardstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/postgres/board"
	auditpostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftjson"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/google/uuid"
)

// The yes or no of somebody of the team (column-questions-v1 §2.3).

type approvalWorld struct {
	*draftFlowHarness
	events                                           auditport.AuditEventRepository
	vacancy, company                                 string
	stages                                           []pipelineconfig.Stage
	owner, recruiter, boss, outside, client, foreign draftFlowActor
}

// newApprovalWorld is a published vacancy of its recruiter that asks in its second column. The boss is a recruiter of the
// company who is not in its team, and is the one chosen.
func newApprovalWorld(t *testing.T) *approvalWorld {
	t.Helper()
	return newApprovalWorldIn(t, newDraftFlowHarness(t), auditpostgres.NewAuditEventRepository())
}

func newApprovalWorldIn(t *testing.T, h *draftFlowHarness, events auditport.AuditEventRepository) *approvalWorld {
	t.Helper()
	company, ownerID, ownerSub := draftFlowNewPrincipal(t, h.pool, "active")
	member := func(role string) draftFlowActor {
		id, sub := company.addUser(t, role)
		return h.actor(t, id, sub)
	}
	w := &approvalWorld{draftFlowHarness: h, events: events, owner: h.actor(t, ownerID, ownerSub), recruiter: member("recruiter"), boss: member("recruiter"), outside: member("recruiter"), client: member("stakeholder")}
	_, foreignID, foreignSub := draftFlowNewPrincipal(t, h.pool, "active")
	w.foreign = h.actor(t, foreignID, foreignSub)
	w.vacancy = publicationFlowReady(t, h, w.recruiter)
	publicFlowPublish(t, h, w.vacancy, w.recruiter)
	w.stages = pipelineconfig.Defaults(uuid.MustParse(w.vacancy)).Stages
	w.company = w.one(t, `SELECT company_id::text FROM company_members WHERE user_id=$1`, ownerID)
	w.asks(t, 1, `"approval":{"mode":"auto","days":2},"on_no":{"to":"`+w.stages[0].ID+`"}`)
	w.exec(t, `INSERT INTO vacancy_approvers (draft_id,user_id,version,chosen_by) VALUES ($1,$2,1,$2)`, w.vacancy, w.boss.userID)
	return w
}

func (w *approvalWorld) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := w.pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatal(err)
	}
}

func (w *approvalWorld) one(t *testing.T, sql string, args ...any) string {
	t.Helper()
	var out string
	if err := w.pool.QueryRow(context.Background(), sql, args...).Scan(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

// asks leaves what one column says, and nothing in the others.
func (w *approvalWorld) asks(t *testing.T, stage int, says string) {
	t.Helper()
	if says != "" {
		says = "," + says
	}
	w.exec(t, `INSERT INTO job_draft_process_settings (draft_id,version,settings,template_name) VALUES ($1,1,$2,'Prueba') ON CONFLICT (draft_id) DO UPDATE SET version=job_draft_process_settings.version+1,settings=EXCLUDED.settings`, w.vacancy,
		fmt.Sprintf(`{"schema_version":1,"columns":{%q:{"purpose":"internal_validation","max_days":null%s}},"client":{"cv":true,"requirements":false,"days":7,"auto_advance":true,"message":null},"interview":{"minutes":45,"mode":"video","message":null}}`, w.stages[stage].ID, says))
}

func (w *approvalWorld) board() *boardstore.Store {
	return boardstore.NewStore(w.pool, w.events, movementContext{w.store}, nil, draftjson.Decode).WithStageEntryHook(entered{newPsychometricStageEntryHook(w.store)})
}

func (w *approvalWorld) as(t *testing.T, who draftFlowActor, method, path, body string) draftFlowResponse {
	t.Helper()
	return w.do(t, method, "/v2/me/company/"+path, body, who.token, map[string]string{"Content-Type": "application/json"})
}

func (w *approvalWorld) stage(t *testing.T, pid string) int {
	t.Helper()
	at := w.one(t, `SELECT stage_id::text FROM process_participations WHERE id=$1`, pid)
	for i, stage := range w.stages {
		if stage.ID == at {
			return i
		}
	}
	return -1
}

func (w *approvalWorld) act(t *testing.T, pid, what, body string) {
	t.Helper()
	path := "job-drafts/" + w.vacancy + "/participations/" + pid
	etag := draftFlowObject(t, w.as(t, w.recruiter, "GET", path, "").body)["etag"].(string)
	if r := w.do(t, "POST", "/v2/me/company/"+path+"/"+what, body, w.recruiter.token, map[string]string{"If-Match": etag}); r.status != 200 {
		t.Fatalf("%s %d %s", what, r.status, r.body)
	}
}

func (w *approvalWorld) move(t *testing.T, pid string, to int) {
	t.Helper()
	w.act(t, pid, "moves", `{"to_stage_id":"`+w.stages[to].ID+`"}`)
}

// came is somebody who comes from the first column to the one that asks, and the id of what is asked.
func (w *approvalWorld) came(t *testing.T) (pid, id string) {
	t.Helper()
	pid = draftListCandidateSeed(t, w.draftFlowHarness, w.vacancy, w.stages[0].ID)
	w.move(t, pid, 1)
	return pid, w.waiting(t, pid)
}

func (w *approvalWorld) waiting(t *testing.T, pid string) string {
	t.Helper()
	return w.one(t, `SELECT COALESCE((SELECT id::text FROM team_approvals WHERE participation_id=$1 AND status='waiting'),'')`, pid)
}

// story is every request of a person, oldest first: «closed», «approved:moved».
func (w *approvalWorld) story(t *testing.T, pid string) string {
	t.Helper()
	return w.one(t, `SELECT COALESCE(string_agg(status||COALESCE(':'||outcome,''),' ' ORDER BY asked_at,id),'') FROM team_approvals WHERE participation_id=$1`, pid)
}

func (w *approvalWorld) wantStory(t *testing.T, pid, want string, stage int) {
	t.Helper()
	if got := w.story(t, pid); got != want || w.stage(t, pid) != stage {
		t.Errorf("%q in %d, want %q in %d", got, w.stage(t, pid), want, stage)
	}
}

func (w *approvalWorld) says(t *testing.T, who draftFlowActor, id, body string, status int, parts ...string) {
	t.Helper()
	w.check(t, w.as(t, who, "PUT", "approvals/"+id+"/answer", body), status, parts...)
}

func (w *approvalWorld) check(t *testing.T, r draftFlowResponse, status int, parts ...string) {
	t.Helper()
	if r.status != status {
		t.Fatalf("want %d, got %d %s", status, r.status, r.body)
	}
	for _, part := range parts {
		if !strings.Contains(string(r.body), part) {
			t.Fatalf("want %s in %s", part, r.body)
		}
	}
}

func (w *approvalWorld) tick(t *testing.T) int {
	t.Helper()
	n, err := newApprovals(w.pool, w.board(), w.events).Tick(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	return n
}

// pass ends the ten seconds of every answer of this vacancy, and does what they say.
func (w *approvalWorld) pass(t *testing.T) int {
	t.Helper()
	w.exec(t, `UPDATE team_approvals SET acts_at=acts_at-interval '11 seconds' WHERE process_id=$1 AND outcome IS NULL AND acts_at IS NOT NULL`, w.vacancy)
	return w.tick(t)
}

const (
	yes = `{"decision":"approved"}`
	no  = `{"decision":"rejected","reason_code":"wrong_profile","comment":"  Busco WMS "}`
)

func TestTeamApproval_IsAskedByComingIn(t *testing.T) {
	w := newApprovalWorld(t)
	pid, id := w.came(t)
	if id == "" || w.one(t, `SELECT (asked_by IS NULL AND note IS NULL AND due_at>now()+interval '1 day')::text FROM team_approvals WHERE id=$1`, id) != "true" {
		t.Fatalf("asked %q", id)
	}
	// Leaving closes it, and coming back asks again.
	w.move(t, pid, 2)
	w.wantStory(t, pid, "closed", 2)
	w.move(t, pid, 1)
	w.wantStory(t, pid, "closed waiting", 1)
	w.act(t, pid, "discard", `{"reason":{"group":"recruiter","key":"profile_mismatch"}}`)
	if got := w.story(t, pid); got != "closed closed" {
		t.Errorf("discarded: %s", got)
	}
	for name, says := range map[string]string{
		"without the key": ``, "turned off": `"approval":{"mode":"auto","days":2,"off":true}`,
	} {
		w.asks(t, 1, says)
		if _, id := w.came(t); id != "" {
			t.Errorf("%s: asked", name)
		}
	}
	w.asks(t, 1, `"approval":{"mode":"auto","days":2}`)
	w.exec(t, `UPDATE job_draft_process_settings SET settings=jsonb_set(settings,ARRAY['columns',$2::text,'purpose'],'"other"') WHERE draft_id=$1`, w.vacancy, w.stages[1].ID)
	if _, id := w.came(t); id != "" {
		t.Error("another purpose: asked")
	}
}

func TestTeamApproval_ByHandWithItsNote(t *testing.T) {
	w := newApprovalWorld(t)
	w.asks(t, 1, "")
	pid, _ := w.came(t)
	path := "job-drafts/" + w.vacancy + "/participations/" + pid + "/approval"
	w.check(t, w.as(t, w.recruiter, "POST", path, `{}`), 409, "approval_not_asked")
	// Turned on with somebody already there.
	w.asks(t, 1, `"approval":{"mode":"auto","days":2}`)
	w.check(t, w.as(t, w.recruiter, "POST", path, `{"note":"  Muy buena entrevista "}`), 201, `"id"`)
	id := w.waiting(t, pid)
	note := func() string { return w.one(t, `SELECT COALESCE(note,'-') FROM team_approvals WHERE id=$1`, id) }
	if note() != "Muy buena entrevista" {
		t.Error(note())
	}
	w.check(t, w.as(t, w.owner, "POST", path, `{"note":"Habla inglés"}`), 200, id)
	w.check(t, w.as(t, w.recruiter, "POST", path, `{}`), 200, id)
	if note() != "Habla inglés" || w.story(t, pid) != "waiting" {
		t.Error(note(), w.story(t, pid))
	}
	for name, tc := range map[string][2]string{
		"too long":       {`{"note":"` + strings.Repeat("á", 1001) + `"}`, `"note"`},
		"something else": {`{"note":"a","to":"b"}`, "invalid_request"},
		"nothing":        {``, "invalid_request"},
	} {
		t.Run(name, func(t *testing.T) { w.check(t, w.as(t, w.recruiter, "POST", path, tc[0]), 400, tc[1]) })
	}
	w.check(t, w.as(t, w.recruiter, "POST", path, `{"note":"`+strings.Repeat("á", 1000)+`"}`), 200)
	// Whoever cannot move people in the vacancy cannot ask either, nor write in it.
	for name, tc := range map[string]struct {
		who    draftFlowActor
		status int
	}{"a recruiter outside": {w.outside, 404}, "the one who answers": {w.boss, 404}, "a stakeholder": {w.client, 403}, "another company": {w.foreign, 404}} {
		t.Run(name, func(t *testing.T) { w.check(t, w.as(t, tc.who, "POST", path, `{"note":"intruso"}`), tc.status) })
	}
	if note() != strings.Repeat("á", 1000) {
		t.Error("somebody from outside wrote in it")
	}
	// Answered, it is no longer written.
	w.says(t, w.boss, id, yes, 204)
	w.check(t, w.as(t, w.recruiter, "POST", path, `{"note":"tarde"}`), 409, "approval_already_answered", `"decision":"approved"`)
	w.act(t, pid, "discard", `{"reason":{"group":"recruiter","key":"profile_mismatch"}}`)
	w.check(t, w.as(t, w.recruiter, "POST", path, `{}`), 409, "approval_not_asked")
	if got := w.one(t, `SELECT string_agg(event_type||':'||metadata::text,' ' ORDER BY occurred_at,id) FROM audit_events WHERE company_id=$1 AND event_type LIKE 'TeamApproval%'`, w.company); strings.Count(got, "TeamApprovalAsked") != 1 || strings.Count(got, "TeamApprovalAnswered") != 1 || strings.Contains(got, "entrevista") || strings.Contains(got, "nota") {
		t.Error(got)
	}
}

func TestTeamApproval_WhoAnswers(t *testing.T) {
	w := newApprovalWorld(t)
	_, id := w.came(t)
	for name, tc := range map[string]struct {
		who    draftFlowActor
		status int
	}{"the recruiter of the vacancy": {w.recruiter, 404}, "a recruiter outside": {w.outside, 404}, "a stakeholder": {w.client, 403}, "the owner of another company": {w.foreign, 404}} {
		t.Run(name, func(t *testing.T) {
			w.says(t, tc.who, id, yes, tc.status)
			w.check(t, w.as(t, tc.who, "POST", "approvals/"+id+"/undo", ""), tc.status)
		})
	}
	w.says(t, w.boss, uuid.NewString(), yes, 404)
	for name, tc := range map[string][2]string{
		"another decision": {`{"decision":"maybe"}`, `"decision"`}, "no decision": {`{}`, `"decision"`},
		"another reason": {`{"decision":"rejected","reason_code":"ugly"}`, `"reason_code"`}, "a reason for a yes": {`{"decision":"approved","reason_code":"other"}`, `"reason_code"`},
		"too long": {`{"decision":"rejected","comment":"` + strings.Repeat("a", 1001) + `"}`, `"comment"`}, "something else": {`{"decision":"approved","by":"x"}`, "invalid_request"},
	} {
		t.Run(name, func(t *testing.T) { w.says(t, w.boss, id, tc[0], 400, tc[1]) })
	}
	if w.one(t, `SELECT status FROM team_approvals WHERE id=$1`, id) != "waiting" {
		t.Fatal("a refused answer was kept")
	}
	w.says(t, w.boss, id, no, 204)
	w.says(t, w.boss, id, no, 204)
	w.says(t, w.owner, id, yes, 409, "approval_already_answered", `"decision":"rejected"`, `"answered_by_name":"`)
	if got := w.one(t, `SELECT concat_ws('|',status,reason_code,comment,answered_by::text,(acts_at-answered_at BETWEEN interval '9 seconds' AND interval '11 seconds')) FROM team_approvals WHERE id=$1`, id); got != "rejected|wrong_profile|Busco WMS|"+w.boss.userID.String()+"|t" {
		t.Error(got)
	}

	// An owner always may; the one who left, or was changed, no longer.
	_, second := w.came(t)
	w.exec(t, `UPDATE company_members SET role='stakeholder' WHERE user_id=$1`, w.boss.userID)
	w.says(t, w.boss, second, yes, 403)
	w.exec(t, `UPDATE company_members SET role='recruiter' WHERE user_id=$1`, w.boss.userID)
	w.exec(t, `UPDATE vacancy_approvers SET user_id=$2 WHERE draft_id=$1`, w.vacancy, w.outside.userID)
	w.says(t, w.boss, second, yes, 404)
	w.says(t, w.outside, second, yes, 204)
	_, third := w.came(t)
	w.exec(t, `UPDATE vacancy_approvers SET user_id=NULL WHERE draft_id=$1`, w.vacancy)
	w.says(t, w.outside, third, yes, 404)
	w.says(t, w.owner, third, `{"decision":"approved","comment":"Adelante"}`, 204)
	pid, fourth := w.came(t)
	w.move(t, pid, 2)
	w.says(t, w.owner, fourth, yes, 409, "approval_closed")
}

func TestTeamApproval_WhatAnAnswerDoes(t *testing.T) {
	const way = `,"on_no":{"to":%q}`
	for name, tc := range map[string]struct {
		column string // %q is the first column
		stage  int
		before func(t *testing.T, w *approvalWorld, pid string)
		answer string
		want   string
		at     int
	}{
		"a yes moves on":             {`"approval":{"mode":"auto","days":2}`, 1, nil, yes, "approved:moved", 2},
		"a yes that only proposes":   {`"approval":{"mode":"propose","days":2}`, 1, nil, yes, "approved:proposed", 1},
		"a yes before Placement":     {`"approval":{"mode":"auto","days":2}`, 3, nil, yes, "approved:proposed", 3},
		"a no goes back":             {`"approval":{"mode":"auto","days":2}` + way, 1, nil, no, "rejected:returned", 0},
		"a no without a way back":    {`"approval":{"mode":"auto","days":2}`, 1, nil, no, "rejected:stayed", 1},
		"a yes of somebody who left": {`"approval":{"mode":"auto","days":2}`, 1, func(t *testing.T, w *approvalWorld, pid string) { w.move(t, pid, 0) }, yes, "approved:stayed", 0},
		"a yes and it was turned off": {`"approval":{"mode":"auto","days":2}`, 1, func(t *testing.T, w *approvalWorld, _ string) {
			w.asks(t, 1, `"approval":{"mode":"auto","days":2,"off":true}`)
		}, yes, "approved:proposed", 1},
		"a no and its way was changed": {`"approval":{"mode":"auto","days":2}` + way, 1, func(t *testing.T, w *approvalWorld, _ string) { w.asks(t, 1, `"approval":{"mode":"auto","days":2}`) }, no, "rejected:stayed", 1},
	} {
		t.Run(name, func(t *testing.T) {
			w := newApprovalWorld(t)
			column := tc.column
			if strings.Contains(column, "%q") {
				column = fmt.Sprintf(column, w.stages[0].ID)
			}
			w.asks(t, tc.stage, column)
			pid := draftListCandidateSeed(t, w.draftFlowHarness, w.vacancy, w.stages[tc.stage-1].ID)
			w.move(t, pid, tc.stage)
			w.says(t, w.boss, w.waiting(t, pid), tc.answer, 204)
			if n := w.tick(t); n != 0 || w.stage(t, pid) != tc.stage {
				t.Fatalf("%d carried out inside the ten seconds", n)
			}
			if tc.before != nil {
				tc.before(t, w, pid)
			}
			if n := w.pass(t); n != 1 {
				t.Fatalf("%d carried out", n)
			}
			w.wantStory(t, pid, tc.want, tc.at)
			if n := w.tick(t); n != 0 {
				t.Errorf("%d carried out twice", n)
			}
		})
	}
}

func TestTeamApproval_Undo(t *testing.T) {
	undo := func(t *testing.T, w *approvalWorld, id string, status int, parts ...string) {
		t.Helper()
		w.check(t, w.as(t, w.boss, "POST", "approvals/"+id+"/undo", ""), status, parts...)
	}
	for name, tc := range map[string]struct{ answer, before string }{"a yes": {yes, "approved:undone"}, "a no": {no, "rejected:undone"}} {
		t.Run(name+" that moved them", func(t *testing.T) {
			w := newApprovalWorld(t)
			pid, id := w.came(t)
			w.exec(t, `UPDATE team_approvals SET note='Habla inglés' WHERE id=$1`, id)
			w.says(t, w.boss, id, tc.answer, 204)
			w.pass(t)
			undo(t, w, id, 200)
			// Pressed twice it says the same one, and asks nothing else.
			undo(t, w, id, 200, `"asked_id":"`+w.waiting(t, pid)+`"`)
			// Where they were, and it is asked again with its note. Who answered stays written.
			w.wantStory(t, pid, tc.before+" waiting", 1)
			if got := w.one(t, `SELECT string_agg(concat(note,'/',answered_by IS NOT NULL),' ' ORDER BY asked_at) FROM team_approvals WHERE participation_id=$1`, pid); got != "Habla inglés/t Habla inglés/f" {
				t.Error(got)
			}
			if w.pass(t) != 0 {
				t.Error("it acted again")
			}
		})
	}
	// A no may take them back over several columns, and undoing it goes over them again.
	t.Run("a no that took them back two columns", func(t *testing.T) {
		w := newApprovalWorld(t)
		w.asks(t, 2, `"approval":{"mode":"auto","days":2},"on_no":{"to":"`+w.stages[0].ID+`"}`)
		pid := draftListCandidateSeed(t, w.draftFlowHarness, w.vacancy, w.stages[0].ID)
		w.move(t, pid, 1)
		w.move(t, pid, 2)
		id := w.waiting(t, pid)
		w.says(t, w.boss, id, no, 204)
		w.pass(t)
		w.wantStory(t, pid, "rejected:returned", 0)
		undo(t, w, id, 200, `"asked_id":"`)
		w.wantStory(t, pid, "rejected:undone waiting", 2)
	})
	t.Run("where nobody is asked any more", func(t *testing.T) {
		w := newApprovalWorld(t)
		pid, id := w.came(t)
		w.says(t, w.boss, id, yes, 204)
		w.exec(t, `UPDATE job_draft_process_settings SET settings=jsonb_set(settings,ARRAY['columns',(SELECT stage_id::text FROM team_approvals WHERE id=$1),'approval','off'],'true')`, id)
		undo(t, w, id, 200, `"asked_id":null`)
		w.wantStory(t, pid, "approved:undone", 1)
	})
	t.Run("before it acts", func(t *testing.T) {
		w := newApprovalWorld(t)
		pid, id := w.came(t)
		w.says(t, w.boss, id, yes, 204)
		undo(t, w, id, 200)
		if n := w.pass(t); n != 0 {
			t.Errorf("%d carried out", n)
		}
		w.wantStory(t, pid, "approved:undone waiting", 1)
		w.says(t, w.owner, w.waiting(t, pid), no, 204)
	})
	t.Run("not when something else happened", func(t *testing.T) {
		w := newApprovalWorld(t)
		pid, id := w.came(t)
		undo(t, w, id, 409, "approval_cannot_undo")
		w.says(t, w.boss, id, yes, 204)
		w.pass(t)
		w.move(t, pid, 3)
		undo(t, w, id, 409, "approval_cannot_undo")
		w.move(t, pid, 2)
		undo(t, w, id, 409, "approval_cannot_undo")
		w.wantStory(t, pid, "approved:moved", 2)
	})
}

// Two people answer at once, and somebody moves the person at the same time: what is told to each one is what is kept.
func TestTeamApproval_AtTheSameTime(t *testing.T) {
	for round := range 6 {
		w := newApprovalWorld(t)
		pid, id := w.came(t)
		read := w.as(t, w.recruiter, "GET", "job-drafts/"+w.vacancy+"/participations/"+pid, "")
		etag := draftFlowObject(t, read.body)["etag"].(string)
		var got [3]draftFlowResponse
		var wait sync.WaitGroup
		for i, call := range []func() draftFlowResponse{
			func() draftFlowResponse { return w.as(t, w.boss, "PUT", "approvals/"+id+"/answer", yes) },
			func() draftFlowResponse { return w.as(t, w.owner, "PUT", "approvals/"+id+"/answer", no) },
			func() draftFlowResponse {
				return w.do(t, "POST", "/v2/me/company/job-drafts/"+w.vacancy+"/participations/"+pid+"/moves", `{"to_stage_id":"`+w.stages[2].ID+`"}`, w.recruiter.token, map[string]string{"If-Match": etag})
			},
		} {
			wait.Add(1)
			go func() {
				defer wait.Done()
				time.Sleep(time.Duration((i+round)%3) * time.Millisecond)
				got[i] = call()
			}()
		}
		wait.Wait()
		status := w.one(t, `SELECT status FROM team_approvals WHERE id=$1`, id)
		kept := map[string][2]int{"approved": {204, 409}, "rejected": {409, 204}, "closed": {409, 409}}[status]
		if got[2].status != 200 || got[0].status != kept[0] || got[1].status != kept[1] {
			t.Fatalf("round %d: %s with %d %d %d", round, status, got[0].status, got[1].status, got[2].status)
		}
		// Whoever was moved by hand is not moved again by an answer.
		w.pass(t)
		if w.stage(t, pid) != 2 {
			t.Fatalf("round %d: moved again to %d", round, w.stage(t, pid))
		}
	}
}

// What the history says of who did it: nobody of the team moved them.
func TestTeamApproval_TheMoveIsOfTheSystem(t *testing.T) {
	w := newApprovalWorld(t)
	pid, id := w.came(t)
	w.says(t, w.boss, id, yes, 204)
	w.pass(t)
	var out struct {
		Items []struct{ Actor struct{ Kind string } }
	}
	if err := json.Unmarshal(w.as(t, w.recruiter, "GET", "job-drafts/"+w.vacancy+"/participations/"+pid+"/history", "").body, &out); err != nil {
		t.Fatal(err)
	}
	if out.Items[len(out.Items)-1].Actor.Kind != "system" {
		t.Errorf("%+v", out.Items)
	}
}

type approvalInboxItem struct {
	ID, Kind string
	Late     bool
	Contact  *string `json:"contact_name"`
	Text     *string
	Reason   *string `json:"reason_code"`
	Approval *struct{ ID string }
	Done     *struct {
		By     *string `json:"by_name"`
		Result string
	}
	Vacancy struct{ Title string }
}

func (w *approvalWorld) inbox(t *testing.T, who draftFlowActor, view string) []approvalInboxItem {
	t.Helper()
	r := w.as(t, who, "GET", "inbox?view="+view, "")
	w.check(t, r, 200)
	var out struct{ Items []approvalInboxItem }
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	return out.Items
}

// sees is what each one has in a view: «approval», «approval_waiting late», «team_declined returned».
func (w *approvalWorld) sees(t *testing.T, who draftFlowActor, view, want string) []approvalInboxItem {
	t.Helper()
	items, got := w.inbox(t, who, view), []string{}
	for _, item := range items {
		line := item.Kind
		if item.Late {
			line += " late"
		}
		if item.Done != nil {
			line += " " + item.Done.Result
		}
		got = append(got, line)
	}
	if strings.Join(got, ", ") != want {
		t.Errorf("%s sees %q, want %q", view, got, want)
	}
	return items
}

func (w *approvalWorld) name(t *testing.T, who draftFlowActor) string {
	t.Helper()
	return w.one(t, `SELECT full_name FROM users WHERE id=$1`, who.userID)
}

func TestTeamApproval_InTheInboxOfEachOne(t *testing.T) {
	w := newApprovalWorld(t)
	pid, id := w.came(t)
	w.exec(t, `UPDATE team_approvals SET note='Habla inglés' WHERE id=$1`, id)
	item := w.sees(t, w.boss, "todo", "approval")[0]
	if item.ID != "approval:"+id || item.Approval.ID != id || item.Text == nil || *item.Text != "Habla inglés" || item.Contact == nil || *item.Contact != w.name(t, w.recruiter) || item.Vacancy.Title == "" {
		t.Errorf("%+v", item)
	}
	if item := w.sees(t, w.recruiter, "waiting", "approval_waiting")[0]; item.Contact == nil || *item.Contact != w.name(t, w.boss) {
		t.Errorf("%+v", item)
	}
	for _, who := range []draftFlowActor{w.recruiter, w.owner, w.outside} {
		w.sees(t, who, "todo", "")
	}
	w.sees(t, w.outside, "waiting", "")
	// The menu counts the same.
	w.check(t, w.as(t, w.boss, "GET", "inbox/count", ""), 200, `"todo":1`)
	// It can be postponed as any other, and comes back when asked for.
	w.check(t, w.as(t, w.boss, "PUT", "inbox/approval:"+id+"/snooze", `{"until":"`+time.Now().Add(48*time.Hour).UTC().Format(time.RFC3339)+`"}`), 204)
	w.sees(t, w.boss, "todo", "")
	w.sees(t, w.boss, "snoozed", "approval")

	// Late, it is also of the owners (E7).
	w.exec(t, `UPDATE team_approvals SET due_at=now()-interval '1 hour' WHERE id=$1`, id)
	w.sees(t, w.owner, "todo", "approval late")
	w.sees(t, w.recruiter, "waiting", "approval_waiting late")
	w.exec(t, `UPDATE team_approvals SET due_at=now()+interval '1 day' WHERE id=$1`, id)
	// So it is when the chosen one left, or nobody is chosen; and they no longer see anything of it.
	w.exec(t, `UPDATE company_members SET role='stakeholder' WHERE user_id=$1`, w.boss.userID)
	if item := w.sees(t, w.owner, "todo", "approval"); w.sees(t, w.recruiter, "waiting", "approval_waiting")[0].Contact != nil || len(item) != 1 {
		t.Error("the one who left still answers")
	}
	w.exec(t, `UPDATE company_members SET role='recruiter' WHERE user_id=$1`, w.boss.userID)
	w.exec(t, `UPDATE vacancy_approvers SET user_id=NULL WHERE draft_id=$1`, w.vacancy)
	w.sees(t, w.owner, "todo", "approval")
	w.sees(t, w.boss, "snoozed", "")
	w.exec(t, `UPDATE vacancy_approvers SET user_id=$2 WHERE draft_id=$1`, w.vacancy, w.boss.userID)

	// A no that goes back is done for both.
	w.says(t, w.boss, id, no, 204)
	w.sees(t, w.boss, "todo", "")
	w.sees(t, w.recruiter, "waiting", "")
	w.pass(t)
	w.sees(t, w.recruiter, "todo", "")
	w.sees(t, w.boss, "done", "approval rejected")
	if item := w.sees(t, w.recruiter, "done", "team_declined returned")[0]; item.Done.By == nil || *item.Done.By != w.name(t, w.boss) || *item.Text != "Busco WMS" || *item.Reason != "wrong_profile" {
		t.Errorf("%+v", item)
	}
	w.sees(t, w.outside, "done", "")

	// A no without a way back, and a yes that only proposes, ask the recruiter until they do something.
	w.asks(t, 1, `"approval":{"mode":"propose","days":2}`)
	w.move(t, pid, 1)
	w.says(t, w.boss, w.waiting(t, pid), no, 204)
	w.sees(t, w.recruiter, "todo", "")
	w.pass(t)
	if item := w.sees(t, w.recruiter, "todo", "team_declined")[0]; *item.Contact != w.name(t, w.boss) || *item.Text != "Busco WMS" {
		t.Errorf("%+v", item)
	}
	w.sees(t, w.owner, "todo", "")
	path := "job-drafts/" + w.vacancy + "/participations/" + pid + "/approval"
	w.check(t, w.as(t, w.recruiter, "POST", path, `{"note":"Míralo otra vez"}`), 201)
	w.sees(t, w.recruiter, "todo", "")
	w.says(t, w.boss, w.waiting(t, pid), yes, 204)
	w.pass(t)
	w.sees(t, w.recruiter, "todo", "team_approved")
	w.move(t, pid, 2)
	w.sees(t, w.recruiter, "todo", "")
}

// Whoever answers is also who follows the vacancy: it is asked once.
func TestTeamApproval_AskedOnceToWhoFollowsAndAnswers(t *testing.T) {
	w := newApprovalWorld(t)
	w.exec(t, `UPDATE vacancy_approvers SET user_id=$2 WHERE draft_id=$1`, w.vacancy, w.recruiter.userID)
	_, id := w.came(t)
	w.sees(t, w.recruiter, "todo", "approval")
	w.sees(t, w.recruiter, "waiting", "")
	w.says(t, w.recruiter, id, yes, 204)
	w.pass(t)
	w.sees(t, w.recruiter, "done", "approval approved")
}

func TestTeamApproval_WhatWhoeverAnswersReads(t *testing.T) {
	w := newApprovalWorld(t)
	pid, id := w.came(t)
	w.exec(t, `UPDATE team_approvals SET note='Habla inglés' WHERE id=$1`, id)
	r := w.as(t, w.boss, "GET", "approvals/"+id, "")
	w.check(t, r, 200, `"note":"Habla inglés"`, `"status":"waiting"`, `"answer":null`, `"can_undo":false`, `"participation_id":"`+pid+`"`, `"screening":[`, `"criteria":[`, `"marks":[`, w.name(t, w.recruiter))
	// Nothing to reach them with, nor what they want to earn, nor anything of the board.
	email := w.one(t, `SELECT u.email FROM process_participations p JOIN users u ON u.id=p.candidate_id WHERE p.id=$1`, pid)
	for _, private := range []string{email, `"contact"`, `"phone"`, "salary", `"etag"`, "linkedin"} {
		if strings.Contains(string(r.body), private) {
			t.Errorf("it says %s", private)
		}
	}
	if n := w.one(t, `SELECT count(*)::text FROM audit_events WHERE event_type='ParticipationViewed' AND actor_id=$1 AND entity_id=$2`, w.boss.userID, pid); n != "1" {
		t.Errorf("%s reads recorded", n)
	}
	w.check(t, w.as(t, w.owner, "GET", "approvals/"+id, ""), 200)
	for name, tc := range map[string]struct {
		who    draftFlowActor
		status int
	}{"a recruiter outside": {w.outside, 404}, "a stakeholder": {w.client, 403}, "another company": {w.foreign, 404}} {
		t.Run(name, func(t *testing.T) {
			for _, path := range []string{"", "/cv"} {
				w.check(t, w.as(t, tc.who, "GET", "approvals/"+id+path, ""), tc.status)
			}
		})
	}
	// It does not open the vacancy, nor the person in it.
	for _, path := range []string{"/board", "/participations/" + pid, "/participations/" + pid + "/cv", "/participations/" + pid + "/history", "/checklist/marks"} {
		w.check(t, w.as(t, w.boss, "GET", "job-drafts/"+w.vacancy+path, ""), 404)
	}
	w.says(t, w.boss, id, no, 204)
	w.check(t, w.as(t, w.boss, "GET", "approvals/"+id, ""), 200, `"decision":"rejected"`, `"outcome":null`, `"can_undo":true`)
	w.pass(t)
	w.check(t, w.as(t, w.boss, "GET", "approvals/"+id, ""), 200, `"outcome":"returned"`, `"can_undo":true`)
	w.move(t, pid, 1)
	w.check(t, w.as(t, w.boss, "GET", "approvals/"+id, ""), 200, `"can_undo":false`)
	// Nobody waits for an answer about whoever left: nothing is read any more.
	closed := w.waiting(t, pid)
	w.move(t, pid, 2)
	w.check(t, w.as(t, w.boss, "GET", "approvals/"+closed, ""), 409, "approval_closed")
	w.check(t, w.as(t, w.boss, "GET", "approvals/"+closed+"/cv", ""), 409, "approval_closed")
}

func TestTeamApproval_OnTheBoardAndInTheHistory(t *testing.T) {
	w := newApprovalWorld(t)
	pid, id := w.came(t)
	on := func() string {
		t.Helper()
		var board struct {
			Participations []struct {
				ID       string
				Approval json.RawMessage
			}
		}
		if err := json.Unmarshal(w.as(t, w.recruiter, "GET", "job-drafts/"+w.vacancy+"/board", "").body, &board); err != nil {
			t.Fatal(err)
		}
		detail, err := json.Marshal(draftFlowObject(t, w.as(t, w.recruiter, "GET", "job-drafts/"+w.vacancy+"/participations/"+pid, "").body)["approval"])
		if err != nil {
			t.Fatal(err)
		}
		for _, item := range board.Participations {
			if item.ID == pid {
				if (item.Approval == nil) != (string(detail) == "null") {
					t.Fatalf("the board says %s and the detail %s", item.Approval, detail)
				}
				return string(item.Approval)
			}
		}
		t.Fatal("not in the board")
		return ""
	}
	if got := on(); !strings.Contains(got, `"id":"`+id+`"`) || !strings.Contains(got, `"status":"waiting"`) || !strings.Contains(got, `"answerer_name":"`+w.name(t, w.boss)) || !strings.Contains(got, `"late":false`) {
		t.Error(got)
	}
	w.check(t, w.as(t, w.recruiter, "GET", "job-drafts/"+w.vacancy+"/board", ""), 200, `"approval_stage_ids":["`+w.stages[1].ID+`"]`)
	if r := w.as(t, w.recruiter, "GET", "job-drafts/"+w.vacancy+"/board", ""); strings.Contains(string(r.body), "client_stage_ids") {
		t.Error("no column waits for the client")
	}
	w.says(t, w.boss, id, no, 204)
	if got := on(); !strings.Contains(got, `"status":"rejected"`) || !strings.Contains(got, `"comment":"Busco WMS"`) || !strings.Contains(got, `"settled":false`) {
		t.Error(got)
	}
	w.pass(t)
	if got := on(); got != "" {
		t.Errorf("back in the first column: %s", got)
	}
	// Whoever finds them there again reads why, until something else happens.
	declined := func(want bool) {
		t.Helper()
		says := `"team_declined":{"approval_id":"` + id + `","by_name":"` + w.name(t, w.boss) + `","reason_code":"wrong_profile","comment":"Busco WMS"}`
		for _, path := range []string{"/board", "/participations/" + pid} {
			if got := string(w.as(t, w.recruiter, "GET", "job-drafts/"+w.vacancy+path, "").body); strings.Contains(got, says) != want {
				t.Errorf("%s says it: %v, want %v", path, !want, want)
			}
		}
	}
	declined(true)
	defer declined(false)
	answers := func() string {
		t.Helper()
		out := []string{}
		for _, entry := range draftFlowObject(t, w.as(t, w.recruiter, "GET", "job-drafts/"+w.vacancy+"/participations/"+pid+"/history", "").body)["items"].([]any) {
			said := "-"
			if answer, ok := entry.(map[string]any)["team_answer"].(map[string]any); ok {
				said = fmt.Sprint(answer["decision"], ":", answer["by_name"] == w.name(t, w.boss) && answer["comment"] == "Busco WMS" && answer["reason_code"] == "wrong_profile")
			}
			out = append(out, said)
		}
		return strings.Join(out, " ")
	}
	before := answers()
	if !strings.HasSuffix(before, " rejected:true") || strings.Count(before, "rejected") != 1 {
		t.Error(before)
	}
	// Coming back is another stay: it says what is asked now, and not what was answered then.
	w.move(t, pid, 1)
	if got := on(); !strings.Contains(got, `"status":"waiting"`) || strings.Contains(got, "Busco") {
		t.Error(got)
	}
	if got := answers(); got != before+" -" {
		t.Error(got)
	}
	// A no that leaves them there is said, and the history has nothing of it: nobody moved.
	w.asks(t, 1, `"approval":{"mode":"auto","days":2}`)
	w.says(t, w.boss, w.waiting(t, pid), no, 204)
	w.pass(t)
	if got := on(); !strings.Contains(got, `"status":"rejected"`) || !strings.Contains(got, `"settled":true`) || answers() != before+" -" {
		t.Error(got, answers())
	}
}

// The same file that the board gives, and its reading is recorded.
func TestTeamApproval_TheCV(t *testing.T) {
	f := newCandidateCVFixture(t, "organic")
	var id, vacancy string
	if err := f.h.pool.QueryRow(t.Context(), `INSERT INTO team_approvals (id,company_id,process_id,participation_id,stage_id,due_at) SELECT $1,v.company_id,v.id,p.id,p.stage_id,now()+interval '1 day' FROM process_participations p JOIN vacancy_processes v ON v.id=p.process_id WHERE p.id=$2 RETURNING id::text,process_id::text`, uuid.New(), f.pid).Scan(&id, &vacancy); err != nil {
		t.Fatal(err)
	}
	get := func(path string) draftFlowResponse {
		t.Helper()
		r := f.h.do(t, "GET", "/v2/me/company/"+path, "", f.owner.token, nil)
		if r.status != 200 || len(r.body) == 0 {
			t.Fatalf("%s %d %s", path, r.status, r.body)
		}
		return r
	}
	mine, board := get("approvals/"+id+"/cv"), get("job-drafts/"+vacancy+"/participations/"+f.pid.String()+"/cv")
	if string(mine.body) != string(board.body) || mine.header.Get("Content-Disposition") != board.header.Get("Content-Disposition") || mine.header.Get("X-Content-Type-Options") != "nosniff" {
		t.Error("not the file of the board")
	}
	var read int
	if err := f.h.pool.QueryRow(t.Context(), `SELECT count(*) FROM audit_events WHERE event_type='ParticipationCVDownloaded' AND entity_id=$1 AND actor_id=$2`, f.pid, f.owner.userID).Scan(&read); err != nil || read != 2 {
		t.Errorf("%d downloads recorded, %v", read, err)
	}
}
