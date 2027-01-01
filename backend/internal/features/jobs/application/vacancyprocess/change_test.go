package vacancyprocess

import (
	"encoding/json"
	"errors"
	"reflect"
	"slices"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/checklist"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/drafts"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/substatecatalog"
	"github.com/google/uuid"
)

// --- helpers ---

func vacancyFrom(t *testing.T, def processtemplate.Definition, vacancy uuid.UUID) (processtemplate.Vacancy, processtemplate.Copy) {
	t.Helper()
	cp := def.For(vacancy, nil)
	v := processtemplate.Vacancy{
		Pipeline: cp.Pipeline, Substates: cp.Substates, Checklist: cp.Checklist,
		Questions: def.Questions, AutoSend: cp.AutoSend, Settings: cp.Settings,
	}
	if cp.Cutoff != "" {
		v.Cutoff = &cp.Cutoff
	}
	if cp.Delivery != nil {
		v.Candidates = &cp.Delivery.Candidates
		v.BusinessDays = cp.Delivery.BusinessDays
	}
	return v, cp
}

func stepIDs(cat substatecatalog.Catalog) map[string]string {
	out := make(map[string]string, len(cat.Substates))
	for _, s := range cat.Substates {
		out[s.Name] = s.ID
	}
	return out
}

func requestBody(t *testing.T, def json.RawMessage, ids, sids map[string]string, moves []Move, confirm bool) []byte {
	t.Helper()
	body := map[string]any{"version": "v1", "definition": json.RawMessage(def), "ids": ids, "step_ids": sids}
	if moves != nil {
		mv := make([]map[string]any, len(moves))
		for i, m := range moves {
			mv[i] = map[string]any{"from": m.From, "to": m.To}
		}
		body["moves"] = mv
	}
	if confirm {
		body["confirm_impact"] = true
	}
	out, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func roundTrip(t *testing.T, v processtemplate.Vacancy, cp processtemplate.Copy, vacancy uuid.UUID) {
	t.Helper()
	def := processtemplate.From(v)
	ids := processtemplate.ColumnIDs(cp.Pipeline)
	raw, err := json.Marshal(def)
	if err != nil {
		t.Fatal(err)
	}
	body := requestBody(t, raw, ids, stepIDs(cp.Substates), nil, false)
	req, err := Decode(body)
	if err != nil {
		t.Fatalf("Decode: %v", err)
	}
	next, err := Change(vacancy, "1", v, req)
	if err != nil {
		t.Fatalf("Change: %v", err)
	}
	if !next.Pipeline.Equal(cp.Pipeline) {
		t.Errorf("pipeline:\n  got  %+v\n  want %+v", next.Pipeline.Stages, cp.Pipeline.Stages)
	}
	if !next.Catalog.Equal(cp.Substates) {
		t.Errorf("substates:\n  got  %+v\n  want %+v", next.Catalog, cp.Substates)
	}
	if !next.Checklist.Equal(cp.Checklist) {
		t.Errorf("checklist:\n  got  %+v\n  want %+v", next.Checklist, cp.Checklist)
	}
	if !slices.Equal(next.AutoSend, cp.AutoSend) {
		t.Errorf("auto_send: got %v, want %v", next.AutoSend, cp.AutoSend)
	}
	if next.Cutoff != cp.Cutoff {
		t.Errorf("cutoff: got %q, want %q", next.Cutoff, cp.Cutoff)
	}
	if !reflect.DeepEqual(next.Settings, cp.Settings) {
		t.Errorf("settings:\n  got  %+v\n  want %+v", next.Settings, cp.Settings)
	}
}

// --- Same thing in, same thing out ---

func TestChange_SameInSameOut(t *testing.T) {
	for _, ready := range processtemplate.Ready() {
		t.Run(ready.Name, func(t *testing.T) {
			vacancy := uuid.New()
			v, cp := vacancyFrom(t, ready.Definition, vacancy)
			roundTrip(t, v, cp, vacancy)
		})
	}
}

func TestChange_SameInSameOut_WithThingsOff(t *testing.T) {
	vacancy := uuid.New()
	def := processtemplate.Ready()[1].Definition
	v, _ := vacancyFrom(t, def, vacancy)
	// Clone the columns map so we don't modify cp's shared reference.
	cols := make(map[string]processtemplate.ColumnSettings, len(v.Settings.Columns))
	for k, val := range v.Settings.Columns {
		cols[k] = val
	}
	stage4 := v.Pipeline.Stages[4].ID // client_approval
	cs := cols[stage4]
	cs.OnNo = &processtemplate.OnNo{To: v.Pipeline.Stages[1].ID, Off: true}
	cols[stage4] = cs
	v.Settings.Columns = cols
	v.Settings.Client.AutoAdvance = false
	expected := processtemplate.Copy{
		Pipeline: v.Pipeline, Substates: v.Substates, Checklist: v.Checklist,
		AutoSend: v.AutoSend, Delivery: def.Delivery, Cutoff: *v.Cutoff, Settings: v.Settings,
	}
	roundTrip(t, v, expected, vacancy)
}

func TestChange_SameInSameOut_WithGoneColumns(t *testing.T) {
	vacancy := uuid.New()
	def := processtemplate.Ready()[1].Definition
	v, cp := vacancyFrom(t, def, vacancy)
	// Clone settings and add a ghost column so cp is not affected.
	cols := make(map[string]processtemplate.ColumnSettings, len(v.Settings.Columns)+1)
	for k, val := range v.Settings.Columns {
		cols[k] = val
	}
	three := 3
	cols[uuid.NewString()] = processtemplate.ColumnSettings{MaxDays: &three}
	v.Settings.Columns = cols
	roundTrip(t, v, cp, vacancy)
}

func TestChange_SameInSameOut_FactoryAndEmptySettings(t *testing.T) {
	vacancy := uuid.New()
	pipeline := pipelineconfig.Defaults(vacancy)
	v := processtemplate.Vacancy{
		Pipeline: pipeline, Substates: substatecatalog.Empty(),
		Checklist: checklist.Empty(), Questions: json.RawMessage("[]"),
		Settings: processtemplate.DefaultSettings(),
	}
	def := processtemplate.From(v)
	ids := processtemplate.ColumnIDs(pipeline)
	raw, err := json.Marshal(def)
	if err != nil {
		t.Fatal(err)
	}
	body := requestBody(t, raw, ids, map[string]string{}, nil, false)
	req, err := Decode(body)
	if err != nil {
		t.Fatal(err)
	}
	next, err := Change(vacancy, "1", v, req)
	if err != nil {
		t.Fatalf("Change: %v", err)
	}
	if !next.Pipeline.Equal(pipeline) {
		t.Errorf("pipeline mismatch")
	}
	if next.Cutoff != "" {
		t.Errorf("cutoff should be empty, got %q", next.Cutoff)
	}
}

// --- P2: ID validation ---

func TestChange_IDValidation(t *testing.T) {
	vacancy := uuid.New()
	def := processtemplate.Ready()[1].Definition
	v, cp := vacancyFrom(t, def, vacancy)
	from := processtemplate.From(v)
	raw, _ := json.Marshal(from)
	ids := processtemplate.ColumnIDs(cp.Pipeline)
	sids := stepIDs(cp.Substates)

	for name, fn := range map[string]func(map[string]string){
		"unknown id":       func(m map[string]string) { m["own_1"] = uuid.NewString() },
		"duplicate id":     func(m map[string]string) { m["own_2"] = m["own_1"] },
		"base with wrong":  func(m map[string]string) { m["screening"] = ids["screening_ok"] },
		"own with base id": func(m map[string]string) { m["own_1"] = ids["new"] },
	} {
		t.Run(name, func(t *testing.T) {
			bad := make(map[string]string, len(ids))
			for k, v := range ids {
				bad[k] = v
			}
			fn(bad)
			body := requestBody(t, raw, bad, sids, nil, false)
			req, err := Decode(body)
			if err != nil {
				t.Fatal(err)
			}
			_, err = Change(vacancy, "1", v, req)
			if !errors.Is(err, drafts.ErrInvalidRequest) {
				t.Errorf("want ErrInvalidRequest, got %v", err)
			}
		})
	}
}

// --- P2: two own columns that swap places ---

func TestChange_SwapOwnColumns(t *testing.T) {
	vacancy := uuid.New()
	def := processtemplate.Ready()[1].Definition
	v, cp := vacancyFrom(t, def, vacancy)
	from := processtemplate.From(v)

	// Swap own_1 and own_2 in the definition: exchange keys.
	from.Columns[3], from.Columns[4] = from.Columns[4], from.Columns[3]
	from.Columns[3].Key, from.Columns[4].Key = "own_1", "own_2"
	raw, _ := json.Marshal(from)
	ids := processtemplate.ColumnIDs(cp.Pipeline)
	ids["own_1"], ids["own_2"] = ids["own_2"], ids["own_1"]
	body := requestBody(t, raw, ids, stepIDs(cp.Substates), nil, false)
	req, _ := Decode(body)
	next, err := Change(vacancy, "1", v, req)
	if err != nil {
		t.Fatal(err)
	}
	// The ids followed the swap.
	if next.Pipeline.Stages[3].ID != cp.Pipeline.Stages[4].ID || next.Pipeline.Stages[4].ID != cp.Pipeline.Stages[3].ID {
		t.Errorf("ids did not swap: %v %v", next.Pipeline.Stages[3].ID, next.Pipeline.Stages[4].ID)
	}
}

// --- P2: one own column removed, another added with the same key ---

func TestChange_RemoveAndAddSameKey(t *testing.T) {
	vacancy := uuid.New()
	def := processtemplate.Ready()[1].Definition
	v, cp := vacancyFrom(t, def, vacancy)
	from := processtemplate.From(v)
	raw, _ := json.Marshal(from)
	ids := processtemplate.ColumnIDs(cp.Pipeline)
	// own_1 keeps id of old own_2, own_2 is new, own_3 keeps its id.
	newIDs := map[string]string{}
	for k, v := range ids {
		newIDs[k] = v
	}
	newIDs["own_1"] = ids["own_2"]
	delete(newIDs, "own_2") // new column
	body := requestBody(t, raw, newIDs, stepIDs(cp.Substates), nil, false)
	req, _ := Decode(body)
	next, err := Change(vacancy, "1", v, req)
	if err != nil {
		t.Fatal(err)
	}
	if next.Pipeline.Stages[3].ID != ids["own_2"] {
		t.Errorf("own_1 should map to old own_2 id")
	}
	if next.Pipeline.Stages[4].ID == ids["own_1"] || next.Pipeline.Stages[4].ID == ids["own_2"] || next.Pipeline.Stages[4].ID == ids["own_3"] {
		t.Errorf("own_2 should be a new id, got %s", next.Pipeline.Stages[4].ID)
	}
	if !slices.ContainsFunc(next.Removed, func(s string) bool { return s == ids["own_1"] }) {
		t.Error("old own_1 should be in removed")
	}
}

// --- P8: base columns are always there ---

func TestChange_BaseColumnsAlwaysRefused(t *testing.T) {
	vacancy := uuid.New()
	def := processtemplate.Ready()[0].Definition
	v, cp := vacancyFrom(t, def, vacancy)
	from := processtemplate.From(v)
	from.Columns = append(from.Columns[:1:1], from.Columns[2:]...) // drop screening
	raw, _ := json.Marshal(from)
	ids := processtemplate.ColumnIDs(cp.Pipeline)
	body := requestBody(t, raw, ids, map[string]string{}, nil, false)
	req, _ := Decode(body)
	_, err := Change(vacancy, "1", v, req)
	if err == nil {
		t.Fatal("expected error for missing base column")
	}
}

// --- P5: moves ---

func TestChange_Moves(t *testing.T) {
	vacancy := uuid.New()
	def := processtemplate.Ready()[1].Definition
	v, cp := vacancyFrom(t, def, vacancy)
	from := processtemplate.From(v)
	// Remove own_1 (index 3).
	from.Columns = append(from.Columns[:3:3], from.Columns[4:]...)
	from.DeliveredIn = "own_1" // was own_2, now own_1 after rekey
	from.Columns[3].Key, from.Columns[4].Key = "own_1", "own_2"
	raw, _ := json.Marshal(from)
	removedID := cp.Pipeline.Stages[3].ID
	ids := map[string]string{
		"new": cp.Pipeline.Stages[0].ID, "screening": cp.Pipeline.Stages[1].ID,
		"screening_ok": cp.Pipeline.Stages[2].ID, "own_1": cp.Pipeline.Stages[4].ID,
		"own_2": cp.Pipeline.Stages[5].ID, "in_process": cp.Pipeline.Stages[6].ID,
		"placement": cp.Pipeline.Stages[7].ID,
	}

	// Valid move from removed column.
	body := requestBody(t, raw, ids, stepIDs(cp.Substates), []Move{{From: removedID, To: "screening"}}, false)
	req, _ := Decode(body)
	next, err := Change(vacancy, "1", v, req)
	if err != nil {
		t.Fatalf("valid move failed: %v", err)
	}
	if len(next.Moves) != 1 || next.Moves[0].From != removedID {
		t.Errorf("moves: %+v", next.Moves)
	}

	for name, mv := range map[string][]Move{
		"from column that stays": {{From: ids["screening"], To: "new"}},
		"to placement":           {{From: removedID, To: "placement"}},
		"two from same":          {{From: removedID, To: "new"}, {From: removedID, To: "screening"}},
		"to column that is gone": {{From: removedID, To: "own_3"}},
	} {
		t.Run(name, func(t *testing.T) {
			body := requestBody(t, raw, ids, stepIDs(cp.Substates), mv, false)
			req, _ := Decode(body)
			_, err := Change(vacancy, "1", v, req)
			if !errors.Is(err, ErrInvalidMove) {
				t.Errorf("want ErrInvalidMove, got %v", err)
			}
		})
	}
}

// --- P9: step_ids ---

func TestChange_StepIDs(t *testing.T) {
	vacancy := uuid.New()
	def := processtemplate.Ready()[1].Definition
	v, cp := vacancyFrom(t, def, vacancy)
	from := processtemplate.From(v)
	raw, _ := json.Marshal(from)
	ids := processtemplate.ColumnIDs(cp.Pipeline)
	currentSubs := cp.Substates

	// Rename a step.
	at := slices.IndexFunc(from.Columns, func(c processtemplate.Column) bool { return c.Key == "in_process" })
	from.Columns[at].Steps[0] = "Propuesta"
	raw2, _ := json.Marshal(from)
	sids := map[string]string{"Propuesta": currentSubs.Substates[0].ID}
	body := requestBody(t, raw2, ids, sids, nil, false)
	req, _ := Decode(body)
	next, err := Change(vacancy, "1", v, req)
	if err != nil {
		t.Fatal(err)
	}
	if next.Catalog.Substates[0].ID != currentSubs.Substates[0].ID || next.Catalog.Substates[0].Name != "Propuesta" {
		t.Errorf("rename: %+v", next.Catalog)
	}

	// Name without id takes id of same name.
	body = requestBody(t, raw, ids, map[string]string{}, nil, false)
	req, _ = Decode(body)
	next, err = Change(vacancy, "1", v, req)
	if err != nil {
		t.Fatal(err)
	}
	for i, s := range currentSubs.Substates {
		if next.Catalog.Substates[i].ID != s.ID {
			t.Errorf("by name: %d %s != %s", i, next.Catalog.Substates[i].ID, s.ID)
		}
	}

	// Unknown step id.
	bad := map[string]string{"Oferta": uuid.NewString()}
	body = requestBody(t, raw, ids, bad, nil, false)
	req, _ = Decode(body)
	_, err = Change(vacancy, "1", v, req)
	if !errors.Is(err, drafts.ErrInvalidRequest) {
		t.Errorf("unknown step id: %v", err)
	}

	// Duplicate step id.
	dup := map[string]string{
		"Oferta":           currentSubs.Substates[0].ID,
		"Fecha de ingreso": currentSubs.Substates[0].ID,
	}
	body = requestBody(t, raw, ids, dup, nil, false)
	req, _ = Decode(body)
	_, err = Change(vacancy, "1", v, req)
	if !errors.Is(err, drafts.ErrInvalidRequest) {
		t.Errorf("duplicate step id: %v", err)
	}
}

// Each column has its own (column-questions-v1 §4): the same name is two steps, and none changes column.
func TestChange_StepsByColumn(t *testing.T) {
	vacancy := uuid.New()
	v, cp := vacancyFrom(t, processtemplate.Ready()[1].Definition, vacancy)
	from, ids := processtemplate.From(v), processtemplate.ColumnIDs(cp.Pipeline)
	oferta := cp.Substates.Of(ids["in_process"])[0]
	from.Columns[4].Steps, from.Columns[4].OnNo, from.Columns[1].Space = []string{"Oferta", "Más adelante"}, &processtemplate.OnNo{Step: "Más adelante"}, 40
	raw, _ := json.Marshal(from)
	send := func(steps any) (Next, error) {
		body, _ := json.Marshal(map[string]any{"version": "v1", "definition": json.RawMessage(raw), "ids": ids, "step_ids": steps})
		req, err := Decode(body)
		if err != nil {
			return Next{}, err
		}
		return Change(vacancy, "1", v, req)
	}
	next, err := send(map[string]any{"in_process": map[string]string{"Oferta": oferta.ID}})
	if err != nil {
		t.Fatal(err)
	}
	mine := next.Catalog.Of(ids["own_2"])
	if len(mine) != 2 || mine[0].ID == oferta.ID || next.Catalog.Of(ids["in_process"])[0] != oferta || next.Settings.Columns[ids["own_2"]].OnNo.Step != mine[1].ID || next.Settings.Columns[ids["screening"]].Space != 40 {
		t.Fatalf("%+v %+v", next.Catalog, next.Settings.Columns)
	}
	for name, steps := range map[string]any{
		"a step of another column": map[string]any{"own_2": map[string]string{"Oferta": oferta.ID}},
		"both ways at once":        map[string]any{"Oferta": oferta.ID, "own_2": map[string]string{}},
	} {
		if _, err := send(steps); !errors.Is(err, drafts.ErrInvalidRequest) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

// --- P10: cutoff ---

func TestChange_NoCutoffWhenVacancyHasNoDelivery(t *testing.T) {
	vacancy := uuid.New()
	v, _ := vacancyFrom(t, processtemplate.Ready()[0].Definition, vacancy)
	v.Cutoff = nil
	v.Candidates = nil
	def := processtemplate.From(v)
	raw, _ := json.Marshal(def)
	ids := processtemplate.ColumnIDs(v.Pipeline)
	body := requestBody(t, raw, ids, map[string]string{}, nil, false)
	req, _ := Decode(body)
	next, err := Change(vacancy, "1", v, req)
	if err != nil {
		t.Fatal(err)
	}
	if next.Cutoff != "" {
		t.Errorf("cutoff should be empty, got %q", next.Cutoff)
	}
}

// --- P11: vacancy fields are injected ---

func TestChange_VacancyFieldsInjected(t *testing.T) {
	vacancy := uuid.New()
	def := processtemplate.Ready()[1].Definition
	v, cp := vacancyFrom(t, def, vacancy)
	from := processtemplate.From(v)
	// Tamper: change delivery in the body.
	from.Delivery = &processtemplate.Delivery{Candidates: 999, BusinessDays: 60}
	raw, _ := json.Marshal(from)
	ids := processtemplate.ColumnIDs(cp.Pipeline)
	body := requestBody(t, raw, ids, stepIDs(cp.Substates), nil, false)
	req, _ := Decode(body)
	next, err := Change(vacancy, "1", v, req)
	if err != nil {
		t.Fatal(err)
	}
	// Settings must keep the vacancy's delivery, not the tampered one.
	if next.Settings.Client != cp.Settings.Client {
		t.Errorf("client settings changed")
	}
}

// --- P12: off things stay ---

func TestChange_OffThingsStay(t *testing.T) {
	vacancy := uuid.New()
	def := processtemplate.Ready()[1].Definition
	v, cp := vacancyFrom(t, def, vacancy)
	stageID := cp.Pipeline.Stages[4].ID // client_approval
	// Clone and add an off on_no manually.
	cols := make(map[string]processtemplate.ColumnSettings, len(v.Settings.Columns))
	for k, val := range v.Settings.Columns {
		cols[k] = val
	}
	cs := cols[stageID]
	cs.OnNo = &processtemplate.OnNo{To: cp.Pipeline.Stages[1].ID, Off: true}
	cols[stageID] = cs
	v.Settings.Columns = cols

	from := processtemplate.From(v)
	raw, _ := json.Marshal(from)
	ids := processtemplate.ColumnIDs(cp.Pipeline)
	body := requestBody(t, raw, ids, stepIDs(cp.Substates), nil, false)
	req, _ := Decode(body)
	next, err := Change(vacancy, "1", v, req)
	if err != nil {
		t.Fatal(err)
	}
	onno := next.Settings.Columns[stageID].OnNo
	if onno == nil || !onno.Off {
		t.Errorf("off on_no should be preserved: %+v", onno)
	}
}

// --- Decode ---

func TestDecode_Strict(t *testing.T) {
	for _, raw := range []string{
		"",
		"null",
		"[]",
		`{"definition":{}}`, // missing ids and step_ids
		`{"definition":{},"ids":{},"step_ids":{},"extra":1}`, // unknown key
	} {
		if _, err := Decode([]byte(raw)); !errors.Is(err, drafts.ErrInvalidRequest) {
			t.Errorf("%q: want ErrInvalidRequest, got %v", raw, err)
		}
	}
}

// --- Impact ---

func TestImpact_OccupiedWithoutMoves(t *testing.T) {
	vacancy := uuid.New()
	def := processtemplate.Ready()[1].Definition
	v, cp := vacancyFrom(t, def, vacancy)
	from := processtemplate.From(v)
	from.Columns = append(from.Columns[:3:3], from.Columns[4:]...)
	from.DeliveredIn = "own_1"
	from.Columns[3].Key, from.Columns[4].Key = "own_1", "own_2"
	raw, _ := json.Marshal(from)
	removedID := cp.Pipeline.Stages[3].ID
	ids := map[string]string{
		"new": cp.Pipeline.Stages[0].ID, "screening": cp.Pipeline.Stages[1].ID,
		"screening_ok": cp.Pipeline.Stages[2].ID, "own_1": cp.Pipeline.Stages[4].ID,
		"own_2": cp.Pipeline.Stages[5].ID, "in_process": cp.Pipeline.Stages[6].ID,
		"placement": cp.Pipeline.Stages[7].ID,
	}
	body := requestBody(t, raw, ids, stepIDs(cp.Substates), nil, false)
	req, _ := Decode(body)
	next, err := Change(vacancy, "1", v, req)
	if err != nil {
		t.Fatal(err)
	}
	people := []pipelineconfig.Participation{
		{ID: "p1", Candidate: pipelineconfig.Candidate{ID: "c1", FullName: "Ana"}, StageID: removedID},
	}
	result, err := Impact(cp.Pipeline, next, people)
	var occ *pipelineconfig.Occupied
	if !errors.As(err, &occ) || len(occ.StageIDs) != 1 || occ.StageIDs[0] != removedID {
		t.Fatalf("want Occupied, got %v %+v", err, occ)
	}
	if len(result.Moves) != 1 || result.Moves[0].People[0].Candidate.FullName != "Ana" {
		t.Errorf("moves info: %+v", result.Moves)
	}
}

func TestImpact_WithMovesAndRecovery(t *testing.T) {
	vacancy := uuid.New()
	def := processtemplate.Ready()[1].Definition
	v, cp := vacancyFrom(t, def, vacancy)
	from := processtemplate.From(v)
	from.Columns = append(from.Columns[:3:3], from.Columns[4:]...)
	from.DeliveredIn = "own_1"
	from.Columns[3].Key, from.Columns[4].Key = "own_1", "own_2"
	raw, _ := json.Marshal(from)
	removedID := cp.Pipeline.Stages[3].ID
	screeningID := cp.Pipeline.Stages[1].ID
	ids := map[string]string{
		"new": cp.Pipeline.Stages[0].ID, "screening": cp.Pipeline.Stages[1].ID,
		"screening_ok": cp.Pipeline.Stages[2].ID, "own_1": cp.Pipeline.Stages[4].ID,
		"own_2": cp.Pipeline.Stages[5].ID, "in_process": cp.Pipeline.Stages[6].ID,
		"placement": cp.Pipeline.Stages[7].ID,
	}
	body := requestBody(t, raw, ids, stepIDs(cp.Substates), []Move{{From: removedID, To: "screening"}}, false)
	req, _ := Decode(body)
	next, err := Change(vacancy, "1", v, req)
	if err != nil {
		t.Fatal(err)
	}
	people := []pipelineconfig.Participation{
		{ID: "p1", Candidate: pipelineconfig.Candidate{ID: "c1", FullName: "Ana"}, StageID: removedID},
		{ID: "p2", Candidate: pipelineconfig.Candidate{ID: "c2", FullName: "Luis"}, StageID: screeningID, PreviousStageID: removedID},
	}
	result, err := Impact(cp.Pipeline, next, people)
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Moves) != 1 || result.Moves[0].People[0].Candidate.FullName != "Ana" {
		t.Errorf("moves: %+v", result.Moves)
	}
	if len(result.Recovery) != 1 || result.Recovery[0].ParticipationID != "p2" {
		t.Errorf("recovery: %+v", result.Recovery)
	}
	if !result.TouchesPeople {
		t.Error("should touch people")
	}
}

// saveSame sends back what was read, without touching anything.
func saveSame(t *testing.T, vacancy uuid.UUID, v processtemplate.Vacancy) (Next, error) {
	t.Helper()
	def, err := json.Marshal(processtemplate.From(v))
	if err != nil {
		t.Fatal(err)
	}
	req, err := Decode(requestBody(t, def, processtemplate.ColumnIDs(v.Pipeline), stepIDs(v.Substates), nil, false))
	if err != nil {
		t.Fatal(err)
	}
	return Change(vacancy, "v1", v, req)
}

func TestChange_WhatIsNotOfItNeverStopsIt(t *testing.T) {
	vacancy := uuid.New()
	v, _ := vacancyFrom(t, processtemplate.Ready()[1].Definition, vacancy)
	v.BusinessDays = 0 // the date already passed
	v.Checklist.Criteria = append(slices.Clone(v.Checklist.Criteria), checklist.Criterion{ID: uuid.NewString(), Kind: "screening_answer", Label: "De una pregunta que ya no está", Importance: "required",
		Params: json.RawMessage(`{"question_id":"` + uuid.NewString() + `","accepted_option_ids":["` + uuid.NewString() + `"]}`)})
	next, err := saveSame(t, vacancy, v)
	if err != nil {
		t.Fatalf("it could not be saved: %v", err)
	}
	if !reflect.DeepEqual(next.Checklist, v.Checklist) || !next.Pipeline.Equal(v.Pipeline) {
		t.Errorf("something else changed:\n%+v\n%+v", next.Checklist, v.Checklist)
	}
}

// Nobody takes away what they were never shown: a rule that waits for an answer that this vacancy does not mark yet.
func TestChange_ARuleThatSleepsStays(t *testing.T) {
	vacancy := uuid.New()
	v, _ := vacancyFrom(t, processtemplate.Ready()[1].Definition, vacancy)
	first := v.Pipeline.Stages[0].ID
	sleeping := &processtemplate.Advance{When: "answers_wanted", Mode: "auto"}
	settings := v.Settings.Columns[first]
	settings.Advance = sleeping
	v.Settings.Columns[first] = settings
	if shown := processtemplate.From(v); shown.Columns[0].Advance != nil {
		t.Fatal("it was shown")
	}
	next, err := saveSame(t, vacancy, v)
	if err != nil {
		t.Fatal(err)
	}
	if got := next.Settings.Columns[first].Advance; !reflect.DeepEqual(got, sleeping) {
		t.Errorf("it was lost: %+v", got)
	}
}

// Somebody has to choose where some go, and it still says whom else it touches.
func TestImpact_SaysTheRestWhileAPlaceIsMissing(t *testing.T) {
	vacancy := uuid.New()
	v, _ := vacancyFrom(t, processtemplate.Ready()[1].Definition, vacancy)
	ids := processtemplate.ColumnIDs(v.Pipeline)
	gone := ids["own_1"]
	def := processtemplate.From(v)
	def.Columns = slices.DeleteFunc(def.Columns, func(c processtemplate.Column) bool { return c.Key == "own_1" })
	purpose := "other"
	def.Columns = slices.Insert(def.Columns, 1, processtemplate.Column{Key: "own_1", Name: "Referencias", Purpose: &purpose})
	delete(ids, "own_1")
	raw, _ := json.Marshal(def)
	req, err := Decode(requestBody(t, raw, ids, stepIDs(v.Substates), nil, false))
	if err != nil {
		t.Fatal(err)
	}
	next, err := Change(vacancy, "v1", v, req)
	if err != nil {
		t.Fatal(err)
	}
	nobody := map[string]bool{}
	result, err := Impact(v.Pipeline, next, []pipelineconfig.Participation{
		{ID: "a", Candidate: pipelineconfig.Candidate{ID: "ca", FullName: "Mariana"}, StageID: gone, Reached: nobody, Marked: nobody},
		{ID: "b", Candidate: pipelineconfig.Candidate{ID: "cb", FullName: "Diego"}, StageID: ids["in_process"], Reached: map[string]bool{ids["new"]: true, ids["screening"]: true, ids["screening_ok"]: true}, Marked: nobody},
	})
	var occupied *pipelineconfig.Occupied
	if !errors.As(err, &occupied) || !slices.Equal(occupied.StageIDs, []string{gone}) {
		t.Fatalf("want occupied, got %v", err)
	}
	if len(result.Moves) != 1 || result.Moves[0].People[0].ID != "a" || !result.TouchesPeople {
		t.Errorf("moves: %+v", result.Moves)
	}
	if !slices.ContainsFunc(result.NotApplicable, func(n pipelineconfig.NotApplicable) bool {
		return n.ParticipationID == "b" && next.ColumnKeys[n.StageID] == "own_1"
	}) {
		t.Errorf("the rest was not said: %+v", result.NotApplicable)
	}
}
