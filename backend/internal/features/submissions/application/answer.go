package application

import (
	"slices"
	"time"

	"github.com/google/uuid"
)

// Disclosed is exactly what the client can read about a person. A value that is not shared, or not known, has no key:
// the row itself must not hold it.
type Disclosed struct {
	FullName string  `json:"full_name"`
	Title    *string `json:"professional_title,omitempty"`
	Company  *string `json:"current_company,omitempty"`
	Location *string `json:"location,omitempty"`
	Years    *string `json:"years_of_experience,omitempty"`
	CanStart *string `json:"can_start,omitempty"`
	Salary   *Salary `json:"salary,omitempty"`
	Phone    *string `json:"phone,omitempty"`
	Email    *string `json:"email,omitempty"`
}

// SnapshotItem is what the client reads about one criterion: no thresholds, no question ids.
type SnapshotItem struct {
	ID         uuid.UUID `json:"id"`
	Label      string    `json:"label"`
	Importance string    `json:"importance"`
	Result     string    `json:"result"`
	Note       *string   `json:"note"`
}

const (
	StatusApproved      = "approved"
	StatusRejected      = "rejected"
	AuthorClientContact = "client_contact"
	maxComment          = 500
	maxDays             = 10
	dayLayout           = "2006-01-02"
)

// Reasons a client may give for not going on with a candidate.
var rejectionReasons = []string{"lacks_experience", "wrong_profile", "location_availability", "already_have_someone", "other"}

// Answer is what the client decided about one candidate.
type Answer struct {
	Decision        string
	Reason, Comment *string
}

// DecodeAnswer validates an answer: a rejection says why, an approval carries nothing else.
func DecodeAnswer(body []byte, strict func([]byte) (any, error)) (Answer, error) {
	var raw struct {
		Decision *string `json:"decision"`
		Reason   *string `json:"reason_code"`
		Comment  *string `json:"comment"`
	}
	if err := decodeStrict(body, strict, &raw); err != nil {
		return Answer{}, err
	}
	var errs fieldErrors
	out := Answer{Comment: errs.text("comment", raw.Comment, maxComment, false), Reason: raw.Reason}
	switch {
	case raw.Decision == nil:
		errs.add("decision", "required")
	case *raw.Decision == StatusApproved:
		if raw.Reason != nil {
			errs.add("reason_code", "invalid")
		}
		if out.Comment != nil {
			errs.add("comment", "invalid")
		}
	case *raw.Decision == StatusRejected:
		if raw.Reason == nil {
			errs.add("reason_code", "required")
		} else if !slices.Contains(rejectionReasons, *raw.Reason) {
			errs.add("reason_code", "invalid")
		}
	default:
		errs.add("decision", "invalid")
	}
	if len(errs) > 0 {
		return Answer{}, &Invalid{Fields: errs}
	}
	out.Decision = *raw.Decision
	return out, nil
}

// Closing is what the client says about the whole group: the days they can interview and anything else.
type Closing struct {
	Days []time.Time
	Note *string
}

// DecodeClosing accepts up to ten different days, today or later in the calendar of today, and returns them in order.
func DecodeClosing(body []byte, strict func([]byte) (any, error), today time.Time) (Closing, error) {
	var raw struct {
		Days *[]string `json:"days"`
		Note *string   `json:"note"`
	}
	if err := decodeStrict(body, strict, &raw); err != nil {
		return Closing{}, err
	}
	var errs fieldErrors
	out := Closing{Days: []time.Time{}, Note: errs.text("note", raw.Note, maxComment, false)}
	switch {
	case raw.Days == nil:
		errs.add("days", "required")
	case len(*raw.Days) > maxDays:
		errs.add("days", "too_many")
	default:
		first := today.Format(dayLayout)
		for _, value := range *raw.Days {
			day, err := time.Parse(dayLayout, value)
			if err != nil || value < first || slices.Contains(out.Days, day) {
				errs.add("days", "invalid")
				break
			}
			out.Days = append(out.Days, day)
		}
		slices.SortFunc(out.Days, time.Time.Compare)
	}
	if len(errs) > 0 {
		return Closing{}, &Invalid{Fields: errs}
	}
	return out, nil
}
