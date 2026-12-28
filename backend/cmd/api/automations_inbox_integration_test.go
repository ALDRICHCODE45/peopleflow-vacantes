//go:build integration

package main

import (
	"encoding/json"
	"fmt"
	"testing"

	"github.com/google/uuid"
)

// What a rule proposes and who came into a column that tells somebody (automations-v1 §5).

type automationItem struct {
	ID, Kind   string
	Text       *string
	Candidates []struct {
		Participation string `json:"participation_id"`
	}
	Proposal *struct {
		Run     string `json:"run_id"`
		Trigger string
		Next    struct{ ID, Name string } `json:"next_stage"`
	}
	Stage *struct{ ID string }
	Done  *struct{ Result string }
}

func (w *portalWorld) automationItems(t *testing.T, who draftFlowActor, view, kind string) (out []automationItem) {
	t.Helper()
	r := w.h.do(t, "GET", "/v2/me/company/inbox?limit=50&view="+view, "", who.token, nil)
	var page struct{ Items []automationItem }
	if err := json.Unmarshal(r.body, &page); r.status != 200 || err != nil {
		t.Fatal(r.status, err, string(r.body))
	}
	for _, item := range page.Items {
		if item.Kind == kind {
			out = append(out, item)
		}
	}
	return out
}

func TestAutomations_AProposalInTheInbox(t *testing.T) {
	w := newPortalWorld(t)
	f, pid, other := automationsOf(t, w.h, w.vacancy), w.seed(t, 0), w.seed(t, 0)
	f.rule(t, w.stages[0].ID, "interview_done", "propose", false)
	w.interviewed(t, pid, "took_place")
	w.interviewed(t, other, "took_place")
	f.act(t)
	items := w.automationItems(t, w.actor, "todo", "proposed")
	if len(items) != 2 || items[0].Proposal == nil || items[0].Proposal.Trigger != "interview_done" || items[0].Proposal.Next.ID != w.stages[1].ID || items[0].Proposal.Next.Name == "" {
		t.Fatalf("%+v", items)
	}
	run := ""
	for _, item := range items {
		if item.Candidates[0].Participation == pid {
			run = item.Proposal.Run
		}
	}
	if r := w.answers(t, run, "accept"); r.status != 204 {
		t.Fatal(r.status, string(r.body))
	}
	if done := w.automationItems(t, w.actor, "done", "proposed"); len(done) != 1 || done[0].Done.Result != "moved" || done[0].Proposal.Run != run || done[0].Proposal.Next.ID != w.stages[1].ID || done[0].Stage.ID != w.stages[1].ID {
		t.Errorf("%+v", done)
	}
	// Whoever is moved by hand is not proposed any more, nor when they come back.
	w.moveTo(t, other, w.stages[1].ID)
	w.moveTo(t, other, w.stages[0].ID)
	if left := w.automationItems(t, w.actor, "todo", "proposed"); len(left) != 0 {
		t.Errorf("%+v", left)
	}
}

func (f automationFixture) notice(t *testing.T, stage, to, text string, off bool) {
	t.Helper()
	settings := fmt.Sprintf(`{"schema_version":1,"columns":{%q:{"purpose":null,"max_days":null,"notice":{"to":%q,"text":%q,"off":%v}}},"client":{"cv":true,"requirements":false,"days":7,"auto_advance":true,"message":null},"interview":{"minutes":45,"mode":"video","message":null}}`, stage, to, text, off)
	f.exec(t, `INSERT INTO job_draft_process_settings (draft_id,version,settings,template_name) VALUES ($1,1,$2,'Prueba') ON CONFLICT (draft_id) DO UPDATE SET version=job_draft_process_settings.version+1,settings=EXCLUDED.settings`, f.vacancy, settings)
}

func TestAutomations_WhoeverArrivesTellsSomebody(t *testing.T) {
	w := newPortalWorld(t)
	f := automationsOf(t, w.h, w.vacancy)
	first, second, before := w.seed(t, 0), w.seed(t, 0), w.seed(t, 0)
	here, away := w.stages[1].ID, w.stages[0].ID
	mate, outside := w.member(t, "recruiter", "collaborator"), w.member(t, "recruiter")
	w.moveTo(t, before, here)
	f.notice(t, here, "responsible", "Revisa su perfil", false)
	if got := w.automationItems(t, w.actor, "todo", "arrived"); len(got) != 0 {
		t.Fatalf("turning it on tells of whoever was there: %+v", got)
	}
	w.moveTo(t, first, here)
	w.moveTo(t, second, here)
	got := w.automationItems(t, w.actor, "todo", "arrived")
	if len(got) != 1 || len(got[0].Candidates) != 2 || got[0].Text == nil || *got[0].Text != "Revisa su perfil" {
		t.Fatalf("%+v", got)
	}
	if got := w.automationItems(t, mate, "todo", "arrived"); len(got) != 0 {
		t.Errorf("it is only for who is responsible: %+v", got)
	}
	// Whoever leaves asks for nothing, and asks again when they come back.
	w.moveTo(t, first, away)
	if got := w.automationItems(t, w.actor, "todo", "arrived"); len(got) != 1 || len(got[0].Candidates) != 1 || got[0].Candidates[0].Participation != second {
		t.Fatalf("%+v", got)
	}
	f.notice(t, here, "team", "Llama hoy", false)
	w.moveTo(t, first, here)
	if got := w.automationItems(t, mate, "todo", "arrived"); len(got) != 1 || len(got[0].Candidates) != 1 || got[0].Candidates[0].Participation != first || *got[0].Text != "Llama hoy" {
		t.Fatalf("%+v", got)
	}
	if got := w.automationItems(t, outside, "todo", "arrived"); len(got) != 0 {
		t.Errorf("somebody who cannot open the vacancy: %+v", got)
	}
	finish := func(who draftFlowActor, body string) draftFlowResponse {
		return w.h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/arrivals/done", body, who.token, nil)
	}
	for range 2 {
		if r := finish(mate, `{"participation_ids":["`+first+`"]}`); r.status != 204 {
			t.Fatal(r.status, string(r.body))
		}
	}
	// Done by one of the team is done for everybody, and only about whom they said.
	if got := w.automationItems(t, mate, "todo", "arrived"); len(got) != 0 {
		t.Errorf("%+v", got)
	}
	if got := w.automationItems(t, w.actor, "todo", "arrived"); len(got) != 1 || got[0].Candidates[0].Participation != second {
		t.Errorf("%+v", got)
	}
	w.discards(t, second)
	if got := w.automationItems(t, w.actor, "todo", "arrived"); len(got) != 0 {
		t.Errorf("%+v", got)
	}
	f.notice(t, away, "team", "Nadie", true)
	w.moveTo(t, first, away)
	if got := w.automationItems(t, w.actor, "todo", "arrived"); len(got) != 0 {
		t.Errorf("it is off: %+v", got)
	}
	// A notice that somebody broke tells nobody, and does not get in the way of the move.
	for _, broken := range []string{`{"to":"team"}`, `{"to":"somebody","text":"x"}`, `{"to":"team","text":""}`} {
		f.exec(t, `UPDATE job_draft_process_settings SET settings=jsonb_set(settings,ARRAY['columns',$2,'notice'],$3::jsonb) WHERE draft_id=$1`, f.vacancy, away, broken)
		w.moveTo(t, first, here)
		w.moveTo(t, first, away)
	}
	if got := w.automationItems(t, w.actor, "todo", "arrived"); len(got) != 0 {
		t.Errorf("%+v", got)
	}
	for body, status := range map[string]int{`{}`: 400, `{"participation_ids":[]}`: 400, `{"participation_ids":["x"]}`: 400, `{"participation_ids":["` + first + `"],"a":1}`: 400, `{"participation_ids":["` + uuid.NewString() + `"]}`: 204} {
		if r := finish(w.actor, body); r.status != status {
			t.Errorf("%s: %d", body, r.status)
		}
	}
	if r := finish(outside, `{"participation_ids":["`+first+`"]}`); r.status != 403 && r.status != 404 {
		t.Error("somebody who cannot open the vacancy", r.status)
	}
	if r := finish(draftFlowActor{}, `{"participation_ids":["`+first+`"]}`); r.status != 401 {
		t.Error(r.status)
	}
}
