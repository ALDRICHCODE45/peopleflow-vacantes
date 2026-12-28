//go:build integration

package main

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/google/uuid"
)

type vacancyAutomations struct {
	Version     int64
	Automations []struct {
		StageID   string `json:"stage_id"`
		StageName string `json:"stage_name"`
		Kind      string
		When      *string
		Mode      *string
		Enabled   bool
		Applies   bool
	}
}

func (w *templatesWorld) automations(t *testing.T, token, vacancy string) (vacancyAutomations, string) {
	t.Helper()
	r := w.ask(t, token, "GET", "job-drafts/"+vacancy+"/process-template", "")
	w.want(t, r, 200)
	var out vacancyAutomations
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	lines := make([]string, len(out.Automations))
	for i, a := range out.Automations {
		lines[i] = a.Kind
		if a.When != nil {
			lines[i] = *a.When + ":" + *a.Mode
		}
		if !a.Enabled {
			lines[i] += ":off"
		}
		if !a.Applies {
			lines[i] += ":no"
		}
	}
	return out, strings.Join(lines, " ")
}

// automated is a template with a rule on its checklist and a notice.
func (w *templatesWorld) automated(t *testing.T, name string) string {
	t.Helper()
	var d map[string]any
	if err := json.Unmarshal([]byte(definition(t, 1)), &d); err != nil {
		t.Fatal(err)
	}
	columns := d["columns"].([]any)
	one := columns[1].(map[string]any)
	one["checklist"], one["advance"] = true, map[string]any{"when": "checklist_done", "mode": "auto"}
	columns[2].(map[string]any)["notice"] = map[string]any{"to": "responsible", "text": "Revisa su perfil"}
	d["checklist"] = []any{map[string]any{"id": uuid.NewString(), "label": "Referencias", "importance": "required", "kind": "manual", "params": map[string]any{}}}
	raw, err := json.Marshal(d)
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.NewString()
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(id, name, string(raw))), 201, `"when":"checklist_done"`, `"text":"Revisa su perfil"`)
	return id
}

func TestAutomations_InATemplateAndItsVacancy(t *testing.T) {
	w := newTemplatesWorld(t)
	template := w.automated(t, "Con rayo")
	id := w.made(t, w.vacancy(t, w.recruiter, "?process_template="+template, "", ""))
	now, said := w.automations(t, w.recruiter, id)
	if said != "checklist_done:auto notice client_approved:auto" || now.Version != 1 {
		t.Fatal(said, now.Version)
	}
	stage := func(i int) string { return now.Automations[i].StageID }
	put := func(token, stage, kind, body string) draftFlowResponse {
		return w.ask(t, token, "PUT", "job-drafts/"+id+"/automations/"+stage+"/"+kind, body)
	}

	w.want(t, put(w.recruiter, stage(0), "advance", `{"version":1,"enabled":true,"mode":"propose"}`), 200, `"version":2`, `"mode":"propose"`)
	// The same again changes nothing, nor its version.
	w.want(t, put(w.recruiter, stage(0), "advance", `{"version":2,"enabled":true,"mode":"propose"}`), 200, `"version":2`)
	w.want(t, put(w.recruiter, stage(1), "notice", `{"version":2,"enabled":false}`), 200, `"version":3`)
	w.want(t, put(w.recruiter, stage(2), "advance", `{"version":3,"enabled":false}`), 200, `"version":4`, `"auto_advance":false`)
	after := "checklist_done:propose notice:off client_approved:propose"
	if _, said = w.automations(t, w.recruiter, id); said != after {
		t.Error(said)
	}
	// Whoever had it open before does not save over it, and is told how it is.
	w.want(t, put(w.recruiter, stage(0), "advance", `{"version":1,"enabled":false}`), 409, "process_settings_changed", `"current"`, `"version":4`)

	for name, tc := range map[string]struct {
		token, stage, kind, body string
		status                   int
		says                     string
	}{
		"one that is not there":  {w.recruiter, stage(0), "notice", `{"version":4,"enabled":true}`, 404, ""},
		"another column":         {w.recruiter, uuid.NewString(), "advance", `{"version":4,"enabled":true}`, 404, ""},
		"not a column":           {w.recruiter, "x", "advance", `{"version":4,"enabled":true}`, 404, ""},
		"another kind":           {w.recruiter, stage(0), "delete", `{"version":4,"enabled":true}`, 404, ""},
		"nothing said":           {w.recruiter, stage(0), "advance", `{}`, 400, `"enabled"`},
		"a mode that is not":     {w.recruiter, stage(0), "advance", `{"version":4,"enabled":true,"mode":"later"}`, 400, `"mode"`},
		"the mode of a notice":   {w.recruiter, stage(1), "notice", `{"version":4,"enabled":true,"mode":"auto"}`, 400, `"mode"`},
		"something unknown":      {w.recruiter, stage(0), "advance", `{"version":4,"enabled":true,"when":"test_finished"}`, 400, "invalid_request"},
		"somebody of the client": {w.stakeholder, stage(0), "advance", `{"version":4,"enabled":true}`, 403, ""},
	} {
		t.Run(name, func(t *testing.T) { w.want(t, put(tc.token, tc.stage, tc.kind, tc.body), tc.status, tc.says) })
	}
	other := newTemplatesWorld(t)
	other.want(t, other.ask(t, other.owner, "PUT", "job-drafts/"+id+"/automations/"+stage(0)+"/advance", `{"version":4,"enabled":true}`), 404)

	// The template did not change, and another vacancy starts with everything on.
	if _, said = w.automations(t, w.recruiter, w.made(t, w.vacancy(t, w.recruiter, "?process_template="+template, "", ""))); said != "checklist_done:auto notice client_approved:auto" {
		t.Error(said)
	}
	// Saved as a template, what is off is not there.
	r := w.ask(t, w.owner, "GET", "job-drafts/"+id+"/as-template", "")
	w.want(t, r, 200, `"mode":"propose"`)
	if strings.Contains(string(r.body), `"notice"`) {
		t.Errorf("%s", r.body)
	}
	var events int
	if err := w.pool.QueryRow(context.Background(), `SELECT count(*) FROM audit_events WHERE entity_id=$1 AND event_type='VacancyAutomationAdjusted'`, id).Scan(&events); err != nil || events != 3 {
		t.Error(events, err)
	}

	// Published it is still adjusted; finished, not any more.
	if _, err := w.pool.Exec(context.Background(), `INSERT INTO vacancy_processes (id,company_id,status,published_at,published_by) VALUES ($1,$2,'published',now(),$3)`, id, w.company, w.ownerID); err != nil {
		t.Fatal(err)
	}
	w.want(t, put(w.recruiter, stage(1), "notice", `{"version":4,"enabled":true}`), 200, `"version":5`)
	if _, err := w.pool.Exec(context.Background(), `UPDATE vacancy_processes SET status='closed',process_status='finished' WHERE id=$1`, id); err != nil {
		t.Fatal(err)
	}
	if r := put(w.recruiter, stage(1), "notice", `{"version":5,"enabled":false}`); r.status != 409 {
		t.Errorf("finished: %d %s", r.status, r.body)
	}
	if _, said = w.automations(t, w.recruiter, id); said != "checklist_done:propose notice client_approved:propose" {
		t.Error(said)
	}
}

func TestAutomations_ARuleThatWaitsForNothingIsRefused(t *testing.T) {
	w := newTemplatesWorld(t)
	var d map[string]any
	if err := json.Unmarshal([]byte(definition(t, 1)), &d); err != nil {
		t.Fatal(err)
	}
	d["columns"].([]any)[1].(map[string]any)["advance"] = map[string]any{"when": "test_finished", "mode": "auto"}
	raw, err := json.Marshal(d)
	if err != nil {
		t.Fatal(err)
	}
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(uuid.NewString(), "Sin prueba", string(raw))), 400, `"columns[1].advance"`, "not_applicable")
}
