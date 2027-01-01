package processtemplate

import (
	"encoding/json"
	"reflect"
	"slices"
	"testing"

	"github.com/google/uuid"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/substatecatalog"
)

func rich(t *testing.T) Definition {
	t.Helper()
	d, err := Decode(document(t, func(r map[string]any) {
		column(r, 0)["psychometric"] = true
		column(r, 1)["checklist"], column(r, 1)["max_days"], column(r, 1)["name"] = true, 2, "Filtro"
		column(r, 4)["max_days"] = 3
		r["questions"] = choice()
		r["checklist"] = append(asks(option, question), map[string]any{"id": option, "label": "Referencias", "importance": "desirable", "kind": "manual", "params": map[string]any{}})
	}), places{})
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func TestFor_IsAConfigurationThatAVacancyAccepts(t *testing.T) {
	vacancy := uuid.New()
	out := rich(t).For(vacancy, []string{question})
	if err := pipelineconfig.Validate(out.Pipeline); err != nil {
		t.Fatal(err)
	}
	if err := substatecatalog.Validate(out.Substates); err != nil {
		t.Fatal(err)
	}
	stages := out.Pipeline.Stages
	if len(stages) != 8 || stages[1].Name != "Filtro" || stages[1].ID != pipelineconfig.Defaults(vacancy).Stages[1].ID || stages[4].Kind != "custom" || out.Cutoff != stages[4].ID {
		t.Fatalf("%+v %s", stages, out.Cutoff)
	}
	if !reflect.DeepEqual(out.AutoSend, []string{stages[0].ID}) || !reflect.DeepEqual(out.Checklist.ReminderStageIDs, []string{stages[1].ID}) || len(out.Checklist.Criteria) != 2 {
		t.Errorf("%+v %+v", out.AutoSend, out.Checklist)
	}
	// Two of its own have only a purpose, one also a time, and Filtro only a time.
	if s := out.Settings.Columns; len(s) != 4 || *s[stages[1].ID].MaxDays != 2 || s[stages[1].ID].Purpose != nil || *s[stages[4].ID].MaxDays != 3 || *s[stages[4].ID].Purpose != "client_approval" {
		t.Errorf("%+v", s)
	}
	// Another vacancy has other columns, and the same one always the same.
	if again := rich(t).For(vacancy, []string{question}); !reflect.DeepEqual(again, out) || rich(t).For(uuid.New(), nil).Pipeline.Stages[4].ID == stages[4].ID {
		t.Error("the ids are not of the vacancy")
	}
}

func TestFor_DropsWhatAsksForAQuestionThatIsNotInTheForm(t *testing.T) {
	out := rich(t).For(uuid.New(), nil)
	if len(out.Checklist.Criteria) != 1 || out.Checklist.Criteria[0].Kind != "manual" {
		t.Errorf("%+v", out.Checklist)
	}
}

func TestFor_DirectIsWhatAVacancyHasToday(t *testing.T) {
	vacancy := uuid.New()
	out := Ready()[0].Definition.For(vacancy, nil)
	want := DefaultSettings()
	p := DefaultPortal()
	want.Client.Portal = &p
	if !out.Pipeline.Equal(pipelineconfig.Defaults(vacancy)) || len(out.Substates.Substates)+len(out.Checklist.Criteria)+len(out.Checklist.ReminderStageIDs)+len(out.AutoSend) != 0 || out.Delivery != nil || !reflect.DeepEqual(out.Settings, want) {
		t.Errorf("%+v", out)
	}
}

func TestFrom_ReturnsToTheSameTemplate(t *testing.T) {
	d := rich(t)
	c := d.For(uuid.New(), []string{question})
	back := From(Vacancy{Pipeline: c.Pipeline, Substates: c.Substates, Checklist: c.Checklist, Questions: d.Questions, AutoSend: c.AutoSend, Cutoff: &c.Cutoff, Candidates: &d.Delivery.Candidates, BusinessDays: d.Delivery.BusinessDays, Settings: c.Settings})
	if !reflect.DeepEqual(back, d) {
		t.Errorf("\n%+v\n%+v", back, d)
	}
}

func TestFrom_AVacancyThatNeverHadATemplate(t *testing.T) {
	vacancy := uuid.New()
	pipeline := pipelineconfig.Defaults(vacancy)
	pipeline.Stages = append(pipeline.Stages[:1:1], append([]pipelineconfig.Stage{{ID: uuid.NewString(), Kind: "custom", Name: "Referencias"}}, pipeline.Stages[1:]...)...)
	candidates := 4
	out := From(Vacancy{Pipeline: pipeline, Substates: substatecatalog.Empty(), Checklist: DefaultCopy(vacancy).Checklist, Questions: json.RawMessage("[]"), Cutoff: &pipeline.Stages[0].ID, Candidates: &candidates, Settings: DefaultSettings()})
	if out.DeliveredIn != "in_process" || *out.Columns[1].Purpose != "other" || out.Columns[1].Key != "own_1" || *out.Delivery != (Delivery{Candidates: 4, BusinessDays: 1}) {
		t.Errorf("%+v", out)
	}
	raw, err := json.Marshal(out)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Decode(raw, places{}); err != nil {
		t.Errorf("%+v", err)
	}
}

// DefaultCopy is the one of «Directo».
func DefaultCopy(vacancy uuid.UUID) Copy { return Ready()[0].Definition.For(vacancy, nil) }

func TestRemap(t *testing.T) {
	three := 3
	s := Settings{Columns: map[string]ColumnSettings{"a": {MaxDays: &three}, "gone": {MaxDays: &three}}}
	if out := s.Remap(map[string]string{"a": "b"}); len(out.Columns) != 1 || out.Columns["b"].MaxDays != &three || len(s.Columns) != 2 {
		t.Errorf("%+v", out)
	}
}

func TestPortal_DefaultsAndRules(t *testing.T) {
	p := DefaultPortal()
	if p != (Portal{Progress: true, Agreements: true, Documents: true}) {
		t.Fatalf("DefaultPortal: %+v", p)
	}
	if s := DefaultSettings(); s.Client.Portal != nil {
		t.Fatal("DefaultSettings must have no portal")
	}
	// For always writes it in the copy.
	vacancy := uuid.New()
	c := Ready()[0].Definition.For(vacancy, nil)
	if c.Settings.Client.Portal == nil || *c.Settings.Client.Portal != DefaultPortal() {
		t.Fatal("For must always write the portal")
	}
	// From leaves it out when it equals the defaults.
	d := From(Vacancy{Pipeline: c.Pipeline, Substates: c.Substates, Checklist: c.Checklist, Questions: json.RawMessage("[]"), Settings: c.Settings})
	if d.Client.Portal != nil {
		t.Fatal("From must omit the portal when it equals the defaults")
	}
	// From leaves it out when the vacancy has none.
	no := DefaultSettings()
	d2 := From(Vacancy{Pipeline: c.Pipeline, Substates: c.Substates, Checklist: c.Checklist, Questions: json.RawMessage("[]"), Settings: no})
	if d2.Client.Portal != nil {
		t.Fatal("From must omit the portal when the vacancy has none")
	}
	// A definition without the key encodes byte for byte as before.
	for _, ready := range Ready() {
		before, err := json.Marshal(ready.Definition)
		if err != nil {
			t.Fatal(err)
		}
		var check map[string]any
		if err := json.Unmarshal(before, &check); err != nil {
			t.Fatal(err)
		}
		if client, ok := check["client"].(map[string]any); ok {
			if _, has := client["portal"]; has {
				t.Fatalf("ready template %q must not have portal in its encoding", ready.Name)
			}
		}
	}
}

func TestDecode_UsesTheRuleOfTheBoardForNames(t *testing.T) {
	out, err := Decode(document(t, func(r map[string]any) {
		column(r, 1)["name"] = "Filtro   telefónico"
		delete(column(r, 6), "steps")
		r["substates"] = []any{"Primer \t día"}
	}), places{})
	if err != nil || out.Columns[1].Name != "Filtro telefónico" || len(out.Substates) != 0 || out.Columns[slices.IndexFunc(out.Columns, func(c Column) bool { return c.Key == "in_process" })].Steps[0] != "Primer día" {
		t.Fatalf("%+v %v", out.Columns, err)
	}
	// «Descartados» is the way out of every board.
	if _, err := Decode(document(t, func(r map[string]any) { column(r, 1)["name"] = "descartados" }), places{}); err == nil {
		t.Error("a column with the name of the exit")
	}
}
