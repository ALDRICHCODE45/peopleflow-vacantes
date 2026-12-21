package vacancypermissions

import (
	"errors"
	"fmt"
	"reflect"
	"strings"
	"testing"

	"github.com/google/uuid"
)

const (
	idA = "0192a000-0000-7000-8000-00000000000a"
	idB = "0192a000-0000-7000-8000-00000000000b"
	idC = "0192a000-0000-7000-8000-00000000000c"
)

func distinctIDs(n int) []string {
	out := make([]string, n)
	for i := range out {
		out[i] = fmt.Sprintf("0192a000-0000-7000-8000-%012x", i+1)
	}
	return out
}

func TestParseIDsKeepsFirstOccurrenceOrderAndCollapsesDuplicates(t *testing.T) {
	for name, tc := range map[string]struct {
		raw  string
		want []string
	}{
		"one":                       {"ids=" + idA, []string{idA}},
		"input order":               {"ids=" + idC + "," + idA + "," + idB, []string{idC, idA, idB}},
		"duplicates keep the first": {"ids=" + idB + "," + idA + "," + idB + "," + idA, []string{idB, idA}},
		"escaped comma":             {"ids=" + idA + "%2C" + idB, []string{idA, idB}},
	} {
		got, err := ParseIDs(tc.raw)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		want := make([]uuid.UUID, len(tc.want))
		for i, s := range tc.want {
			want[i] = uuid.MustParse(s)
		}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("%s: got %v, want %v", name, got, want)
		}
	}
}

func TestParseIDsCapsDistinctIDsNotOccurrences(t *testing.T) {
	fifty := distinctIDs(MaxIDs)
	withDuplicates := append(append([]string{}, fifty...), fifty...)
	got, err := ParseIDs("ids=" + strings.Join(withDuplicates, ","))
	if err != nil || len(got) != MaxIDs {
		t.Fatalf("50 distinct with duplicates: %d %v", len(got), err)
	}
	if _, err := ParseIDs("ids=" + strings.Join(distinctIDs(MaxIDs+1), ",")); !errors.Is(err, ErrTooMany) {
		t.Fatalf("51 distinct: err = %v, want ErrTooMany", err)
	}
	// A malformed element is a grammar error even past the cap.
	over := append(distinctIDs(MaxIDs+1), "nope")
	if _, err := ParseIDs("ids=" + strings.Join(over, ",")); !errors.Is(err, ErrInvalidRequest) {
		t.Fatalf("51 distinct + malformed: err = %v, want ErrInvalidRequest", err)
	}
}

func TestParseIDsRejectsEveryOtherShape(t *testing.T) {
	for name, raw := range map[string]string{
		"no query":            "",
		"missing ids":         "limit=5",
		"empty ids":           "ids=",
		"bare key":            "ids",
		"repeated key":        "ids=" + idA + "&ids=" + idB,
		"unknown key":         "ids=" + idA + "&limit=5",
		"empty element":       "ids=" + idA + ",," + idB,
		"leading comma":       "ids=," + idA,
		"trailing comma":      "ids=" + idA + ",",
		"not a uuid":          "ids=draft-1",
		"uppercase":           "ids=" + strings.ToUpper(idA),
		"braces":              "ids={" + idA + "}",
		"urn":                 "ids=urn:uuid:" + idA,
		"no hyphens":          "ids=" + strings.ReplaceAll(idA, "-", ""),
		"surrounding space":   "ids=%20" + idA,
		"plus as space":       "ids=" + idA + "+",
		"bad escape":          "ids=%zz",
		"legacy numeric id":   "ids=42",
		"semicolon separator": "ids=" + idA + ";" + idB,
	} {
		if _, err := ParseIDs(raw); !errors.Is(err, ErrInvalidRequest) {
			t.Errorf("%s (%q): err = %v, want ErrInvalidRequest", name, raw, err)
		}
	}
}
