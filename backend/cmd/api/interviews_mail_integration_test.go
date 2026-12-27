//go:build integration

package main

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/mail"
	"github.com/google/uuid"
)

// fakePost keeps the letters; before runs while one is on its way.
type fakePost struct {
	mu      sync.Mutex
	letters []mail.Letter
	fail    error
	before  func(mail.Letter)
}

func (f *fakePost) Deliver(_ context.Context, letter mail.Letter) (string, error) {
	if f.before != nil {
		f.before(letter)
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.fail != nil {
		return "", f.fail
	}
	f.letters = append(f.letters, letter)
	return "msg-" + letter.DeliveryID.String(), nil
}

// post sends what is due and says who got what, in order of name.
func (w *portalWorld) post(t *testing.T, f *fakePost) string {
	t.Helper()
	f.letters = nil
	if _, err := mail.NewMailer(w.h.pool, f).Send(t.Context()); err != nil {
		t.Fatal(err)
	}
	out := []string{}
	for _, letter := range f.letters {
		out = append(out, string(letter.Kind)+" to "+letter.GuestName)
	}
	slices.Sort(out)
	return strings.Join(out, ", ")
}

// due brings the emails of one kind forward, as if their hour had come.
func (w *portalWorld) due(t *testing.T, id string, kinds ...string) {
	t.Helper()
	w.exec(t, `UPDATE interview_emails SET due_at=now()-interval '1 second' WHERE interview_id=$1 AND kind=ANY($2) AND status='pending'`, id, kinds)
}

// queue is every email of an interview: guest, kind, sequence, how it ended.
func (w *portalWorld) queue(t *testing.T, id string) string {
	t.Helper()
	var out string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT COALESCE(string_agg(concat_ws(' ',g.kind,e.kind,e.sequence,e.status,e.skip_reason),', ' ORDER BY g.kind,e.sequence,e.kind,e.status),'')
 FROM interview_emails e JOIN interview_guests g ON g.id=e.guest_id WHERE e.interview_id=$1`, id).Scan(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

func (w *portalWorld) guest(t *testing.T, id, kind string) (out string) {
	t.Helper()
	if err := w.h.pool.QueryRow(t.Context(), `SELECT id FROM interview_guests WHERE interview_id=$1 AND kind=$2 AND removed_at IS NULL`, id, kind).Scan(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

func is(t *testing.T, what, got, want string) {
	t.Helper()
	if got != want {
		t.Errorf("%s:\n got %s\nwant %s", what, got, want)
	}
}

const inFiveDays = 5 * tomorrow

var ana = meeting{"others": []meeting{{"name": "Ana Otra", "email": "ana.otra@correo.example"}}}

// meetingTold schedules with somebody else invited and lets the invitations out.
func (w *portalWorld) meetingTold(t *testing.T, f *fakePost) (meetingAnswer, string) {
	t.Helper()
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(w.seed(t, 0), inFiveDays).with(meeting{"guests": ana, "message": "Trae tu portafolio"})), 201)
	w.due(t, out.ID, "invitation")
	name := out.Candidate.Name
	is(t, "invitations", w.post(t, f), sorted("invitation to "+name, "invitation to Ana Otra"))
	return out, name
}

func sorted(lines ...string) string { slices.Sort(lines); return strings.Join(lines, ", ") }

// S2, S4, E10: the news in a minute, the day before at nine and half an hour before; only what is still to come.
func TestInterviewsMail_WhatIsQueued(t *testing.T) {
	w := newPortalWorld(t)
	pid := w.seed(t, 0)
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, inFiveDays)), 201)
	is(t, "queue", w.queue(t, out.ID), "candidate day_before 1 pending, candidate invitation 1 pending, candidate soon 1 pending")
	mexico, err := time.LoadLocation("America/Mexico_City")
	if err != nil {
		t.Fatal(err)
	}
	local := out.StartsAt.In(mexico)
	for kind, want := range map[string]time.Time{"invitation": time.Now().Add(time.Minute), "soon": out.StartsAt.Add(-30 * time.Minute),
		"day_before": time.Date(local.Year(), local.Month(), local.Day()-1, 9, 0, 0, 0, mexico)} {
		var at time.Time
		if err := w.h.pool.QueryRow(t.Context(), `SELECT due_at FROM interview_emails WHERE interview_id=$1 AND kind=$2`, out.ID, kind).Scan(&at); err != nil {
			t.Fatal(err)
		}
		if at.Sub(want).Abs() > 10*time.Second {
			t.Errorf("%s at %s, want %s", kind, at, want)
		}
	}
	f := &fakePost{}
	is(t, "nothing before its hour", w.post(t, f), "")
	near := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, 20*time.Minute)), 201)
	is(t, "in twenty minutes", w.queue(t, near.ID), "candidate invitation 1 pending")
}

// The letter says what the interview is now (an internal area is no client), its link is stored only as a hash, and the same request twice queues once.
func TestInterviewsMail_TheLetter(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{}
	out, name := w.meetingTold(t, f)
	for _, letter := range f.letters {
		if letter.ID.String() != out.ID || letter.Agency == "" || letter.Recruiter != out.ScheduledBy || !strings.Contains(letter.RecruiterEmail, "@") || letter.VacancyTitle != out.Vacancy.Title ||
			letter.CandidateName != name || !letter.StartsAt.Equal(out.StartsAt) || letter.Minutes != 45 || letter.Mode != "video" || letter.Place != nil || letter.Message == nil || *letter.Message != "Trae tu portafolio" ||
			letter.ClientName != "" || letter.Before != nil || letter.Answered || letter.ForCandidate != (letter.GuestName == name) || letter.Revision < 1 {
			t.Errorf("%+v", letter)
		}
		if letter.GuestName == "Ana Otra" && letter.GuestEmail != "ana.otra@correo.example" {
			t.Errorf("to %s", letter.GuestEmail)
		}
		if with := strings.Join(letter.With, ", "); with != map[bool]string{true: "Ana Otra", false: ""}[letter.ForCandidate] {
			t.Errorf("%s goes with %q", letter.GuestName, with)
		}
		hash := sha256.Sum256([]byte(letter.Link))
		var guest string
		if err := w.h.pool.QueryRow(t.Context(), `SELECT CASE g.kind WHEN 'candidate' THEN $2 ELSE g.name END FROM interview_links l JOIN interview_guests g ON g.id=l.guest_id WHERE l.token_sha256=$1`, hash[:], name).Scan(&guest); err != nil || guest != letter.GuestName {
			t.Errorf("the link of %s is of %s: %v", letter.GuestName, guest, err)
		}
	}
	for _, guest := range w.calendar(t, w.actor).Items[0].Guests {
		if !guest.Told {
			t.Errorf("%s was told", guest.Name)
		}
	}
	is(t, "sent once", w.post(t, f), "")
}

// A reminder queued days ahead still leaves when its hour comes, and an old one does not say «tomorrow» on the day itself.
func TestInterviewsMail_Reminders(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{}
	out, name := w.meetingTold(t, f)
	w.exec(t, `UPDATE interview_emails SET created_at=now()-interval '20 days' WHERE interview_id=$1`, out.ID)
	w.exec(t, `UPDATE interview_guests SET response='confirmed',responded_at=now() WHERE id=$1`, w.guest(t, out.ID, "candidate"))
	w.exec(t, `UPDATE interview_guests SET response='declined',responded_at=now() WHERE id=$1`, w.guest(t, out.ID, "other"))
	w.due(t, out.ID, "day_before", "soon")
	is(t, "whoever said no gets neither", w.post(t, f), sorted("day_before to "+name, "soon to "+name))
	for _, letter := range f.letters {
		if !letter.Answered {
			t.Errorf("%s asks somebody who confirmed", letter.Kind)
		}
	}
	is(t, "queue", w.queue(t, out.ID), "candidate day_before 1 sent, candidate invitation 1 sent, candidate soon 1 sent, other day_before 1 skipped declined, other invitation 1 sent, other soon 1 skipped declined")

	late := w.met(t, w.meet(t, w.actor, "POST", "", plan(out.Candidate.Participation, inFiveDays)), 201)
	w.exec(t, `UPDATE interviews SET starts_at=now()+interval '1 minute' WHERE id=$1`, late.ID)
	w.due(t, late.ID, "day_before", "soon")
	want := "soon to " + name
	if mexico, _ := time.LoadLocation("America/Mexico_City"); time.Now().In(mexico).Day() != time.Now().Add(time.Minute).In(mexico).Day() {
		t.Skip("midnight is a minute away")
	}
	is(t, "the same day", w.post(t, f), want)
	w.exec(t, `UPDATE interviews SET starts_at=now()-interval '1 minute' WHERE id=$1`, late.ID)
	w.due(t, late.ID, "invitation")
	is(t, "already started", w.post(t, f), "")
	is(t, "queue of the late one", w.queue(t, late.ID), "candidate day_before 1 skipped too_late, candidate invitation 1 skipped too_late, candidate soon 1 sent")
}

// S7, E8: who had heard gets «changed», who had not gets the invitation, and the old hour is never sent again.
func TestInterviewsMail_AChange(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{}
	out, name := w.meetingTold(t, f)
	first := f.letters[0].Revision
	w.exec(t, `UPDATE interviews SET created_at=created_at-interval '1 minute' WHERE id=$1`, out.ID)
	both := meeting{"others": append([]meeting{{"name": "Beto Nuevo", "email": "beto@correo.example"}}, ana["others"].([]meeting)...)}
	moved := w.met(t, w.change(t, out, meeting{"starts_at": time.Now().Add(6 * tomorrow).UTC().Format(time.RFC3339), "guests": both}), 200)
	if again := w.met(t, w.change(t, moved, meeting{"duration_minutes": 60, "guests": both}), 200); again.Sequence != 3 {
		t.Fatalf("sequence %d", again.Sequence)
	}
	w.due(t, out.ID, "invitation", "changed")
	is(t, "one each, about the last hour", w.post(t, f), sorted("changed to "+name, "changed to Ana Otra", "invitation to Beto Nuevo"))
	for _, letter := range f.letters {
		if letter.Minutes != 60 || letter.Revision <= first || letter.Kind == mail.Changed && (letter.Before == nil || !letter.Before.Equal(out.StartsAt)) {
			t.Errorf("%+v", letter)
		}
	}
	w.due(t, out.ID, "day_before", "soon")
	is(t, "one reminder of each, about the new hour", w.post(t, f), sorted("day_before to "+name, "day_before to Ana Otra", "day_before to Beto Nuevo", "soon to "+name, "soon to Ana Otra", "soon to Beto Nuevo"))
}

// Adding somebody without moving anything invites them and nobody else; a new message alone sends nothing.
func TestInterviewsMail_AddingSomebodyIsNoNews(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{}
	out, name := w.meetingTold(t, f)
	same := w.met(t, w.change(t, out, meeting{"message": "Otro mensaje", "guests": ana}), 200)
	w.due(t, out.ID, "invitation", "changed")
	is(t, "a message", w.post(t, f), "")
	w.met(t, w.change(t, same, meeting{"guests": ana.with(meeting{"contact_ids": []string{w.contact}})}), 200)
	w.due(t, out.ID, "invitation", "changed")
	if got := w.post(t, f); strings.Count(got, " to ") != 1 || !strings.HasPrefix(got, "invitation to ") || strings.Contains(got, name) || strings.Contains(got, "Ana") {
		t.Error(got)
	}
	is(t, "queue", w.queue(t, out.ID), "candidate day_before 1 pending, candidate invitation 1 sent, candidate soon 1 pending, contact day_before 1 pending, contact invitation 1 sent, contact soon 1 pending, other day_before 1 pending, other invitation 1 sent, other soon 1 pending")
}

// Whoever is taken out hears it once, even if the interview changes again before that email leaves.
func TestInterviewsMail_TakenOut(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{}
	out, name := w.meetingTold(t, f)
	alone := w.met(t, w.change(t, out, meeting{"guests": meeting{}}), 200)
	w.met(t, w.change(t, alone, meeting{"duration_minutes": 60, "guests": meeting{}}), 200)
	is(t, "taken out", w.post(t, f), "cancelled to Ana Otra")
	is(t, "once", w.post(t, f), "")
	w.due(t, out.ID, "changed")
	is(t, "who stays", w.post(t, f), "changed to "+name)

	unheard := w.met(t, w.meet(t, w.actor, "POST", "", plan(out.Candidate.Participation, inFiveDays).with(meeting{"guests": ana})), 201)
	w.met(t, w.change(t, unheard, meeting{"guests": meeting{}}), 200)
	w.due(t, unheard.ID, "cancelled", "soon", "day_before")
	is(t, "who never heard", w.post(t, f), sorted("day_before to "+name, "soon to "+name))
}

// E9: only whoever had been told, with the reason of the recruiter.
func TestInterviewsMail_Cancelled(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{}
	out, name := w.meetingTold(t, f)
	w.met(t, w.meet(t, w.actor, "POST", "/"+out.ID+"/cancel", meeting{"version": out.Version, "message": "Se cubrió la vacante"}), 200)
	is(t, "told", w.post(t, f), sorted("cancelled to "+name, "cancelled to Ana Otra"))
	if letter := f.letters[0]; letter.CancelMessage == nil || *letter.CancelMessage != "Se cubrió la vacante" {
		t.Errorf("%+v", letter)
	}
	is(t, "queue", w.queue(t, out.ID), "candidate day_before 1 skipped cancelled, candidate invitation 1 sent, candidate soon 1 skipped cancelled, candidate cancelled 2 sent, other day_before 1 skipped cancelled, other invitation 1 sent, other soon 1 skipped cancelled, other cancelled 2 sent")

	quick := w.met(t, w.meet(t, w.actor, "POST", "", plan(out.Candidate.Participation, inFiveDays)), 201)
	w.met(t, w.meet(t, w.actor, "POST", "/"+quick.ID+"/cancel", meeting{"version": 1}), 200)
	is(t, "nobody had heard", w.queue(t, quick.ID), "candidate day_before 1 skipped cancelled, candidate invitation 1 skipped cancelled, candidate soon 1 skipped cancelled")
}

// Undo works until the first email leaves, also while it is on its way.
func TestInterviewsMail_TakeBack(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{}
	pid := w.seed(t, 0)
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, inFiveDays)), 201)
	w.due(t, out.ID, "invitation")
	f.before = func(mail.Letter) {
		w.refused(t, "on its way", w.meet(t, w.actor, "DELETE", "/"+out.ID, nil), 409, "interview_already_told")
	}
	is(t, "sent", w.post(t, f), "invitation to "+out.Candidate.Name)
	f.before = nil
	w.refused(t, "sent", w.meet(t, w.actor, "DELETE", "/"+out.ID, nil), 409, "interview_already_told")

	quick := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, inFiveDays)), 201)
	if r := w.meet(t, w.actor, "DELETE", "/"+quick.ID, nil); r.status != 204 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	is(t, "nothing left", w.queue(t, quick.ID), "")
}

// One a day for each guest, and tomorrow another one that does leave.
func TestInterviewsMail_Nudge(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{}
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(w.seed(t, 0), inFiveDays).with(meeting{"guests": ana})), 201)
	candidate, other := w.guest(t, out.ID, "candidate"), w.guest(t, out.ID, "other")
	nudge := func(guest string) draftFlowResponse {
		return w.meet(t, w.actor, "POST", "/"+out.ID+"/nudge", meeting{"guest_id": guest})
	}
	w.refused(t, "the invitation is about to leave", nudge(candidate), 409, "already_reminded")
	w.due(t, out.ID, "invitation")
	w.post(t, f)
	if r := nudge(candidate); r.status != 202 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	is(t, "only them", w.post(t, f), "nudge to "+out.Candidate.Name)
	w.refused(t, "twice", nudge(candidate), 409, "already_reminded")
	w.exec(t, `UPDATE interview_emails SET dedupe_key=replace(dedupe_key,(now() AT TIME ZONE 'America/Mexico_City')::date::text,'yesterday') WHERE interview_id=$1 AND kind='nudge'`, out.ID)
	if r := nudge(candidate); r.status != 202 {
		t.Fatalf("another day: %d %s", r.status, r.body)
	}
	// They answer before it leaves.
	w.exec(t, `UPDATE interview_guests SET response='confirmed',responded_at=now() WHERE id=$1`, candidate)
	is(t, "already answered", w.post(t, f), "")
	w.refused(t, "answered", nudge(candidate), 409, "interview_closed")
	w.refused(t, "nobody", nudge(uuid.NewString()), 404, "not_found")
	w.exec(t, `UPDATE interviews SET starts_at=now()-interval '1 minute' WHERE id=$1`, out.ID)
	w.refused(t, "started", nudge(other), 409, "interview_closed")
}

// Nobody is written to by mistake: a returned address, a contact turned off, a candidate without one.
func TestInterviewsMail_WhoCannotBeReached(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{}
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(w.seed(t, 0), inFiveDays).with(meeting{"guests": ana.with(meeting{"contact_ids": []string{w.contact}})})), 201)
	w.exec(t, `INSERT INTO email_suppressions (address,reason) VALUES ('ana.otra@correo.example','bounce') ON CONFLICT DO NOTHING`)
	t.Cleanup(func() {
		if _, err := w.h.pool.Exec(context.Background(), `DELETE FROM email_suppressions WHERE address='ana.otra@correo.example'`); err != nil {
			t.Error(err)
		}
	})
	w.exec(t, `UPDATE client_contacts SET disabled_at=now() WHERE id=$1`, w.contact)
	w.due(t, out.ID, "invitation")
	is(t, "who gets it", w.post(t, f), "invitation to "+out.Candidate.Name)
	is(t, "queue", w.queue(t, out.ID), "candidate day_before 1 pending, candidate invitation 1 sent, candidate soon 1 pending, contact day_before 1 pending, contact invitation 1 skipped recipient_gone, contact soon 1 pending, other day_before 1 pending, other invitation 1 skipped suppressed, other soon 1 pending")
	for _, guest := range w.calendar(t, w.actor).Items[0].Guests {
		if guest.Told != (guest.Kind == "candidate") {
			t.Errorf("%s told %v", guest.Kind, guest.Told)
		}
	}
}

// A failure waits and tries again; one that cannot be cured ends. Two loops send one email.
func TestInterviewsMail_FailuresAndTwoLoops(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{fail: errors.New("down")}
	pid := w.seed(t, 0)
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, inFiveDays)), 201)
	w.due(t, out.ID, "invitation")
	is(t, "down", w.post(t, f), "")
	var wait float64
	if err := w.h.pool.QueryRow(t.Context(), `SELECT extract(epoch FROM due_at-now()) FROM interview_emails WHERE interview_id=$1 AND kind='invitation' AND status='pending' AND attempts=1 AND lease_until IS NULL`, out.ID).Scan(&wait); err != nil || wait < 50 || wait > 61 {
		t.Errorf("waits %v: %v", wait, err)
	}
	f.fail = nil
	w.due(t, out.ID, "invitation")
	var both sync.WaitGroup
	failures := make([]error, 2)
	for i := range failures {
		both.Go(func() { _, failures[i] = mail.NewMailer(w.h.pool, f).Send(t.Context()) })
	}
	both.Wait()
	if err := errors.Join(failures...); err != nil || len(f.letters) != 1 {
		t.Errorf("%d letters, %v", len(f.letters), err)
	}
	bad := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, inFiveDays)), 201)
	w.due(t, bad.ID, "invitation")
	f.fail = fmt.Errorf("%w: no", mail.ErrPermanent)
	w.post(t, f)
	is(t, "no cure", w.queue(t, bad.ID), "candidate day_before 1 pending, candidate invitation 1 failed, candidate soon 1 pending")
}

// What is old is forgotten, the interview and who came stay.
func TestInterviewsMail_Purge(t *testing.T) {
	w := newPortalWorld(t)
	f := &fakePost{}
	out, _ := w.meetingTold(t, f)
	count := func() string {
		var got string
		if err := w.h.pool.QueryRow(t.Context(), `SELECT concat_ws(' ',(SELECT count(*) FROM interview_links l JOIN interview_guests g ON g.id=l.guest_id WHERE g.interview_id=$1),
 (SELECT count(*) FROM interview_emails WHERE interview_id=$1 AND status='sent'),(SELECT name||' '||email FROM interview_guests WHERE interview_id=$1 AND kind='other'))`, out.ID).Scan(&got); err != nil {
			t.Fatal(err)
		}
		return got
	}
	purge := func() {
		if err := mail.NewMailer(w.h.pool, nil).Purge(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	purge()
	is(t, "young", count(), "2 2 Ana Otra ana.otra@correo.example")
	w.exec(t, `UPDATE interviews SET starts_at=now()-interval '31 days' WHERE id=$1`, out.ID)
	purge()
	is(t, "a month later", count(), "0 2 Ana Otra ana.otra@correo.example")
	w.exec(t, `UPDATE interviews SET starts_at=now()-interval '181 days' WHERE id=$1`, out.ID)
	w.exec(t, `UPDATE interview_emails SET created_at=now()-interval '181 days' WHERE interview_id=$1`, out.ID)
	purge()
	is(t, "half a year later", count(), "0 0 Invitado borrado@invalid")
}
