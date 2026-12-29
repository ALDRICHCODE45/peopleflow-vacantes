//go:build integration

package main

import (
	"encoding/json"
	"fmt"
	"reflect"
	"strings"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/google/uuid"
)

// Who sees a vacancy in the portal of its client, and what: the side of the recruiter (client-portal-v1 §2, §6).

func (w *portalWorld) view(t *testing.T) map[string]any {
	t.Helper()
	r := w.recruiter(t, "GET", "/client", "", nil)
	if r.status != 200 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	return exactKeys(t, draftFlowObject(t, r.body), "contacts", "view", "version", "agreements")
}

// said is what a refused request may not move: who sees the vacancy, what it shows and what the audit says of both.
func (w *portalWorld) said(t *testing.T) string {
	t.Helper()
	var out string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT concat_ws('|',(SELECT string_agg(concat(contact_id,removed_at IS NULL,added_by),',' ORDER BY contact_id) FROM vacancy_client_contacts WHERE vacancy_id=$1),
 (SELECT concat(version,settings) FROM job_draft_process_settings WHERE draft_id=$1),(SELECT string_agg(event_type,' ' ORDER BY occurred_at,id) FROM audit_events WHERE vacancy_id=$1 AND event_type LIKE 'ClientV%'))`, w.vacancy).Scan(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

func showing(version any, progress, people, times bool) string {
	return fmt.Sprintf(`{"version":%v,"progress":%t,"people":%t,"agreements":true,"documents":false,"times":%t}`, version, progress, people, times)
}

func TestClientView_WhoSees(t *testing.T) {
	w := newPortalWorld(t)
	laura := w.reviewer(t, w.contact)
	ana, gone := w.addContact(t, "ana@cliente.example", false), w.addContact(t, "ida@cliente.example", true)
	w.exec(t, `UPDATE client_contacts SET full_name='Ana Ruiz' WHERE id=$1`, ana)
	w.exec(t, `UPDATE client_contacts SET disabled_at=now() WHERE id=$1`, gone)
	contacts := w.view(t)["contacts"].([]any)
	if len(contacts) != 2 {
		t.Fatalf("contacts %v", contacts)
	}
	first, second := exactKeys(t, contacts[0], "id", "full_name", "can_decide", "sees", "last_seen_at"), contacts[1].(map[string]any)
	if !reflect.DeepEqual(first, map[string]any{"id": ana, "full_name": "Ana Ruiz", "can_decide": false, "sees": false, "last_seen_at": nil}) {
		t.Errorf("somebody who never entered: %v", first)
	}
	if seen, _ := second["last_seen_at"].(string); second["id"] != w.contact || second["sees"] != true || second["can_decide"] != true || !strings.HasSuffix(seen, "Z") {
		t.Errorf("who received candidates and entered: %v", second)
	}
	share := func(contact, body string, status int) {
		t.Helper()
		if r := w.recruiter(t, "PUT", "/client/contacts/"+contact, body, nil); r.status != status {
			t.Errorf("%s %s: %d %s", contact, body, r.status, r.body)
		}
	}
	before := w.said(t)
	share(ana, `{"sees":false}`, 204)
	share(w.contact, `{"sees":true}`, 204)
	for contact, body := range map[string]string{gone: `{"sees":true}`, uuid.NewString(): `{"sees":true}`, "nadie": `{"sees":true}`} {
		share(contact, body, 404)
	}
	for _, body := range []string{`{}`, `{"sees":null}`, `{"sees":"si"}`, `{"sees":true,"why":"x"}`, `nada`} {
		share(ana, body, 400)
	}
	if got := w.said(t); got != before {
		t.Errorf("what changes nothing was written: %s, before %s", got, before)
	}
	for range 2 {
		share(w.contact, `{"sees":false}`, 204)
	}
	laura.unseen(t, "taken out by the recruiter", w.vacancy)
	for range 2 {
		share(w.contact, `{"sees":true}`, 204)
		share(ana, `{"sees":true}`, 204)
	}
	if got := laura.listed(t, "vacancies"); len(got) != 1 {
		t.Errorf("shared again: %v", got)
	}
	if got := w.said(t); strings.Count(got, "ClientVacancyUnshared") != 1 || strings.Count(got, "ClientVacancyShared") != 2 || strings.Count(got, "t"+w.actor.userID.String()) != 2 {
		t.Errorf("one event for each change, and who did it: %s", got)
	}
}

func TestClientView_WhatTheySee(t *testing.T) {
	w := newPortalWorld(t)
	laura := w.reviewer(t, w.contact)
	change := func(body string, status int, part string) {
		t.Helper()
		if r := w.recruiter(t, "PUT", "/client-view", body, nil); r.status != status || !strings.Contains(string(r.body), part) {
			t.Errorf("%s: %d %s", body, r.status, r.body)
		}
	}
	// A vacancy of today shows how it goes without configuring anything.
	usual := map[string]any{"progress": true, "people": false, "agreements": true, "documents": true, "times": false}
	if got := w.view(t); !reflect.DeepEqual(got["view"], usual) || got["version"] != 1.0 || !reflect.DeepEqual(got["agreements"], []any{}) {
		t.Errorf("%v", got)
	}
	// One from before templates has no settings at all.
	w.exec(t, `DELETE FROM job_draft_process_settings WHERE draft_id=$1`, w.vacancy)
	if got := w.view(t); got["view"] != nil || got["version"] != 0.0 {
		t.Errorf("from before: %v", got)
	}
	change(showing(0, true, false, true), 200, `"times":true`)
	want := map[string]any{"progress": true, "people": false, "agreements": true, "documents": false, "times": true}
	if got := w.view(t); !reflect.DeepEqual(got["view"], want) || got["version"] != 1.0 {
		t.Errorf("its first settings: %v", got)
	}
	var now struct {
		Template *struct{ Name string }
		Settings processtemplate.Settings
	}
	if r := w.recruiter(t, "GET", "/process-template", "", nil); json.Unmarshal(r.body, &now) != nil || now.Template != nil {
		t.Errorf("it started from no template: %s", r.body)
	}
	expected := processtemplate.DefaultSettings()
	expected.Client.Portal = &processtemplate.Portal{Progress: true, Agreements: true, Times: true}
	if !reflect.DeepEqual(now.Settings, expected) {
		t.Errorf("the rest of the settings: %+v", now.Settings)
	}
	if got := laura.ok(t, "GET", "/vacancies/"+w.vacancy, ""); got["path"] == nil || got["times"] == nil {
		t.Errorf("the client: %v", got)
	}
	before := w.said(t)
	change(showing(1, true, false, true), 200, `"version":1`)
	change(showing(0, false, false, false), 409, "process_settings_changed")
	// Whoever had an old page gets everything of the new one.
	change(showing(0, false, false, false), 409, `"automations":[`)
	change(showing(1, false, true, true), 400, `"people"`)
	change(`{"version":1,"progress":true}`, 400, `"times"`)
	change(showing(`1,"chat":true`, true, false, false), 400, "invalid_request")
	if got := w.said(t); got != before || strings.Count(got, "ClientViewChanged") != 1 {
		t.Errorf("what changes nothing was written: %s, before %s", got, before)
	}
	change(showing(1, false, false, false), 200, `"version":2`)
	if got := laura.ok(t, "GET", "/vacancies/"+w.vacancy, ""); got["path"] != nil || got["times"] != nil {
		t.Errorf("turned off: %v", got)
	}
	w.exec(t, `UPDATE vacancy_processes SET status='closed',process_status='finished',closed_at=now(),process_finished_at=now() WHERE id=$1`, w.vacancy)
	change(showing(2, true, false, false), 409, "process_finished")
}

func TestClientView_OnlyWhoWorksInTheVacancy(t *testing.T) {
	w := newPortalWorld(t)
	before := w.said(t)
	path := draftFlowV2Path + "/" + w.vacancy
	for name, who := range map[string]draftFlowActor{"a recruiter without the vacancy": w.member(t, "recruiter"), "a stakeholder": w.member(t, "stakeholder")} {
		like := w.h.do(t, "GET", path+"/process-template", "", who.token, nil)
		if like.status < 400 {
			t.Fatalf("%s may read the vacancy", name)
		}
		for _, r := range []draftFlowResponse{w.h.do(t, "GET", path+"/client", "", who.token, nil), w.h.do(t, "PUT", path+"/client/contacts/"+w.contact, `{"sees":false}`, who.token, nil), w.h.do(t, "PUT", path+"/client-view", showing(1, false, false, false), who.token, nil)} {
			if r.status != like.status || string(r.body) != string(like.body) {
				t.Errorf("%s: %d %s, the rest of the vacancy %d %s", name, r.status, r.body, like.status, like.body)
			}
		}
	}
	if w.said(t) != before {
		t.Error("somebody without the vacancy changed it")
	}
}

func TestClientView_WithoutAClient(t *testing.T) {
	w := newTemplatesWorld(t)
	id := w.made(t, w.vacancy(t, w.recruiter, "", "", ""))
	w.want(t, w.ask(t, w.recruiter, "GET", "job-drafts/"+id+"/client", ""), 200, `"contacts":[]`)
	w.want(t, w.ask(t, w.recruiter, "PUT", "job-drafts/"+id+"/client/contacts/"+uuid.NewString(), `{"sees":true}`), 404)
	// Before it is published it is already chosen what will be seen.
	w.want(t, w.ask(t, w.recruiter, "PUT", "job-drafts/"+id+"/client-view", showing(1, true, true, false)), 200, `"people":true`)
	w.want(t, w.ask(t, w.owner, "GET", "job-drafts/"+id+"/as-template", ""), 200, `"portal":{"progress":true,"people":true,"agreements":true,"documents":false,"times":false}`)
}

// A replacement is worked as the vacancy that it covers, also when that one started from no template.
func TestReplacement_KeepsWhatTheClientSees(t *testing.T) {
	f := newReplFlow(t)
	src, _ := f.draftWithConfiguration()
	f.exec(`DELETE FROM job_draft_process_settings WHERE draft_id=$1`, src)
	if r := f.h.do(t, "PUT", draftFlowV2Path+"/"+src+"/client-view", showing(0, true, false, true), f.owner.token, nil); r.status != 200 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	f.closeIt(src, "finish")
	f.cover(src)
	id := f.startOK(src, replBody(t, "", f.credit(src, "did_not_hold")))["id"].(string)
	r := f.h.do(t, "GET", draftFlowV2Path+"/"+id+"/process-template", "", f.owner.token, nil)
	if !strings.Contains(string(r.body), `"portal":{"progress":true,"people":false,"agreements":true,"documents":false,"times":true}`) || !strings.Contains(string(r.body), `"template":null`) {
		t.Errorf("%d %s", r.status, r.body)
	}
}
