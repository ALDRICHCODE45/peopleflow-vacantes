//go:build integration

package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	auditpostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/clientmail"
)

// The emails to the people of a client (client-approval-v1 §8), from the act that causes them to the message that leaves.
type outbox struct {
	mu   sync.Mutex
	sent []email.Message
	fail func(email.Message) error
}

func (o *outbox) Send(_ context.Context, m email.Message) (string, error) {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.fail != nil {
		if err := o.fail(m); err != nil {
			return "", err
		}
	}
	o.sent = append(o.sent, m)
	return "provider-id", nil
}

func (o *outbox) take() []email.Message {
	o.mu.Lock()
	defer o.mu.Unlock()
	out := o.sent
	o.sent = nil
	slices.SortFunc(out, func(a, b email.Message) int { return strings.Compare(a.To, b.To) })
	return out
}

type noPace struct{}

func (noPace) Wait(context.Context) error { return nil }

func (w *portalWorld) mailer(t *testing.T, o *outbox) *clientmail.Mailer {
	t.Helper()
	renderer, err := email.NewClientRenderer(email.Settings{From: "PeopleFlow <avisos@peopleflow.example>", AppBaseURL: "https://app.peopleflow.example"})
	if err != nil {
		t.Fatal(err)
	}
	return clientmail.NewMailer(w.h.pool, clientPost{renderer, o, noPace{}}, auditpostgres.NewAuditEventRepository())
}

// deliver sends what is due and returns it.
func (w *portalWorld) deliver(t *testing.T, o *outbox) []email.Message {
	t.Helper()
	if _, err := w.mailer(t, o).Send(t.Context()); err != nil {
		t.Fatal(err)
	}
	return o.take()
}

func (w *portalWorld) remind(t *testing.T, at time.Time) int {
	t.Helper()
	n, err := w.mailer(t, &outbox{}).Remind(t.Context(), at)
	if err != nil {
		t.Fatal(err)
	}
	return n
}

func (w *portalWorld) emails(t *testing.T) string {
	t.Helper()
	var out string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT COALESCE(string_agg(kind||':'||status||COALESCE(':'||skip_reason,''),' ' ORDER BY kind,status,skip_reason),'') FROM client_email_deliveries WHERE company_id=$1`, w.company.companyID).Scan(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

var portalLink = regexp.MustCompile(`https://app\.peopleflow\.example/portal/([A-Za-z0-9_-]{43})\n`)

func linkOf(t *testing.T, m email.Message) string {
	t.Helper()
	found := portalLink.FindStringSubmatch(m.Text)
	if found == nil {
		t.Fatalf("no link in:\n%s", m.Text)
	}
	return found[1]
}

func to(messages []email.Message) string {
	out := make([]string, len(messages))
	for i, m := range messages {
		out[i] = m.To
	}
	return strings.Join(out, " ")
}

func TestClientEmails_EachRecipientGetsTheirOwnInvitation(t *testing.T) {
	var log bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(lockedWriter{&sync.Mutex{}, &log}, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() { slog.SetDefault(previous) })
	w, _, _, _, _ := twoReviewers(t)
	o := &outbox{}
	messages := w.deliver(t, o)
	if to(messages) != "laura@cliente.example mira@cliente.example roberto@cliente.example" {
		t.Fatalf("sent to %q", to(messages))
	}
	links := map[string]bool{}
	for _, m := range messages {
		if m.Subject != "2 candidatos para Backend Go" || !strings.Contains(m.Text, "Laura, ya hablé con ellos.") {
			t.Errorf("%q\n%s", m.Subject, m.Text)
		}
		if strings.Contains(m.Text+m.HTML+m.Subject, "candidate-private-sentinel") {
			t.Error("the email names a candidate")
		}
		link := linkOf(t, m)
		links[link] = true
		var stored bool
		if err := w.h.pool.QueryRow(t.Context(), `SELECT EXISTS(SELECT 1 FROM client_email_deliveries d WHERE to_jsonb(d)::text LIKE '%'||$1||'%') OR EXISTS(SELECT 1 FROM audit_events a WHERE to_jsonb(a)::text LIKE '%'||$1||'%')`, link).Scan(&stored); err != nil {
			t.Fatal(err)
		}
		if stored || strings.Contains(log.String(), link) || strings.Contains(log.String(), m.To) {
			t.Error("the link or the address was written down")
		}
		if r := w.entry(t, link); r.status != 200 {
			t.Errorf("the link of the email does not open: %d", r.status)
		}
	}
	if len(links) != 3 {
		t.Error("two people share a link")
	}
	if !strings.Contains(log.String(), "client email sent") {
		t.Error("the log was not captured, so half of this test proves nothing")
	}
	if r := w.enter(t, linkOf(t, messages[0])); r.status != 201 {
		t.Errorf("enter %d", r.status)
	}
	if again := w.deliver(t, o); len(again) != 0 {
		t.Errorf("sent twice: %s", to(again))
	}
}

func TestClientEmails_WhatNoLongerMakesSenseIsNotSent(t *testing.T) {
	remind := func(t *testing.T, w *portalWorld) {
		w.deliver(t, &outbox{})
		w.exec(t, `UPDATE client_batches SET due_at=NULL WHERE id=$1`, w.batch)
		if n := w.remind(t, morning(t, 2)); n != 1 {
			t.Fatalf("queued %d", n)
		}
	}
	for name, c := range map[string]struct {
		before func(*testing.T, *portalWorld)
		cause  string
		want   string
	}{
		"disabled contact":             {nil, "", "invitation:skipped:recipient_gone"},
		"suspended company":            {nil, "", "invitation:skipped:recipient_gone"},
		"deleted company":              {nil, "", "invitation:skipped:recipient_gone"},
		"bounced address":              {nil, `INSERT INTO email_suppressions(address,reason) VALUES('laura@cliente.example','bounce')`, "invitation:skipped:suppressed"},
		"all withdrawn":                {nil, `UPDATE client_submissions SET status='withdrawn' WHERE batch_id=$1`, "invitation:skipped:nothing_left"},
		"a week late":                  {nil, `UPDATE client_email_deliveries SET created_at=created_at-interval '7 days' WHERE batch_id=$1`, "invitation:skipped:too_late"},
		"answered before the reminder": {remind, `UPDATE client_submissions SET status='approved' WHERE batch_id=$1`, "invitation:sent reminder:skipped:answered"},
		"asked for no reminders":       {remind, `UPDATE client_contacts SET reminder_unsubscribed_at=now() WHERE id=(SELECT contact_id FROM client_batch_recipients WHERE batch_id=$1)`, "invitation:sent reminder:skipped:reminders_off"},
		"process finished":             {remind, `UPDATE vacancy_processes SET status='closed',process_status='finished' WHERE id=(SELECT vacancy_id FROM client_batches WHERE id=$1)`, "invitation:sent reminder:skipped:process_finished"},
		"reminder of yesterday":        {remind, `UPDATE client_email_deliveries SET created_at=created_at-interval '13 hours' WHERE batch_id=$1 AND kind='reminder'`, "invitation:sent reminder:skipped:too_late"},
	} {
		t.Run(name, func(t *testing.T) {
			w := newPortalWorld(t)
			if c.before != nil {
				c.before(t, w)
			}
			if cut := w.cuts()[name]; cut != nil {
				cut(t)
			} else if strings.Contains(c.cause, "$1") {
				w.exec(t, c.cause, w.batch)
			} else {
				w.exec(t, c.cause)
				t.Cleanup(func() {
					_, _ = w.h.pool.Exec(context.Background(), `DELETE FROM email_suppressions WHERE address='laura@cliente.example'`)
				})
			}
			if sent := w.deliver(t, &outbox{}); len(sent) != 0 {
				t.Errorf("sent %q", sent[0].Subject)
			}
			if got := w.emails(t); got != c.want {
				t.Errorf("%q, want %q", got, c.want)
			}
		})
	}
}

// morning is nine o'clock in Mexico City, days after today.
func morning(t *testing.T, days int) time.Time {
	t.Helper()
	location, err := time.LoadLocation("America/Mexico_City")
	if err != nil {
		t.Fatal(err)
	}
	year, month, day := time.Now().In(location).Date()
	return time.Date(year, month, day+days, 9, 30, 0, 0, location)
}

func TestClientEmails_AtMostTwoReminders(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	o := &outbox{}
	w.deliver(t, o)
	w.exec(t, `UPDATE client_batches SET due_at=NULL WHERE id=$1`, w.batch)
	if n := w.remind(t, morning(t, 1)); n != 0 {
		t.Errorf("reminded %d the next day", n)
	}
	// Several instances wake up on the same morning, and again ten minutes later.
	var group sync.WaitGroup
	for range 4 {
		group.Go(func() { w.remind(t, morning(t, 2)) })
	}
	group.Wait()
	w.remind(t, morning(t, 2).Add(10*time.Minute))
	messages := w.deliver(t, o)
	// The one who only looks has nothing to answer.
	if to(messages) != "laura@cliente.example roberto@cliente.example" {
		t.Fatalf("reminded %q", to(messages))
	}
	if messages[0].Subject != "Te faltan 2 por responder" || !strings.Contains(messages[0].Text, "espera tu respuesta sobre Backend Go.") {
		t.Errorf("%q\n%s", messages[0].Subject, messages[0].Text)
	}
	if r := w.entry(t, linkOf(t, messages[0])); r.status != 200 {
		t.Errorf("the reminder's link does not open: %d", r.status)
	}

	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	w.remind(t, morning(t, 5))
	messages = w.deliver(t, o)
	if len(messages) != 2 || messages[1].Subject != "Te falta 1 por responder" || !strings.Contains(messages[1].Text, "Ya hay respuesta sobre 1 de los 2") {
		t.Fatalf("second reminder: %+v", messages)
	}
	for days := 6; days < 40; days++ {
		if n := w.remind(t, morning(t, days)); n != 0 {
			t.Fatalf("a third reminder on day %d", days)
		}
	}
	var counts string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT string_agg(r.reminders_sent::text,' ' ORDER BY c.email) FROM client_batch_recipients r JOIN client_contacts c ON c.id=r.contact_id WHERE r.batch_id=$1`, w.batch).Scan(&counts); err != nil {
		t.Fatal(err)
	}
	if counts != "2 0 2" {
		t.Errorf("reminders counted %q", counts)
	}
}

func TestClientEmails_AReplyReachesWhoAsked(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	o := &outbox{}
	w.deliver(t, o)
	now := func() []email.Message {
		w.exec(t, `UPDATE client_email_deliveries SET due_at=now() WHERE status='pending' AND company_id=$1`, w.company.companyID)
		return w.deliver(t, o)
	}
	write := func(submission, body string) {
		if r := w.recruiter(t, "POST", "/submissions/"+submission+"/messages", fmt.Sprintf(`{"body":%q}`, body), nil); r.status != 201 {
			t.Fatalf("%d %s", r.status, r.body)
		}
	}
	laura.ok(t, "POST", "/submissions/"+ids[0]+"/messages", `{"body":"¿Puede viajar?"}`)
	write(ids[0], "Sí, sin problema.")
	write(ids[0], "Y tiene licencia.")
	if early := w.deliver(t, o); len(early) != 0 {
		t.Error("the reply did not wait for the rest of what the recruiter was writing")
	}
	messages := now()
	if to(messages) != "laura@cliente.example" || messages[0].Subject != "Draft te respondió sobre Backend Go" {
		t.Fatalf("%q %+v", to(messages), messages)
	}
	if all := messages[0].Text + messages[0].HTML; strings.Contains(all, "licencia") || strings.Contains(all, "candidate-private-sentinel") {
		t.Error("the email tells what was said, or about whom")
	}
	write(ids[1], "Les cuento algo de esta persona.")
	if got := to(now()); got != "laura@cliente.example mira@cliente.example roberto@cliente.example" {
		t.Errorf("a message nobody asked for reached %q", got)
	}
}

// A wrong address must not look like a client who does not answer.
func TestClientEmails_TheRecruiterLearnsThatOneDidNotArrive(t *testing.T) {
	undelivered := func(t *testing.T, w *portalWorld) bool {
		t.Helper()
		r := w.recruiter(t, "GET", "/submissions", "", nil)
		if r.status != 200 {
			t.Fatalf("%d %s", r.status, r.body)
		}
		item := draftFlowObject(t, r.body)["items"].([]any)[0].(map[string]any)
		return item["recipients"].([]any)[0].(map[string]any)["undelivered"].(bool)
	}
	bounce := `INSERT INTO email_suppressions(address,reason) VALUES('laura@cliente.example','bounce') ON CONFLICT DO NOTHING`
	for name, happen := range map[string]func(*testing.T, *portalWorld){
		"the provider refuses it": func(t *testing.T, w *portalWorld) {
			w.deliver(t, &outbox{fail: func(email.Message) error { return email.ErrPermanent }})
		},
		"it had bounced before":    func(t *testing.T, w *portalWorld) { w.exec(t, bounce); w.deliver(t, &outbox{}) },
		"it bounces a while later": func(t *testing.T, w *portalWorld) { w.deliver(t, &outbox{}); w.exec(t, bounce) },
	} {
		t.Run(name, func(t *testing.T) {
			w := newPortalWorld(t)
			t.Cleanup(func() {
				_, _ = w.h.pool.Exec(context.Background(), `DELETE FROM email_suppressions WHERE address='laura@cliente.example'`)
			})
			if undelivered(t, w) {
				t.Error("said before anything happened")
			}
			happen(t, w)
			if !undelivered(t, w) {
				t.Error("the recruiter is not told")
			}
			w.reviewer(t, w.contact).items(t)
			if undelivered(t, w) {
				t.Error("still said after they came in")
			}
		})
	}
}

// oneRenewalWindow keeps a test away from the change of the two-minute window that groups repeated requests.
func oneRenewalWindow() {
	if left := 120 - time.Now().Unix()%120; left < 10 {
		time.Sleep(time.Duration(left+1) * time.Second)
	}
}

func TestClientEmails_ANewLinkForWhoeverHadOne(t *testing.T) {
	w := newPortalWorld(t)
	o := &outbox{}
	w.deliver(t, o)
	used := w.newLink(t, w.contact)
	w.enter(t, used)
	renew := func(header map[string]string, body string) draftFlowResponse {
		return w.h.do(t, "POST", "/v2/portal/renew", body, "", header)
	}
	byLink := func(link string) draftFlowResponse { return renew(map[string]string{"X-PF-Portal-Link": link}, "") }
	forget := func() { w.exec(t, `DELETE FROM client_email_deliveries WHERE kind='renewal'`) }

	oneRenewalWindow()
	known := byLink(used)
	byLink(used)
	messages := w.deliver(t, o)
	if known.status != 202 || len(messages) != 1 || messages[0].Subject != "Tu enlace nuevo para "+w.agency(t) {
		t.Fatalf("%d, %d emails", known.status, len(messages))
	}
	if r := w.enter(t, linkOf(t, messages[0])); r.status != 201 {
		t.Errorf("the new link does not open: %d", r.status)
	}
	// Asked again when the last one has just left: it is not lost, it waits for the next two minutes. Once.
	for range 3 {
		renew(nil, `{"email":"laura@cliente.example"}`)
	}
	if early := w.deliver(t, o); len(early) != 0 {
		t.Error("two new links within two minutes")
	}
	w.exec(t, `UPDATE client_email_deliveries SET due_at=due_at-interval '2 minutes' WHERE kind='renewal' AND status='pending'`)
	if later := w.deliver(t, o); len(later) != 1 {
		t.Errorf("%d emails in the next two minutes", len(later))
	}
	forget()
	if r := renew(nil, `{"email":"  LAURA@Cliente.example "}`); r.status != 202 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	if got := to(w.deliver(t, o)); got != "laura@cliente.example" {
		t.Errorf("typed address: %q", got)
	}
	forget()
	// Nobody can learn from the answer who is a client.
	for name, r := range map[string]draftFlowResponse{"unknown link": byLink(strings.Repeat("A", 42) + "E"), "no link at all": byLink("x"), "unknown address": renew(nil, `{"email":"nadie@otra.example"}`)} {
		if r.status != known.status || string(r.body) != string(known.body) || len(r.header) != len(known.header) {
			t.Errorf("%s answers differently: %d %q %v", name, r.status, r.body, r.header)
		}
	}
	if got := w.emails(t); got != "invitation:sent" {
		t.Errorf("somebody unknown got an email: %q", got)
	}
	for _, body := range []string{``, `{}`, `[]`, `{"email":"no es un correo"}`, `{"email":"a@b.example","email":"c@d.example"}`, `{"email":"Laura <laura@cliente.example>"}`, `{"email":7}`} {
		if r := renew(nil, body); r.status != 400 && r.status != 429 {
			t.Errorf("%s: %d", body, r.status)
		}
	}
	if r := byLink(used); r.status != 429 || r.header.Get("Retry-After") == "" {
		t.Errorf("no limit after a dozen requests: %d", r.status)
	}
}

func (w *portalWorld) agency(t *testing.T) (name string) {
	t.Helper()
	if err := w.h.pool.QueryRow(t.Context(), `SELECT name FROM companies WHERE id=$1`, w.company.companyID).Scan(&name); err != nil {
		t.Fatal(err)
	}
	return
}

func TestClientEmails_StoppingReminders(t *testing.T) {
	w := newPortalWorld(t)
	used := w.newLink(t, w.contact)
	w.enter(t, used)
	stop := func(link string) draftFlowResponse {
		return w.call(t, "POST", "/reminders/stop", "X-PF-Portal-Link", link)
	}
	for range 2 {
		if r := stop(used); r.status != 204 {
			t.Fatalf("%d %s", r.status, r.body)
		}
	}
	draftFlowAssertCatalogError(t, stop(strings.Repeat("A", 42)+"E"), 404, "not_found")
	var stopped, events int
	if err := w.h.pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM client_contacts WHERE id=$1 AND reminder_unsubscribed_at IS NOT NULL),
 (SELECT count(*) FROM audit_events WHERE event_type='ClientReminderUnsubscribed' AND actor_type='client_contact' AND actor_id=$1 AND entity_id=$1)`, w.contact).Scan(&stopped, &events); err != nil {
		t.Fatal(err)
	}
	if stopped != 1 || events != 1 {
		t.Errorf("stopped %d, recorded %d times", stopped, events)
	}
	w.exec(t, `UPDATE client_batches SET due_at=NULL WHERE id=$1`, w.batch)
	if n := w.remind(t, morning(t, 2)); n != 0 {
		t.Errorf("reminded %d", n)
	}
	if got := to(w.deliver(t, &outbox{})); got != "laura@cliente.example" {
		t.Errorf("the invitation is not a reminder and must still go: %q", got)
	}
}

func TestClientEmails_FailuresAreRetriedOnceEach(t *testing.T) {
	state := func(t *testing.T, w *portalWorld) (status string, attempts int, waiting time.Duration) {
		t.Helper()
		var seconds float64
		if err := w.h.pool.QueryRow(t.Context(), `SELECT status,attempts,extract(epoch FROM due_at-now())::float8 FROM client_email_deliveries WHERE company_id=$1`, w.company.companyID).Scan(&status, &attempts, &seconds); err != nil {
			t.Fatal(err)
		}
		return status, attempts, time.Duration(seconds) * time.Second
	}
	t.Run("a passing failure waits and then goes", func(t *testing.T) {
		w, o := newPortalWorld(t), &outbox{fail: func(email.Message) error { return errors.New("busy") }}
		w.deliver(t, o)
		if status, attempts, waiting := state(t, w); status != "pending" || attempts != 1 || waiting < 50*time.Second || waiting > time.Minute {
			t.Fatalf("%s after %d, waits %v", status, attempts, waiting)
		}
		w.deliver(t, o)
		if _, attempts, _ := state(t, w); attempts != 1 {
			t.Error("retried before its time")
		}
		o.fail = nil
		w.exec(t, `UPDATE client_email_deliveries SET due_at=now() WHERE company_id=$1`, w.company.companyID)
		if sent := w.deliver(t, o); len(sent) != 1 || w.entry(t, linkOf(t, sent[0])).status != 200 {
			t.Error("the second attempt did not deliver a working link")
		}
	})
	t.Run("a refused address is not tried again", func(t *testing.T) {
		w, o := newPortalWorld(t), &outbox{fail: func(email.Message) error { return fmt.Errorf("%w: refused", email.ErrPermanent) }}
		w.deliver(t, o)
		if status, attempts, _ := state(t, w); status != "failed" || attempts != 1 {
			t.Fatalf("%s after %d", status, attempts)
		}
	})
	t.Run("the eighth failure is the last, also when the sender dies", func(t *testing.T) {
		for name, prepare := range map[string]string{
			"fails": `UPDATE client_email_deliveries SET attempts=7 WHERE company_id=$1`,
			"dies":  `UPDATE client_email_deliveries SET attempts=8,lease_until=now()-interval '1 second' WHERE company_id=$1`,
		} {
			w, o := newPortalWorld(t), &outbox{fail: func(email.Message) error { return errors.New("busy") }}
			w.exec(t, prepare, w.company.companyID)
			w.deliver(t, o)
			if status, attempts, _ := state(t, w); status != "failed" || attempts != 8 {
				t.Errorf("%s: %s after %d", name, status, attempts)
			}
		}
	})
	t.Run("a panic is one more failure", func(t *testing.T) {
		w, o := newPortalWorld(t), &outbox{fail: func(email.Message) error { panic("boom") }}
		w.deliver(t, o)
		if status, attempts, _ := state(t, w); status != "pending" || attempts != 1 {
			t.Errorf("%s after %d", status, attempts)
		}
	})
	t.Run("several instances send it once", func(t *testing.T) {
		w, _, _, _, _ := twoReviewers(t)
		o := &outbox{}
		var group sync.WaitGroup
		for range 6 {
			mailer := w.mailer(t, o)
			group.Go(func() {
				if _, err := mailer.Send(context.Background()); err != nil {
					t.Error(err)
				}
			})
		}
		group.Wait()
		if got := to(o.take()); got != "laura@cliente.example mira@cliente.example roberto@cliente.example" {
			t.Errorf("sent to %q", got)
		}
	})
}

func TestClientEmails_PurgeKeepsWhatStillServes(t *testing.T) {
	w := newPortalWorld(t)
	w.deliver(t, &outbox{})
	count := func() (links, sessions, emails int) {
		if err := w.h.pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM client_access_links WHERE batch_id=$1),(SELECT count(*) FROM client_portal_sessions WHERE contact_id=$2),(SELECT count(*) FROM client_email_deliveries WHERE batch_id=$1)`, w.batch, w.contact).Scan(&links, &sessions, &emails); err != nil {
			t.Fatal(err)
		}
		return
	}
	purge := func(name string, wantLinks, wantSessions, wantEmails int) {
		t.Helper()
		if err := w.mailer(t, &outbox{}).Purge(t.Context()); err != nil {
			t.Fatal(err)
		}
		if links, sessions, emails := count(); links != wantLinks || sessions != wantSessions || emails != wantEmails {
			t.Errorf("%s: %d links, %d sessions, %d emails; want %d, %d, %d", name, links, sessions, emails, wantLinks, wantSessions, wantEmails)
		}
	}
	w.session(t) // from w.link; the link of the invitation is the second one
	purge("fresh", 2, 1, 1)
	w.exec(t, `UPDATE client_access_links SET expires_at=now()-interval '29 days' WHERE batch_id=$1`, w.batch)
	purge("expired 29 days ago", 2, 1, 1)
	w.exec(t, `UPDATE client_access_links SET expires_at=now()-interval '31 days' WHERE batch_id=$1`, w.batch)
	purge("expired 31 days ago, one with a live session", 1, 1, 1)
	w.exec(t, `UPDATE client_portal_sessions SET revoked_at=now()-interval '31 days' WHERE contact_id=$1`, w.contact)
	purge("the session ended 31 days ago", 0, 0, 1)
	w.exec(t, `UPDATE client_email_deliveries SET created_at=now()-interval '181 days' WHERE batch_id=$1`, w.batch)
	purge("the email left 181 days ago", 0, 0, 0)
}
