package processtemplate

import (
	"encoding/json"
	"errors"
	"reflect"
	"slices"
	"strings"
	"testing"
)

func approvalDef() map[string]any { return map[string]any{"mode": "auto", "days": 2} }

// approving is a template with internal_validation that has approval and on_no.
func approving(t *testing.T) Definition {
	t.Helper()
	d, err := Decode(document(t, func(r map[string]any) {
		column(r, 3)["approval"] = approvalDef()
		column(r, 3)["on_no"] = to("screening")
	}), places{})
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func TestDecode_Approval(t *testing.T) {
	d := approving(t)
	if d.Columns[3].Approval == nil || *d.Columns[3].Approval != (Approval{Mode: "auto", Days: 2}) {
		t.Errorf("%+v", d.Columns[3])
	}
	if d.Columns[3].OnNo == nil || *d.Columns[3].OnNo != (OnNo{To: "screening"}) {
		t.Errorf("on_no: %+v", d.Columns[3])
	}

	for name, tc := range map[string]struct {
		change func(map[string]any)
		want   string
	}{
		"in client_approval": {func(r map[string]any) { column(r, 4)["approval"] = approvalDef() }, "columns[4].approval not_applicable"},
		"in other":           {func(r map[string]any) { column(r, 5)["approval"] = approvalDef() }, "columns[5].approval not_applicable"},
		"in a system column": {func(r map[string]any) { column(r, 1)["approval"] = approvalDef() }, "columns[1].approval not_applicable"},
		"bad mode":           {func(r map[string]any) { column(r, 3)["approval"] = map[string]any{"mode": "off", "days": 2} }, "columns[3].approval.mode invalid"},
		"no mode":            {func(r map[string]any) { column(r, 3)["approval"] = map[string]any{"days": 2} }, "columns[3].approval.mode required"},
		"no days":            {func(r map[string]any) { column(r, 3)["approval"] = map[string]any{"mode": "auto"} }, "columns[3].approval.days required"},
		"61 days":            {func(r map[string]any) { column(r, 3)["approval"] = map[string]any{"mode": "auto", "days": 61} }, "columns[3].approval.days invalid"},
		"zero days":          {func(r map[string]any) { column(r, 3)["approval"] = map[string]any{"mode": "auto", "days": 0} }, "columns[3].approval.days invalid"},
		"off is only of a vacancy": {func(r map[string]any) {
			column(r, 3)["approval"] = map[string]any{"mode": "auto", "days": 2, "off": true}
		}, "columns[3].approval.off not_allowed"},
		"on_no without approval": {func(r map[string]any) { column(r, 3)["on_no"] = to("screening") }, "columns[3].on_no invalid"},
	} {
		_, err := Decode(document(t, tc.change), places{})
		var invalid *Invalid
		if !errors.As(err, &invalid) || len(invalid.Fields) != 1 || invalid.Fields[0].Field+" "+invalid.Fields[0].Code != tc.want {
			t.Errorf("%s: %+v, want %s", name, invalid, tc.want)
		}
	}

	// Without approval a template is written as before.
	d2, err := Decode(document(t, func(r map[string]any) { column(r, 3)["approval"] = nil }), places{})
	if err != nil {
		t.Fatal(err)
	}
	if raw, _ := json.Marshal(d2); strings.Contains(string(raw), `"approval":`) {
		t.Errorf("%s", raw)
	}

	// propose mode is also valid.
	d3, err := Decode(document(t, func(r map[string]any) {
		column(r, 3)["approval"] = map[string]any{"mode": "propose", "days": 5}
		column(r, 3)["on_no"] = to("screening")
	}), places{})
	if err != nil {
		t.Fatal(err)
	}
	if d3.Columns[3].Approval.Mode != "propose" || d3.Columns[3].Approval.Days != 5 {
		t.Errorf("%+v", d3.Columns[3].Approval)
	}
}

func TestDecode_ApprovalBeforePlacement(t *testing.T) {
	// auto before placement is not applicable.
	_, err := Decode(document(t, func(r map[string]any) {
		// Remove own_2 and own_3, keep only own_1 right before in_process which is before placement.
		cols := r["columns"].([]any)
		// own_1 is at [3], own_2 at [4], own_3 at [5], in_process at [6], placement at [7]
		// We need own_1 (internal_validation) right before placement.
		// So: new, screening, screening_ok, own_1 (internal_validation), placement
		r["columns"] = append(cols[:4:4], cols[7])
		column(r, 3)["approval"] = approvalDef()
		column(r, 3)["on_no"] = to("screening")
		r["delivered_in"] = "screening_ok"
	}), places{})
	var invalid *Invalid
	if !errors.As(err, &invalid) {
		t.Fatalf("want invalid, got %v", err)
	}
	found := false
	for _, f := range invalid.Fields {
		if f.Field == "columns[3].approval" && f.Code == "not_applicable" {
			found = true
		}
	}
	if !found {
		t.Errorf("want columns[3].approval not_applicable, got %+v", invalid.Fields)
	}
}

func TestApproval_InAVacancy(t *testing.T) {
	d := approving(t)
	v := worked(d)
	validation := v.Pipeline.Stages[3].ID
	screening := v.Pipeline.Stages[1].ID
	settings := v.Settings.Columns[validation]

	if settings.Approval == nil || *settings.Approval != (Approval{Mode: "auto", Days: 2}) {
		t.Fatalf("%+v", settings.Approval)
	}
	if settings.OnNo == nil || *settings.OnNo != (OnNo{To: screening}) {
		t.Fatalf("%+v", settings.OnNo)
	}

	// Automations: approval, its return, then the client's yes.
	all := Automations(v)
	kinds := make([]string, len(all))
	for i, a := range all {
		kinds[i] = a.Kind
		if a.When != nil {
			kinds[i] += ":" + *a.When
		}
	}

	ai := slices.IndexFunc(all, func(a Automation) bool { return a.Kind == KindApproval })
	ri := slices.IndexFunc(all, func(a Automation) bool { return a.Kind == KindReturn && a.When != nil && *a.When == WhenTeamRejected })
	if ai < 0 || ri < 0 || ri != ai+1 {
		t.Fatalf("approval and its return must be together: %v", kinds)
	}
	ap := all[ai]
	if !ap.Applies || !ap.Enabled || *ap.When != WhenTeamApproved || *ap.Mode != "auto" {
		t.Errorf("approval: %+v", ap)
	}
	ret := all[ri]
	if !ret.Applies || !ret.Enabled || *ret.When != WhenTeamRejected || ret.Mode != nil {
		t.Errorf("return: %+v", ret)
	}

	// Round-trip back to a template.
	if back := From(v); !reflect.DeepEqual(back.Columns, d.Columns) {
		t.Errorf("round-trip: %+v vs %+v", back.Columns, d.Columns)
	}

	// Adjust: turn off, change mode.
	off, err := v.Settings.Adjust(validation, KindApproval, false, "")
	if err != nil || !off.Columns[validation].Approval.Off {
		t.Fatalf("off: %+v %v", off, err)
	}
	v.Settings = off
	if ap := Automations(v); ap[ai].Enabled {
		t.Error("still enabled after off")
	}

	v.Settings = off
	changed, err := v.Settings.Adjust(validation, KindApproval, true, ModePropose)
	if err != nil || changed.Columns[validation].Approval.Mode != ModePropose {
		t.Fatalf("mode change: %+v %v", changed, err)
	}

	// From: what is off does not go to a template.
	v.Settings = off
	if back := From(v).Columns[3]; back.Approval != nil || back.OnNo != nil {
		t.Errorf("an approval that is off went to a template: %+v", back)
	}
	// The next column became Placement: a yes only proposes it.
	v.Settings = worked(d).Settings
	next := worked(d)
	next.Pipeline.Stages = append(next.Pipeline.Stages[:4:4], next.Pipeline.Stages[len(next.Pipeline.Stages)-1])
	if one := Automations(next)[ai]; !one.Applies || *one.Mode != ModePropose || next.Settings.Columns[next.Pipeline.Stages[3].ID].Approval.Mode != ModeAuto {
		t.Errorf("before Placement: %+v", one)
	}

	// Remap: a replacement process has its own columns.
	original := approving(t)
	ov := worked(original)
	origValidation := ov.Pipeline.Stages[3].ID
	origScreening := ov.Pipeline.Stages[1].ID
	if moved := ov.Settings.Remap(map[string]string{origValidation: "a", origScreening: "s"}); moved.Columns["a"].Approval == nil || moved.Columns["a"].OnNo.To != "s" {
		t.Errorf("remap: %+v", moved)
	}
}

// What moves whoever waits is the answer: another rule of the column would go before it.
func TestApproval_WithoutAnotherRule(t *testing.T) {
	_, err := Decode(document(t, func(r map[string]any) {
		column(r, 3)["psychometric"], column(r, 3)["approval"], column(r, 3)["advance"] = true, approvalDef(), rule("test_finished")
	}), places{})
	var invalid *Invalid
	if !errors.As(err, &invalid) || len(invalid.Fields) != 1 || invalid.Fields[0] != (Field{Field: "columns[3].advance", Code: "not_applicable"}) {
		t.Errorf("%+v", invalid)
	}
}

func TestApproval_OnNoInInternalValidation(t *testing.T) {
	// on_no in internal_validation without approval is refused.
	_, err := Decode(document(t, func(r map[string]any) {
		column(r, 3)["on_no"] = to("screening")
	}), places{})
	var invalid *Invalid
	if !errors.As(err, &invalid) {
		t.Fatalf("want invalid, got %v", err)
	}
	for _, f := range invalid.Fields {
		if f.Field == "columns[3].on_no" && f.Code == "invalid" {
			return
		}
	}
	t.Errorf("want columns[3].on_no invalid, got %+v", invalid.Fields)
}

func TestApproval_ClientRejectedKeepsClientApproval(t *testing.T) {
	// A client_approval column still uses client_rejected for its on_no.
	d := returning(t)
	v := worked(d)
	all := Automations(v)
	for _, a := range all {
		if a.Kind == KindReturn && a.When != nil && *a.When == WhenClientRejected {
			return
		}
	}
	t.Fatal("no client_rejected return found")
}

func TestApproval_CombinedWithClientApproval(t *testing.T) {
	// A template that has approval in internal_validation and on_no in client_approval.
	d, err := Decode(document(t, func(r map[string]any) {
		column(r, 3)["approval"] = approvalDef()
		column(r, 3)["on_no"] = to("screening")
		column(r, 4)["on_no"] = to("own_1") // client_approval's no goes back to own_1
	}), places{})
	if err != nil {
		t.Fatal(err)
	}
	v := worked(d)
	all := Automations(v)
	var teamRejected, clientRejected int
	for _, a := range all {
		if a.Kind == KindReturn && a.When != nil {
			switch *a.When {
			case WhenTeamRejected:
				teamRejected++
			case WhenClientRejected:
				clientRejected++
			}
		}
	}
	if teamRejected != 1 || clientRejected != 1 {
		t.Errorf("team_rejected=%d client_rejected=%d", teamRejected, clientRejected)
	}
}
