package application

import (
	"encoding/json"
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"
)

func looseJSON(body []byte) (any, error) {
	var out any
	return out, json.Unmarshal(body, &out)
}

func assertFields(t *testing.T, err error, want ...Field) {
	t.Helper()
	var invalid *Invalid
	if !errors.As(err, &invalid) || !reflect.DeepEqual(invalid.Fields, want) {
		t.Errorf("got %v, want %v", err, want)
	}
}

func TestDecodeAnswer(t *testing.T) {
	got, err := DecodeAnswer([]byte(`{"decision":"rejected","reason_code":"wrong_profile","comment":"  Busco WMS\ncon experiencia "}`), looseJSON)
	if err != nil || got.Decision != StatusRejected || *got.Reason != "wrong_profile" || *got.Comment != "Busco WMS\ncon experiencia" {
		t.Fatal(got, err)
	}
	if got, err = DecodeAnswer([]byte(`{"decision":"approved"}`), looseJSON); err != nil || got != (Answer{Decision: StatusApproved}) {
		t.Fatal(got, err)
	}
	for body, want := range map[string]Field{
		`{}`:                       {"decision", "required"},
		`{"decision":"withdrawn"}`: {"decision", "invalid"},
		`{"decision":"rejected"}`:  {"reason_code", "required"},
		`{"decision":"rejected","reason_code":"ugly"}`:                                               {"reason_code", "invalid"},
		`{"decision":"approved","reason_code":"other"}`:                                              {"reason_code", "invalid"},
		`{"decision":"approved","comment":"me gusta"}`:                                               {"comment", "invalid"},
		`{"decision":"rejected","reason_code":"other","comment":"` + strings.Repeat("ñ", 501) + `"}`: {"comment", "too_long"},
	} {
		_, err := DecodeAnswer([]byte(body), looseJSON)
		assertFields(t, err, want)
	}
	if _, err := DecodeAnswer([]byte(`{"decision":"approved","status":"x"}`), looseJSON); !errors.Is(err, ErrInvalidRequest) {
		t.Error("unknown key accepted", err)
	}
}

func TestDecodeClosing(t *testing.T) {
	// 23:30 on the 6th in Mexico is already the 7th in UTC: the day is the client's.
	today := time.Date(2027, 1, 6, 23, 30, 0, 0, time.FixedZone("mx", -6*60*60))
	got, err := DecodeClosing([]byte(`{"days":["2027-01-08","2027-01-06"],"note":" Por la mañana "}`), looseJSON, today)
	if err != nil || len(got.Days) != 2 || got.Days[0].Format(dayLayout) != "2027-01-06" || *got.Note != "Por la mañana" {
		t.Fatal(got, err)
	}
	if got, err = DecodeClosing([]byte(`{"days":[],"note":null}`), looseJSON, today); err != nil || len(got.Days) != 0 || got.Note != nil {
		t.Fatal(got, err)
	}
	for body, code := range map[string]string{
		`{"note":"x"}`: "required", `{"days":["2027-01-05"]}`: "invalid", `{"days":["2027-02-30"]}`: "invalid", `{"days":["mañana"]}`: "invalid",
		`{"days":["2027-01-07","2027-01-07"]}`: "invalid",
		`{"days":["2027-01-07","2027-01-08","2027-01-09","2027-01-10","2027-01-11","2027-01-12","2027-01-13","2027-01-14","2027-01-15","2027-01-16","2027-01-17"]}`: "too_many",
	} {
		_, err := DecodeClosing([]byte(body), looseJSON, today)
		assertFields(t, err, Field{"days", code})
	}
}
