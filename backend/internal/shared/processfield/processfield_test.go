package processfield

import (
	"encoding/json"
	"fmt"
	"reflect"
	"strings"
	"testing"
)

const (
	one = "4b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c41"
	two = "4b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c42"
)

func decoded(t *testing.T, body string) any {
	t.Helper()
	var out any
	if err := json.Unmarshal([]byte(body), &out); err != nil {
		t.Fatalf("%s: %v", body, err)
	}
	return out
}

func said(problems []Problem) string {
	out := make([]string, len(problems))
	for i, p := range problems {
		out[i] = p.Field + " " + p.Code
	}
	return strings.Join(out, ", ")
}

func TestRead_KeepsEveryTypeAsItIsWritten(t *testing.T) {
	for _, body := range []string{
		`[{"id":"` + one + `","name":"Notas","type":"text"},{"id":"` + two + `","name":"Años","type":"number"}]`,
		`[{"id":"` + one + `","name":"Sueldo","type":"money","currency":"USD"}]`,
		`[{"id":"` + one + `","name":"Ingreso","type":"date"}]`, `[{"id":"` + one + `","name":"Viaja","type":"yes_no"}]`, `[{"id":"` + one + `","name":"Perfil","type":"link"}]`,
		`[{"id":"` + one + `","name":"Cuándo","type":"choice","options":[{"id":"` + one + `","label":"Ya"},{"id":"` + two + `","label":"En un mes"}]}]`,
		`[{"id":"` + one + `","name":"INE","type":"file","formats":["pdf","image"]}]`,
	} {
		fields, problems := Read(decoded(t, body), "fields")
		if written, err := json.Marshal(fields); err != nil || string(written) != body || len(problems) > 0 {
			t.Errorf("%s\n%s %s %v", body, written, said(problems), err)
		}
	}
	if fields, problems := Read([]any{}, "fields"); fields != nil || len(problems) > 0 {
		t.Errorf("none: %v %s", fields, said(problems))
	}
}

func TestRead_WritesNamesInOneLineAndIdsInOneWay(t *testing.T) {
	fields, problems := Read(decoded(t, `[{"id":"`+strings.ToUpper(one)+`","name":"  Sueldo \n final ","type":"text"}]`), "fields")
	if len(problems) > 0 || !reflect.DeepEqual(fields, []Field{{ID: one, Name: "Sueldo final", Type: Text}}) {
		t.Errorf("%+v %s", fields, said(problems))
	}
}

func TestRead_SaysWhereAndWhatIsWrong(t *testing.T) {
	field := func(more string) string { return `[{"id":"` + one + `","name":"X",` + more + `}]` }
	options := func(labels ...string) string {
		out := make([]string, len(labels))
		for i, label := range labels {
			out[i] = fmt.Sprintf(`{"id":"4b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b%04d","label":%q}`, i, label)
		}
		return field(`"type":"choice","options":[` + strings.Join(out, ",") + `]`)
	}
	for body, want := range map[string]string{
		`"bad"`: "fields invalid",
		`null`:  "fields invalid",
		`["a"]`: "fields[0] invalid",
		`[` + strings.Repeat(`1,`, MaxFields) + `1]`: "fields too_long",
		`[{}]`:                                  "fields[0].id required, fields[0].name required, fields[0].type required",
		`[{"id":"a","name":"X","type":"text"}]`: "fields[0].id invalid",
		`[{"id":"` + one + `","name":"  ","type":"text"}]`:                                                  "fields[0].name required",
		`[{"id":"` + one + `","name":"` + strings.Repeat("ñ", 61) + `","type":"text"}]`:                     "fields[0].name too_long",
		`[{"id":"` + one + `","name":"a\u0007","type":"text"}]`:                                             "fields[0].name invalid",
		`[{"id":"` + one + `","name":"Año","type":"text"},{"id":"` + one + `","name":"AÑO","type":"text"}]`: "fields[1].id duplicate, fields[1].name duplicate",
		field(`"type":"color"`):                                   "fields[0].type invalid",
		field(`"type":"text","required":true`):                    "fields[0].required not_allowed",
		field(`"type":"text","currency":"MXN","formats":["pdf"]`): "fields[0].currency invalid, fields[0].formats invalid",
		field(`"type":"money"`):                                   "fields[0].currency required",
		field(`"type":"money","currency":"EUR"`):                  "fields[0].currency invalid",
		field(`"type":"file"`):                                    "fields[0].formats required",
		field(`"type":"file","formats":[]`):                       "fields[0].formats required",
		field(`"type":"file","formats":["pdf","txt","pdf"]`):      "fields[0].formats[1] invalid, fields[0].formats[2] duplicate",
		field(`"type":"choice"`):                                  "fields[0].options required",
		options("Ya"):                                             "fields[0].options invalid",
		options(strings.Split(strings.Repeat("a", 21), "")...):    "fields[0].options invalid",
		options("Sí", "sí", " "):                                  "fields[0].options[1].label duplicate, fields[0].options[2].label required",
	} {
		if _, problems := Read(decoded(t, body), "fields"); said(problems) != want {
			t.Errorf("%.120s\n got %s\nwant %s", body, said(problems), want)
		}
	}
}

func TestReadAsks(t *testing.T) {
	fields := []Field{{ID: one}, {ID: two}}
	for name, tc := range map[string]struct {
		column, body, want string
		asks               *Asks
	}{
		"both":                         {"own_1", `{"enter":["` + one + `"],"leave":["` + two + `"]}`, "", &Asks{Enter: []string{one}, Leave: []string{two}}},
		"only one of them":             {"new", `{"leave":["` + strings.ToUpper(two) + `"]}`, "", &Asks{Enter: []string{}, Leave: []string{two}}},
		"nothing is not asking":        {"new", `{"enter":[],"leave":[]}`, "", nil},
		"nobody comes into the first":  {"new", `{"enter":["` + one + `"]}`, "asks.enter not_applicable", nil},
		"nobody leaves the last":       {"placement", `{"leave":["` + one + `"]}`, "asks.leave not_applicable", nil},
		"one that is not there, twice": {"own_1", `{"leave":["` + one + `","a","` + one + `"]}`, "asks.leave[1] invalid, asks.leave[2] duplicate", nil},
		"not a list":                   {"own_1", `{"enter":"` + one + `","when":1}`, "asks.when not_allowed, asks.enter invalid", nil},
		"not an object":                {"own_1", `[]`, "asks invalid", nil},
	} {
		got, problems := ReadAsks(decoded(t, tc.body), "asks", tc.column, fields)
		if said(problems) != tc.want || tc.want == "" && !reflect.DeepEqual(got, tc.asks) {
			t.Errorf("%s: %+v %s", name, got, said(problems))
		}
	}
}
