//go:build integration

package main

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"

	auditpostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/clientportal"
	"github.com/google/uuid"
)

// A client contact enters with a link (client-approval-v1 §6), through the real router and database.
type portalWorld struct {
	*sendWorld
	company     *draftFlowCompany
	batch, link string
}

func newPortalWorld(t *testing.T) *portalWorld {
	t.Helper()
	h, company, actor := sendHarness(t)
	send := newSendWorld(t, h, actor)
	body := send.body(send.seed(t, 0), send.seed(t, 0))
	send.mustSend(t, body)
	w := &portalWorld{sendWorld: send, company: company, batch: body["batch_id"].(string)}
	w.link = w.newLink(t, w.contact)
	return w
}

func (w *portalWorld) newLink(t *testing.T, contact string) string {
	t.Helper()
	tx, err := w.h.pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(context.Background())
	link, err := clientportal.CreateLink(t.Context(), tx, auditpostgres.NewAuditEventRepository(), uuid.MustParse(contact), uuid.MustParse(w.batch))
	if err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(t.Context()); err != nil {
		t.Fatal(err)
	}
	return link
}

func (w *portalWorld) call(t *testing.T, method, path, header, token string) draftFlowResponse {
	t.Helper()
	r := w.h.do(t, method, "/v2/portal"+path, "", "", map[string]string{header: token})
	for name, want := range map[string]string{"Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex"} {
		if got := r.header.Get(name); got != want {
			t.Errorf("%s %s (%d): %s = %q", method, path, r.status, name, got)
		}
	}
	return r
}

func (w *portalWorld) entry(t *testing.T, link string) draftFlowResponse {
	t.Helper()
	return w.call(t, "GET", "/entry", "X-PF-Portal-Link", link)
}

func (w *portalWorld) enter(t *testing.T, link string) draftFlowResponse {
	t.Helper()
	return w.call(t, "POST", "/entry", "X-PF-Portal-Link", link)
}

func (w *portalWorld) me(t *testing.T, session string) draftFlowResponse {
	t.Helper()
	return w.call(t, "GET", "/me", "X-PF-Portal-Session", session)
}

func (w *portalWorld) session(t *testing.T) string {
	t.Helper()
	r := w.enter(t, w.link)
	if r.status != http.StatusCreated {
		t.Fatalf("enter %d %s", r.status, r.body)
	}
	return draftFlowObject(t, r.body)["session_token"].(string)
}

func (w *portalWorld) exec(t *testing.T, query string, args ...any) {
	t.Helper()
	if _, err := w.h.pool.Exec(t.Context(), query, args...); err != nil {
		t.Fatal(err)
	}
}

// cuts are the ways an agency ends someone's access without touching links or sessions.
func (w *portalWorld) cuts() map[string]func(*testing.T) {
	return map[string]func(*testing.T){
		"disabled contact": func(t *testing.T) {
			if r := w.h.do(t, "DELETE", "/v2/me/company/clients/"+w.client+"/contacts/"+w.contact, "", w.actor.token, nil); r.status != 204 {
				t.Fatal(r.status)
			}
		},
		"suspended company": func(t *testing.T) {
			w.exec(t, `UPDATE companies SET status='suspended' WHERE id=$1`, w.company.companyID)
		},
		"deleted company": func(t *testing.T) {
			w.exec(t, `UPDATE companies SET deleted_at=now() WHERE id=$1`, w.company.companyID)
		},
	}
}

func TestPortal_ReadingTheLinkNeverConsumesIt(t *testing.T) {
	w := newPortalWorld(t)
	for range 3 {
		r := w.entry(t, w.link)
		if r.status != 200 {
			t.Fatalf("%d %s", r.status, r.body)
		}
		got := draftFlowObject(t, r.body)
		if got["batch_id"] != w.batch {
			t.Errorf("group %v", got["batch_id"])
		}
		delete(got, "agency_name")
		delete(got, "batch_id")
		editJSONEqual(t, got, map[string]any{"state": "valid", "contact_first_name": "Laura", "recruiter_name": "Draft Flow", "vacancy_title": "Backend Go", "count": float64(2), "masked_email": "l•••••@cliente.example"})
		if strings.Contains(string(r.body), "candidate-private-sentinel") {
			t.Fatal("the entry screen names a candidate")
		}
	}
	w.session(t)
	if got := draftFlowObject(t, w.entry(t, w.link).body)["state"]; got != "consumed" {
		t.Fatalf("state %v", got)
	}
	other := w.newLink(t, w.contact)
	w.exec(t, `UPDATE client_access_links SET expires_at=now()-interval '1 second' WHERE consumed_at IS NULL AND contact_id=$1`, w.contact)
	if got := draftFlowObject(t, w.entry(t, other).body)["state"]; got != "expired" {
		t.Fatalf("state %v", got)
	}
	draftFlowAssertCatalogError(t, w.enter(t, other), 409, "link_unavailable")
	draftFlowAssertCatalogError(t, w.enter(t, w.link), 409, "link_unavailable")
}

func TestPortal_SessionIsTheContact(t *testing.T) {
	w := newPortalWorld(t)
	r := w.enter(t, w.link)
	entered := draftFlowObject(t, r.body)
	if r.status != 201 || entered["batch_id"] != w.batch {
		t.Fatalf("%d %s", r.status, r.body)
	}
	session := entered["session_token"].(string)
	me := draftFlowObject(t, w.me(t, session).body)
	if me["contact_name"] != "Laura Méndez" || me["can_decide"] != true {
		t.Fatal(me)
	}
	// Neither secret is stored, only its hash.
	var rows string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT (SELECT jsonb_agg(to_jsonb(l)) FROM client_access_links l)::text||(SELECT jsonb_agg(to_jsonb(s)) FROM client_portal_sessions s)::text||(SELECT jsonb_agg(to_jsonb(a)) FROM audit_events a WHERE company_id=$1)::text`, w.company.companyID).Scan(&rows); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(rows, session) || strings.Contains(rows, w.link) {
		t.Fatal("a secret is stored")
	}
	for range 2 {
		if r := w.call(t, "POST", "/logout", "X-PF-Portal-Session", session); r.status != 204 {
			t.Fatal(r.status)
		}
	}
	draftFlowAssertCatalogError(t, w.me(t, session), 401, "unauthenticated")
}

// Access is checked on every request, and the answer never says why it ended.
func TestPortal_AgencyCutsAccessAtOnce(t *testing.T) {
	for name := range (&portalWorld{}).cuts() {
		t.Run(name, func(t *testing.T) {
			w := newPortalWorld(t)
			session, unused := w.session(t), w.newLink(t, w.contact)
			unknown := w.entry(t, strings.Repeat("A", 43))
			w.cuts()[name](t)
			draftFlowAssertCatalogError(t, w.me(t, session), 401, "unauthenticated")
			for _, r := range []draftFlowResponse{w.entry(t, unused), w.enter(t, unused)} {
				if r.status != 404 || !bytes.Equal(r.body, unknown.body) {
					t.Errorf("tells apart from an unknown link: %d %s", r.status, r.body)
				}
			}
		})
	}
	t.Run("everything withdrawn", func(t *testing.T) {
		w := newPortalWorld(t)
		w.exec(t, `UPDATE client_submissions SET status='withdrawn' WHERE batch_id=$1`, w.batch)
		draftFlowAssertCatalogError(t, w.entry(t, w.link), 404, "not_found")
		draftFlowAssertCatalogError(t, w.enter(t, w.link), 404, "not_found")
	})
}

func TestPortal_SessionTimes(t *testing.T) {
	w := newPortalWorld(t)
	session := w.session(t)
	var sane bool
	if err := w.h.pool.QueryRow(t.Context(), `SELECT expires_at-created_at='90 days' AND idle_deadline-created_at='30 days' FROM client_portal_sessions WHERE contact_id=$1`, w.contact).Scan(&sane); err != nil || !sane {
		t.Fatal("90 days absolute, 30 idle", err)
	}
	seen := func() (at string) {
		if err := w.h.pool.QueryRow(t.Context(), `SELECT last_seen_at::text||idle_deadline::text FROM client_portal_sessions WHERE contact_id=$1`, w.contact).Scan(&at); err != nil {
			t.Fatal(err)
		}
		return
	}
	before := seen()
	if w.me(t, session); seen() != before {
		t.Error("written again within 5 minutes")
	}
	// Near the absolute end the idle deadline stops there.
	w.exec(t, `UPDATE client_portal_sessions SET last_seen_at=now()-interval '6 minutes',expires_at=now()+interval '1 day' WHERE contact_id=$1`, w.contact)
	w.me(t, session)
	if err := w.h.pool.QueryRow(t.Context(), `SELECT idle_deadline=expires_at AND last_seen_at>now()-interval '1 minute' FROM client_portal_sessions WHERE contact_id=$1`, w.contact).Scan(&sane); err != nil || !sane {
		t.Error("the idle deadline must stop at the absolute one", err)
	}
	for _, column := range []string{"idle_deadline", "expires_at"} {
		w.exec(t, `UPDATE client_portal_sessions SET expires_at=now()+interval '1 day',idle_deadline=now()+interval '1 day' WHERE contact_id=$1`, w.contact)
		if r := w.me(t, session); r.status != 200 {
			t.Fatal(r.status)
		}
		w.exec(t, `UPDATE client_portal_sessions SET `+column+`=now()-interval '1 second' WHERE contact_id=$1`, w.contact)
		draftFlowAssertCatalogError(t, w.me(t, session), 401, "unauthenticated")
	}
}

func TestPortal_TwoAtOnceOpenOneSession(t *testing.T) {
	w := newPortalWorld(t)
	statuses := make([]int, 8)
	var wg sync.WaitGroup
	for i := range statuses {
		wg.Go(func() {
			statuses[i] = w.h.do(t, "POST", "/v2/portal/entry", "", "", map[string]string{"X-PF-Portal-Link": w.link}).status
		})
	}
	wg.Wait()
	slices.Sort(statuses)
	if statuses[0] != 201 || statuses[1] != 409 || statuses[7] != 409 {
		t.Fatal(statuses)
	}
	if n := draftFlowCount(t, w.h.pool, `SELECT count(*) FROM client_portal_sessions WHERE contact_id=$1`, w.contact); n != 1 {
		t.Fatalf("%d sessions", n)
	}
}

func TestPortal_OnlyRecipientsGetLinks(t *testing.T) {
	w := newPortalWorld(t)
	outsider := w.addContact(t, "otra@cliente.example", true)
	tx, err := w.h.pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(context.Background())
	if _, err := clientportal.CreateLink(t.Context(), tx, auditpostgres.NewAuditEventRepository(), uuid.MustParse(outsider), uuid.MustParse(w.batch)); err == nil {
		t.Fatal("a contact who did not receive the batch got a link")
	}
}

// The portal and the platform do not know each other's credentials, and a token counts only in its own header.
func TestPortal_CredentialsDoNotCross(t *testing.T) {
	w := newPortalWorld(t)
	session := w.session(t)
	link := w.newLink(t, w.contact)
	for _, path := range []string{"/v2/me/company/job-drafts", "/v2/me/company/clients", "/me/applications"} {
		if r := w.h.do(t, "GET", path, "", session, map[string]string{"X-PF-Portal-Session": session}); r.status != 401 {
			t.Errorf("%s with a portal session: %d", path, r.status)
		}
	}
	for name, headers := range map[string]map[string]string{
		"recruiter token": {"X-PF-Portal-Session": w.actor.token}, "authorization": {"Authorization": "Bearer " + session},
		"cookie": {"Cookie": "pf_portal_session=" + session}, "link as session": {"X-PF-Portal-Session": link},
	} {
		if r := w.h.do(t, "GET", "/v2/portal/me", "", "", headers); r.status != 401 {
			t.Errorf("%s: %d", name, r.status)
		}
	}
	if r := w.h.do(t, "GET", "/v2/portal/entry?token="+link, "", "", map[string]string{"X-PF-Portal-Session": link, "Cookie": "pf_portal=" + link}); r.status != 404 {
		t.Errorf("link outside its header: %d", r.status)
	}
	draftFlowAssertCatalogError(t, w.call(t, "GET", "/nothing", "X-PF-Portal-Session", session), 404, "not_found")
}

func TestPortal_NoSecretReachesTheLog(t *testing.T) {
	var log bytes.Buffer
	var mu sync.Mutex
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(lockedWriter{&mu, &log}, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() { slog.SetDefault(previous) })
	w := newPortalWorld(t)
	session := w.session(t)
	w.entry(t, w.link)
	w.enter(t, w.link)
	w.me(t, session)
	w.call(t, "POST", "/logout", "X-PF-Portal-Session", session)
	w.me(t, session)
	mu.Lock()
	defer mu.Unlock()
	if !strings.Contains(log.String(), "/v2/portal/entry") {
		t.Fatal("the request log was not captured, so this test proves nothing")
	}
	if strings.Contains(log.String(), session) || strings.Contains(log.String(), w.link) {
		t.Fatal("a secret reached the log")
	}
}

type lockedWriter struct {
	mu  *sync.Mutex
	out *bytes.Buffer
}

func (w lockedWriter) Write(p []byte) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.out.Write(p)
}

// Guessing is stopped by address; a real reader behind the same office address is stopped only after that budget.
func TestPortal_GuessingIsLimited(t *testing.T) {
	w := newPortalWorld(t)
	for range 40 {
		if r := w.entry(t, w.link); r.status != 200 {
			t.Fatalf("a real link must not spend the guessing budget: %d", r.status)
		}
	}
	// Leaving with something that is not a session spends the same budget.
	if r := w.call(t, "POST", "/logout", "X-PF-Portal-Session", "x"); r.status != 204 {
		t.Fatal(r.status)
	}
	guess := func() draftFlowResponse { return w.entry(t, strings.Repeat("A", 42)+"E") }
	for i := range 29 {
		if r := guess(); r.status != 404 {
			t.Fatalf("guess %d: %d", i+1, r.status)
		}
	}
	for name, r := range map[string]draftFlowResponse{"entry": guess(), "session": w.me(t, "x"), "logout": w.call(t, "POST", "/logout", "X-PF-Portal-Session", "x")} {
		if r.status != 429 || r.header.Get("Retry-After") == "" {
			t.Errorf("%s after 30 guesses: %d", name, r.status)
		}
	}
}

// The owner's audit screen shows the person of the client by name, and never offers them as a member to filter by.
func TestPortal_AuditShowsTheContact(t *testing.T) {
	w := newPortalWorld(t)
	w.session(t)
	r := w.h.do(t, "GET", "/v2/me/company/audit-events?event_type=ClientSessionCreated", "", w.actor.token, nil)
	if r.status != 200 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	items := draftFlowObject(t, r.body)["items"].([]any)
	if len(items) != 1 {
		t.Fatal(string(r.body))
	}
	editJSONEqual(t, items[0].(map[string]any)["actor"], map[string]any{"type": "client_contact", "contact_id": w.contact, "name": "Laura Méndez"})
	actors := w.h.do(t, "GET", "/v2/me/company/audit-events/actors", "", w.actor.token, nil)
	if actors.status != 200 || strings.Contains(string(actors.body), w.contact) {
		t.Fatalf("%d %s", actors.status, actors.body)
	}
	raw, _ := json.Marshal(items[0])
	if strings.Contains(string(raw), "cliente.example") {
		t.Error("the event carries the contact's email")
	}
}
