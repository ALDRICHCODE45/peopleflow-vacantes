package v2

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"strings"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftjson"
	"github.com/google/uuid"
)

var qOpen = "11111111-1111-4111-8111-111111111111"
var qChoice = "22222222-2222-4222-8222-222222222222"
var option = "33333333-3333-4333-8333-333333333333"

func form() Screening {
	return Screening{Questions: []Question{{ID: qOpen, Type: "open"}, {ID: qChoice, Type: "single_choice"}}}
}
func decodeApply(body []byte) (Request, error) { return Decode(body, draftjson.Decode) }

// §10.5: strict payload shape and trimmed open answers.
func TestDecodeApplyStrictAndCanonical(t *testing.T) {
	cv := uuid.New().String()
	a := `{"cv_id":"` + cv + `","questionnaire_revision":"revision","answers":[{"question_id":"` + qOpen + `","text":"  hola  "}]}`
	req, err := decodeApply(aBytes(a))
	if err != nil {
		t.Fatal(err)
	}
	if req.Answers[0].Text != "hola" {
		t.Fatal("text not trimmed")
	}
	for _, body := range []string{`{}`, strings.Replace(a, `"cv_id":`, `"extra":1,"cv_id":`, 1), strings.Replace(a, `"text":"  hola  "`, `"text":"a","text":"b"`, 1), strings.Replace(a, `"answers":[`, `"answers":null,"ignored":[`, 1)} {
		if _, err := decodeApply(aBytes(body)); !errors.Is(err, ErrInvalidRequest) {
			t.Fatalf("accepted %s: %v", body, err)
		}
	}
}
func TestFingerprintDoesNotReplayDifferentAnswerShape(t *testing.T) {
	base := Request{CVID: uuid.New(), Revision: "r", Answers: []Answer{{QuestionID: qOpen, Text: "ok", HasText: true}}}
	a, _ := Fingerprint(base)
	changed := base
	changed.Answers = append([]Answer{}, base.Answers...)
	changed.Answers[0].HasOption = true
	b, _ := Fingerprint(changed)
	if bytes.Equal(a, b) {
		t.Fatal("extra empty option hidden by fingerprint")
	}
	changed.Answers[0].HasOption = false
	changed.Answers[0].WrongType = true
	b, _ = Fingerprint(changed)
	if bytes.Equal(a, b) {
		t.Fatal("wrong type hidden by fingerprint")
	}
}
func TestSingleChoiceAnswerAndCanonicalOrder(t *testing.T) {
	f := form()
	f.Questions[1].Options = []Option{{ID: option, Label: "Yes"}}
	cv := uuid.NewString()
	decode := func(answers string) Request {
		t.Helper()
		req, err := decodeApply([]byte(`{"cv_id":"` + cv + `","questionnaire_revision":"r","answers":` + answers + `}`))
		if err != nil {
			t.Fatal(err)
		}
		if err = ValidateAnswers(f, req.Answers); err != nil {
			t.Fatal("valid single choice rejected", err)
		}
		return req
	}
	open := `{"question_id":"` + qOpen + `","text":"Because"}`
	choice := `{"question_id":"` + qChoice + `","option_id":"` + option + `"}`
	a := decode(`[` + open + `,` + choice + `]`)
	b := decode(`[` + choice + `,` + open + `]`)
	aHash, err := Fingerprint(a)
	if err != nil {
		t.Fatal(err)
	}
	bHash, err := Fingerprint(b)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(aHash, bHash) {
		t.Fatal("answer order changes canonical fingerprint")
	}
	if a.Answers[0].QuestionID != qOpen || b.Answers[0].QuestionID != qChoice {
		t.Fatal("fingerprinting mutated caller answers")
	}
	b.Answers[0].OptionID = uuid.NewString()
	if err := ValidateAnswers(f, b.Answers); err == nil {
		t.Fatal("unknown option accepted")
	}
}
func aBytes(s string) []byte { return []byte(s) }

func TestDecodeExpectedSalaryAcceptedAndMalformed(t *testing.T) {
	cv := uuid.New().String()
	base := `{"cv_id":"` + cv + `","questionnaire_revision":"r","answers":[]`

	// Accepted: valid expected_salary
	req, err := decodeApply([]byte(base + `,"expected_salary":{"amount":32000,"currency":"MXN","period":"monthly","basis":"net"}}`))
	if err != nil {
		t.Fatalf("valid expected_salary rejected: %v", err)
	}
	if req.ExpectedSalary == nil || req.ExpectedSalary.Amount != 32000 || req.ExpectedSalary.Currency != "MXN" || req.ExpectedSalary.Period != "monthly" || req.ExpectedSalary.Basis != "net" {
		t.Fatalf("wrong parsed salary: %+v", req.ExpectedSalary)
	}

	// Absent: no expected_salary key
	req, err = decodeApply([]byte(base + `}`))
	if err != nil {
		t.Fatalf("absent expected_salary rejected: %v", err)
	}
	if req.ExpectedSalary != nil {
		t.Fatal("absent expected_salary not nil")
	}

	// Each malformed form
	for _, tc := range []struct {
		name, salary string
	}{
		{"null", `null`},
		{"string", `"32000"`},
		{"extra_key", `{"amount":32000,"currency":"MXN","period":"monthly","basis":"net","extra":1}`},
		{"missing_key", `{"amount":32000,"currency":"MXN","period":"monthly"}`},
		{"decimal", `{"amount":32000.5,"currency":"MXN","period":"monthly","basis":"net"}`},
		{"string_amount", `{"amount":"32000","currency":"MXN","period":"monthly","basis":"net"}`},
		{"zero_amount", `{"amount":0,"currency":"MXN","period":"monthly","basis":"net"}`},
		{"negative_amount", `{"amount":-1,"currency":"MXN","period":"monthly","basis":"net"}`},
		{"over_max", `{"amount":100000001,"currency":"MXN","period":"monthly","basis":"net"}`},
		{"bad_currency", `{"amount":32000,"currency":"EUR","period":"monthly","basis":"net"}`},
		{"bad_period", `{"amount":32000,"currency":"MXN","period":"weekly","basis":"net"}`},
		{"bad_basis", `{"amount":32000,"currency":"MXN","period":"monthly","basis":"before_taxes"}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, err := decodeApply([]byte(base + `,"expected_salary":` + tc.salary + `}`))
			if !errors.Is(err, ErrInvalidRequest) {
				t.Fatalf("malformed %s not rejected: %v", tc.name, err)
			}
		})
	}
}

// The bytes older pages were hashed with: a request without the salary must still find its stored answer.
func TestFingerprintWithoutExpectedSalaryIsTheOldOne(t *testing.T) {
	const old = `{"Request":{"cv_id":"11111111-1111-4111-8111-111111111111","questionnaire_revision":"r","answers":[{"question_id":"q","text":"ok"}],"channel":"portal"},"Shape":[[true,false,false]]}`
	req := Request{CVID: uuid.MustParse("11111111-1111-4111-8111-111111111111"), Revision: "r", Channel: ChannelPortal, Answers: []Answer{{QuestionID: "q", Text: "ok", HasText: true}}}
	got, err := Fingerprint(req)
	if want := sha256.Sum256([]byte(old)); err != nil || !bytes.Equal(got, want[:]) {
		t.Fatalf("fingerprint of an older request changed: %x %v", got, err)
	}
}

func TestFingerprintTellsSalariesApart(t *testing.T) {
	seen := map[string]bool{}
	for _, salary := range []*ExpectedSalary{nil, {32000, "MXN", "monthly", "net"}, {32001, "MXN", "monthly", "net"}, {32000, "USD", "monthly", "net"}, {32000, "MXN", "annual", "net"}, {32000, "MXN", "monthly", "gross"}} {
		got, err := Fingerprint(Request{Revision: "r", ExpectedSalary: salary})
		if err != nil || seen[string(got)] {
			t.Fatalf("%+v is not told apart: %v", salary, err)
		}
		seen[string(got)] = true
	}
}
