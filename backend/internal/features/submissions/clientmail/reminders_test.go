package clientmail

import (
	"testing"
	"time"
)

func TestReminderDays(t *testing.T) {
	at := func(value string) time.Time {
		out, err := time.ParseInLocation("2006-01-02 15:04", value, mexicoCity)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	sent := at("2027-01-04 23:30")
	for name, c := range map[string]struct {
		due  string
		want []string
	}{
		"without a date: the second and the fifth day":   {"", []string{"2027-01-06 09:00", "2027-01-09 09:00"}},
		"with a date: the second day and the day before": {"2027-01-11 23:59", []string{"2027-01-06 09:00", "2027-01-10 09:00"}},
		"the two would be the same day: one":             {"2027-01-07 23:59", []string{"2027-01-06 09:00"}},
		"due before the second day: only the day before": {"2027-01-06 23:59", []string{"2027-01-05 09:00"}},
		"due tomorrow: the invitation is recent enough":  {"2027-01-05 23:59", nil},
		"due the same day":                               {"2027-01-04 23:59", nil},
	} {
		t.Run(name, func(t *testing.T) {
			var due *time.Time
			if c.due != "" {
				value := at(c.due).UTC()
				due = &value
			}
			// In UTC the send is already the next day: the days are those of Mexico.
			got := reminderDays(sent.UTC(), due)
			if len(got) != len(c.want) {
				t.Fatalf("%v, want %v", got, c.want)
			}
			for i, want := range c.want {
				if !got[i].Equal(at(want)) {
					t.Errorf("reminder %d: %v, want %s", i+1, got[i], want)
				}
				for _, moment := range []struct {
					when time.Time
					want int
				}{{got[i].Add(-time.Minute), 0}, {got[i], i + 1}, {got[i].Add(11 * time.Hour), i + 1}, {got[i].Add(12 * time.Hour), 0}} {
					if n := reminderNow(sent, due, moment.when); n != moment.want {
						t.Errorf("at %v reminder %d, want %d", moment.when, n, moment.want)
					}
				}
			}
		})
	}
}

func TestBackoff(t *testing.T) {
	for attempts, want := range map[int32]time.Duration{1: time.Minute, 2: 2 * time.Minute, 6: 32 * time.Minute, 7: time.Hour, 8: time.Hour} {
		if got := backoff(attempts); got != want {
			t.Errorf("after %d: %v, want %v", attempts, got, want)
		}
	}
}
