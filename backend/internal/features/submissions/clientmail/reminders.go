package clientmail

import (
	"time"
	_ "time/tzdata" // America/Mexico_City must resolve in minimal containers
)

const (
	reminderHour = 9
	// A reminder that could not go on its morning is not sent another day.
	reminderPatience = 12 * time.Hour
)

var mexicoCity = func() *time.Location {
	location, err := time.LoadLocation("America/Mexico_City")
	if err != nil {
		panic(err) // tzdata is embedded
	}
	return location
}()

// reminderDays are the mornings on which a group still waiting for answers is remembered: two days after it was sent, and
// the day before it is due or, without a date, on the fifth. Two reminders never share a day, and none goes on the day of
// the invitation; when the due date leaves room for one, it is the one before it.
func reminderDays(sent time.Time, due *time.Time) []time.Time {
	morning := func(at time.Time, days int) time.Time {
		year, month, day := at.In(mexicoCity).Date()
		return time.Date(year, month, day+days, reminderHour, 0, 0, 0, mexicoCity)
	}
	first, last := morning(sent, 2), morning(sent, 5)
	if due != nil {
		last = morning(*due, -1)
	}
	switch {
	case last.Before(morning(sent, 1)):
		return nil
	case !first.Before(last):
		return []time.Time{last}
	}
	return []time.Time{first, last}
}

// reminderNow is the number of the reminder whose morning this is, or 0.
func reminderNow(sent time.Time, due *time.Time, now time.Time) int {
	for i, at := range reminderDays(sent, due) {
		if !now.Before(at) && now.Before(at.Add(reminderPatience)) {
			return i + 1
		}
	}
	return 0
}
