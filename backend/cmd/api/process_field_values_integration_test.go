//go:build integration

package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/processfield"
	"github.com/google/uuid"
)

// What is written of each person in the fields of the company (process-fields-v1 §3 to §5).

const (
	fSalary, fStart, fNotes  = "0a000000-0000-4000-8000-000000000001", "0a000000-0000-4000-8000-000000000002", "0a000000-0000-4000-8000-000000000003"
	fTravels, fWhen, fIDCard = "0a000000-0000-4000-8000-000000000004", "0a000000-0000-4000-8000-000000000005", "0a000000-0000-4000-8000-000000000006"
	fYears, fProfile         = "0a000000-0000-4000-8000-000000000007", "0a000000-0000-4000-8000-000000000008"
	optNow, optLater         = "0b000000-0000-4000-8000-000000000001", "0b000000-0000-4000-8000-000000000002"
)

var everyField = []processfield.Field{
	{ID: fSalary, Name: "Sueldo final", Type: "money", Currency: "MXN"}, {ID: fStart, Name: "Ingreso", Type: "date"}, {ID: fNotes, Name: "Notas", Type: "text"}, {ID: fTravels, Name: "Viaja", Type: "yes_no"},
	{ID: fWhen, Name: "Cuándo", Type: "choice", Options: []processfield.Option{{ID: optNow, Label: "Ya"}, {ID: optLater, Label: "Después"}}},
	{ID: fIDCard, Name: "INE", Type: "file", Formats: []string{"pdf"}}, {ID: fYears, Name: "Años", Type: "number"}, {ID: fProfile, Name: "Perfil", Type: "link"},
}

// asks leaves the fields in the vacancy, and what each column asks for, by its place.
func (w *lockWorld) asks(t *testing.T, columns map[int]string) {
	t.Helper()
	w.locks(t, columns)
	fields, err := json.Marshal(everyField)
	if err != nil {
		t.Fatal(err)
	}
	w.exec(t, `UPDATE job_draft_process_settings SET settings=jsonb_set(settings,'{fields}',$2::jsonb) WHERE draft_id=$1`, w.vacancy, string(fields))
}

func toEnter(ids ...string) string {
	return `"asks":{"enter":["` + strings.Join(ids, `","`) + `"],"leave":[]}`
}
func toLeave(ids ...string) string {
	return `"asks":{"enter":[],"leave":["` + strings.Join(ids, `","`) + `"]}`
}

func (w *lockWorld) fills(t *testing.T, pid, values string) draftFlowResponse {
	t.Helper()
	return w.recruiter(t, "PUT", "/participations/"+pid+"/fields", `{"values":`+values+`}`, nil)
}

func (w *lockWorld) filled(t *testing.T, pid, values string) {
	t.Helper()
	if r := w.fills(t, pid, values); r.status != 200 {
		t.Fatalf("%s: %d %s", values, r.status, r.body)
	}
}

// value is what the sheet says of one of them.
func (w *lockWorld) value(t *testing.T, pid, id string) string {
	t.Helper()
	var sheet struct {
		Fields []struct {
			ID    string
			Value json.RawMessage
		}
	}
	if err := json.Unmarshal(w.recruiter(t, "GET", "/participations/"+pid, "", nil).body, &sheet); err != nil {
		t.Fatal(err)
	}
	for _, field := range sheet.Fields {
		if field.ID == id {
			return string(field.Value)
		}
	}
	return ""
}

func (w *lockWorld) document(t *testing.T, pid, content string) string {
	t.Helper()
	id := uuid.NewString()
	w.exec(t, `INSERT INTO placement_documents (id,company_id,draft_id,participation_id,name,created_at,created_by) SELECT $1,company_id,id,$3,'ine.pdf',now(),$4 FROM job_drafts WHERE id=$2`, id, w.vacancy, pid, w.actor.userID)
	w.exec(t, `INSERT INTO placement_document_versions (id,document_id,version,storage_key,content_type,size,uploaded_at,uploaded_by) VALUES ($1,$2,1,$3,$4,2048,now(),$5)`, uuid.New(), id, strings.ReplaceAll(uuid.NewString()+uuid.NewString(), "-", ""), content, w.actor.userID)
	t.Cleanup(func() { w.f.exec(t, `DELETE FROM placement_documents WHERE id=$1`, id) })
	return id
}

func need(id, stage, when string, met bool) string {
	return fmt.Sprintf(`{"kind":"field","met":%t,"field_id":%q,"stage_id":%q,"when":%q}`, met, id, stage, when)
}

func TestFields_EveryTypeIsKeptAsItIsRead(t *testing.T) {
	w := newLockWorld(t)
	w.asks(t, map[int]string{1: toEnter(fSalary)})
	pid := w.person(t, 0)
	file := w.document(t, pid, "application/pdf")
	values := map[string]string{fSalary: `"28000.50"`, fStart: `"2027-02-28"`, fNotes: `"Muy buena"`, fTravels: `false`, fWhen: `"` + optLater + `"`, fYears: `"-1.5"`, fProfile: `"https://a.mx/x?y=1"`, fIDCard: `{"document_id":"` + file + `"}`}
	parts := []string{}
	for id, value := range values {
		parts = append(parts, `"`+id+`":`+value)
	}
	w.filled(t, pid, "{"+strings.Join(parts, ",")+"}")
	values[fIDCard] = `{"document_id":"` + file + `","name":"ine.pdf","size":2048,"content_type":"application/pdf"}`
	for id, want := range values {
		var got, expected any
		if json.Unmarshal([]byte(w.value(t, pid, id)), &got) != nil || json.Unmarshal([]byte(want), &expected) != nil {
			t.Fatal(id, w.value(t, pid, id))
		}
		editJSONEqual(t, got, expected)
	}
	// Who wrote it, and the columns that ask for it.
	r := w.recruiter(t, "GET", "/participations/"+pid, "", nil)
	first := draftFlowObject(t, r.body)["fields"].([]any)[0].(map[string]any)
	if first["written_by"].(map[string]any)["id"] != w.actor.userID.String() || first["written_at"] == nil || first["currency"] != "MXN" {
		t.Error(first)
	}
	editJSONEqual(t, first["asked"], []any{map[string]any{"stage_id": w.stages[1].ID, "when": "enter"}})
	// The board says what they are, and never what they say.
	board := w.recruiter(t, "GET", "/board", "", nil)
	if !strings.Contains(string(board.body), `"Sueldo final"`) || strings.Contains(string(board.body), "28000") || strings.Contains(string(board.body), "Muy buena") {
		t.Error(string(board.body))
	}
	w.filled(t, pid, `{"`+fNotes+`":null}`)
	if got := w.value(t, pid, fNotes); got != "null" {
		t.Error("it was not emptied", got)
	}
}

func TestFields_WhatIsWrongWritesNothing(t *testing.T) {
	w := newLockWorld(t)
	w.asks(t, nil)
	pid, other := w.person(t, 0), w.person(t, 0)
	word, theirs := w.document(t, pid, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"), w.document(t, other, "application/pdf")
	w.filled(t, pid, `{"`+fNotes+`":"antes"}`)
	for values, want := range map[string]string{
		`{"` + fSalary + `":28000}`:                                      fSalary + " invalid",
		`{"` + fSalary + `":"-1"}`:                                       fSalary + " invalid",
		`{"` + fSalary + `":"1.234"}`:                                    fSalary + " invalid",
		`{"` + fSalary + `":"1e5"}`:                                      fSalary + " invalid",
		`{"` + fYears + `":"1234567890123"}`:                             fYears + " invalid",
		`{"` + fStart + `":"2027-02-30"}`:                                fStart + " invalid",
		`{"` + fStart + `":"1899-12-31"}`:                                fStart + " invalid",
		`{"` + fTravels + `":"no"}`:                                      fTravels + " invalid",
		`{"` + fWhen + `":"Ya"}`:                                         fWhen + " invalid",
		`{"` + fProfile + `":"javascript:alert(1)"}`:                     fProfile + " invalid",
		`{"` + fProfile + `":"https://"}`:                                fProfile + " invalid",
		`{"` + fNotes + `":"  "}`:                                        fNotes + " required",
		`{"` + fNotes + `":"` + strings.Repeat("ñ", 2001) + `"}`:         fNotes + " too_long",
		`{"` + fIDCard + `":"` + theirs + `"}`:                           fIDCard + " invalid",
		`{"` + fIDCard + `":{"document_id":"` + theirs + `"}}`:           fIDCard + " not_found",
		`{"` + fIDCard + `":{"document_id":"` + uuid.NewString() + `"}}`: fIDCard + " not_found",
		`{"` + fIDCard + `":{"document_id":"` + word + `"}}`:             fIDCard + " invalid",
		`{"0c000000-0000-4000-8000-000000000001":"x"}`:                   "0c000000-0000-4000-8000-000000000001 not_found",
		// All or nothing: the one that is right is not written either.
		`{"` + fNotes + `":"después","` + fSalary + `":"x"}`: fSalary + " invalid",
	} {
		r := w.fills(t, pid, values)
		var said struct {
			Fields []struct{ Field, Code string }
		}
		if r.status != 400 || json.Unmarshal(r.body, &said) != nil || len(said.Fields) != 1 || said.Fields[0].Field+" "+said.Fields[0].Code != "values."+want {
			t.Errorf("%.90s: %d %s", values, r.status, r.body)
		}
	}
	for _, body := range []string{``, `[]`, `{}`, `{"values":{}}`, `{"values":[]}`, `{"values":{"` + fNotes + `":"x"},"more":1}`} {
		if r := w.recruiter(t, "PUT", "/participations/"+pid+"/fields", body, nil); r.status != 400 {
			t.Errorf("%s: %d", body, r.status)
		}
	}
	if got := w.one(t, `SELECT string_agg(value::text,',') FROM participation_field_values WHERE participation_id=$1`, pid); got != `"antes"` {
		t.Errorf("something was written: %s", got)
	}
	if n := w.one(t, `SELECT count(*)::text FROM audit_events WHERE entity_id=$1 AND event_type='ParticipationFieldsWritten'`, pid); n != "1" {
		t.Errorf("%s events", n)
	}
}

func TestFields_ALockToComeInAndToGoOn(t *testing.T) {
	w := newLockWorld(t)
	w.asks(t, map[int]string{0: toLeave(fNotes, fTravels), 1: toEnter(fSalary, fNotes), 2: toEnter(fStart)})
	pid := w.person(t, 0)
	here, next := w.stages[0].ID, w.stages[1].ID
	// The one that both ask for is said once, and what a column further on asks for, not yet.
	if got, want := w.lacks(t, pid), "["+need(fNotes, here, "leave", false)+","+need(fTravels, here, "leave", false)+","+need(fSalary, next, "enter", false)+"]"; got != want {
		t.Fatalf("\n%s\n%s", got, want)
	}
	before := w.kept(t)
	r := w.moves(t, pid, 1, "")
	var refused struct {
		Code string
		Data struct {
			Needs  json.RawMessage
			Fields []processfield.Field
		}
	}
	if err := json.Unmarshal(r.body, &refused); r.status != 409 || err != nil || refused.Code != "stage_needs_pending" || string(refused.Data.Needs) != w.lacks(t, pid) {
		t.Fatal(r.status, string(r.body))
	}
	// Whoever is refused may have no board at hand.
	if f := refused.Data.Fields; len(f) != 3 || f[0].Name != "Notas" || f[1].Name != "Viaja" || f[2].Currency != "MXN" {
		t.Errorf("%+v", f)
	}
	if w.kept(t) != before {
		t.Error("something was written")
	}
	// A no and a zero are answers.
	w.filled(t, pid, `{"`+fTravels+`":false,"`+fSalary+`":"0","`+fNotes+`":"Bien"}`)
	if r := w.moves(t, pid, 1, ""); r.status != 200 || w.stage(t, pid) != next {
		t.Fatal(r.status, string(r.body))
	}
	// Going back asks for nothing.
	if r := w.moves(t, pid, 0, ""); r.status != 200 {
		t.Fatal(r.status, string(r.body))
	}
}

func TestFields_SkippingCallsThemByTheirName(t *testing.T) {
	w := newLockWorld(t)
	w.asks(t, map[int]string{1: toEnter(fSalary)})
	pid := w.person(t, 0)
	if r := w.moves(t, pid, 1, `,"skip_reason":"Urge"`); r.status != 200 {
		t.Fatal(r.status, string(r.body))
	}
	if r := w.recruiter(t, "GET", "/participations/"+pid+"/history", "", nil); !strings.Contains(string(r.body), `"skipped":{"needs":["field:Sueldo final"],"reason":"Urge"}`) {
		t.Error(string(r.body))
	}
	// A name is of the company: the audit log says only that it was a field.
	if said := w.one(t, `SELECT metadata::text FROM audit_events WHERE entity_id=$1 AND event_type='ParticipationMoved'`, pid); strings.Contains(said, "Sueldo") || !strings.Contains(said, `"field"`) {
		t.Error(said)
	}
}

func TestFields_ARuleNeverSkipsThem(t *testing.T) {
	w := newLockWorld(t)
	w.asks(t, map[int]string{0: `"advance":{"when":"interview_done","mode":"auto"}`, 1: toEnter(fSalary)})
	pid := w.person(t, 0)
	w.interviewed(t, pid, "took_place")
	if n := w.f.act(t); n != 1 || w.f.runs(t) != "interview_done:proposed" || w.stage(t, pid) != w.stages[0].ID {
		t.Fatal(n, w.f.runs(t))
	}
	accept := "/automation-runs/" + w.f.lastRun(t) + "/accept"
	if r := w.recruiter(t, "POST", accept, "", nil); r.status != 409 || !strings.Contains(string(r.body), `"Sueldo final"`) {
		t.Fatal(r.status, string(r.body))
	}
	w.filled(t, pid, `{"`+fSalary+`":"28000"}`)
	if r := w.recruiter(t, "POST", accept, "", nil); r.status != 204 || w.stage(t, pid) != w.stages[1].ID {
		t.Fatal(r.status, string(r.body))
	}
}

func TestFields_AFileGoesWithItsDocument(t *testing.T) {
	w := newLockWorld(t)
	w.asks(t, map[int]string{0: toLeave(fIDCard)})
	pid := w.person(t, 0)
	file := w.document(t, pid, "application/pdf")
	w.filled(t, pid, `{"`+fIDCard+`":{"document_id":"`+file+`"}}`)
	if got := w.lacks(t, pid); got != "["+need(fIDCard, w.stages[0].ID, "leave", true)+"]" {
		t.Fatal(got)
	}
	// As the store of the documents does.
	w.exec(t, `DELETE FROM placement_documents WHERE id=$1`, file)
	if got := w.lacks(t, pid); got != "["+need(fIDCard, w.stages[0].ID, "leave", false)+"]" || w.value(t, pid, fIDCard) != "null" {
		t.Error(got, w.value(t, pid, fIDCard))
	}
}

func TestFields_TheSameAgainIsNotWritten(t *testing.T) {
	w := newLockWorld(t)
	w.asks(t, nil)
	pid := w.person(t, 0)
	etag := draftFlowObject(t, w.recruiter(t, "GET", "/participations/"+pid, "", nil).body)["etag"]
	for range 2 {
		w.filled(t, pid, `{"`+fNotes+`":"Bien"}`)
	}
	w.filled(t, pid, `{"`+fSalary+`":null}`)
	if said := w.one(t, `SELECT string_agg(metadata::text,';') FROM audit_events WHERE entity_id=$1 AND event_type='ParticipationFieldsWritten'`, pid); said != `{"field_ids": "`+fNotes+`"}` {
		t.Error(said)
	}
	if now := draftFlowObject(t, w.recruiter(t, "GET", "/participations/"+pid, "", nil).body)["etag"]; now != etag {
		t.Error("their version changed: who is looking at them could not move them")
	}
}

func TestFields_TwoPeopleWriteAtOnce(t *testing.T) {
	w := newLockWorld(t)
	w.asks(t, nil)
	pid := w.person(t, 0)
	var wait sync.WaitGroup
	for _, one := range []string{`{"` + fNotes + `":"Bien"}`, `{"` + fSalary + `":"1"}`, `{"` + fYears + `":"2"}`, `{"` + fTravels + `":true}`} {
		wait.Go(func() {
			if r := w.fills(t, pid, one); r.status != 200 {
				t.Errorf("%s: %d %s", one, r.status, r.body)
			}
		})
	}
	wait.Wait()
	if n := w.one(t, `SELECT count(*)::text FROM participation_field_values WHERE participation_id=$1`, pid); n != "4" {
		t.Errorf("%s of 4", n)
	}
}

func TestFields_AVacancyWithoutSettingsSaysNothing(t *testing.T) {
	w := newLockWorld(t)
	pid := w.person(t, 0)
	w.exec(t, `DELETE FROM job_draft_process_settings WHERE draft_id=$1`, w.vacancy)
	for _, path := range []string{"/board", "/participations/" + pid} {
		if _, said := draftFlowObject(t, w.recruiter(t, "GET", path, "", nil).body)["fields"]; said {
			t.Error(path, "says fields")
		}
	}
	if r := w.fills(t, pid, `{"`+fNotes+`":"x"}`); r.status != 400 {
		t.Error(r.status, string(r.body))
	}
}

func TestFields_WhoMayWriteAndTheTypeStays(t *testing.T) {
	c := newProcessCase(t)
	c.read.Definition.Fields = []processfield.Field{everyField[0], everyField[4]}
	c.column("screening").Asks = &processfield.Asks{Enter: []string{}, Leave: []string{fSalary}}
	c.want(t, c.save(t, nil), 200, "")
	c.reload(t)
	pid := draftListCandidateSeed(t, c.draftFlowHarness, c.id, c.read.IDs["screening"])
	path := "/v2/me/company/job-drafts/" + c.id + "/participations/" + pid + "/fields"
	write := func(who draftFlowActor, values string) draftFlowResponse {
		t.Helper()
		return c.do(t, "PUT", path, `{"values":`+values+`}`, who.token, nil)
	}
	const salary = `{"` + fSalary + `":"28000"}`
	c.want(t, write(c.stakeholder, salary), 403, "")
	c.want(t, write(c.recruiter, salary), 404, "")
	if r := c.do(t, "PUT", "/v2/me/company/job-drafts/"+c.id+"/participations/"+uuid.NewString()+"/fields", `{"values":`+salary+`}`, c.owner.token, nil); r.status != 404 {
		t.Error(r.status, string(r.body))
	}
	c.want(t, write(c.owner, `{"`+fSalary+`":"28000","`+fWhen+`":"`+optNow+`"}`), 200, "")
	c.reload(t)
	if c.count(t, `SELECT count(*) FROM participation_field_values WHERE participation_id=$1`, pid) != 2 {
		t.Fatal("not written")
	}
	r := c.do(t, "GET", "/v2/me/company/job-drafts/"+c.id+"/process", "", c.owner.token, nil)
	if said := draftFlowObject(t, r.body); fmt.Sprint(said["fields_in_use"]) != "["+fSalary+" "+fWhen+"]" || fmt.Sprint(said["options_in_use"]) != "["+optNow+"]" {
		t.Error(said["fields_in_use"], said["options_in_use"])
	}

	kept := c.read.Definition
	try := func(name string, status int, code string, change func(d *processtemplate.Definition)) {
		t.Helper()
		c.read.Definition = kept
		c.read.Definition.Fields = append([]processfield.Field{}, kept.Fields...)
		change(&c.read.Definition)
		if r := c.save(t, nil); r.status != status || !strings.Contains(string(r.body), code) {
			t.Errorf("%s: %d %s", name, r.status, r.body)
		}
	}
	try("another type", 409, `"field_in_use"`, func(d *processtemplate.Definition) { d.Fields[0].Type, d.Fields[0].Currency = "text", "" })
	try("without an option that was chosen", 409, `"field_in_use"`, func(d *processtemplate.Definition) {
		d.Fields[1].Options = []processfield.Option{{ID: optLater, Label: "Después"}, {ID: uuid.NewString(), Label: "Otra"}}
	})
	try("another name, another currency and another option", 200, "", func(d *processtemplate.Definition) {
		d.Fields[0].Name, d.Fields[0].Currency = "Sueldo", "USD"
		d.Fields[1].Options = []processfield.Option{{ID: optNow, Label: "Ahora"}, {ID: uuid.NewString(), Label: "Otra"}}
	})

	// Taking it away hides what was written, and putting it back brings it back: also its type.
	c.reload(t)
	c.column("screening").Asks = nil
	c.read.Definition.Fields = nil
	c.want(t, c.save(t, nil), 200, "")
	c.reload(t)
	sheet := "/v2/me/company/job-drafts/" + c.id + "/participations/" + pid
	if r := c.do(t, "GET", sheet, "", c.owner.token, nil); strings.Contains(string(r.body), "28000") {
		t.Error("it is still said")
	}
	c.read.Definition.Fields = []processfield.Field{{ID: fSalary, Name: "Otra cosa", Type: "text"}}
	c.want(t, c.save(t, nil), 409, "field_in_use")
	c.read.Definition.Fields = []processfield.Field{everyField[0]}
	c.want(t, c.save(t, nil), 200, "")
	if r := c.do(t, "GET", sheet, "", c.owner.token, nil); !strings.Contains(string(r.body), `"28000"`) {
		t.Error("it did not come back", string(r.body))
	}
}

func (w *lockWorld) one(t *testing.T, query string, args ...any) string {
	t.Helper()
	var out *string
	if err := w.h.pool.QueryRow(t.Context(), query, args...).Scan(&out); err != nil {
		t.Fatal(err)
	}
	if out == nil {
		return ""
	}
	return *out
}
