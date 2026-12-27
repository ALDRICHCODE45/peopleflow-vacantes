//go:build integration

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/guest"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/mail"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email"
	runtimeconfig "github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/config"
	"github.com/jackc/pgx/v5/pgxpool"
)

var interviewEmailsForTests = runtimeconfig.NotificationsEmailConfig{Mailer: runtimeconfig.MailerLog, From: "PeopleFlow <no-reply@peopleflow.example>", AppBaseURL: "https://app.peopleflow.example"}

func interviewGuestForTests(t *testing.T, pool *pgxpool.Pool, events auditport.AuditEventRepository) *guest.Handler {
	t.Helper()
	handler, err := newInterviewGuestHandler(pool, interviewEmailsForTests, events)
	if err != nil {
		t.Fatal(err)
	}
	return handler
}

type guestAnswer struct {
	State     string
	CanAnswer bool `json:"can_answer"`
	Guest     struct{ Kind, Name string }
	Vacancy   string
	Client    *string
	Candidate string
	StartsAt  time.Time `json:"starts_at"`
	Place     *string
	Message   *string
	Cancel    *string `json:"cancel_message"`
	Sequence  int
	Answer    struct {
		Response string
		Days     []string
		Part     *string
		Note     *string
		Leaves   bool `json:"leaves_process"`
	}
	Others []struct{ Kind, Name string }
}

// knock is a request of somebody invited, who has a link and no session.
func (w *portalWorld) knock(t *testing.T, method, path, link string, body any) draftFlowResponse {
	t.Helper()
	raw := ""
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		raw = string(encoded)
	}
	r := w.h.do(t, method, "/v2/interview"+path, raw, "", map[string]string{"X-PF-Interview-Link": link})
	for name, want := range map[string]string{"Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex"} {
		if got := r.header.Get(name); got != want {
			t.Errorf("%s %s: %s %q", method, path, name, got)
		}
	}
	return r
}

func (w *portalWorld) saw(t *testing.T, r draftFlowResponse) (out guestAnswer) {
	t.Helper()
	if r.status != 200 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func guestLink(t *testing.T, f *fakePost, name string) string {
	t.Helper()
	for _, letter := range f.letters {
		if letter.GuestName == name {
			return letter.Link
		}
	}
	t.Fatalf("nothing for %s", name)
	return ""
}

// S3.1, E7: each one sees theirs, nobody sees an address, and looking answers nothing.
func TestInterviewsGuest_WhatEachOneSees(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{}
	pid := w.seed(t, 0)
	w.exec(t, `UPDATE job_draft_requesters SET kind='client' WHERE id=$1`, w.client)
	w.exec(t, `UPDATE users SET full_name='Renata Solís Peña' WHERE id=(SELECT candidate_id FROM process_participations WHERE id=$1)`, pid)
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, inFiveDays).with(meeting{"place": "https://meet.example/a", "message": "Trae tu portafolio",
		"guests": ana.with(meeting{"contact_ids": []string{w.contact}, "user_ids": []string{w.actor.userID.String()}})})), 201)
	w.due(t, out.ID, "invitation")
	w.post(t, f)
	name := out.Candidate.Name
	first, _, _ := strings.Cut(name, " ")
	before := w.rows(t)
	if len(f.letters) != 4 {
		t.Fatalf("%d letters", len(f.letters))
	}
	for _, letter := range f.letters {
		if letter.ClientName != out.Client.Name {
			t.Errorf("client %q", letter.ClientName)
		}
		r := w.knock(t, "GET", "/", letter.Link, nil)
		got := w.saw(t, r)
		known := name
		if got.Guest.Kind == "other" {
			known = first
			if strings.Contains(string(r.body), name) {
				t.Errorf("somebody from outside reads the full name: %s", r.body)
			}
		}
		if got.State != "open" || !got.CanAnswer || got.Guest.Name != letter.GuestName || got.Candidate != known || got.Vacancy != out.Vacancy.Title || got.Client == nil || *got.Client != out.Client.Name ||
			*got.Place != "https://meet.example/a" || *got.Message != "Trae tu portafolio" || len(got.Others) != 3 || got.Answer.Response != "pending" || got.Sequence != 1 {
			t.Errorf("%s", r.body)
		}
		if strings.Contains(string(r.body), "@") {
			t.Errorf("an address: %s", r.body)
		}
	}
	is(t, "looking", w.rows(t), before)
}

// S2, S8: the answer reaches the recruiter, saying it twice is once, and nobody moves.
func TestInterviewsGuest_Answers(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{}
	out, name := w.meetingTold(t, f)
	link, other := guestLink(t, f, name), guestLink(t, f, "Ana Otra")
	if got := w.saw(t, w.knock(t, "POST", "/confirm", link, meeting{"sequence": 1})); got.Answer.Response != "confirmed" || !got.CanAnswer {
		t.Errorf("%+v", got)
	}
	once := w.rows(t)
	w.saw(t, w.knock(t, "POST", "/confirm", link, meeting{"sequence": 1}))
	is(t, "twice", w.rows(t), once)
	// The recruiter was editing: they find out instead of writing over it.
	w.refused(t, "an old version", w.change(t, out, meeting{"guests": ana}), 409, "interview_changed", `"response":"confirmed"`)

	day := time.Now().Add(3 * tomorrow).In(time.UTC).Format(time.DateOnly)
	got := w.saw(t, w.knock(t, "POST", "/decline", link, meeting{"sequence": 1, "days": []string{day}, "part": "morning", "note": "Tengo examen", "leaves_process": true}))
	if got.Answer.Response != "declined" || len(got.Answer.Days) != 1 || got.Answer.Days[0] != day || *got.Answer.Part != "morning" || *got.Answer.Note != "Tengo examen" || !got.Answer.Leaves {
		t.Errorf("%+v", got.Answer)
	}
	is(t, "what the recruiter sees", w.calendar(t, w.actor).Items[0].guests(), "candidate "+name+" declined, other Ana Otra pending")
	if item := w.calendar(t, w.actor).Items[0]; !item.Candidate.Active || item.Status != "scheduled" {
		t.Error("an answer moved the candidate or the interview")
	}
	// They can again.
	if got := w.saw(t, w.knock(t, "POST", "/confirm", link, meeting{"sequence": 1})); got.Answer.Note != nil || got.Answer.Leaves || len(got.Answer.Days) != 0 {
		t.Errorf("what they said before stays: %+v", got.Answer)
	}
	before := w.rows(t)
	w.refused(t, "only the candidate leaves", w.knock(t, "POST", "/decline", other, meeting{"sequence": 1, "leaves_process": true}), 400, "validation_error", "leaves_process")
	w.refused(t, "a day that passed", w.knock(t, "POST", "/decline", link, meeting{"sequence": 1, "days": []string{"2020-01-01"}}), 400, "validation_error", "days")
	w.refused(t, "a key nobody knows", w.knock(t, "POST", "/confirm", link, meeting{"sequence": 1, "x": 1}), 400, "invalid_request")
	is(t, "refused", w.rows(t), before)
	var events string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT string_agg(concat_ws(' ',actor_type,metadata->>'guest_kind',metadata->>'response'),', ' ORDER BY occurred_at,id) FROM audit_events WHERE company_id=$1 AND event_type='InterviewAnswered'`, w.company.companyID).Scan(&events); err != nil {
		t.Fatal(err)
	}
	is(t, "audit", events, "system candidate confirmed, system candidate declined, system candidate confirmed")
}

// Nobody confirms an hour that no longer exists, and the first link still opens the new one, however far it goes.
func TestInterviewsGuest_MovedMeanwhile(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{}
	out, name := w.meetingTold(t, f)
	link := guestLink(t, f, name)
	moved := w.met(t, w.change(t, out, meeting{"starts_at": time.Now().Add(60 * tomorrow).UTC().Format(time.RFC3339), "guests": ana}), 200)
	before := w.rows(t)
	w.refused(t, "the old hour", w.knock(t, "POST", "/confirm", link, meeting{"sequence": 1}), 409, "interview_changed")
	is(t, "refused", w.rows(t), before)
	got := w.saw(t, w.knock(t, "GET", "/", link, nil))
	if !got.StartsAt.Equal(moved.StartsAt) || got.Sequence != 2 {
		t.Errorf("%+v", got)
	}
	w.saw(t, w.knock(t, "POST", "/confirm", link, meeting{"sequence": 2}))
}

func TestInterviewsGuest_WhatNoLongerIs(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{}
	out, name := w.meetingTold(t, f)
	link, other := guestLink(t, f, name), guestLink(t, f, "Ana Otra")
	closed := func(what, link string) {
		t.Helper()
		before := w.rows(t)
		w.refused(t, what, w.knock(t, "POST", "/confirm", link, meeting{"sequence": 1}), 409, "interview_closed")
		is(t, what, w.rows(t), before)
	}
	alone := w.met(t, w.change(t, out, meeting{"guests": meeting{}, "message": "Trae tu portafolio"}), 200)
	if got := w.saw(t, w.knock(t, "GET", "/", other, nil)); got.State != "cancelled" || got.CanAnswer || got.Message != nil || len(got.Others) != 0 {
		t.Errorf("taken out: %+v", got)
	}
	closed("taken out", other)

	w.exec(t, `UPDATE interviews SET starts_at=now()-interval '10 minutes' WHERE id=$1`, out.ID)
	if got := w.saw(t, w.knock(t, "GET", "/", link, nil)); got.State != "open" || got.CanAnswer {
		t.Errorf("it started: %+v", got)
	}
	closed("it started", link)
	w.exec(t, `UPDATE interviews SET starts_at=now()-interval '2 hours' WHERE id=$1`, out.ID)
	if got := w.saw(t, w.knock(t, "GET", "/", link, nil)); got.State != "past" {
		t.Errorf("it ended: %+v", got)
	}
	w.exec(t, `UPDATE interviews SET starts_at=now()-interval '26 hours' WHERE id=$1`, out.ID)
	w.refused(t, "a day later", w.knock(t, "GET", "/", link, nil), 404, "not_found")

	w.exec(t, `UPDATE interviews SET starts_at=now()+interval '3 days' WHERE id=$1`, out.ID)
	w.met(t, w.meet(t, w.actor, "POST", "/"+out.ID+"/cancel", meeting{"version": alone.Version, "message": "Se cubrió la vacante"}), 200)
	if got := w.saw(t, w.knock(t, "GET", "/", link, nil)); got.State != "cancelled" || got.Cancel == nil || *got.Cancel != "Se cubrió la vacante" || got.Message != nil {
		t.Errorf("cancelled: %+v", got)
	}
	closed("cancelled", link)
	w.refused(t, "its calendar file", w.knock(t, "GET", "/calendar", link, nil), 409, "interview_closed")
}

// A link that is not real says nothing, and whoever tries many waits; a real one still works from the same place.
func TestInterviewsGuest_Strangers(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{}
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(w.seed(t, 0), inFiveDays).with(meeting{"guests": meeting{"contact_ids": []string{w.contact}}})), 201)
	w.due(t, out.ID, "invitation")
	w.post(t, f)
	contact := guestLink(t, f, out.Guests[1].Name)
	w.saw(t, w.knock(t, "GET", "/", contact, nil))
	w.exec(t, `UPDATE client_contacts SET disabled_at=now() WHERE id=$1`, w.contact)
	w.refused(t, "a contact turned off", w.knock(t, "GET", "/", contact, nil), 404, "not_found")
	w.exec(t, `UPDATE client_contacts SET disabled_at=NULL WHERE id=$1`, w.contact)
	w.refused(t, "a link of the client's portal", w.knock(t, "GET", "/", w.link, nil), 404, "not_found")
	w.refused(t, "a wrong body without a link", w.knock(t, "POST", "/confirm", "x", meeting{}), 404, "not_found")
	last := draftFlowResponse{}
	for range 40 {
		last = w.knock(t, "GET", "/", "not-a-link", nil)
	}
	if last.status != 429 {
		t.Errorf("%d %s", last.status, last.body)
	}
}

type capturedMail struct{ messages []email.Message }

func (c *capturedMail) Send(_ context.Context, m email.Message) (string, error) {
	c.messages = append(c.messages, m)
	return "id", nil
}

// From the button of the recruiter to the bytes of the email: the same event in the calendar, each time newer.
func TestInterviewsGuest_TheCalendarMovesOneEvent(t *testing.T) {
	w := newPortalWorld(t)
	renderer, err := email.NewInterviewRenderer(notificationRendererSettings(interviewEmailsForTests))
	if err != nil {
		t.Fatal(err)
	}
	box := &capturedMail{}
	send := func(id string, kinds ...string) string {
		t.Helper()
		box.messages = nil
		w.exec(t, `UPDATE interviews SET created_at=created_at-interval '1 minute' WHERE id=$1`, id)
		w.due(t, id, kinds...)
		if _, err := mail.NewMailer(w.h.pool, interviewPost{renderer, box, noPace{}}).Send(t.Context()); err != nil {
			t.Fatal(err)
		}
		if len(box.messages) != 1 || box.messages[0].Calendar == nil {
			t.Fatalf("%d emails", len(box.messages))
		}
		if _, err := email.BuildRaw(box.messages[0], time.Now()); err != nil {
			t.Fatal(err)
		}
		return strings.ReplaceAll(box.messages[0].Calendar.Content, "\r\n ", "")
	}
	field := func(file, name string) string {
		t.Helper()
		_, rest, ok := strings.Cut(file, "\r\n"+name+":")
		if !ok {
			t.Fatalf("without %s:\n%s", name, file)
		}
		value, _, _ := strings.Cut(rest, "\r\n")
		return value
	}
	number := func(file string) (n int) {
		t.Helper()
		if _, err := fmt.Sscan(field(file, "SEQUENCE"), &n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(w.seed(t, 0), inFiveDays)), 201)
	invited := send(out.ID, "invitation")
	link := box.messages[0].Text[strings.Index(box.messages[0].Text, "/entrevista/")+len("/entrevista/"):]
	link, _, _ = strings.Cut(link, "?")
	moved := w.met(t, w.change(t, out, meeting{"duration_minutes": 60, "guests": meeting{}}), 200)
	changed := send(out.ID, "changed")

	r := w.knock(t, "GET", "/calendar", link, nil)
	own := strings.ReplaceAll(string(r.body), "\r\n ", "")
	if r.status != 200 || r.header.Get("Content-Type") != "text/calendar; charset=utf-8" || !strings.Contains(own, "/entrevista/"+link) {
		t.Errorf("%d %s %s", r.status, r.header.Get("Content-Type"), own)
	}
	w.met(t, w.meet(t, w.actor, "POST", "/"+out.ID+"/cancel", meeting{"version": moved.Version}), 200)
	cancelled := send(out.ID)
	for _, file := range []string{changed, own, cancelled} {
		if field(file, "UID") != field(invited, "UID") {
			t.Errorf("another event: %s", field(file, "UID"))
		}
	}
	if !(number(invited) < number(changed) && number(changed) <= number(own) && number(own) < number(cancelled)) || field(cancelled, "METHOD") != "CANCEL" || field(changed, "DTEND") == field(invited, "DTEND") {
		t.Errorf("%d %d %d %d", number(invited), number(changed), number(own), number(cancelled))
	}
}
