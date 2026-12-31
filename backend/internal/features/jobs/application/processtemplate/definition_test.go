package processtemplate

import (
	"encoding/json"
	"errors"
	"reflect"
	"strings"
	"testing"
)

type places struct{ err error }

func (p places) CountryExists(code string) (bool, error)         { return code == "MX", p.err }
func (p places) StateExists(country, state string) (bool, error) { return state == "MX-NLE", p.err }

const (
	question  = "0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"
	option    = "1b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"
	other     = "2b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"
	criterion = "3b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"
)

// document is the approval one, as somebody would write it, changed in one place.
func document(t *testing.T, change func(root map[string]any)) []byte {
	t.Helper()
	raw, err := json.Marshal(Ready()[1].Definition)
	if err != nil {
		t.Fatal(err)
	}
	var root map[string]any
	if err := json.Unmarshal(raw, &root); err != nil {
		t.Fatal(err)
	}
	if change != nil {
		change(root)
	}
	if raw, err = json.Marshal(root); err != nil {
		t.Fatal(err)
	}
	return raw
}

func column(root map[string]any, i int) map[string]any {
	return root["columns"].([]any)[i].(map[string]any)
}
func part(root map[string]any, name string) map[string]any {
	return root[name].(map[string]any)
}
func choice() []any {
	return []any{map[string]any{"id": question, "type": "single_choice_informative", "prompt": "¿Puedes rolar turnos?", "options": []any{map[string]any{"id": option, "label": "Sí"}, map[string]any{"id": other, "label": "No"}}}}
}
func asks(accepted, about string) []any {
	return []any{map[string]any{"id": criterion, "label": "Rola turnos", "importance": "required", "kind": "screening_answer", "params": map[string]any{"question_id": about, "accepted_option_ids": []any{accepted}}}}
}
func text(n int) string { return strings.Repeat("ñ", n) }

func TestReady_AreWhatSomebodyCouldWrite(t *testing.T) {
	for _, ready := range Ready() {
		raw, err := json.Marshal(ready.Definition)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := Name(ready.Name); err != nil {
			t.Error(ready.Name, err)
		}
		back, err := Decode(raw, places{})
		if err != nil {
			t.Fatalf("%s: %+v", ready.Name, err)
		}
		if !reflect.DeepEqual(back, ready.Definition) {
			t.Errorf("%s changed when it was read again:\n%+v\n%+v", ready.Name, back, ready.Definition)
		}
	}
}

func TestDecode_TakesTheLimits(t *testing.T) {
	for name, change := range map[string]func(map[string]any){
		"as it is": nil,
		"no own columns": func(r map[string]any) {
			r["columns"] = append(r["columns"].([]any)[:3:3], r["columns"].([]any)[6:]...)
			r["delivered_in"] = "in_process"
		},
		"own before screening": func(r map[string]any) { c := r["columns"].([]any); c[1], c[3] = c[3], c[1] },
		"a long name":          func(r map[string]any) { column(r, 1)["name"] = text(40) },
		"60 days in a column":  func(r map[string]any) { column(r, 0)["max_days"] = 60 },
		"delivered at the end": func(r map[string]any) { r["delivered_in"] = "placement" },
		"no delivery":          func(r map[string]any) { r["delivery"] = nil },
		"the most of delivery": func(r map[string]any) { r["delivery"] = map[string]any{"candidates": 999, "business_days": 60} },
		"messages with lines": func(r map[string]any) {
			part(r, "client")["message"] = "Hola,\r\n\r\nte comparto a tres personas."
			part(r, "interview")["message"] = text(1000)
		},
		"720 minutes in person": func(r map[string]any) {
			part(r, "interview")["minutes"] = 720
			part(r, "interview")["mode"] = "in_person"
		},
		"an interview in a column": func(r map[string]any) {
			column(r, 1)["interview"] = map[string]any{"with": "recruiter", "minutes": 20, "mode": "phone", "message": nil}
		},
		"two columns with interviews": func(r map[string]any) {
			column(r, 1)["interview"] = map[string]any{"with": "recruiter", "minutes": 20, "mode": "phone", "message": nil}
			column(r, 5)["interview"] = map[string]any{"with": "client", "minutes": 45, "mode": "video", "message": "Te comparto."}
		},
		"both in an own column": func(r map[string]any) {
			column(r, 3)["interview"] = map[string]any{"with": "both", "minutes": 60, "mode": "in_person", "message": nil}
		},
		"questions and what they must answer": func(r map[string]any) { r["questions"] = choice(); r["checklist"] = asks(option, question) },
		"a portal in the client": func(r map[string]any) {
			part(r, "client")["portal"] = map[string]any{"progress": true, "people": false, "agreements": true, "documents": true, "times": false}
		},
		"a portal that is null": func(r map[string]any) { part(r, "client")["portal"] = nil },
		"a place that exists": func(r map[string]any) {
			r["checklist"] = []any{map[string]any{"id": criterion, "label": "Vive cerca", "importance": "desirable", "kind": "location", "params": map[string]any{"country": "MX", "states": []any{"MX-NLE"}}}}
		},
	} {
		if _, err := Decode(document(t, change), places{}); err != nil {
			var invalid *Invalid
			errors.As(err, &invalid)
			t.Errorf("%s: %+v", name, invalid)
		}
	}
}

func TestDecode_SaysWhatIsWrongAndWhere(t *testing.T) {
	for name, tc := range map[string]struct {
		change func(map[string]any)
		want   string
	}{
		"another version":           {func(r map[string]any) { r["schema_version"] = 2 }, "schema_version invalid"},
		"an unknown key":            {func(r map[string]any) { r["salary"] = 1 }, "salary not_allowed"},
		"one in a column":           {func(r map[string]any) { column(r, 2)["id"] = "x" }, "columns[2].id not_allowed"},
		"one in the client":         {func(r map[string]any) { part(r, "client")["contact"] = true }, "client.contact not_allowed"},
		"nothing about the client":  {func(r map[string]any) { delete(r, "client") }, "client required"},
		"a missing column":          {func(r map[string]any) { r["columns"] = append(r["columns"].([]any)[:1:1], r["columns"].([]any)[2:]...) }, "columns invalid"},
		"placement in the middle":   {func(r map[string]any) { c := r["columns"].([]any); c[6], c[7] = c[7], c[6] }, "columns invalid"},
		"the same column twice":     {func(r map[string]any) { column(r, 4)["key"] = "own_1" }, "columns[4].key duplicate"},
		"a fourth own one":          {func(r map[string]any) { column(r, 3)["key"] = "own_4" }, "columns[3].key invalid"},
		"no name":                   {func(r map[string]any) { column(r, 1)["name"] = "  " }, "columns[1].name required"},
		"a name too long":           {func(r map[string]any) { column(r, 1)["name"] = text(41) }, "columns[1].name too_long"},
		"a repeated name":           {func(r map[string]any) { column(r, 1)["name"] = "SCREENING ok" }, "columns[2].name duplicate"},
		"an own one for nothing":    {func(r map[string]any) { column(r, 3)["purpose"] = nil }, "columns[3].purpose invalid"},
		"a purpose where it is not": {func(r map[string]any) { column(r, 1)["purpose"] = "other" }, "columns[1].purpose not_allowed"},
		"a checklist for the new":   {func(r map[string]any) { column(r, 0)["checklist"] = true }, "columns[0].checklist not_allowed"},
		"a test for who was hired":  {func(r map[string]any) { column(r, 7)["psychometric"] = true }, "columns[7].psychometric not_allowed"},
		"a time for who was hired":  {func(r map[string]any) { column(r, 7)["max_days"] = 3 }, "columns[7].max_days not_allowed"},
		"61 days":                   {func(r map[string]any) { column(r, 1)["max_days"] = 61 }, "columns[1].max_days invalid"},
		"half a day":                {func(r map[string]any) { column(r, 1)["max_days"] = 0.5 }, "definition invalid"},
		"delivered when they apply": {func(r map[string]any) { r["delivered_in"] = "new" }, "delivered_in invalid"},
		"delivered nowhere":         {func(r map[string]any) { r["columns"] = append(r["columns"].([]any)[:4:4], r["columns"].([]any)[5:]...) }, "delivered_in invalid"},
		"a repeated step":           {func(r map[string]any) { r["substates"] = []any{"Oferta", "oferta"} }, "substates[1] duplicate"},
		"51 steps":                  {func(r map[string]any) { r["substates"] = make([]any, 51) }, "substates too_long"},
		"no candidates":             {func(r map[string]any) { part(r, "delivery")["candidates"] = 0 }, "delivery.candidates invalid"},
		"1000 candidates":           {func(r map[string]any) { part(r, "delivery")["candidates"] = 1000 }, "delivery.candidates invalid"},
		"no days to answer":         {func(r map[string]any) { part(r, "client")["days"] = 0 }, "client.days invalid"},
		"a message too long":        {func(r map[string]any) { part(r, "client")["message"] = text(2001) }, "client.message too_long"},
		"four minutes":              {func(r map[string]any) { part(r, "interview")["minutes"] = 4 }, "interview.minutes invalid"},
		"an interview by telegram":  {func(r map[string]any) { part(r, "interview")["mode"] = "telegram" }, "interview.mode invalid"},
		"people without progress": {func(r map[string]any) {
			part(r, "client")["portal"] = map[string]any{"progress": false, "people": true, "agreements": true, "documents": true, "times": false}
		}, "client.portal.people invalid"},
		"an unknown key in portal": {func(r map[string]any) {
			part(r, "client")["portal"] = map[string]any{"progress": true, "people": false, "agreements": true, "documents": true, "times": false, "chat": true}
		}, "client.portal.chat not_allowed"},
		"a portal that is not an object": {func(r map[string]any) { part(r, "client")["portal"] = true }, "client.portal invalid"},
		"a portal missing a field":       {func(r map[string]any) { part(r, "client")["portal"] = map[string]any{"progress": true} }, "client.portal.people required"},
		"interview in placement": {func(r map[string]any) {
			column(r, 7)["interview"] = map[string]any{"with": "client", "minutes": 45, "mode": "video", "message": nil}
		}, "columns[7].interview not_applicable"},
		"interview with nobody": {func(r map[string]any) {
			column(r, 1)["interview"] = map[string]any{"with": "nobody", "minutes": 20, "mode": "phone", "message": nil}
		}, "columns[1].interview.with invalid"},
		"interview too short": {func(r map[string]any) {
			column(r, 1)["interview"] = map[string]any{"with": "recruiter", "minutes": 4, "mode": "phone", "message": nil}
		}, "columns[1].interview.minutes invalid"},
		"interview bad mode": {func(r map[string]any) {
			column(r, 1)["interview"] = map[string]any{"with": "recruiter", "minutes": 20, "mode": "telegram", "message": nil}
		}, "columns[1].interview.mode invalid"},
		"interview message too long": {func(r map[string]any) {
			column(r, 1)["interview"] = map[string]any{"with": "recruiter", "minutes": 20, "mode": "phone", "message": text(1001)}
		}, "columns[1].interview.message too_long"},
		"a question with one option": {func(r map[string]any) {
			q := choice()
			q[0].(map[string]any)["options"] = q[0].(map[string]any)["options"].([]any)[:1]
			r["questions"] = q
		}, "questions invalid"},
		"an answer of nobody": {func(r map[string]any) { r["checklist"] = asks(option, question) }, "checklist[0]"},
		"a place that is not": {func(r map[string]any) {
			r["checklist"] = []any{map[string]any{"id": criterion, "label": "Vive cerca", "importance": "desirable", "kind": "location", "params": map[string]any{"country": "ZZ", "states": []any{}}}}
		}, "checklist[0]"},
	} {
		_, err := Decode(document(t, tc.change), places{})
		var invalid *Invalid
		if !errors.As(err, &invalid) {
			t.Errorf("%s: %v", name, err)
			continue
		}
		said := []string{}
		for _, field := range invalid.Fields {
			said = append(said, field.Field+" "+field.Code)
		}
		if !strings.Contains(strings.Join(said, "; ")+";", tc.want) {
			t.Errorf("%s: want %q, got %v", name, tc.want, said)
		}
	}
	for _, raw := range []string{"", "null", "[]", `{"columns":`, `{"columns":[],"columns":[]}`, strings.Replace(string(document(t, nil)), "Screening OK", `Screening \u0000`, 1)} {
		var invalid *Invalid
		if _, err := Decode([]byte(raw), places{}); !errors.As(err, &invalid) {
			t.Errorf("%q: %v", raw, err)
		}
	}
}

func TestDecode_AFailureOfTheCatalogIsNotTheirMistake(t *testing.T) {
	down := errors.New("no database")
	_, err := Decode(document(t, func(r map[string]any) {
		r["checklist"] = []any{map[string]any{"id": criterion, "label": "Vive cerca", "importance": "desirable", "kind": "location", "params": map[string]any{"country": "MX", "states": []any{}}}}
	}), places{err: down})
	if !errors.Is(err, down) {
		t.Fatal(err)
	}
}

func TestDecode_CleansWhatIsWritten(t *testing.T) {
	out, err := Decode(document(t, func(r map[string]any) {
		column(r, 1)["name"] = "  Filtro  "
		part(r, "client")["message"] = " Hola,\r\nte escribo. "
		part(r, "interview")["message"] = "   "
	}), places{})
	if err != nil {
		t.Fatal(err)
	}
	if out.Columns[1].Name != "Filtro" || *out.Client.Message != "Hola,\nte escribo." || out.Interview.Message != nil {
		t.Errorf("%+v %+v %+v", out.Columns[1], *out.Client.Message, out.Interview)
	}
}

func TestName(t *testing.T) {
	if name, err := Name("  Volumen "); err != nil || name != "Volumen" {
		t.Error(name, err)
	}
	for _, raw := range []string{"", " ", text(61), "a\nb"} {
		if _, err := Name(raw); err == nil {
			t.Errorf("%q", raw)
		}
	}
	if _, err := Name(text(60)); err != nil {
		t.Error(err)
	}
}

func TestSame(t *testing.T) {
	if !Same([]byte(`{"a":1,"b":[1,2]}`), []byte(`{ "b": [1, 2], "a": 1 }`)) || Same([]byte(`{"b":[1,2]}`), []byte(`{"b":[2,1]}`)) || Same([]byte(`{`), []byte(`{`)) {
		t.Fail()
	}
}
