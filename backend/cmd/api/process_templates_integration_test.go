//go:build integration

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"testing"

	"github.com/google/uuid"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
)

// templatesWorld is a company with its people, over the real router.
type templatesWorld struct {
	*draftFlowHarness
	company, owner, recruiter, stakeholder string
	ownerID                                uuid.UUID
}

type templateItem struct {
	ID         string          `json:"id"`
	Name       string          `json:"name"`
	Version    int64           `json:"version"`
	Definition json.RawMessage `json:"definition"`
	Default    bool            `json:"company_default"`
	Clients    []struct{ ID, Name string }
}

type templatePage struct {
	Items       []templateItem `json:"items"`
	Recommended *string        `json:"recommended_id"`
	CanEdit     bool           `json:"can_edit"`
}

func newTemplatesWorld(t *testing.T) *templatesWorld {
	h := newDraftFlowHarness(t)
	company, ownerID, ownerSub := draftFlowNewPrincipal(t, h.pool, "active")
	recruiterID, recruiterSub := company.addUser(t, "recruiter")
	stakeholderID, stakeholderSub := company.addUser(t, "stakeholder")
	w := &templatesWorld{draftFlowHarness: h, ownerID: ownerID, owner: h.actor(t, ownerID, ownerSub).token, recruiter: h.actor(t, recruiterID, recruiterSub).token, stakeholder: h.actor(t, stakeholderID, stakeholderSub).token}
	if err := h.pool.QueryRow(context.Background(), `SELECT company_id::text FROM company_members WHERE user_id=$1`, ownerID).Scan(&w.company); err != nil {
		t.Fatal(err)
	}
	return w
}

func (w *templatesWorld) ask(t *testing.T, token, method, path, body string) draftFlowResponse {
	t.Helper()
	return w.do(t, method, "/v2/me/company/"+path, body, token, map[string]string{"Content-Type": "application/json"})
}

func (w *templatesWorld) want(t *testing.T, r draftFlowResponse, status int, parts ...string) {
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

func (w *templatesWorld) page(t *testing.T, token string) templatePage {
	t.Helper()
	r := w.ask(t, token, "GET", "process-templates", "")
	w.want(t, r, 200)
	var out templatePage
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func (w *templatesWorld) named(t *testing.T, name string) templateItem {
	t.Helper()
	for _, item := range w.page(t, w.owner).Items {
		if item.Name == name {
			return item
		}
	}
	t.Fatalf("no template named %s", name)
	return templateItem{}
}

func (w *templatesWorld) client(t *testing.T, name string) string {
	t.Helper()
	id := uuid.NewString()
	if _, err := w.pool.Exec(context.Background(), `INSERT INTO job_draft_requesters (id,company_id,kind,name,name_key,normalization_version) VALUES ($1,$2,'client',$3,lower($3),1)`, id, w.company, name); err != nil {
		t.Fatal(err)
	}
	return id
}

// left is what a rejected request may not move.
func (w *templatesWorld) left(t *testing.T) string {
	t.Helper()
	var out string
	if err := w.pool.QueryRow(context.Background(), `SELECT concat_ws('|',(SELECT string_agg(id::text||version||name||(archived_at IS NULL)||md5(definition::text),',' ORDER BY id) FROM process_templates WHERE company_id=$1),
 (SELECT string_agg(concat(client_id,template_id),',' ORDER BY client_id,template_id) FROM process_template_uses WHERE company_id=$1),(SELECT count(*) FROM audit_events WHERE company_id=$1))`, w.company).Scan(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

func (w *templatesWorld) events(t *testing.T) string {
	t.Helper()
	var out *string
	if err := w.pool.QueryRow(context.Background(), `SELECT string_agg(event_type,' ' ORDER BY occurred_at,id) FROM audit_events WHERE company_id=$1 AND event_type LIKE 'ProcessTemplate%'`, w.company).Scan(&out); err != nil {
		t.Fatal(err)
	}
	if out == nil {
		return ""
	}
	return *out
}

func definition(t *testing.T, ready int) string {
	t.Helper()
	raw, err := json.Marshal(processtemplate.Ready()[ready].Definition)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func written(id, name, definition string) string {
	return fmt.Sprintf(`{"id":%q,"name":%q,"definition":%s}`, id, name, definition)
}

func changed(version int64, name, definition string) string {
	return fmt.Sprintf(`{"version":%d,"name":%q,"definition":%s}`, version, name, definition)
}

func use(client, template string) string {
	value := func(id string) string {
		if id == "" {
			return "null"
		}
		return `"` + id + `"`
	}
	return fmt.Sprintf(`{"client_id":%s,"template_id":%s}`, value(client), value(template))
}

func TestProcessTemplates_TheReadyOnes(t *testing.T) {
	w := newTemplatesWorld(t)
	// Everybody opens it for the first time at once.
	var wait sync.WaitGroup
	codes := make([]int, 8)
	for i := range codes {
		wait.Go(func() { codes[i] = w.ask(t, w.recruiter, "GET", "process-templates", "").status })
	}
	wait.Wait()
	for _, code := range codes {
		if code != 200 {
			t.Fatal(codes)
		}
	}
	page := w.page(t, w.owner)
	if len(page.Items) != 2 || page.Items[0].Name != "Con visto bueno del cliente" || page.Items[1].Name != "Directo" || page.Recommended == nil || *page.Recommended != page.Items[1].ID || !page.CanEdit {
		t.Fatalf("%+v", page)
	}
	if w.page(t, w.recruiter).CanEdit || w.events(t) != "" {
		t.Error("a recruiter only uses them, and making the ready ones is nobody's act")
	}
	// Archived, they do not come back, and nothing is recommended.
	w.want(t, w.ask(t, w.owner, "POST", "process-templates/"+page.Items[1].ID+"/archive", ""), 204)
	if page = w.page(t, w.owner); len(page.Items) != 1 || page.Recommended != nil {
		t.Errorf("%+v", page)
	}
	w.want(t, w.ask(t, w.owner, "POST", "process-templates/"+uuid.NewString()+"/archive", ""), 404)
}

func TestProcessTemplates_WhoWrites(t *testing.T) {
	w := newTemplatesWorld(t)
	mine := w.named(t, "Directo")
	before := w.left(t)
	for _, token := range []string{w.recruiter, w.stakeholder} {
		w.want(t, w.ask(t, token, "POST", "process-templates", written(uuid.NewString(), "Volumen", definition(t, 0))), 403)
		w.want(t, w.ask(t, token, "PUT", "process-templates/"+mine.ID, changed(1, "Volumen", definition(t, 0))), 403)
		w.want(t, w.ask(t, token, "POST", "process-templates/"+mine.ID+"/archive", ""), 403)
		w.want(t, w.ask(t, token, "PUT", "process-template-uses", use("", mine.ID)), 403)
	}
	w.want(t, w.ask(t, w.stakeholder, "GET", "process-templates", ""), 403)
	w.want(t, w.ask(t, "", "GET", "process-templates", ""), 401)
	// Neither does the owner of another company, who is not told that it exists.
	other := newTemplatesWorld(t)
	other.want(t, other.ask(t, other.owner, "PUT", "process-templates/"+mine.ID, changed(1, "Volumen", definition(t, 0))), 404)
	other.want(t, other.ask(t, other.owner, "POST", "process-templates/"+mine.ID+"/archive", ""), 404)
	other.want(t, other.ask(t, other.owner, "PUT", "process-template-uses", use("", mine.ID)), 404)
	other.want(t, other.ask(t, other.owner, "PUT", "process-template-uses", use(w.client(t, "Norte"), other.named(t, "Directo").ID)), 404)
	other.want(t, other.ask(t, other.owner, "POST", "process-templates", written(mine.ID, "Directo dos", definition(t, 0))), 409, "process_template_exists")
	if after := w.left(t); after != before {
		t.Errorf("a rejected request moved something:\n%s\n%s", before, after)
	}
}

func TestProcessTemplates_CreateAndChange(t *testing.T) {
	w := newTemplatesWorld(t)
	id := uuid.NewString()
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(id, "  Volumen ", definition(t, 1))), 201, `"name":"Volumen"`, `"version":1`, `"clients":[]`)
	// The same request again, after losing the answer.
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(id, "Volumen", definition(t, 1))), 200, `"version":1`)
	before := w.left(t)
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(id, "Volumen", definition(t, 0))), 409, "process_template_exists")
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(uuid.NewString(), "VOLUMEN", definition(t, 0))), 409, "process_template_name_taken")
	w.want(t, w.ask(t, w.owner, "PUT", "process-templates/"+id, changed(1, "directo", definition(t, 1))), 409, "process_template_name_taken")
	w.want(t, w.ask(t, w.owner, "PUT", "process-templates/"+id, changed(7, "Volumen", definition(t, 0))), 409, "process_template_changed", `"current":{"id":"`+id)
	w.want(t, w.ask(t, w.owner, "PUT", "process-templates/"+id, changed(1, "Volumen", strings.Replace(definition(t, 1), `"days":3`, `"days":0`, 1))), 400, "validation_error", `"client.days"`)
	w.want(t, w.ask(t, w.owner, "PUT", "process-templates/"+id, changed(1, " ", definition(t, 1))), 400, `"name"`, `"required"`)
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", `{"id":"`+uuid.NewString()+`","name":"Otra","definition":`+definition(t, 0)+`,"company_id":"x"}`), 400)
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", `{"name":"Otra","definition":`+definition(t, 0)+`}`), 400, `"id"`)
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", `{"id":"`+uuid.NewString()+`","name":"Otra"}`), 400, `"definition"`)
	// Saving the same is not a change.
	w.want(t, w.ask(t, w.owner, "PUT", "process-templates/"+id, changed(1, "Volumen", definition(t, 1))), 200, `"version":1`)
	if after := w.left(t); after != before {
		t.Errorf("a rejected request moved something:\n%s\n%s", before, after)
	}
	w.want(t, w.ask(t, w.owner, "PUT", "process-templates/"+id, changed(1, "Volumen", definition(t, 0))), 200, `"version":2`)
	// Two people save over the same version: one of them is told.
	var wait sync.WaitGroup
	codes := make([]int, 6)
	for i := range codes {
		wait.Go(func() {
			codes[i] = w.ask(t, w.owner, "PUT", "process-templates/"+id, changed(2, fmt.Sprintf("Volumen %d", i), definition(t, 0))).status
		})
	}
	wait.Wait()
	won := 0
	for _, code := range codes {
		if code == 200 {
			won++
		} else if code != 409 {
			t.Fatal(codes)
		}
	}
	if won != 1 || w.events(t) != "ProcessTemplateCreated ProcessTemplateChanged ProcessTemplateChanged" {
		t.Error(codes, w.events(t))
	}
}

func TestProcessTemplates_WhoUsesThem(t *testing.T) {
	w := newTemplatesWorld(t)
	direct, approval := w.named(t, "Directo"), w.named(t, "Con visto bueno del cliente")
	norte, acme := w.client(t, "Norte"), w.client(t, "Acme")
	for _, body := range []string{use("", approval.ID), use(norte, approval.ID), use(acme, approval.ID), use(acme, approval.ID)} {
		w.want(t, w.ask(t, w.owner, "PUT", "process-template-uses", body), 204)
	}
	if got := w.named(t, approval.Name); !got.Default || len(got.Clients) != 2 || got.Clients[0].Name != "Acme" || got.Clients[1].Name != "Norte" {
		t.Fatalf("%+v", got)
	}
	// Each one has only one.
	w.want(t, w.ask(t, w.owner, "PUT", "process-template-uses", use("", direct.ID)), 204)
	w.want(t, w.ask(t, w.owner, "PUT", "process-template-uses", use(acme, "")), 204)
	w.want(t, w.ask(t, w.owner, "PUT", "process-template-uses", use(acme, "")), 204)
	if got := w.named(t, approval.Name); got.Default || len(got.Clients) != 1 || !w.named(t, "Directo").Default {
		t.Fatalf("%+v", got)
	}
	before := w.left(t)
	w.want(t, w.ask(t, w.owner, "PUT", "process-template-uses", `{"template_id":"`+direct.ID+`"}`), 400, `"client_id"`, `"required"`)
	w.want(t, w.ask(t, w.owner, "PUT", "process-template-uses", `{"client_id":"x","template_id":null}`), 400, `"client_id"`, `"invalid"`)
	w.want(t, w.ask(t, w.owner, "PUT", "process-template-uses", use(uuid.NewString(), direct.ID)), 404)
	w.want(t, w.ask(t, w.owner, "PUT", "process-template-uses", use(norte, uuid.NewString())), 404)
	if after := w.left(t); after != before {
		t.Errorf("a rejected request moved something:\n%s\n%s", before, after)
	}
	// Archiving takes it away from who used it, frees its name and nobody can use it again.
	w.want(t, w.ask(t, w.owner, "POST", "process-templates/"+approval.ID+"/archive", ""), 204)
	w.want(t, w.ask(t, w.owner, "PUT", "process-template-uses", use(norte, approval.ID)), 404)
	w.want(t, w.ask(t, w.owner, "PUT", "process-templates/"+approval.ID, changed(1, "Otra", definition(t, 0))), 404)
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(uuid.NewString(), approval.Name, definition(t, 1))), 201)
	if got := w.named(t, approval.Name); len(got.Clients) != 0 || got.ID == approval.ID {
		t.Errorf("%+v", got)
	}
	if got := w.events(t); got != "ProcessTemplateAssigned ProcessTemplateAssigned ProcessTemplateAssigned ProcessTemplateAssigned ProcessTemplateAssigned ProcessTemplateArchived ProcessTemplateCreated" {
		t.Error(got)
	}
}

func TestProcessTemplates_TheLimitHoldsForManyAtOnce(t *testing.T) {
	w := newTemplatesWorld(t)
	w.page(t, w.owner)
	if _, err := w.pool.Exec(context.Background(), `INSERT INTO process_templates (id,company_id,name,definition,created_by) SELECT gen_random_uuid(),$1,'Plantilla '||n,$2::jsonb,$3 FROM generate_series(1,$4::int) n`, w.company, definition(t, 0), w.ownerID, processtemplate.MaxTemplates-3); err != nil {
		t.Fatal(err)
	}
	var wait sync.WaitGroup
	codes := make([]int, 5)
	for i := range codes {
		wait.Go(func() {
			codes[i] = w.ask(t, w.owner, "POST", "process-templates", written(uuid.NewString(), fmt.Sprintf("Una más %d", i), definition(t, 0))).status
		})
	}
	wait.Wait()
	made := 0
	for _, code := range codes {
		if code == 201 {
			made++
		} else if code != 409 {
			t.Fatal(codes)
		}
	}
	if made != 1 || len(w.page(t, w.owner).Items) != processtemplate.MaxTemplates {
		t.Error(codes)
	}
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(uuid.NewString(), "La última", definition(t, 0))), 409, "process_template_limit")
}
