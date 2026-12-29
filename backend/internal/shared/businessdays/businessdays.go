// Package businessdays is the one rule for how long somebody has been in a stage. Metrics, the board and the inbox share it,
// so that none of them calls stalled somebody the others do not.
package businessdays

import (
	"time"
	_ "time/tzdata" // the zone must load on machines without a zone database
)

// StalledThreshold is DV1 (company-dashboard-v2 §3.2): business days in the stage, every stage except placement,
// when the column does not say its own (Limits).
const StalledThreshold = 7

var zone = func() *time.Location {
	location, err := time.LoadLocation("America/Mexico_City")
	if err != nil {
		panic(err)
	}
	return location
}()

// Calendar says whether a date is a business day. The composition root injects it: nobody here owns a copy of the holidays.
type Calendar func(time.Time) bool

// Between counts business dates in (from, to]: the earlier date is excluded and the later one included. A reversed range is 0.
func (c Calendar) Between(from, to time.Time) int {
	days := 0
	for d := from.AddDate(0, 0, 1); !d.After(to); d = d.AddDate(0, 0, 1) {
		if c(d) {
			days++
		}
	}
	return days
}

// BetweenInstants counts business days between the dates of two instants in Mexico City.
func (c Calendar) BetweenInstants(from, to time.Time) int { return c.Between(dateOf(from), dateOf(to)) }

// Stalled says how long somebody has been in a stage, and whether that is too long.
func (c Calendar) Stalled(entered, now time.Time, placement bool, limit int) (days int, stalled bool) {
	days = c.BetweenInstants(entered, now)
	return days, !placement && days >= limit
}

// After is the same hour some business days later, by the dates of Mexico City.
func (c Calendar) After(at time.Time, days int) time.Time {
	for days > 0 {
		at = at.In(zone).AddDate(0, 0, 1)
		if c(dateOf(at)) {
			days--
		}
	}
	return at.UTC()
}

// StartOfDay is the midnight, in central Mexico, of the day of an instant.
func StartOfDay(at time.Time) time.Time {
	at = at.In(zone)
	return time.Date(at.Year(), at.Month(), at.Day(), 0, 0, 0, 0, zone).UTC()
}

func dateOf(at time.Time) time.Time {
	year, month, day := at.In(zone).Date()
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}
