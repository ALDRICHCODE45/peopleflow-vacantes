package application

import (
	"bytes"
	"encoding/json"
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"
)

const (
	idA = "01a00000-0000-7000-8000-00000000000a"
	idB = "01a00000-0000-7000-8000-00000000000b"
)

var testNow = time.Date(2027, 1, 5, 16, 0, 0, 0, time.UTC)

func lenient(raw []byte) (any, error) { var v any; return v, json.Unmarshal(raw, &v) }

func body(replace ...string) []byte {
	base := `{"batch_id":"` + idA + `","client_id":"` + idB + `","contact_ids":["` + idB + `","` + idA + `"],"message":" Hola, Laura. ","due_at":"2027-01-08T23:00:00-06:00","target_stage_id":null,"consent_basis":"candidate_informed","share":{"cv":true,"salary":false,"contact":false},"candidates":[{"participation_id":"` + idB + `","recruiter_note":"Es directa.\nSu equipo la sigue.","can_start":null,"expected_salary":null,"checklist":null},{"participation_id":"` + idA + `","recruiter_note":"  ","can_start":" en 2 semanas ","expected_salary":{"amount":3200000,"currency":"MXN","period":"monthly"},"checklist":[]}]}`
	return []byte(strings.NewReplacer(replace...).Replace(base))
}

func TestDecodeBatch_NormalizesAndDropsWhatIsNotShared(t *testing.T) {
	batch, err := DecodeBatch(body(), lenient, testNow)
	if err != nil {
		t.Fatal(err)
	}
	if batch.Message != "Hola, Laura." || batch.DueAt.Format(time.RFC3339) != "2027-01-09T05:00:00Z" {
		t.Fatalf("message %q due %v", batch.Message, batch.DueAt)
	}
	first := batch.Candidates[0]
	if first.ParticipationID.String() != idA || batch.ContactIDs[0].String() != idA {
		t.Fatal("candidates and contacts must be in id order")
	}
	if first.Salary != nil || first.Note != nil || *first.CanStart != "en 2 semanas" {
		t.Fatalf("salary not shared must be dropped, blank note is no note: %+v", first)
	}
}

func TestDecodeBatch_RefusesNamingEveryField(t *testing.T) {
	long := strings.Repeat("ñ", 2001)
	for _, tc := range []struct {
		name    string
		replace []string
		want    []Field
	}{
		{"past due date", []string{"2027-01-08", "2027-01-04"}, []Field{{"due_at", "invalid"}}},
		{"empty message", []string{" Hola, Laura. ", "  "}, []Field{{"message", "required"}}},
		{"long message", []string{" Hola, Laura. ", long}, []Field{{"message", "too_long"}}},
		{"control character", []string{"Hola, Laura", `Hola\u0007`}, []Field{{"message", "invalid"}}},
		{"no contacts", []string{`["` + idB + `","` + idA + `"]`, `[]`}, []Field{{"contact_ids", "required"}}},
		{"repeated contact", []string{`["` + idB + `","` + idA + `"]`, `["` + idA + `","` + idA + `"]`}, []Field{{"contact_ids", "invalid"}}},
		{"unknown consent", []string{"candidate_informed", "legitimate_interest"}, []Field{{"consent_basis", "invalid"}}},
		{"salary needs explicit consent", []string{`"salary":false`, `"salary":true`}, []Field{{"consent_basis", "invalid"}}},
		{"missing share", []string{`"share":{"cv":true,"salary":false,"contact":false},`, ``}, []Field{{"share", "required"}}},
		{"partial share", []string{`"cv":true,`, ``}, []Field{{"share", "required"}}},
		{"repeated candidate", []string{`{"participation_id":"` + idB, `{"participation_id":"` + idA}, []Field{{"candidates[1].participation_id", "invalid"}}},
		{"odd salary", []string{`"MXN"`, `"EUR"`}, []Field{{"candidates[1].expected_salary", "invalid"}}},
		{"odd checklist", []string{`"checklist":[]`, `"checklist":[{"id":"` + idA + `","result":"partial","share_note":false}]`}, []Field{{"candidates[1].checklist[0]", "invalid"}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, err := DecodeBatch(body(tc.replace...), lenient, testNow)
			var invalid *Invalid
			if !errors.As(err, &invalid) || !reflect.DeepEqual(invalid.Fields, tc.want) {
				t.Fatalf("got %v %+v, want %+v", err, invalid, tc.want)
			}
		})
	}
	salary := body(`"salary":false`, `"salary":true`, "candidate_informed", "explicit_consent", `{"amount":3200000,"currency":"MXN","period":"monthly"}`, "null")
	var invalid *Invalid
	if _, err := DecodeBatch(salary, lenient, testNow); !errors.As(err, &invalid) || invalid.Fields[0].Field != "share.salary" {
		t.Fatalf("sharing a salary nobody typed: %v", err)
	}
}

// The browser cannot say who a candidate is: any extra key refuses the request.
func TestDecodeBatch_RefusesCandidateData(t *testing.T) {
	for _, extra := range []string{`"full_name":"Otra"`, `"email":"a@b.example"`, `"phone":"1"`, `"cv_version_ref":"` + idA + `"`} {
		if _, err := DecodeBatch(body(`"can_start":null`, `"can_start":null,`+extra), lenient, testNow); !errors.Is(err, ErrInvalidRequest) {
			t.Errorf("%s: %v", extra, err)
		}
	}
	label := body(`"checklist":[]`, `"checklist":[{"id":"`+idA+`","result":"met","share_note":false,"label":"Inventado"}]`)
	if _, err := DecodeBatch(label, lenient, testNow); !errors.Is(err, ErrInvalidRequest) {
		t.Errorf("checklist label: %v", err)
	}
}

func TestBatchHash_IgnoresOrderNotContent(t *testing.T) {
	hash := func(raw []byte) []byte {
		t.Helper()
		batch, err := DecodeBatch(raw, lenient, testNow)
		if err != nil {
			t.Fatal(err)
		}
		sum, err := batch.Hash()
		if err != nil {
			t.Fatal(err)
		}
		return sum
	}
	base := hash(body())
	if !bytes.Equal(base, hash(body(`["`+idB+`","`+idA+`"]`, `["`+idA+`","`+idB+`"]`))) {
		t.Error("contact order must not matter")
	}
	for name, changed := range map[string][]byte{
		"note": body("Es directa", "Es puntual"), "share": body(`"cv":true`, `"cv":false`), "due": body("2027-01-08", "2027-01-09"),
	} {
		if bytes.Equal(base, hash(changed)) {
			t.Errorf("a different %s must change the hash", name)
		}
	}
}
