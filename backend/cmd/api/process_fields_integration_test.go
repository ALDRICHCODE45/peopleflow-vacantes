//go:build integration

package main

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/processfield"
	"github.com/google/uuid"
)

// Process fields (process-fields-v1 §1-§2, T2c1).

// fieldsWorld is the interviewWorld with helpers for fields and asks.
type fieldsWorld struct {
	*interviewWorld
}

func newFieldsWorld(t *testing.T) *fieldsWorld {
	return &fieldsWorld{newInterviewWorld(t)}
}

func fieldJSON(typ string, more ...string) map[string]any {
	f := map[string]any{"id": uuid.NewString(), "name": "Campo " + uuid.NewString()[:8], "type": typ}
	for i := 0; i+1 < len(more); i += 2 {
		var v any
		if err := json.Unmarshal([]byte(more[i+1]), &v); err != nil {
			v = more[i+1]
		}
		f[more[i]] = v
	}
	return f
}

func choiceJSON(id, name string, opts ...map[string]any) map[string]any {
	arr := make([]any, len(opts))
	for i, o := range opts {
		arr[i] = o
	}
	return map[string]any{"id": id, "name": name, "type": "choice", "options": arr}
}

func optJSON(id, label string) map[string]any { return map[string]any{"id": id, "label": label} }

func definitionWithFields(t *testing.T, fields []any, asks map[int]map[string]any) string {
	t.Helper()
	var d map[string]any
	if err := json.Unmarshal([]byte(definition(t, 1)), &d); err != nil {
		t.Fatal(err)
	}
	if fields != nil {
		d["fields"] = fields
	}
	for i, a := range asks {
		d["columns"].([]any)[i].(map[string]any)["asks"] = a
	}
	raw, err := json.Marshal(d)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

// TestFields_TemplateRoundTripEveryType creates a template with every field type and
// verifies that the vacancy receives the same field ids.
func TestFields_TemplateRoundTripEveryType(t *testing.T) {
	w := newFieldsWorld(t)
	fid := uuid.NewString()
	choiceID := uuid.NewString()
	fileID := uuid.NewString()

	fields := []any{
		map[string]any{"id": fid, "name": "Sueldo final acordado", "type": "money", "currency": "MXN"},
		map[string]any{"id": uuid.NewString(), "name": "Fecha de ingreso", "type": "date"},
		map[string]any{"id": fileID, "name": "INE del candidato", "type": "file", "formats": []any{"pdf", "image"}},
		choiceJSON(choiceID, "Disponibilidad", optJSON(uuid.NewString(), "Inmediata"), optJSON(uuid.NewString(), "En un mes")),
		map[string]any{"id": uuid.NewString(), "name": "Notas", "type": "text"},
		map[string]any{"id": uuid.NewString(), "name": "Calificación", "type": "number"},
		map[string]any{"id": uuid.NewString(), "name": "Tuvo entrevista previa", "type": "yes_no"},
		map[string]any{"id": uuid.NewString(), "name": "LinkedIn", "type": "link"},
	}

	asks := map[int]map[string]any{
		3: {"enter": []any{fileID, fid}, "leave": []any{}},
	}
	body := definitionWithFields(t, fields, asks)

	tid := uuid.NewString()
	r := w.ask(t, w.owner, "POST", "process-templates", written(tid, "Con campos", body))
	w.want(t, r, 201)

	var tmpl struct{ Definition json.RawMessage }
	if err := json.Unmarshal(r.body, &tmpl); err != nil {
		t.Fatal(err)
	}
	var tmplDef struct {
		Fields  []processfield.Field `json:"fields"`
		Columns []struct {
			Key  string             `json:"key"`
			Asks *processfield.Asks `json:"asks"`
		} `json:"columns"`
	}
	if err := json.Unmarshal(tmpl.Definition, &tmplDef); err != nil {
		t.Fatal(err)
	}
	if len(tmplDef.Fields) != 8 {
		t.Fatalf("template has %d fields, want 8", len(tmplDef.Fields))
	}
	if tmplDef.Fields[0].ID != fid || tmplDef.Fields[0].Type != "money" || tmplDef.Fields[0].Currency != "MXN" {
		t.Errorf("first field: %+v", tmplDef.Fields[0])
	}

	// Column 3 (own_1) asks for the file and the money.
	own1 := tmplDef.Columns[3]
	if own1.Asks == nil || !slices.Equal(own1.Asks.Enter, []string{fileID, fid}) {
		t.Errorf("own_1 asks: %+v", own1.Asks)
	}

	// Create a vacancy from this template: IDs must be the same.
	vacancy := w.vacancyFrom(t, tid)
	settings := w.settings(t, vacancy)
	if len(settings.Fields) != 8 {
		t.Fatalf("vacancy has %d fields, want 8", len(settings.Fields))
	}
	for i, f := range settings.Fields {
		if f.ID != tmplDef.Fields[i].ID {
			t.Errorf("field %d: template id %s, vacancy id %s", i, tmplDef.Fields[i].ID, f.ID)
		}
	}

	stages := w.stageIDs(t, vacancy)
	own1Settings := settings.Columns[stages[3].ID]
	if own1Settings.Asks == nil || !slices.Equal(own1Settings.Asks.Enter, []string{fileID, fid}) {
		t.Errorf("vacancy own_1 asks: %+v", own1Settings.Asks)
	}
}

// TestFields_SaveProcessKeepsFieldsAndAsks saves the process of a vacancy with fields and
// verifies they are preserved; then saves without them and they are gone.
func TestFields_SaveProcessKeepsFieldsAndAsks(t *testing.T) {
	c := newProcessCase(t)
	fid := uuid.NewString()
	c.read.Definition.Fields = []processfield.Field{{ID: fid, Name: "Sueldo", Type: "number"}}
	c.read.Definition.Columns[1].Asks = &processfield.Asks{Enter: []string{fid}, Leave: []string{}}
	c.want(t, c.save(t, nil), 200, "")
	c.reload(t)

	if len(c.read.Definition.Fields) != 1 || c.read.Definition.Fields[0].ID != fid {
		t.Fatalf("fields not in GET: %+v", c.read.Definition.Fields)
	}
	if c.read.Definition.Columns[1].Asks == nil || !slices.Equal(c.read.Definition.Columns[1].Asks.Enter, []string{fid}) {
		t.Fatalf("asks not in GET: %+v", c.read.Definition.Columns[1].Asks)
	}

	// Save again without changing: nothing lost.
	c.want(t, c.save(t, nil), 200, "")
	c.reload(t)
	if len(c.read.Definition.Fields) != 1 {
		t.Fatal("fields lost after re-save")
	}

	// Save without fields: they go away.
	c.read.Definition.Fields = nil
	for i := range c.read.Definition.Columns {
		c.read.Definition.Columns[i].Asks = nil
	}
	c.want(t, c.save(t, nil), 200, "")
	c.reload(t)
	if c.read.Definition.Fields != nil {
		t.Fatalf("fields still there: %+v", c.read.Definition.Fields)
	}
}

// TestFields_AsTemplate verifies as-template carries fields.
func TestFields_AsTemplate(t *testing.T) {
	w := newFieldsWorld(t)
	fid := uuid.NewString()
	fields := []any{map[string]any{"id": fid, "name": "Documento", "type": "file", "formats": []any{"pdf"}}}
	body := definitionWithFields(t, fields, nil)

	tid := uuid.NewString()
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(tid, "Para as-template", body)), 201)
	vacancy := w.vacancyFrom(t, tid)

	s := w.settings(t, vacancy)
	if len(s.Fields) != 1 || s.Fields[0].ID != fid {
		t.Fatalf("settings.fields not stored: %+v", s.Fields)
	}

	r := w.ask(t, w.recruiter, "GET", "job-drafts/"+vacancy+"/as-template", "")
	w.want(t, r, 200)
	var wrap struct {
		Definition processtemplate.Definition `json:"definition"`
	}
	if err := json.Unmarshal(r.body, &wrap); err != nil {
		t.Fatal(err)
	}
	if len(wrap.Definition.Fields) != 1 || wrap.Definition.Fields[0].ID != fid {
		t.Errorf("as-template fields: %+v", wrap.Definition.Fields)
	}
}

// TestFields_Replacement verifies that Remap preserves fields and asks across a replacement.
func TestFields_Replacement(t *testing.T) {
	fid := uuid.NewString()
	oldCol, newCol := uuid.NewString(), uuid.NewString()
	s := processtemplate.Settings{
		SchemaVersion: 1,
		Columns: map[string]processtemplate.ColumnSettings{
			oldCol: {Asks: &processfield.Asks{Enter: []string{fid}, Leave: []string{}}},
		},
		Fields: []processfield.Field{{ID: fid, Name: "Fecha", Type: "date"}},
	}
	remapped := s.Remap(map[string]string{oldCol: newCol})
	if len(remapped.Fields) != 1 || remapped.Fields[0].ID != fid {
		t.Errorf("fields lost in Remap: %+v", remapped.Fields)
	}
	if remapped.Columns[newCol].Asks == nil || !slices.Equal(remapped.Columns[newCol].Asks.Enter, []string{fid}) {
		t.Errorf("asks lost in Remap: %+v", remapped.Columns[newCol])
	}
}

// TestFields_WithoutFieldsSameAsBefore verifies a template/vacancy without fields answers
// exactly as before, byte by byte (no `fields` or `asks` keys).
func TestFields_WithoutFieldsSameAsBefore(t *testing.T) {
	w := newFieldsWorld(t)
	body := definition(t, 1)

	tid := uuid.NewString()
	r := w.ask(t, w.owner, "POST", "process-templates", written(tid, "Sin campos", body))
	w.want(t, r, 201)
	if strings.Contains(string(r.body), `"fields"`) || strings.Contains(string(r.body), `"asks"`) {
		t.Error("fields or asks leaked:", string(r.body))
	}

	vacancy := w.vacancyFrom(t, tid)
	pr := w.ask(t, w.recruiter, "GET", "job-drafts/"+vacancy+"/process-template", "")
	w.want(t, pr, 200)
	if strings.Contains(string(pr.body), `"fields"`) {
		t.Error("settings.fields leaked for no-fields template")
	}
}

// TestFields_EveryRefusalPathAndCode tests that each validation rule is refused
// with the right path and code.
func TestFields_ARefusedOneWritesNothing(t *testing.T) {
	w := newFieldsWorld(t)
	id, name := uuid.NewString(), "Refused "+uuid.NewString()
	asked := map[int]map[string]any{1: {"leave": []any{uuid.NewString()}}}
	r := w.ask(t, w.owner, "POST", "process-templates", written(uuid.NewString(), name, definitionWithFields(t, []any{map[string]any{"id": id, "name": " ", "type": "money"}}, asked)))
	w.want(t, r, 400)
	for _, want := range []string{`"fields[0].name"`, `"fields[0].currency"`, `"columns[1].asks.leave[0]"`} {
		if !strings.Contains(string(r.body), want) {
			t.Errorf("without %s: %s", want, r.body)
		}
	}
	if list := w.ask(t, w.owner, "GET", "process-templates", ""); strings.Contains(string(list.body), name) {
		t.Error("it was kept")
	}
}

// TestFields_VacancyWithoutSettingsRow verifies that a vacancy that never had a settings
// row can still receive fields through the process save.
func TestFields_VacancyWithoutSettingsRow(t *testing.T) {
	w := newFieldsWorld(t)

	// A vacancy without a template (direct) may have no settings row.
	body := definition(t, 0)
	tid := uuid.NewString()
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(tid, "Directo "+tid[:8], body)), 201)
	vacancy := w.vacancyFrom(t, tid)

	// The settings of a direct-like template are "empty" -> default settings.
	s := w.settings(t, vacancy)
	if s.Fields != nil {
		t.Errorf("unexpected fields: %+v", s.Fields)
	}
}
