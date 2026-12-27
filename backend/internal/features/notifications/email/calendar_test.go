package email

import (
	"io"
	"mime"
	"mime/multipart"
	"net/mail"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

func testEvent() Event {
	return Event{ID: uuid.MustParse("01a00000-0000-7000-8000-00000000000a"), Sequence: 2, StartsAt: time.Date(2027, 1, 7, 12, 15, 0, 0, time.FixedZone("", -6*3600)), Minutes: 45,
		Summary: "Entrevista: Analista", Description: "Trae tu portafolio", Location: "https://meet.example/a",
		Organizer: mail.Address{Name: `Daniela "Dani" Ríos`, Address: "daniela@agencia.example"}, Attendee: mail.Address{Name: "Ana", Address: "ana@correo.example"}}
}

var calendarNow = time.Date(2027, 1, 5, 16, 52, 0, 0, time.UTC)

func unfold(content string) string { return strings.ReplaceAll(content, "\r\n ", "") }

func TestNewCalendar_Request(t *testing.T) {
	got, err := NewCalendar(testEvent(), "peopleflow.example", calendarNow)
	if err != nil {
		t.Fatal(err)
	}
	want := strings.Join([]string{"BEGIN:VCALENDAR", "PRODID:-//PeopleFlow//Entrevistas//ES", "VERSION:2.0", "CALSCALE:GREGORIAN", "METHOD:REQUEST", "BEGIN:VEVENT",
		"UID:interview-01a00000-0000-7000-8000-00000000000a@peopleflow.example", "SEQUENCE:2", "DTSTAMP:20270105T165200Z", "DTSTART:20270107T181500Z", "DTEND:20270107T190000Z",
		"SUMMARY:Entrevista: Analista", "DESCRIPTION:Trae tu portafolio", "LOCATION:https://meet.example/a", "STATUS:CONFIRMED", "TRANSP:OPAQUE",
		`ORGANIZER;CN="Daniela 'Dani' Ríos":mailto:daniela@agencia.example`,
		`ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=FALSE;CN="Ana":mailto:ana@correo.example`,
		"BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT10M", "DESCRIPTION:Entrevista: Analista", "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""}, "\r\n")
	if got.Method != CalendarRequest || unfold(got.Content) != want {
		t.Errorf("%s\n%s", got.Method, unfold(got.Content))
	}
}

// Cancelling keeps the UID, so the calendar removes the event it has, and rings no more.
func TestNewCalendar_Cancel(t *testing.T) {
	e := testEvent()
	e.Cancelled, e.Sequence = true, 3
	got, err := NewCalendar(e, "peopleflow.example", calendarNow)
	if err != nil {
		t.Fatal(err)
	}
	for _, line := range []string{"METHOD:CANCEL", "UID:interview-" + e.ID.String() + "@peopleflow.example", "SEQUENCE:3", "STATUS:CANCELLED"} {
		if !strings.Contains(unfold(got.Content), line+"\r\n") {
			t.Errorf("without %q", line)
		}
	}
	if got.Method != CalendarCancel || strings.Contains(got.Content, "VALARM") {
		t.Errorf("%+v", got)
	}
}

// Nothing a person types can add a property, and no line is too long or cut inside a character.
func TestNewCalendar_WhatPeopleType(t *testing.T) {
	e := testEvent()
	e.Description = "Hola; trae A, B y C:\\\r\nATTENDEE:mailto:otra@x.example\x00\rFIN " + strings.Repeat("ñandú ", 60)
	e.Organizer.Name = "Dani\r\nATTENDEE:mailto:otra@x.example"
	got, err := NewCalendar(e, "peopleflow.example", calendarNow)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(unfold(got.Content), `DESCRIPTION:Hola\; trae A\, B y C:\\\nATTENDEE:mailto:otra@x.example FIN ñandú`) {
		t.Errorf("%s", unfold(got.Content))
	}
	attendees := 0
	for _, line := range strings.Split(got.Content, "\r\n") {
		if len(line) > 75 || strings.ContainsAny(line, "\r\n\x00") || !strings.HasPrefix(line, " ") && strings.ToValidUTF8(line, "") != line {
			t.Errorf("line of %d octets: %q", len(line), line)
		}
		if strings.HasPrefix(line, "ATTENDEE") {
			attendees++
		}
	}
	if attendees != 1 {
		t.Errorf("%d attendees", attendees)
	}
}

func TestNewCalendar_Incomplete(t *testing.T) {
	for name, change := range map[string]func(*Event){
		"no id":            func(e *Event) { e.ID = uuid.Nil },
		"no hour":          func(e *Event) { e.StartsAt = time.Time{} },
		"no title":         func(e *Event) { e.Summary = " " },
		"no address":       func(e *Event) { e.Attendee.Address = "" },
		"two in one":       func(e *Event) { e.Attendee.Address = "a@x.example, b@x.example" },
		"a broken address": func(e *Event) { e.Organizer.Address = "a@x.example\r\nX:1" },
	} {
		e := testEvent()
		change(&e)
		if got, err := NewCalendar(e, "peopleflow.example", calendarNow); err == nil {
			t.Errorf("%s: %+v", name, got)
		}
	}
}

func parts(t *testing.T, msg Message) (types, bodies []string) {
	t.Helper()
	raw, err := BuildRaw(msg, calendarNow)
	if err != nil {
		t.Fatal(err)
	}
	read, err := mail.ReadMessage(strings.NewReader(string(raw.Data)))
	if err != nil {
		t.Fatal(err)
	}
	_, params, err := mime.ParseMediaType(read.Header.Get("Content-Type"))
	if err != nil {
		t.Fatal(err)
	}
	reader := multipart.NewReader(read.Body, params["boundary"])
	for {
		part, err := reader.NextPart()
		if err == io.EOF {
			return types, bodies
		}
		if err != nil {
			t.Fatal(err)
		}
		body, err := io.ReadAll(part)
		if err != nil {
			t.Fatal(err)
		}
		types, bodies = append(types, part.Header.Get("Content-Type")), append(bodies, string(body))
	}
}

func TestBuildRaw_Calendar(t *testing.T) {
	msg := Message{To: "ana@correo.example", From: "PeopleFlow <no-reply@peopleflow.example>", Subject: "Entrevista", Text: "hola", HTML: "<p>hola</p>", MessageID: "<a@peopleflow.example>"}
	// Without a calendar an email is what it was: two parts.
	if types, _ := parts(t, msg); strings.Join(types, "|") != "text/plain; charset=utf-8|text/html; charset=utf-8" {
		t.Errorf("%v", types)
	}
	file, err := NewCalendar(testEvent(), "peopleflow.example", calendarNow)
	if err != nil {
		t.Fatal(err)
	}
	msg.Calendar = file
	types, bodies := parts(t, msg)
	// Last: a mail program shows the last alternative it understands, and only calendars understand this one.
	if len(types) != 3 || types[2] != "text/calendar; charset=utf-8; method=REQUEST" || bodies[2] != file.Content {
		t.Errorf("%v\n%q", types, bodies)
	}
	msg.Calendar = &Calendar{Method: "REQUEST\r\nX: 1", Content: file.Content}
	if _, err := BuildRaw(msg, calendarNow); err == nil {
		t.Error("an unknown method was written in a header")
	}
}
