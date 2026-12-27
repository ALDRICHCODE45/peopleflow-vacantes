package application

import (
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

var testNow = time.Date(2027, 1, 5, 16, 52, 0, 0, time.UTC)

func lenient(raw []byte) (any, error) { var v any; return v, json.Unmarshal(raw, &v) }

func body(replace ...string) []byte {
	return []byte(strings.NewReplacer(replace...).Replace(`{"id":"` + idA + `","participation_id":"` + idB + `","starts_at":"2027-01-07T12:15:30-06:00","duration_minutes":45,"mode":"video","place":"  ","message":null,
 "guests":{"contact_ids":["` + idB + `","` + idA + `","` + idB + `"],"others":[{"name":"Zoe","email":"Z@x.example"},{"name":"Ana","email":"a@x.example"},{"name":"Otra Zoe","email":"z@x.example"}]}}`))
}

func TestDecodeNew_SaysTheSameTheSameWay(t *testing.T) {
	got, err := DecodeNew(body(), lenient, testNow)
	if err != nil {
		t.Fatal(err)
	}
	if got.StartsAt.Format(time.RFC3339) != "2027-01-07T18:15:00Z" || got.Place != nil || len(got.Guests.ContactIDs) != 2 || got.Guests.ContactIDs[0].String() != idA || got.Guests.UserIDs == nil {
		t.Errorf("%+v", got)
	}
	if !reflect.DeepEqual(got.Guests.Others, []Other{{"Ana", "a@x.example"}, {"Zoe", "z@x.example"}}) {
		t.Errorf("%+v", got.Guests.Others)
	}
	first, _ := got.Hash()
	again, err := DecodeNew(body("12:15:30-06:00", "18:15:00Z", `"  "`, "null"), lenient, testNow)
	if err != nil {
		t.Fatal(err)
	}
	if second, _ := again.Hash(); !reflect.DeepEqual(first, second) {
		t.Error("the same interview written another way is another one")
	}
	other, _ := DecodeNew(body(`"duration_minutes":45`, `"duration_minutes":46`), lenient, testNow)
	if third, _ := other.Hash(); reflect.DeepEqual(first, third) {
		t.Error("another duration is the same interview")
	}
}

// Any minute and any duration within half a day (S1.1, S1.3); only the past and a mistyped year are refused (S1.2).
func TestDecodeNew_Limits(t *testing.T) {
	for name, tc := range map[string]struct {
		replace []string
		want    []Field
	}{
		"a minute from now": {[]string{"2027-01-07T12:15:30-06:00", "2027-01-05T16:53:00Z"}, nil},
		"now":               {[]string{"2027-01-07T12:15:30-06:00", "2027-01-05T16:52:00Z"}, []Field{{"starts_at", "past"}}},
		"in three years":    {[]string{"2027-01-07", "2030-01-07"}, []Field{{"starts_at", "too_far"}}},
		"five minutes":      {[]string{":45,", ":5,"}, nil},
		"four minutes":      {[]string{":45,", ":4,"}, []Field{{"duration_minutes", "out_of_range"}}},
		"twelve hours":      {[]string{":45,", ":720,"}, nil},
		"and one minute":    {[]string{":45,", ":721,"}, []Field{{"duration_minutes", "out_of_range"}}},
		"a long place":      {[]string{`"  "`, `"` + strings.Repeat("ñ", 501) + `"`}, []Field{{"place", "too_long"}}},
		"a line break":      {[]string{`"  "`, `"a\nb"`}, []Field{{"place", "invalid"}}},
	} {
		_, err := DecodeNew(body(tc.replace...), lenient, testNow)
		var invalid *Invalid
		if tc.want == nil && err != nil || tc.want != nil && (!errors.As(err, &invalid) || !reflect.DeepEqual(invalid.Fields, tc.want)) {
			t.Errorf("%s: %+v", name, err)
		}
	}
}

func TestCompare(t *testing.T) {
	link, street, other := "https://meet.example/a", "Calle 1", "Calle 2"
	at := testNow.Add(24 * time.Hour)
	before := Interview{StartsAt: at, Minutes: 45, Mode: ModeInPerson, Place: &street}
	video := Interview{StartsAt: at, Minutes: 45, Mode: ModeVideo}
	for name, tc := range map[string]struct {
		before Interview
		after  Plan
		want   Told
	}{
		"nothing":            {before, Plan{StartsAt: at, Minutes: 45, Mode: ModeInPerson, Place: &street}, Told{}},
		"another hour":       {before, Plan{StartsAt: at.Add(time.Minute), Minutes: 45, Mode: ModeInPerson, Place: &street}, Told{News: true, Ask: true}},
		"longer":             {before, Plan{StartsAt: at, Minutes: 60, Mode: ModeInPerson, Place: &street}, Told{News: true, Ask: true}},
		"another street":     {before, Plan{StartsAt: at, Minutes: 45, Mode: ModeInPerson, Place: &other}, Told{News: true, Ask: true}},
		"now a video call":   {before, Plan{StartsAt: at, Minutes: 45, Mode: ModeVideo, Place: &link}, Told{News: true, Ask: true}},
		"the link, at last":  {video, Plan{StartsAt: at, Minutes: 45, Mode: ModeVideo, Place: &link}, Told{News: true}},
		"only a new message": {video, Plan{StartsAt: at, Minutes: 45, Mode: ModeVideo, Message: &street}, Told{}},
	} {
		if got := Compare(tc.before, tc.after); got != tc.want {
			t.Errorf("%s: %+v", name, got)
		}
	}
}

func TestAllow(t *testing.T) {
	outcome := OutcomeTookPlace
	base := Interview{StartsAt: testNow, Minutes: 45, Status: StatusScheduled, Candidate: Candidate{Active: true}}
	with := func(change func(*Interview)) Interview { i := base; change(&i); return i }
	for name, tc := range map[string]struct {
		interview Interview
		opens     bool
		after     time.Duration
		want      Can
	}{
		"before":                 {base, true, -time.Minute, Can{Change: true, Cancel: true}},
		"it starts":              {base, true, 0, Can{Cancel: true, Outcome: true}},
		"it ends":                {base, true, 45 * time.Minute, Can{Outcome: true}},
		"answered":               {with(func(i *Interview) { i.Outcome = &outcome }), true, time.Hour, Can{Outcome: true}},
		"cancelled":              {with(func(i *Interview) { i.Status = StatusCancelled }), true, -time.Minute, Can{}},
		"out of the process":     {with(func(i *Interview) { i.Candidate.Active = false }), true, -time.Minute, Can{Cancel: true}},
		"only invited to attend": {base, false, 0, Can{}},
	} {
		if got := tc.interview.Allow(tc.opens, testNow.Add(tc.after)); got != tc.want {
			t.Errorf("%s: %+v", name, got)
		}
	}
}
