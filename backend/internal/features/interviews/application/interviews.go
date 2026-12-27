// Package application puts a time to the interview of a candidate (interviews-v1). It decides what a request may say and
// what a change means for the people invited; the store holds the vacancy while it happens.
package application

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"net/mail"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
)

const (
	KindCandidate = "candidate"
	KindContact   = "contact"
	KindMember    = "member"
	KindOther     = "other"

	ModeVideo    = "video"
	ModeInPerson = "in_person"
	ModePhone    = "phone"

	StatusScheduled = "scheduled"
	StatusCancelled = "cancelled"

	ResponsePending   = "pending"
	ResponseConfirmed = "confirmed"
	ResponseDeclined  = "declined"

	OutcomeTookPlace    = "took_place"
	OutcomeNoShow       = "no_show"
	OutcomeToReschedule = "to_reschedule"

	// MaxGuests counts the candidate.
	MaxGuests = 10
	// MaxOthersPerDay bounds the emails that a company may send with our name to people nobody knows (E4).
	MaxOthersPerDay = 50
	// MaxPeople is how many candidates a search shows: whoever does not see theirs writes more of the name.
	MaxPeople = 20
	MaxSearch = 100
	// MaxRange is the longest the calendar reads at once: a month with its edges.
	MaxRange = 45 * 24 * time.Hour
	// ApprovalDays is how long an approval waits for a time before it is old news.
	ApprovalDays = 30

	minMinutes = 5
	maxMinutes = 12 * 60
	maxPlace   = 500
	maxMessage = 1000
	maxCancel  = 500
	maxName    = 120
	maxEmail   = 254
	// Farther than this is a mistyped year.
	maxAhead = 2 * 366 * 24 * time.Hour
)

var (
	ErrInvalidRequest   = errors.New("invalid interview request")
	ErrNotFound         = errors.New("vacancy, candidate or interview not found")
	ErrUnauthenticated  = errors.New("user is not active")
	ErrForbidden        = errors.New("member may not schedule")
	ErrTeamAccessEnded  = errors.New("team access ended")
	ErrCompanyInactive  = errors.New("company was deleted")
	ErrCompanyNotActive = errors.New("company is not active")
	ErrNotPublished     = errors.New("vacancy has no process")
	ErrExists           = errors.New("interview id already used with other content")
	ErrDiscarded        = errors.New("candidate is out of the process")
	ErrClosed           = errors.New("interview is cancelled, over or already answered")
	ErrNotStarted       = errors.New("interview has not started")
	ErrAlreadyTold      = errors.New("somebody was already told")
	ErrAlreadyReminded  = errors.New("already reminded today")
)

// ProcessFinished carries the vacancy's own lifecycle view, as the board does.
type ProcessFinished struct {
	Lifecycle json.RawMessage `json:"lifecycle"`
}

func (e *ProcessFinished) Error() string { return "process finished" }

type Field struct{ Field, Code string }

// Invalid names every request field that failed.
type Invalid struct{ Fields []Field }

func (e *Invalid) Error() string { return "invalid interview fields" }

// WithoutEmail is somebody nobody can write to (E6). Only a candidate added by hand may lack one.
type WithoutEmail struct {
	Guests []GuestName `json:"guests"`
}

type GuestName struct {
	Kind string `json:"kind"`
	Name string `json:"name"`
}

func (e *WithoutEmail) Error() string { return "guest without email" }

// Changed carries the interview as it is now, so that the page can show it instead of asking again.
type Changed struct {
	Current Interview `json:"current"`
}

func (e *Changed) Error() string { return "interview changed meanwhile" }

type Other struct {
	Name  string `json:"name"`
	Email string `json:"email"`
}

type Guests struct {
	ContactIDs []uuid.UUID `json:"contact_ids"`
	UserIDs    []uuid.UUID `json:"user_ids"`
	Others     []Other     `json:"others"`
}

// Plan is when, how and with whom, in canonical form: what a retry and a change are compared with.
type Plan struct {
	StartsAt time.Time `json:"starts_at"`
	Minutes  int       `json:"duration_minutes"`
	Mode     string    `json:"mode"`
	Place    *string   `json:"place"`
	Message  *string   `json:"message"`
	Guests   Guests    `json:"guests"`
	// WithoutEmail accepts that somebody will not be told.
	WithoutEmail bool `json:"-"`
}

func (p Plan) EndsAt() time.Time { return p.StartsAt.Add(time.Duration(p.Minutes) * time.Minute) }

type New struct {
	ID            uuid.UUID `json:"-"`
	Participation uuid.UUID `json:"participation_id"`
	Plan
}

// Hash identifies the content, so a retry is told apart from a reused id.
func (n New) Hash() ([]byte, error) {
	raw, err := json.Marshal(n)
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(raw)
	return sum[:], nil
}

type Change struct {
	Version int64
	Plan
}

type Cancel struct {
	Version int64
	Message *string
}

type Outcome struct {
	Version int64
	// Outcome nil takes the answer back.
	Outcome *string
}

// Strict rejects what encoding/json forgives. The composition root supplies it.
type Strict func([]byte) (any, error)

type planBody struct {
	StartsAt *time.Time `json:"starts_at"`
	Minutes  *int       `json:"duration_minutes"`
	Mode     *string    `json:"mode"`
	Place    *string    `json:"place"`
	Message  *string    `json:"message"`
	Guests   *struct {
		ContactIDs []uuid.UUID `json:"contact_ids"`
		UserIDs    []uuid.UUID `json:"user_ids"`
		Others     []struct {
			Name  *string `json:"name"`
			Email *string `json:"email"`
		} `json:"others"`
	} `json:"guests"`
	WithoutEmail bool `json:"tell_without_email"`
}

func DecodeNew(body []byte, strict Strict, now time.Time) (New, error) {
	var raw struct {
		ID            *uuid.UUID `json:"id"`
		Participation *uuid.UUID `json:"participation_id"`
		planBody
	}
	if err := decode(body, strict, &raw); err != nil {
		return New{}, err
	}
	var bad fieldErrors
	out := New{ID: bad.id("id", raw.ID), Participation: bad.id("participation_id", raw.Participation)}
	out.Plan = bad.plan(raw.planBody, now)
	return out, bad.err()
}

func DecodeChange(body []byte, strict Strict, now time.Time) (Change, error) {
	var raw struct {
		Version *int64 `json:"version"`
		planBody
	}
	if err := decode(body, strict, &raw); err != nil {
		return Change{}, err
	}
	var bad fieldErrors
	out := Change{Version: bad.version(raw.Version)}
	out.Plan = bad.plan(raw.planBody, now)
	return out, bad.err()
}

func DecodeCancel(body []byte, strict Strict) (Cancel, error) {
	var raw struct {
		Version *int64  `json:"version"`
		Message *string `json:"message"`
	}
	if err := decode(body, strict, &raw); err != nil {
		return Cancel{}, err
	}
	var bad fieldErrors
	return Cancel{Version: bad.version(raw.Version), Message: bad.text("message", raw.Message, maxCancel)}, bad.err()
}

func DecodeOutcome(body []byte, strict Strict) (Outcome, error) {
	var raw struct {
		Version *int64  `json:"version"`
		Outcome *string `json:"outcome"`
	}
	if err := decode(body, strict, &raw); err != nil {
		return Outcome{}, err
	}
	var bad fieldErrors
	out := Outcome{Version: bad.version(raw.Version), Outcome: raw.Outcome}
	if raw.Outcome != nil && !slices.Contains([]string{OutcomeTookPlace, OutcomeNoShow, OutcomeToReschedule}, *raw.Outcome) {
		bad.add("outcome", "invalid")
	}
	return out, bad.err()
}

func DecodeNudge(body []byte, strict Strict) (uuid.UUID, error) {
	var raw struct {
		GuestID *uuid.UUID `json:"guest_id"`
	}
	if err := decode(body, strict, &raw); err != nil {
		return uuid.Nil, err
	}
	if raw.GuestID == nil || *raw.GuestID == uuid.Nil {
		return uuid.Nil, &Invalid{Fields: []Field{{"guest_id", "required"}}}
	}
	return *raw.GuestID, nil
}

func decode(body []byte, strict Strict, into any) error {
	if _, err := strict(body); err != nil {
		return ErrInvalidRequest
	}
	decoder := json.NewDecoder(strings.NewReader(string(body)))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(into); err != nil {
		return ErrInvalidRequest
	}
	return nil
}

type fieldErrors []Field

func (f *fieldErrors) add(field, code string) { *f = append(*f, Field{field, code}) }

func (f fieldErrors) err() error {
	if len(f) == 0 {
		return nil
	}
	return &Invalid{Fields: f}
}

func (f *fieldErrors) id(field string, value *uuid.UUID) uuid.UUID {
	if value == nil || *value == uuid.Nil {
		f.add(field, "required")
		return uuid.Nil
	}
	return *value
}

func (f *fieldErrors) version(value *int64) int64 {
	if value == nil || *value < 1 {
		f.add("version", "required")
		return 0
	}
	return *value
}

// text trims an optional text. People write messages in paragraphs, so line breaks are allowed.
func (f *fieldErrors) text(field string, value *string, limit int) *string {
	if value == nil {
		return nil
	}
	clean := strings.TrimSpace(*value)
	switch {
	case clean == "":
		return nil
	case utf8.RuneCountInString(clean) > limit:
		f.add(field, "too_long")
	case strings.ContainsFunc(clean, func(r rune) bool { return unicode.IsControl(r) && r != '\n' && r != '\r' && r != '\t' }):
		f.add(field, "invalid")
	}
	return &clean
}

// line is a text that goes to an email header or a calendar file: one line.
func (f *fieldErrors) line(field string, value *string, limit int) *string {
	clean := f.text(field, value, limit)
	if clean != nil && strings.ContainsAny(*clean, "\r\n\t") {
		f.add(field, "invalid")
	}
	return clean
}

func (f *fieldErrors) plan(raw planBody, now time.Time) Plan {
	out := Plan{Place: f.line("place", raw.Place, maxPlace), Message: f.text("message", raw.Message, maxMessage), WithoutEmail: raw.WithoutEmail,
		Guests: Guests{ContactIDs: []uuid.UUID{}, UserIDs: []uuid.UUID{}, Others: []Other{}}}
	switch {
	case raw.StartsAt == nil:
		f.add("starts_at", "required")
	case !raw.StartsAt.After(now):
		f.add("starts_at", "past")
	case raw.StartsAt.After(now.Add(maxAhead)):
		f.add("starts_at", "too_far")
	default:
		// Any minute is good (S1.1); the seconds are nobody's choice.
		out.StartsAt = raw.StartsAt.UTC().Truncate(time.Minute)
	}
	switch {
	case raw.Minutes == nil:
		f.add("duration_minutes", "required")
	case *raw.Minutes < minMinutes || *raw.Minutes > maxMinutes:
		f.add("duration_minutes", "out_of_range")
	default:
		out.Minutes = *raw.Minutes
	}
	switch {
	case raw.Mode == nil:
		f.add("mode", "required")
	case !slices.Contains([]string{ModeVideo, ModeInPerson, ModePhone}, *raw.Mode):
		f.add("mode", "invalid")
	default:
		out.Mode = *raw.Mode
	}
	if raw.Guests == nil {
		return out
	}
	out.Guests.ContactIDs, out.Guests.UserIDs = unique(raw.Guests.ContactIDs), unique(raw.Guests.UserIDs)
	for _, person := range raw.Guests.Others {
		name, email := f.line("guests.others", person.Name, maxName), f.line("guests.others", person.Email, maxEmail)
		if name == nil || email == nil {
			f.add("guests.others", "required")
			continue
		}
		address := strings.ToLower(*email)
		if parsed, err := mail.ParseAddress(address); err != nil || parsed.Address != address {
			f.add("guests.others", "invalid_email")
			continue
		}
		if !slices.ContainsFunc(out.Guests.Others, func(o Other) bool { return o.Email == address }) {
			out.Guests.Others = append(out.Guests.Others, Other{Name: *name, Email: address})
		}
	}
	slices.SortFunc(out.Guests.Others, func(a, b Other) int { return strings.Compare(a.Email, b.Email) })
	if 1+len(out.Guests.ContactIDs)+len(out.Guests.UserIDs)+len(out.Guests.Others) > MaxGuests {
		f.add("guests", "too_many")
	}
	return out
}

func unique(ids []uuid.UUID) []uuid.UUID {
	out := slices.Clone(ids)
	slices.SortFunc(out, func(a, b uuid.UUID) int { return strings.Compare(a.String(), b.String()) })
	if out = slices.Compact(out); out == nil {
		return []uuid.UUID{}
	}
	return out
}

// Told says what a change means for the people who stay (E8). News is worth an email and a new calendar file; Ask is worth
// asking again whether they can: the link of a video call that was missing is news, and nobody has to confirm it.
type Told struct{ News, Ask bool }

func Compare(before Interview, after Plan) Told {
	moved := !before.StartsAt.Equal(after.StartsAt) || before.Minutes != after.Minutes || before.Mode != after.Mode
	place := deref(before.Place) != deref(after.Place)
	return Told{News: moved || place, Ask: moved || place && after.Mode != ModeVideo}
}

func deref(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}
