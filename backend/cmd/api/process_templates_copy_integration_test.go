//go:build integration

package main

import (
	"context"
	"encoding/json"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/businesscalendar"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
)

const templateQuestion = "0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"

// vacancy creates one through the API, for a client or for nobody.
func (w *templatesWorld) vacancy(t *testing.T, token, query, client, more string) draftFlowResponse {
	t.Helper()
	fields := `"title":"Jefe de Almacén"`
	if client != "" {
		fields += `,"requester":{"kind":"client","id":"` + client + `"}`
	}
	return w.do(t, "POST", draftFlowV2Path+query, `{"fields":{`+fields+more+`}}`, token, map[string]string{"Content-Type": "application/json", "Idempotency-Key": uuid.NewString()})
}

func (w *templatesWorld) made(t *testing.T, r draftFlowResponse) string {
	t.Helper()
	w.want(t, r, 201)
	return draftFlowObject(t, r.body)["id"].(string)
}

type vacancyTemplate struct {
	Template *struct {
		ID      *string
		Version *int64
		Name    string
	} `json:"template"`
	Settings  processtemplate.Settings `json:"settings"`
	CanChange bool                     `json:"can_change"`
}

func (w *templatesWorld) of(t *testing.T, vacancy string) vacancyTemplate {
	t.Helper()
	r := w.ask(t, w.owner, "GET", "job-drafts/"+vacancy+"/process-template", "")
	w.want(t, r, 200)
	var out vacancyTemplate
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

// rows says which configuration a vacancy has written, and its versions.
func (w *templatesWorld) rows(t *testing.T, vacancy string) string {
	t.Helper()
	var out string
	if err := w.pool.QueryRow(context.Background(), `SELECT concat_ws(' ',
 (SELECT 'columns:'||version FROM job_draft_pipeline_configs WHERE draft_id=$1),(SELECT 'steps:'||version FROM job_draft_substate_catalogs WHERE draft_id=$1),
 (SELECT 'checklist:'||version FROM job_draft_checklists WHERE draft_id=$1),(SELECT 'test:'||version FROM job_draft_psychometric_profiles WHERE draft_id=$1),
 (SELECT 'delivery:'||version FROM job_draft_delivery_configs WHERE draft_id=$1),(SELECT 'request:'||version FROM job_draft_management_configs WHERE draft_id=$1),
 (SELECT 'settings:'||version FROM job_draft_process_settings WHERE draft_id=$1))`, vacancy).Scan(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

// full is a template with something in every place.
func (w *templatesWorld) full(t *testing.T, name string) string {
	t.Helper()
	var d map[string]any
	if err := json.Unmarshal([]byte(definition(t, 1)), &d); err != nil {
		t.Fatal(err)
	}
	columns := d["columns"].([]any)
	columns[0].(map[string]any)["psychometric"] = true
	columns[1].(map[string]any)["name"], columns[1].(map[string]any)["checklist"], columns[1].(map[string]any)["max_days"] = "Filtro", true, 2
	d["questions"] = []any{map[string]any{"id": templateQuestion, "type": "open", "prompt": "¿Cuándo puedes empezar?"}, map[string]any{"id": "1b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", "type": "single_choice_informative", "prompt": "¿Rolas turnos?", "options": []any{
		map[string]any{"id": "2b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", "label": "Sí"}, map[string]any{"id": "3b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", "label": "No"}}}}
	d["checklist"] = []any{
		map[string]any{"id": "4b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", "label": "Referencias", "importance": "desirable", "kind": "manual", "params": map[string]any{}},
		map[string]any{"id": "5b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", "label": "Rola turnos", "importance": "required", "kind": "screening_answer", "params": map[string]any{"question_id": "1b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", "accepted_option_ids": []any{"2b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"}}}}
	d["client"].(map[string]any)["message"] = "Te comparto a quienes mejor encajan."
	raw, err := json.Marshal(d)
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.NewString()
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(id, name, string(raw))), 201)
	return id
}

// form is the part of the form that a page writes from the template (T8).
func form(t *testing.T, w *templatesWorld, name string) string {
	t.Helper()
	var d struct{ Questions json.RawMessage }
	if err := json.Unmarshal(w.named(t, name).Definition, &d); err != nil {
		t.Fatal(err)
	}
	return `,"screening_questions":` + string(d.Questions)
}

func TestVacancyTemplate_WhichOne(t *testing.T) {
	w := newTemplatesWorld(t)
	norte, acme := w.client(t, "Norte"), w.client(t, "Acme")
	// Nobody has opened the templates yet: nothing is written but where it comes from.
	first := w.made(t, w.vacancy(t, w.recruiter, "", norte, ""))
	wantSettings := processtemplate.DefaultSettings()
	dp := processtemplate.DefaultPortal()
	wantSettings.Client.Portal = &dp
	if got := w.of(t, first); w.rows(t, first) != "settings:1" || got.Template == nil || got.Template.ID != nil || got.Template.Name != "Directo" || !got.CanChange || !reflect.DeepEqual(got.Settings, wantSettings) {
		t.Fatalf("%s %+v", w.rows(t, first), got)
	}
	direct, approval, own := w.named(t, "Directo"), w.named(t, "Con visto bueno del cliente"), w.full(t, "Volumen")
	starts := func(want, query, client string) {
		t.Helper()
		if got := w.of(t, w.made(t, w.vacancy(t, w.recruiter, query, client, ""))); got.Template == nil || got.Template.Name != want {
			t.Errorf("want %s, got %+v", want, got.Template)
		}
	}
	starts("Directo", "", norte)
	w.want(t, w.ask(t, w.owner, "PUT", "process-template-uses", use("", approval.ID)), 204)
	w.want(t, w.ask(t, w.owner, "PUT", "process-template-uses", use(norte, own)), 204)
	starts("Volumen", "", norte)
	starts("Con visto bueno del cliente", "", acme)
	starts("Con visto bueno del cliente", "", "")
	starts("Directo", "?process_template="+direct.ID, norte)
	// Archived, its client goes back to the one of the company.
	w.want(t, w.ask(t, w.owner, "POST", "process-templates/"+own+"/archive", ""), 204)
	starts("Con visto bueno del cliente", "", norte)
	var before, after int
	count := func(into *int) {
		if err := w.pool.QueryRow(context.Background(), `SELECT count(*) FROM job_drafts WHERE company_id=$1`, w.company).Scan(into); err != nil {
			t.Fatal(err)
		}
	}
	count(&before)
	for _, id := range []string{own, uuid.NewString(), "x", newTemplatesWorld(t).named(t, "Directo").ID} {
		w.want(t, w.vacancy(t, w.recruiter, "?process_template="+id, norte, ""), 409, "process_template_not_available")
	}
	if count(&after); before != after {
		t.Error("a vacancy was left without its template")
	}
}

func TestVacancyTemplate_TheCopy(t *testing.T) {
	w := newTemplatesWorld(t)
	template := w.full(t, "Volumen")
	id := w.made(t, w.vacancy(t, w.recruiter, "?process_template="+template, "", form(t, w, "Volumen")))
	if got := w.rows(t, id); got != "columns:1 steps:1 checklist:1 test:1 delivery:1 settings:1" {
		t.Fatal(got)
	}
	// What each page of the vacancy reads.
	w.want(t, w.ask(t, w.recruiter, "GET", "job-drafts/"+id+"/pipeline", ""), 200, `"Filtro"`, `"Visto bueno del cliente"`)
	w.want(t, w.ask(t, w.recruiter, "GET", "job-drafts/"+id+"/pipeline/substates", ""), 200, `"Fecha de ingreso"`)
	w.want(t, w.ask(t, w.recruiter, "GET", "job-drafts/"+id+"/checklist", ""), 200, `"Referencias"`, `"Rola turnos"`)
	w.want(t, w.ask(t, w.recruiter, "GET", "job-drafts/"+id+"/psychometric-profile", ""), 200, `"confirmed":false`)
	day, zone := time.Now(), time.FixedZone("CST", -6*3600)
	day = day.In(zone)
	for left := 5; left > 0; {
		if day = day.AddDate(0, 0, 1); businesscalendar.IsBusinessDay(day) {
			left--
		}
	}
	w.want(t, w.ask(t, w.recruiter, "GET", "job-drafts/"+id+"/pipeline/delivery", ""), 200, `"targetQuantity":3`, `"commitmentDate":"`+day.Format(time.DateOnly)+`"`)
	got := w.of(t, id)
	limits, purposes := 0, 0
	for _, column := range got.Settings.Columns {
		if column.MaxDays != nil && *column.MaxDays == 2 {
			limits++
		}
		if column.Purpose != nil {
			purposes++
		}
	}
	if limits != 1 || purposes != 3 || got.Settings.Client.Days != 3 || *got.Settings.Client.Message != "Te comparto a quienes mejor encajan." || *got.Template.Version != 1 {
		t.Errorf("%+v", got)
	}
	// Changing or archiving the template changes nothing here (T2).
	copied := w.ask(t, w.recruiter, "GET", "job-drafts/"+id+"/pipeline", "").body
	w.want(t, w.ask(t, w.owner, "PUT", "process-templates/"+template, changed(1, "Otro nombre", definition(t, 0))), 200)
	w.want(t, w.ask(t, w.owner, "POST", "process-templates/"+template+"/archive", ""), 204)
	if again := w.of(t, id); !reflect.DeepEqual(again, got) || string(w.ask(t, w.recruiter, "GET", "job-drafts/"+id+"/pipeline", "").body) != string(copied) {
		t.Error("the vacancy changed with its template")
	}
	// Without the question in the form, nothing asks for its answer.
	template = w.full(t, "Volumen dos")
	id = w.made(t, w.vacancy(t, w.recruiter, "?process_template="+template, "", ""))
	if r := w.ask(t, w.recruiter, "GET", "job-drafts/"+id+"/checklist", ""); !strings.Contains(string(r.body), "Referencias") || strings.Contains(string(r.body), "Rola turnos") {
		t.Errorf("%s", r.body)
	}
}

func TestVacancyTemplate_ChangingIt(t *testing.T) {
	w := newTemplatesWorld(t)
	template, direct := w.full(t, "Volumen"), w.named(t, "Directo")
	id := w.made(t, w.vacancy(t, w.recruiter, "?process_template="+template, "", ""))
	path := "job-drafts/" + id + "/process-template"
	open := w.ask(t, w.recruiter, "GET", "job-drafts/"+id+"/pipeline", "")
	w.want(t, w.ask(t, w.recruiter, "PUT", path, `{"template_id":"`+direct.ID+`"}`), 200, `"name":"Directo"`, `"can_change":true`)
	if got := w.rows(t, id); got != "columns:2 steps:2 checklist:2 test:2 delivery:2 settings:2" {
		t.Error(got)
	}
	w.want(t, w.ask(t, w.recruiter, "GET", "job-drafts/"+id+"/pipeline/delivery", ""), 200, `"targetQuantity":null`, `"commitmentDate":null`)
	if r := w.ask(t, w.recruiter, "GET", "job-drafts/"+id+"/pipeline", ""); strings.Contains(string(r.body), "Filtro") {
		t.Errorf("%s", r.body)
	}
	// Whoever had the columns open before does not save over it.
	r := w.do(t, "PUT", "/v2/me/company/job-drafts/"+id+"/pipeline", `{"stages":[],"exit":{}}`, w.recruiter, map[string]string{"Content-Type": "application/json", "If-Match": open.header.Get("ETag")})
	w.want(t, r, 412)
	before := w.rows(t, id)
	w.want(t, w.ask(t, w.recruiter, "PUT", path, `{"template_id":"`+uuid.NewString()+`"}`), 409, "process_template_not_available")
	w.want(t, w.ask(t, w.recruiter, "PUT", path, `{}`), 400, `"template_id"`)
	w.want(t, w.ask(t, w.stakeholder, "PUT", path, `{"template_id":"`+template+`"}`), 403)
	other := newTemplatesWorld(t)
	other.want(t, other.ask(t, other.owner, "GET", path, ""), 404)
	other.want(t, other.ask(t, other.owner, "PUT", path, `{"template_id":"`+other.named(t, "Directo").ID+`"}`), 404)
	other.want(t, other.ask(t, other.owner, "GET", "job-drafts/"+id+"/as-template", ""), 404)
	// Published, it is how it is.
	if _, err := w.pool.Exec(context.Background(), `INSERT INTO vacancy_processes (id,company_id,status,published_at,published_by) VALUES ($1,$2,'published',now(),$3)`, id, w.company, w.ownerID); err != nil {
		t.Fatal(err)
	}
	w.want(t, w.ask(t, w.recruiter, "PUT", path, `{"template_id":"`+template+`"}`), 409, "vacancy_already_published")
	if w.rows(t, id) != before || w.of(t, id).CanChange {
		t.Error("a rejected change moved something")
	}
}

func TestVacancyTemplate_AVacancyAsATemplate(t *testing.T) {
	w := newTemplatesWorld(t)
	template := w.full(t, "Volumen")
	id := w.made(t, w.vacancy(t, w.recruiter, "?process_template="+template, "", form(t, w, "Volumen")))
	r := w.ask(t, w.owner, "GET", "job-drafts/"+id+"/as-template", "")
	w.want(t, r, 200)
	var out struct{ Definition json.RawMessage }
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	if !processtemplate.Same(out.Definition, w.named(t, "Volumen").Definition) {
		t.Errorf("\n%s\n%s", out.Definition, w.named(t, "Volumen").Definition)
	}
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(uuid.NewString(), "De una vacante", string(out.Definition))), 201)
	// Whoever works it reads the same, for its map; nobody else of the company, and making a template is still of the owner.
	mine := w.ask(t, w.recruiter, "GET", "job-drafts/"+id+"/as-template", "")
	w.want(t, mine, 200)
	if string(mine.body) != string(r.body) {
		t.Errorf("the recruiter reads something else: %s", mine.body)
	}
	w.want(t, w.ask(t, w.recruiter, "POST", "process-templates", written(uuid.NewString(), "Del reclutador", string(out.Definition))), 403)
	w.want(t, w.ask(t, w.stakeholder, "GET", "job-drafts/"+id+"/as-template", ""), 403)
	theirs := w.made(t, w.vacancy(t, w.owner, "?process_template="+template, "", form(t, w, "Volumen")))
	w.want(t, w.ask(t, w.recruiter, "GET", "job-drafts/"+theirs+"/as-template", ""), 404)
	// One from before templates, which nobody configured, is «Directo».
	if _, err := w.pool.Exec(context.Background(), `DELETE FROM job_draft_process_settings WHERE draft_id=$1`, id); err != nil {
		t.Fatal(err)
	}
	if got := w.of(t, id); got.Template != nil || !reflect.DeepEqual(got.Settings, processtemplate.DefaultSettings()) {
		t.Errorf("%+v", got)
	}
	w.want(t, w.ask(t, w.owner, "GET", "job-drafts/"+id+"/as-template", ""), 200, `"purpose":"other"`)
}

func TestReplacement_KeepsHowTheVacancyWasWorked(t *testing.T) {
	f := newReplFlow(t)
	src, _ := f.draftWithConfiguration()
	var pipeline struct{ Stages []struct{ ID string } }
	if err := json.Unmarshal(f.h.do(t, "GET", draftFlowV2Path+"/"+src+"/pipeline", "", f.owner.token, nil).body, &pipeline); err != nil {
		t.Fatal(err)
	}
	f.exec(`UPDATE job_draft_process_settings SET settings=jsonb_set(settings,'{columns}',jsonb_build_object($2::text,'{"purpose":null,"max_days":4}'::jsonb)),template_name='Volumen' WHERE draft_id=$1`, src, pipeline.Stages[1].ID)
	f.closeIt(src, "finish")
	f.cover(src)
	id := f.startOK(src, replBody(t, "", f.credit(src, "did_not_hold")))["id"].(string)
	var out vacancyTemplate
	if err := json.Unmarshal(f.h.do(t, "GET", draftFlowV2Path+"/"+id+"/process-template", "", f.owner.token, nil).body, &out); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(f.h.do(t, "GET", draftFlowV2Path+"/"+id+"/pipeline", "", f.owner.token, nil).body, &pipeline); err != nil {
		t.Fatal(err)
	}
	if column := out.Settings.Columns[pipeline.Stages[1].ID]; out.Template == nil || out.Template.Name != "Volumen" || len(out.Settings.Columns) != 1 || column.MaxDays == nil || *column.MaxDays != 4 {
		t.Errorf("%+v", out)
	}
}

// Pressing twice makes one vacancy; the same key asking for another template is another request, and it is said.
func TestVacancyTemplate_TheSameKey(t *testing.T) {
	w := newTemplatesWorld(t)
	direct, approval, key := w.named(t, "Directo").ID, w.named(t, "Con visto bueno del cliente").ID, uuid.NewString()
	send := func(query string) draftFlowResponse {
		return w.do(t, "POST", draftFlowV2Path+query, `{"fields":{"title":"Jefe de Almacén"}}`, w.recruiter, map[string]string{"Content-Type": "application/json", "Idempotency-Key": key})
	}
	first := send("?process_template=" + approval)
	id := w.made(t, first)
	again := send("?process_template=" + approval)
	if w.made(t, again) != id || again.header.Get("Idempotency-Replayed") != "true" || w.rows(t, id) != "columns:1 steps:1 delivery:1 settings:1" {
		t.Errorf("%v %s", again.header, w.rows(t, id))
	}
	for _, query := range []string{"?process_template=" + direct, ""} {
		w.want(t, send(query), 409, "idempotency_conflict")
	}
	if got := w.of(t, id); got.Template.Name != "Con visto bueno del cliente" {
		t.Errorf("%+v", got.Template)
	}
}
