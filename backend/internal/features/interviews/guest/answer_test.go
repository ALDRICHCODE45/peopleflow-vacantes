package guest

import (
	"encoding/json"
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/application"
)

func lenient(raw []byte) (any, error) { var v any; return v, json.Unmarshal(raw, &v) }

// Late in the evening of the 5th in Mexico it is already the 6th in UTC: the 5th still counts.
var lateOnThe5th = time.Date(2027, 1, 6, 4, 0, 0, 0, time.UTC)

func TestDecodeDecline(t *testing.T) {
	got, err := DecodeDecline([]byte(`{"sequence":2,"days":["2027-01-08","2027-01-05","2027-01-08"],"part":"morning","note":" Tengo\r\nexamen ","leaves_process":true}`), lenient, lateOnThe5th)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Days) != 2 || got.Days[0].Day() != 5 || got.Days[1].Day() != 8 || *got.Part != "morning" || *got.Note != "Tengo\nexamen" || !got.Leaves || got.Sequence != 2 || got.Response != "declined" {
		t.Errorf("%+v", got)
	}
	// Saying no and nothing else is enough.
	if got, err := DecodeDecline([]byte(`{"sequence":1,"note":"  "}`), lenient, lateOnThe5th); err != nil || got.Note != nil || got.Part != nil || got.Days == nil {
		t.Errorf("%+v %v", got, err)
	}
	many := make([]string, 0, 15)
	for day := range 15 {
		many = append(many, time.Date(2027, 1, 6+day, 0, 0, 0, 0, time.UTC).Format(`"2006-01-02"`))
	}
	for body, want := range map[string]app.Field{
		`{}`:                                   {Field: "sequence", Code: "required"},
		`{"sequence":1,"days":["2027-01-04"]}`: {Field: "days", Code: "invalid"},
		`{"sequence":1,"days":["2028-01-04"]}`: {Field: "days", Code: "invalid"},
		`{"sequence":1,"days":["mañana"]}`:     {Field: "days", Code: "invalid"},
		`{"sequence":1,"days":[` + strings.Join(many, ",") + `]}`:  {Field: "days", Code: "too_many"},
		`{"sequence":1,"part":"noche"}`:                            {Field: "part", Code: "invalid"},
		`{"sequence":1,"note":"` + strings.Repeat("ñ", 501) + `"}`: {Field: "note", Code: "too_long"},
		`{"sequence":1,"note":"a\u0000"}`:                          {Field: "note", Code: "invalid"},
	} {
		_, err := DecodeDecline([]byte(body), lenient, lateOnThe5th)
		var invalid *app.Invalid
		if !errors.As(err, &invalid) || !reflect.DeepEqual(invalid.Fields, []app.Field{want}) {
			t.Errorf("%.60s: %v", body, err)
		}
	}
	if _, err := DecodeDecline([]byte(`{"sequence":1,"response":"confirmed"}`), lenient, lateOnThe5th); !errors.Is(err, app.ErrInvalidRequest) {
		t.Error(err)
	}
}
