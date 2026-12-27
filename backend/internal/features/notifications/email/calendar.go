package email

import (
	"errors"
	"fmt"
	"net/mail"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
)

// Calendar methods: what a calendar has to do with the file (RFC 5546).
const (
	CalendarRequest = "REQUEST"
	CalendarCancel  = "CANCEL"
)

// Calendar is the text/calendar part of a Message: mail programs offer it as an invitation.
type Calendar struct{ Method, Content string }

// Event is one interview as the calendar of one guest keeps it (interviews-v1 §4). The same ID with a greater Sequence
// moves the event they already have; Cancelled removes it.
type Event struct {
	ID          uuid.UUID
	Sequence    int
	Cancelled   bool
	StartsAt    time.Time
	Minutes     int
	Summary     string
	Description string
	Location    string
	// Organizer is the recruiter; Attendee the one guest this file is for. It names nobody else.
	Organizer, Attendee mail.Address
}

const (
	calendarInstant = "20060102T150405Z"
	// foldOctets is the longest line of RFC 5545 §3.1, without its line end.
	foldOctets = 75
	// alarmTrigger is contract E11: the calendar of each guest rings ten minutes before.
	alarmTrigger = "-PT10M"
)

// NewCalendar writes the file of one guest; domain is the one of the sender and now is when it is written.
func NewCalendar(e Event, domain string, now time.Time) (*Calendar, error) {
	if e.ID == uuid.Nil || e.Sequence < 1 || e.StartsAt.IsZero() || e.Minutes < 1 || strings.TrimSpace(e.Summary) == "" || domain == "" {
		return nil, errors.New("email: incomplete calendar event")
	}
	organizer, err := calendarPerson(e.Organizer)
	if err != nil {
		return nil, err
	}
	attendee, err := calendarPerson(e.Attendee)
	if err != nil {
		return nil, err
	}
	method, status := CalendarRequest, "CONFIRMED"
	if e.Cancelled {
		method, status = CalendarCancel, "CANCELLED"
	}
	starts := e.StartsAt.UTC()
	var b strings.Builder
	line := func(value string) { b.WriteString(fold(value) + "\r\n") }
	line("BEGIN:VCALENDAR")
	line("PRODID:-//PeopleFlow//Entrevistas//ES")
	line("VERSION:2.0")
	line("CALSCALE:GREGORIAN")
	line("METHOD:" + method)
	line("BEGIN:VEVENT")
	line("UID:interview-" + e.ID.String() + "@" + domain)
	line(fmt.Sprintf("SEQUENCE:%d", e.Sequence))
	line("DTSTAMP:" + now.UTC().Format(calendarInstant))
	line("DTSTART:" + starts.Format(calendarInstant))
	line("DTEND:" + starts.Add(time.Duration(e.Minutes)*time.Minute).Format(calendarInstant))
	line("SUMMARY:" + calendarText(e.Summary))
	if text := calendarText(e.Description); text != "" {
		line("DESCRIPTION:" + text)
	}
	if text := calendarText(e.Location); text != "" {
		line("LOCATION:" + text)
	}
	line("STATUS:" + status)
	line("TRANSP:OPAQUE")
	line("ORGANIZER" + organizer)
	line("ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=FALSE" + attendee)
	if !e.Cancelled {
		line("BEGIN:VALARM")
		line("ACTION:DISPLAY")
		line("TRIGGER:" + alarmTrigger)
		line("DESCRIPTION:" + calendarText(e.Summary))
		line("END:VALARM")
	}
	line("END:VEVENT")
	line("END:VCALENDAR")
	return &Calendar{Method: method, Content: b.String()}, nil
}

// calendarPerson is the end of an ORGANIZER or ATTENDEE line: the name as a parameter and the address as the value.
func calendarPerson(who mail.Address) (string, error) {
	parsed, err := mail.ParseAddress(strings.TrimSpace(who.Address))
	if err != nil || strings.ContainsFunc(parsed.Address, func(r rune) bool { return unicode.IsControl(r) || unicode.IsSpace(r) }) {
		return "", errors.New("email: invalid calendar address")
	}
	name := ""
	// A quoted parameter cannot hold a quote, and has no way to escape it.
	if text := strings.ReplaceAll(displayName(who.Name), `"`, "'"); text != "" {
		name = `;CN="` + text + `"`
	}
	return name + ":mailto:" + parsed.Address, nil
}

var calendarEscapes = strings.NewReplacer(`\`, `\\`, ";", `\;`, ",", `\,`, "\n", `\n`)

// calendarText escapes a TEXT value (RFC 5545 §3.3.11): what a person typed can never start another property.
func calendarText(text string) string {
	text = strings.ReplaceAll(strings.ToValidUTF8(text, ""), "\r\n", "\n")
	text = strings.Map(func(r rune) rune {
		switch {
		case r == '\n':
			return r
		case r == '\t', r == '\r':
			return ' '
		case unicode.IsControl(r):
			return -1
		}
		return r
	}, text)
	return calendarEscapes.Replace(strings.TrimSpace(text))
}

// fold cuts a long line in pieces of at most 75 octets, never inside a character.
func fold(line string) string {
	var b strings.Builder
	room := foldOctets
	for _, r := range line {
		size := utf8.RuneLen(r)
		if size > room {
			b.WriteString("\r\n ")
			room = foldOctets - 1
		}
		b.WriteRune(r)
		room -= size
	}
	return b.String()
}
