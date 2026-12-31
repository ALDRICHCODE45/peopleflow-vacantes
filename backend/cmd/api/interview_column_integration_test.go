//go:build integration

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/google/uuid"
)

// An interview in any column (column-questions-v1 §3, I1-I11).

// interviewWorld is a company with templates and vacancies that have column-level interviews.
type interviewWorld struct {
	*templatesWorld
}

func newInterviewWorld(t *testing.T) *interviewWorld {
	return &interviewWorld{newTemplatesWorld(t)}
}

// templateWith is a template whose definition has the given column-level interviews.
func (w *interviewWorld) templateWith(t *testing.T, name string, changes func(map[string]any)) string {
	t.Helper()
	var d map[string]any
	if err := json.Unmarshal([]byte(definition(t, 1)), &d); err != nil {
		t.Fatal(err)
	}
	if changes != nil {
		changes(d)
	}
	raw, err := json.Marshal(d)
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.NewString()
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(id, name, string(raw))), 201)
	return id
}

func (w *interviewWorld) vacancyFrom(t *testing.T, template string) string {
	t.Helper()
	return w.made(t, w.vacancy(t, w.recruiter, "?process_template="+template, "", ""))
}

func (w *interviewWorld) settings(t *testing.T, vacancy string) processtemplate.Settings {
	t.Helper()
	return w.of(t, vacancy).Settings
}

func (w *interviewWorld) boardJSON(t *testing.T, vacancy string) string {
	t.Helper()
	r := w.ask(t, w.recruiter, "GET", "job-drafts/"+vacancy+"/board", "")
	w.want(t, r, 200)
	return string(r.body)
}

func (w *interviewWorld) stageIDs(t *testing.T, vacancy string) []pipelineconfig.Stage {
	t.Helper()
	var pipeline struct{ Stages []pipelineconfig.Stage }
	if err := json.Unmarshal(w.ask(t, w.recruiter, "GET", "job-drafts/"+vacancy+"/pipeline", "").body, &pipeline); err != nil {
		t.Fatal(err)
	}
	return pipeline.Stages
}

// publishedVacancy creates a properly published vacancy and returns its stages.
func (w *interviewWorld) publishedVacancy(t *testing.T) (vacancy string, stages []pipelineconfig.Stage, token string) {
	t.Helper()
	h := w.draftFlowHarness
	_, ownerID, ownerSub := draftFlowNewPrincipal(t, h.pool, "active")
	actor := h.actor(t, ownerID, ownerSub)
	vacancy = publicationFlowReady(t, h, actor)
	publicFlowPublish(t, h, vacancy, actor)
	stages = pipelineconfig.Defaults(uuid.MustParse(vacancy)).Stages
	return vacancy, stages, actor.token
}

// setSettings writes the column settings for a published vacancy.
func (w *interviewWorld) setSettings(t *testing.T, vacancy, settings string) {
	t.Helper()
	if _, err := w.pool.Exec(context.Background(), `INSERT INTO job_draft_process_settings (draft_id,version,settings,template_name) VALUES ($1,1,$2,'Prueba') ON CONFLICT (draft_id) DO UPDATE SET version=job_draft_process_settings.version+1,settings=EXCLUDED.settings`, vacancy, settings); err != nil {
		t.Fatal(err)
	}
}

// I1-I4: interview in a template definition and its copy to a vacancy.
func TestInterviewColumn_InATemplateAndVacancy(t *testing.T) {
	w := newInterviewWorld(t)
	template := w.templateWith(t, "Con entrevista", func(d map[string]any) {
		columns := d["columns"].([]any)
		// Screening: recruiter interview
		columns[1].(map[string]any)["interview"] = map[string]any{"with": "recruiter", "minutes": 20, "mode": "phone", "message": nil}
		// client_interview column: client interview with message
		columns[5].(map[string]any)["interview"] = map[string]any{"with": "client", "minutes": 45, "mode": "video", "message": "Gracias por tu tiempo."}
	})

	id := w.vacancyFrom(t, template)
	stages := w.stageIDs(t, id)
	got := w.settings(t, id)

	// Two columns should have interviews
	withInterview := 0
	for _, col := range got.Columns {
		if col.Interview != nil {
			withInterview++
		}
	}
	if withInterview != 2 {
		t.Fatalf("want 2 columns with interview, got %d", withInterview)
	}

	// Check screening column interview
	screening := got.Columns[stages[1].ID]
	if screening.Interview == nil || screening.Interview.With != "recruiter" || screening.Interview.Minutes != 20 || screening.Interview.Mode != "phone" {
		t.Errorf("screening interview: %+v", screening.Interview)
	}

	// Check client_interview column
	interview := got.Columns[stages[5].ID]
	if interview.Interview == nil || interview.Interview.With != "client" || *interview.Interview.Message != "Gracias por tu tiempo." {
		t.Errorf("interview column: %+v", interview.Interview)
	}
}

// I1: refused in placement.
func TestInterviewColumn_RefusedInPlacement(t *testing.T) {
	w := newInterviewWorld(t)
	var d map[string]any
	if err := json.Unmarshal([]byte(definition(t, 1)), &d); err != nil {
		t.Fatal(err)
	}
	columns := d["columns"].([]any)
	columns[7].(map[string]any)["interview"] = map[string]any{"with": "client", "minutes": 45, "mode": "video", "message": nil}
	raw, _ := json.Marshal(d)
	r := w.ask(t, w.owner, "POST", "process-templates", written(uuid.NewString(), "Mala", string(raw)))
	w.want(t, r, 400, "not_applicable")
}

// I1: every odd with value is refused.
func TestInterviewColumn_OddValues(t *testing.T) {
	w := newInterviewWorld(t)
	for name, interview := range map[string]map[string]any{
		"bad with":     {"with": "nobody", "minutes": 20, "mode": "phone", "message": nil},
		"bad mode":     {"with": "recruiter", "minutes": 20, "mode": "telegram", "message": nil},
		"too short":    {"with": "recruiter", "minutes": 4, "mode": "phone", "message": nil},
		"msg too long": {"with": "recruiter", "minutes": 20, "mode": "phone", "message": strings.Repeat("x", 1001)},
	} {
		t.Run(name, func(t *testing.T) {
			var d map[string]any
			if err := json.Unmarshal([]byte(definition(t, 1)), &d); err != nil {
				t.Fatal(err)
			}
			d["columns"].([]any)[1].(map[string]any)["interview"] = interview
			raw, _ := json.Marshal(d)
			r := w.ask(t, w.owner, "POST", "process-templates", written(uuid.NewString(), "Mala "+name, string(raw)))
			if r.status != 400 {
				t.Errorf("want 400, got %d %s", r.status, r.body)
			}
		})
	}
}

// I3: a column with purpose client_interview and no interview key still works.
func TestInterviewColumn_OldClientInterviewPurposeKeptAsIs(t *testing.T) {
	w := newInterviewWorld(t)
	// The ready template has client_interview purpose without an explicit interview key
	id := w.vacancyFrom(t, w.named(t, "Con visto bueno del cliente").ID)
	stages := w.stageIDs(t, id)
	got := w.settings(t, id)

	// client_interview column should NOT have an interview key
	for _, stage := range stages {
		col := got.Columns[stage.ID]
		if col.Purpose != nil && *col.Purpose == "client_interview" && col.Interview != nil {
			t.Errorf("client_interview column should not have interview key: %+v", col.Interview)
		}
	}
}

// I1: two columns with different interviews.
func TestInterviewColumn_TwoColumnsWithDifferentInterviews(t *testing.T) {
	w := newInterviewWorld(t)
	template := w.templateWith(t, "Dos entrevistas", func(d map[string]any) {
		columns := d["columns"].([]any)
		columns[1].(map[string]any)["interview"] = map[string]any{"with": "recruiter", "minutes": 20, "mode": "phone", "message": nil}
		columns[2].(map[string]any)["interview"] = map[string]any{"with": "both", "minutes": 60, "mode": "in_person", "message": "Trae tu portafolio."}
	})

	id := w.vacancyFrom(t, template)
	stages := w.stageIDs(t, id)
	got := w.settings(t, id)

	col1 := got.Columns[stages[1].ID]
	col2 := got.Columns[stages[2].ID]
	if col1.Interview == nil || col1.Interview.With != "recruiter" || col1.Interview.Minutes != 20 {
		t.Errorf("first: %+v", col1.Interview)
	}
	if col2.Interview == nil || col2.Interview.With != "both" || col2.Interview.Minutes != 60 || *col2.Interview.Message != "Trae tu portafolio." {
		t.Errorf("second: %+v", col2.Interview)
	}
}

// I3: as-template round-trip preserves the interview.
func TestInterviewColumn_AsTemplateRoundTrip(t *testing.T) {
	w := newInterviewWorld(t)
	template := w.templateWith(t, "Con entrevista RT", func(d map[string]any) {
		columns := d["columns"].([]any)
		columns[1].(map[string]any)["interview"] = map[string]any{"with": "recruiter", "minutes": 20, "mode": "phone", "message": nil}
		columns[1].(map[string]any)["advance"] = map[string]any{"when": "interview_done", "mode": "auto"}
	})
	id := w.vacancyFrom(t, template)

	r := w.ask(t, w.owner, "GET", "job-drafts/"+id+"/as-template", "")
	w.want(t, r, 200)
	var out struct{ Definition json.RawMessage }
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(out.Definition), `"recruiter"`) || !strings.Contains(string(out.Definition), `"interview"`) || !strings.Contains(string(out.Definition), `"interview_done"`) {
		t.Errorf("as-template lost interview: %s", out.Definition)
	}
	// Save it again as a new template
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(uuid.NewString(), "De vacante", string(out.Definition))), 201)
}

// I3: a template saved before (only the purpose) keeps working.
func TestInterviewColumn_TemplateSavedBefore(t *testing.T) {
	w := newInterviewWorld(t)
	// Use the ready template (has client_interview purpose, no interview key)
	ready := w.named(t, "Con visto bueno del cliente")
	id := w.vacancyFrom(t, ready.ID)

	// as-template should produce a valid definition without the interview key on client_interview
	r := w.ask(t, w.owner, "GET", "job-drafts/"+id+"/as-template", "")
	w.want(t, r, 200)
	var out struct{ Definition json.RawMessage }
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	// The client_interview column should have purpose but no interview key
	if strings.Contains(string(out.Definition), `"interview":{"with"`) {
		t.Errorf("old template gained an interview key: %s", out.Definition)
	}
}

// I5: interview_done in automations applies to any column with an interview.
func TestInterviewColumn_InterviewDoneApplies(t *testing.T) {
	w := newInterviewWorld(t)
	template := w.templateWith(t, "Con regla", func(d map[string]any) {
		columns := d["columns"].([]any)
		columns[1].(map[string]any)["interview"] = map[string]any{"with": "recruiter", "minutes": 20, "mode": "phone", "message": nil}
		columns[1].(map[string]any)["advance"] = map[string]any{"when": "interview_done", "mode": "auto"}
	})

	id := w.vacancyFrom(t, template)
	_, said := w.automations(t, w.recruiter, id)
	if !strings.Contains(said, "interview_done:auto") || strings.Contains(said, ":no") {
		t.Errorf("interview_done should be listed and apply: %s", said)
	}
}

// I5: interview_done also applies to the old client_interview purpose.
func TestInterviewColumn_InterviewDoneOldPurpose(t *testing.T) {
	w := newInterviewWorld(t)
	template := w.templateWith(t, "Vieja entrevista", func(d map[string]any) {
		columns := d["columns"].([]any)
		// Column 5 is client_interview purpose
		columns[5].(map[string]any)["advance"] = map[string]any{"when": "interview_done", "mode": "auto"}
	})
	id := w.vacancyFrom(t, template)
	_, said := w.automations(t, w.recruiter, id)
	if !strings.Contains(said, "interview_done:auto") || strings.Contains(said, ":no") {
		t.Errorf("interview_done should apply to old client_interview: %s", said)
	}
}

// I10: old client_interview purpose shows interview_due with with=client.
func TestInterviewColumn_BoardInterviewDueOldPurpose(t *testing.T) {
	w := newInterviewWorld(t)
	vacancy, stages, token := w.publishedVacancy(t)
	w.setSettings(t, vacancy, fmt.Sprintf(
		`{"schema_version":1,"columns":{%q:{"purpose":"client_interview","max_days":null}},"client":{"cv":true,"requirements":false,"days":7,"auto_advance":true,"message":null},"interview":{"minutes":45,"mode":"video","message":null}}`,
		stages[1].ID))

	pid := draftListCandidateSeed(t, w.draftFlowHarness, vacancy, stages[1].ID)
	_ = pid

	r := w.do(t, "GET", "/v2/me/company/job-drafts/"+vacancy+"/board", "", token, nil)
	w.want(t, r, 200)
	board := string(r.body)
	if !strings.Contains(board, `"interview_due":{"with":"client"}`) {
		t.Errorf("board should show interview_due for old purpose: %s", board)
	}
}

// I10: board without interviews does not show interview_due.
func TestInterviewColumn_BoardNoInterviewDue(t *testing.T) {
	w := newInterviewWorld(t)
	vacancy, stages, token := w.publishedVacancy(t)

	draftListCandidateSeed(t, w.draftFlowHarness, vacancy, stages[1].ID)

	r := w.do(t, "GET", "/v2/me/company/job-drafts/"+vacancy+"/board", "", token, nil)
	w.want(t, r, 200)
	board := string(r.body)
	if strings.Contains(board, `"interview_due"`) {
		t.Errorf("board should NOT show interview_due without settings: %s", board)
	}
}

// I5: interview_done in vacancy settings for column with interview.
func TestInterviewColumn_AutomationSettingsApply(t *testing.T) {
	w := newInterviewWorld(t)
	template := w.templateWith(t, "Con regla settings", func(d map[string]any) {
		columns := d["columns"].([]any)
		columns[1].(map[string]any)["interview"] = map[string]any{"with": "recruiter", "minutes": 20, "mode": "phone", "message": nil}
		columns[1].(map[string]any)["advance"] = map[string]any{"when": "interview_done", "mode": "auto"}
	})
	id := w.vacancyFrom(t, template)
	out, said := w.automations(t, w.recruiter, id)
	if !strings.Contains(said, "interview_done:auto") {
		t.Fatal(said)
	}
	// Turn it off
	stage := out.Automations[0].StageID
	r := w.ask(t, w.recruiter, "PUT", "job-drafts/"+id+"/automations/"+stage+"/advance", fmt.Sprintf(`{"version":%d,"enabled":false}`, out.Version))
	w.want(t, r, 200)
	_, said = w.automations(t, w.recruiter, id)
	if !strings.Contains(said, "interview_done:auto:off") {
		t.Error(said)
	}
}

// I1: each with value works in new, screening, in_process and an own column.
func TestInterviewColumn_EachWithInDifferentColumns(t *testing.T) {
	w := newInterviewWorld(t)
	for _, tc := range []struct {
		name   string
		column int
		with   string
	}{
		{"recruiter in new", 0, "recruiter"},
		{"client in screening", 1, "client"},
		{"both in screening_ok", 2, "both"},
		{"recruiter in own", 3, "recruiter"},
		{"client in in_process", 6, "client"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			template := w.templateWith(t, "With "+tc.name, func(d map[string]any) {
				d["columns"].([]any)[tc.column].(map[string]any)["interview"] = map[string]any{
					"with": tc.with, "minutes": 30, "mode": "video", "message": nil,
				}
			})
			id := w.vacancyFrom(t, template)
			stages := w.stageIDs(t, id)
			got := w.settings(t, id)
			col := got.Columns[stages[tc.column].ID]
			if col.Interview == nil || col.Interview.With != tc.with {
				t.Errorf("want with=%s, got %+v", tc.with, col.Interview)
			}
		})
	}
}
