package processtemplate

import (
	"encoding/json"
	"errors"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
)

func to(key any) map[string]any { return map[string]any{"to": key} }

// returning is the template of an agency whose client decides: their no takes people back to Screening.
func returning(t *testing.T) Definition {
	t.Helper()
	d, err := Decode(document(t, func(r map[string]any) { column(r, 4)["on_no"] = to("screening") }), places{})
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func TestDecode_OnNo(t *testing.T) {
	if d := returning(t); d.Columns[4].OnNo == nil || *d.Columns[4].OnNo != (OnNo{To: "screening"}) {
		t.Errorf("%+v", d.Columns[4])
	}
	for name, tc := range map[string]struct {
		change func(map[string]any)
		want   string
	}{
		"the client does not answer there": {func(r map[string]any) { column(r, 5)["on_no"] = to("screening") }, "columns[5].on_no invalid"},
		"a column of the system":           {func(r map[string]any) { column(r, 1)["on_no"] = to("new") }, "columns[1].on_no invalid"},
		"itself":                           {func(r map[string]any) { column(r, 4)["on_no"] = to(column(r, 4)["key"]) }, "columns[4].on_no.to invalid"},
		"a later one":                      {func(r map[string]any) { column(r, 4)["on_no"] = to("in_process") }, "columns[4].on_no.to invalid"},
		"one that is not there":            {func(r map[string]any) { column(r, 4)["on_no"] = to("own_9") }, "columns[4].on_no.to invalid"},
		"nowhere":                          {func(r map[string]any) { column(r, 4)["on_no"] = map[string]any{} }, "columns[4].on_no.to required"},
		"not an object":                    {func(r map[string]any) { column(r, 4)["on_no"] = "screening" }, "columns[4].on_no invalid"},
		"off is only of a vacancy":         {func(r map[string]any) { column(r, 4)["on_no"] = map[string]any{"to": "screening", "off": true} }, "columns[4].on_no.off not_allowed"},
	} {
		_, err := Decode(document(t, tc.change), places{})
		var invalid *Invalid
		if !errors.As(err, &invalid) || len(invalid.Fields) != 1 || invalid.Fields[0].Field+" "+invalid.Fields[0].Code != tc.want {
			t.Errorf("%s: %+v, want %s", name, invalid, tc.want)
		}
	}
	// Without it a template is written as before.
	d, err := Decode(document(t, func(r map[string]any) { column(r, 4)["on_no"] = nil }), places{})
	if err != nil {
		t.Fatal(err)
	}
	if raw, _ := json.Marshal(d); strings.Contains(string(raw), "on_no") {
		t.Errorf("%s", raw)
	}
}

func TestReturn_InAVacancy(t *testing.T) {
	d := returning(t)
	v := worked(d)
	approval, screening := v.Pipeline.Stages[4].ID, v.Pipeline.Stages[1].ID
	if got := v.Settings.Columns[approval].OnNo; got == nil || *got != (OnNo{To: screening}) {
		t.Fatalf("%+v", got)
	}
	way := func(v Vacancy) Automation {
		t.Helper()
		all := Automations(v)
		i := slices.IndexFunc(all, func(a Automation) bool { return a.Kind == KindReturn })
		if i < 1 || all[i-1].StageID != all[i].StageID || all[i-1].Kind != KindAdvance {
			t.Fatalf("not after the yes of the same column: %+v", all)
		}
		return all[i]
	}
	if one := way(v); !one.Applies || !one.Enabled || *one.When != WhenClientRejected || *one.NextName != "Screening" || one.Mode != nil {
		t.Errorf("%+v", one)
	}
	if back := From(v); !reflect.DeepEqual(back.Columns, d.Columns) {
		t.Errorf("%+v", back.Columns)
	}

	off, err := v.Settings.Adjust(approval, KindReturn, false, "")
	if err != nil || !off.Columns[approval].OnNo.Off || v.Settings.Columns[approval].OnNo.Off {
		t.Fatalf("%+v %v", off, err)
	}
	if _, err := v.Settings.Adjust(approval, KindReturn, true, ModeAuto); !errors.Is(err, ErrNoAutomation) {
		t.Errorf("it has no mode: %v", err)
	}
	if _, err := v.Settings.Adjust(screening, KindReturn, true, ""); !errors.Is(err, ErrNoAutomation) {
		t.Errorf("another column has none: %v", err)
	}
	was := v.Settings
	v.Settings = off
	if way(v).Enabled || From(v).Columns[4].OnNo != nil {
		t.Error("what is off does not go to a template")
	}

	// The column where they went back to was taken away.
	v.Settings = was
	v.Pipeline.Stages = slices.DeleteFunc(slices.Clone(v.Pipeline.Stages), func(s pipelineconfig.Stage) bool { return s.ID == screening })
	if one := way(v); one.Applies || one.NextName != nil {
		t.Errorf("%+v", one)
	}

	// A replacement process has its own columns.
	if moved := was.Remap(map[string]string{approval: "a", screening: "s"}); moved.Columns["a"].OnNo.To != "s" {
		t.Errorf("%+v", moved)
	}
	if moved := was.Remap(map[string]string{approval: "a"}); moved.Columns["a"].OnNo != nil || was.Columns[approval].OnNo == nil {
		t.Errorf("%+v", moved)
	}
}
