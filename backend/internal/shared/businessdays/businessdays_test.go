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
		if days, stalled := calendar.Stalled(at(test.entered), at(test.now), test.placement); days != test.days || stalled != test.stalled {
			t.Errorf("%s: %d days, stalled %t", name, days, stalled)
		}
	}
}
