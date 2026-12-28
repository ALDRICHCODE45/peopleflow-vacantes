package businessdays

import (
	"testing"
	"time"
)

// Monday to Friday, except one invented holiday.
var calendar Calendar = func(day time.Time) bool {
	return day.Weekday() != time.Saturday && day.Weekday() != time.Sunday && day.Format(time.DateOnly) != "2027-02-01"
}

func TestStalled(t *testing.T) {
	at := func(value string) time.Time {
		parsed, err := time.Parse(time.RFC3339, value)
		if err != nil {
			t.Fatal(err)
		}
		return parsed
	}
	for name, test := range map[string]struct {
		entered, now string
		placement    bool
		days         int
		stalled      bool
	}{
		"the same day":                           {"2027-01-04T15:00:00Z", "2027-01-04T23:00:00Z", false, 0, false},
		"six business days":                      {"2027-01-04T15:00:00Z", "2027-01-12T15:00:00Z", false, 6, false},
		"seven, over a weekend":                  {"2027-01-04T15:00:00Z", "2027-01-13T15:00:00Z", false, 7, true},
		"never once hired":                       {"2027-01-04T15:00:00Z", "2027-01-29T15:00:00Z", true, 19, false},
		"a holiday does not count":               {"2027-01-22T15:00:00Z", "2027-02-02T15:00:00Z", false, 6, false},
		"dates are those of Mexico City":         {"2027-01-05T05:59:00Z", "2027-01-05T06:00:00Z", false, 1, false},
		"entered later than now is not negative": {"2027-01-13T15:00:00Z", "2027-01-04T15:00:00Z", false, 0, false},
	} {
		if days, stalled := calendar.Stalled(at(test.entered), at(test.now), test.placement, StalledThreshold); days != test.days || stalled != test.stalled {
			t.Errorf("%s: %d days, stalled %t", name, days, stalled)
		}
	}
}

func TestLimits(t *testing.T) {
	limits, err := ReadLimits([]byte(`{"a":{"purpose":null,"max_days":3},"b":{"purpose":"other","max_days":null}}`))
	if err != nil || limits.Of("a") != 3 || limits.Of("b") != StalledThreshold || limits.Of("c") != StalledThreshold {
		t.Errorf("%v %v", limits, err)
	}
	if limits, err = ReadLimits(nil); err != nil || limits.Of("a") != StalledThreshold {
		t.Errorf("%v %v", limits, err)
	}
	if _, err = ReadLimits([]byte(`[]`)); err == nil {
		t.Error("columns that cannot be read were taken as none")
	}
	calendar, monday := Calendar(func(day time.Time) bool { return day.Weekday() != time.Saturday && day.Weekday() != time.Sunday }), time.Date(2027, 1, 4, 15, 0, 0, 0, time.UTC)
	for days, want := range map[int]bool{2: false, 3: true} {
		if got, stalled := calendar.Stalled(monday, monday.AddDate(0, 0, days), false, 3); got != days || stalled != want {
			t.Errorf("%d days with a limit of 3: %d %t", days, got, stalled)
		}
	}
	if _, stalled := calendar.Stalled(monday, monday.AddDate(0, 0, 4), true, 3); stalled {
		t.Error("nobody is stalled once hired")
	}
}
