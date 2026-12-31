package processtemplate

import (
	"encoding/json"
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/google/uuid"
)

func rule(when string) map[string]any { return map[string]any{"when": when, "mode": "auto"} }

func evaluated() []any {
	return []any{map[string]any{"id": question, "type": "single_choice_evaluated", "prompt": "¿Rolas turnos?", "correct_option_id": option,
		"options": []any{map[string]any{"id": option, "label": "Sí"}, map[string]any{"id": criterion, "label": "No"}}}}
}

// automated has one of each: applying, the checklist, the test, the interview, and a notice.
func automated(t *testing.T) Definition {
	t.Helper()
	d, err := Decode(document(t, func(r map[string]any) {
		r["questions"] = evaluated()
		r["checklist"] = []any{map[string]any{"id": criterion, "label": "Referencias", "importance": "required", "kind": "manual", "params": map[string]any{}}}
		column(r, 0)["advance"] = map[string]any{"when": "answers_wanted", "mode": "propose"}
		column(r, 1)["checklist"], column(r, 1)["advance"] = true, rule("checklist_done")
		column(r, 2)["psychometric"], column(r, 2)["advance"] = true, rule("test_finished")
		column(r, 3)["notice"] = map[string]any{"to": "responsible", "text": "  Revisa su perfil "}
		column(r, 5)["advance"] = rule("interview_done")
	}), places{})
	if err != nil {
		var invalid *Invalid
		errors.As(err, &invalid)
		t.Fatal(err, invalid)
	}
	return d
}

func TestDecode_InterviewInAColumn(t *testing.T) {
	d, err := Decode(document(t, func(r map[string]any) {
		column(r, 4)["interview"] = map[string]any{"with": "recruiter", "minutes": 20, "mode": "phone", "message": nil}
		column(r, 4)["advance"] = rule("interview_done")
	}), places{})
	if err != nil {
		var invalid *Invalid
		errors.As(err, &invalid)
		t.Fatal(err, invalid)
	}
	if d.Columns[4].Interview == nil || d.Columns[4].Interview.With != "recruiter" || d.Columns[4].Interview.Minutes != 20 {
		t.Errorf("%+v", d.Columns[4])
	}
	if d.Columns[4].Advance == nil || d.Columns[4].Advance.When != "interview_done" {
		t.Errorf("advance should be allowed: %+v", d.Columns[4].Advance)
	}
}

func TestDecode_Automations(t *testing.T) {
	d := automated(t)
	if d.Columns[3].Notice.Text != "Revisa su perfil" || *d.Columns[1].Advance != (Advance{When: "checklist_done", Mode: "auto"}) {
		t.Errorf("%+v %+v", d.Columns[3].Notice, d.Columns[1].Advance)
	}
	for name, tc := range map[string]struct {
		change func(map[string]any)
		want   string
	}{
		"nothing to wait for":            {func(r map[string]any) { column(r, 1)["advance"] = rule("checklist_done") }, "columns[1].advance not_applicable"},
		"no test":                        {func(r map[string]any) { column(r, 1)["advance"] = rule("test_finished") }, "columns[1].advance not_applicable"},
		"not an interview":               {func(r map[string]any) { column(r, 4)["advance"] = rule("interview_done") }, "columns[4].advance not_applicable"},
		"no wanted answer":               {func(r map[string]any) { r["questions"], column(r, 0)["advance"] = choice(), rule("answers_wanted") }, "columns[0].advance not_applicable"},
		"answers later than on applying": {func(r map[string]any) { r["questions"], column(r, 1)["advance"] = evaluated(), rule("answers_wanted") }, "columns[1].advance not_applicable"},
		"it would hire": {func(r map[string]any) {
			column(r, 6)["checklist"], column(r, 6)["advance"] = true, rule("checklist_done")
		}, "columns[6].advance not_applicable"},
		"the client's yes is elsewhere": {func(r map[string]any) { column(r, 4)["advance"] = rule("client_approved") }, "columns[4].advance.when invalid"},
		"another mode": {func(r map[string]any) {
			column(r, 5)["advance"] = map[string]any{"when": "interview_done", "mode": "off"}
		}, "columns[5].advance.mode invalid"},
		"no mode":                      {func(r map[string]any) { column(r, 5)["advance"] = map[string]any{"when": "interview_done"} }, "columns[5].advance.mode required"},
		"off is only of a vacancy":     {func(r map[string]any) { a := rule("interview_done"); a["off"] = true; column(r, 5)["advance"] = a }, "columns[5].advance.off not_allowed"},
		"not an object":                {func(r map[string]any) { column(r, 5)["advance"] = "auto" }, "columns[5].advance invalid"},
		"one person by name":           {func(r map[string]any) { column(r, 1)["notice"] = map[string]any{"to": "Rafa", "text": "a"} }, "columns[1].notice.to invalid"},
		"nothing to do":                {func(r map[string]any) { column(r, 1)["notice"] = map[string]any{"to": "team", "text": " "} }, "columns[1].notice.text required"},
		"too long":                     {func(r map[string]any) { column(r, 1)["notice"] = map[string]any{"to": "team", "text": text(121)} }, "columns[1].notice.text too_long"},
		"a notice of each application": {func(r map[string]any) { column(r, 0)["notice"] = map[string]any{"to": "team", "text": "a"} }, "columns[0].notice not_applicable"},
	} {
		_, err := Decode(document(t, tc.change), places{})
		var invalid *Invalid
		if !errors.As(err, &invalid) || len(invalid.Fields) != 1 || invalid.Fields[0].Field+" "+invalid.Fields[0].Code != tc.want {
			t.Errorf("%s: %+v, want %s", name, invalid, tc.want)
		}
	}
}

// A template without rules is written as before them: pages that do not know them keep reading it.
func TestDefinition_WithoutAutomationsSaysNothingOfThem(t *testing.T) {
	d, err := Decode(document(t, func(r map[string]any) { column(r, 1)["advance"], column(r, 1)["notice"] = nil, nil }), places{})
	if err != nil {
		t.Fatal(err)
	}
	for _, value := range []any{d, d.For(uuid.New(), nil).Settings} {
		if raw, _ := json.Marshal(value); strings.Contains(string(raw), `"advance"`) || strings.Contains(string(raw), `"notice"`) {
			t.Errorf("%s", raw)
		}
	}
}

func worked(d Definition) Vacancy {
	c := d.For(uuid.New(), []string{question})
	return Vacancy{Pipeline: c.Pipeline, Substates: c.Substates, Checklist: c.Checklist, Questions: d.Questions, AutoSend: c.AutoSend, Cutoff: &c.Cutoff, Settings: c.Settings}
}

func said(v Vacancy) []string {
	out := []string{}
	for _, a := range Automations(v) {
		line := a.StageName + " " + a.Kind
		if a.When != nil {
			line += " " + *a.When + " " + *a.Mode
		}
		if a.NextName != nil {
			line += " → " + *a.NextName
		}
		if a.To != nil {
			line += " " + *a.To + ": " + *a.Text
		}
		if !a.Enabled {
			line += " (off)"
		}
		if !a.Applies {
			line += " (no)"
		}
		out = append(out, line)
	}
	return out
}

func TestAutomations_OfAVacancy(t *testing.T) {
	v := worked(automated(t))
	names := v.Pipeline.Stages
	all := []string{names[0].Name + " advance answers_wanted propose → " + names[1].Name, names[1].Name + " advance checklist_done auto → " + names[2].Name, names[2].Name + " advance test_finished auto → " + names[3].Name,
		names[3].Name + " notice responsible: Revisa su perfil", names[4].Name + " advance client_approved auto → " + names[5].Name, names[5].Name + " advance interview_done auto → " + names[6].Name}
	if got := said(v); !reflect.DeepEqual(got, all) {
		t.Errorf("\n%q\n%q", got, all)
	}
	// What it waits for is taken away, or Placement comes next: it stays, and says that it does nothing.
	v.Checklist.ReminderStageIDs, v.Questions, v.AutoSend = nil, json.RawMessage(`[]`), nil
	v.Pipeline.Stages = append(names[:6:6], names[7])
	for i, line := range said(v) {
		if no := strings.HasSuffix(line, " (no)"); no != (i == 0 || i == 1 || i == 2 || i == 5) {
			t.Error(line)
		}
	}
	// A checklist without anything required never finishes.
	v = worked(automated(t))
	v.Checklist.Criteria[0].Importance = "desirable"
	if got := said(v)[1]; !strings.HasSuffix(got, " (no)") {
		t.Error(got)
	}
	if got := said(Vacancy{Pipeline: v.Pipeline, Settings: DefaultSettings()}); len(got) != 0 {
		t.Errorf("one from before templates: %q", got)
	}
}

func TestSettings_Adjust(t *testing.T) {
	v := worked(automated(t))
	stage, before := func(i int) string { return v.Pipeline.Stages[i].ID }, said(v)
	next, err := v.Settings.Adjust(stage(1), KindAdvance, false, "")
	if err != nil {
		t.Fatal(err)
	}
	if next, err = next.Adjust(stage(2), KindAdvance, true, ModePropose); err != nil {
		t.Fatal(err)
	}
	if next, err = next.Adjust(stage(3), KindNotice, false, ""); err != nil {
		t.Fatal(err)
	}
	if next, err = next.Adjust(stage(4), KindAdvance, false, ""); err != nil {
		t.Fatal(err)
	}
	if got := said(v); !reflect.DeepEqual(got, before) {
		t.Errorf("the ones it had changed: %q", got)
	}
	v.Settings = next
	got := said(v)
	if !strings.HasSuffix(got[1], " (off)") || !strings.Contains(got[2], "test_finished propose") || !strings.HasSuffix(got[3], " (off)") || !strings.Contains(got[4], "client_approved propose") {
		t.Errorf("%q", got)
	}
	// As a template, what is off is not there.
	d := From(v)
	if d.Columns[1].Advance != nil || d.Columns[3].Notice != nil || d.Columns[2].Advance.Mode != ModePropose || d.Client.AutoAdvance {
		t.Errorf("%+v", d.Columns)
	}
	for _, kind := range []string{KindAdvance, KindNotice, "other"} {
		if _, err := v.Settings.Adjust(stage(6), kind, true, ""); !errors.Is(err, ErrNoAutomation) {
			t.Errorf("%s: %v", kind, err)
		}
	}
}

// A vacancy with all of them makes the same template again.
func TestFrom_KeepsTheAutomations(t *testing.T) {
	d := automated(t)
	if back := From(worked(d)); !reflect.DeepEqual(back.Columns, d.Columns) {
		t.Errorf("\n%+v\n%+v", back.Columns, d.Columns)
	}
}

func TestFrom_KeepsColumnInterviews(t *testing.T) {
	d, err := Decode(document(t, func(r map[string]any) {
		column(r, 1)["interview"] = map[string]any{"with": "recruiter", "minutes": 20, "mode": "phone", "message": nil}
		column(r, 5)["interview"] = map[string]any{"with": "client", "minutes": 45, "mode": "video", "message": "Te comparto."}
	}), places{})
	if err != nil {
		t.Fatal(err)
	}
	back := From(worked(d))
	if back.Columns[1].Interview == nil || back.Columns[1].Interview.With != "recruiter" || back.Columns[1].Interview.Minutes != 20 {
		t.Errorf("screening: %+v", back.Columns[1].Interview)
	}
	if back.Columns[5].Interview == nil || back.Columns[5].Interview.With != "client" || *back.Columns[5].Interview.Message != "Te comparto." {
		t.Errorf("interview column: %+v", back.Columns[5].Interview)
	}
}

func TestFrom_OldClientInterviewHasNoInterviewKey(t *testing.T) {
	d, err := Decode(document(t, nil), places{})
	if err != nil {
		t.Fatal(err)
	}
	back := From(worked(d))
	for i, c := range back.Columns {
		if c.Interview != nil {
			t.Errorf("column %d has interview but should not: %+v", i, c.Interview)
		}
	}
}
