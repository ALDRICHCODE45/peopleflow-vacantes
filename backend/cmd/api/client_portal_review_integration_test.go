//go:build integration

package main

import (
	"context"
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditpostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftjson"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/clientportal"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// What the client reads and answers inside the portal (client-approval-v1 §2, §6.2, §6.3).
type reviewer struct {
	w       *portalWorld
	session string
}

func (w *portalWorld) reviewer(t *testing.T, contact string) reviewer {
	t.Helper()
	r := w.enter(t, w.newLink(t, contact))
	if r.status != http.StatusCreated {
		t.Fatalf("enter %d %s", r.status, r.body)
	}
	return reviewer{w, draftFlowObject(t, r.body)["session_token"].(string)}
}

func (p reviewer) do(t *testing.T, method, path, body string) draftFlowResponse {
	t.Helper()
	r := p.w.h.do(t, method, "/v2/portal"+path, body, "", map[string]string{"X-PF-Portal-Session": p.session})
	if r.header.Get("Cache-Control") != "no-store" || r.header.Get("X-Robots-Tag") != "noindex" || r.header.Get("Referrer-Policy") != "no-referrer" {
		t.Errorf("%s %s (%d) may be cached or indexed", method, path, r.status)
	}
	return r
}

func (p reviewer) ok(t *testing.T, method, path, body string) map[string]any {
	t.Helper()
	r := p.do(t, method, path, body)
	if r.status != 200 && r.status != 201 {
		t.Fatalf("%s %s: %d %s", method, path, r.status, r.body)
	}
	return draftFlowObject(t, r.body)
}

func (p reviewer) items(t *testing.T) []map[string]any {
	t.Helper()
	out := []map[string]any{}
	for _, item := range p.ok(t, "GET", "/batches/"+p.w.batch+"/submissions", "")["items"].([]any) {
		out = append(out, item.(map[string]any))
	}
	return out
}

const approve, reject = `{"decision":"approved"}`, `{"decision":"rejected","reason_code":"wrong_profile","comment":"Busco WMS"}`

// twoReviewers is a group sent to two people who may decide and one who only looks.
func twoReviewers(t *testing.T) (w *portalWorld, laura, roberto, looker reviewer, ids []string) {
	t.Helper()
	h, company, actor := sendHarness(t)
	send := newSendWorld(t, h, actor)
	second, third := send.addContact(t, "roberto@cliente.example", true), send.addContact(t, "mira@cliente.example", false)
	if _, err := h.pool.Exec(t.Context(), `UPDATE client_contacts SET full_name='Roberto Salas' WHERE id=$1`, second); err != nil {
		t.Fatal(err)
	}
	body := send.body(send.seed(t, 0), send.seed(t, 0))
	body["contact_ids"] = []string{send.contact, second, third}
	body["due_at"] = "2099-01-08T18:00:00Z"
	send.mustSend(t, body)
	w = &portalWorld{sendWorld: send, company: company, batch: body["batch_id"].(string)}
	laura, roberto, looker = w.reviewer(t, send.contact), w.reviewer(t, second), w.reviewer(t, third)
	for _, item := range laura.items(t) {
		ids = append(ids, item["id"].(string))
	}
	return
}

func TestPortalReview_ShowsOnlyWhatWasShared(t *testing.T) {
	for _, kind := range []string{"manual", "organic"} {
		t.Run(kind, func(t *testing.T) {
			f := newCandidateCVFixture(t, kind)
			var vacancy string
			if err := f.h.pool.QueryRow(t.Context(), `SELECT process_id::text FROM process_participations WHERE id=$1`, f.pid).Scan(&vacancy); err != nil {
				t.Fatal(err)
			}
			send := sendWorldFor(t, f.h, f.owner, vacancy)
			send.cleanup(t, f.pid.String())
			body := send.body(f.pid.String())
			candidate := body["candidates"].([]any)[0].(map[string]any)
			candidate["can_start"] = "en 2 semanas"
			candidate["expected_salary"] = map[string]any{"amount": 3200000, "currency": "MXN", "period": "monthly"}
			w := &portalWorld{sendWorld: send, company: f.company}
			open := func() (reviewer, map[string]any) {
				t.Helper()
				body["batch_id"] = uuid.NewString()
				send.mustSend(t, body)
				w.batch = body["batch_id"].(string)
				laura := w.reviewer(t, send.contact)
				return laura, laura.items(t)[0]
			}
			laura, item := open()
			// Contract §6.3, field by field: nothing else may appear.
			want := strings.Fields(`batch_id can_change candidate_can_start candidate_city candidate_current_employer candidate_email candidate_experience_years
 candidate_name candidate_phone candidate_role candidate_salary checklist cv_type decided_at decided_by decided_by_me effective_at has_cv id messages recruiter_name
 recruiter_note status vacancy_title withdrawn_at`)
			if got := slices.Sorted(maps.Keys(item)); !slices.Equal(got, want) {
				t.Errorf("fields\n%v\nwant\n%v", got, want)
			}
			for _, private := range []string{"candidate_salary", "candidate_phone", "candidate_email", "cv_type"} {
				if item[private] != nil {
					t.Errorf("%s was not shared: %v", private, item[private])
				}
			}
			if item["has_cv"] != false || item["candidate_can_start"] != "en 2 semanas" || item["status"] != "sent" {
				t.Error(item)
			}
			draftFlowAssertCatalogError(t, laura.do(t, "GET", "/submissions/"+item["id"].(string)+"/cv", ""), 404, "not_found")
			if one := laura.ok(t, "GET", "/submissions/"+item["id"].(string), ""); !reflect.DeepEqual(one, item) {
				t.Errorf("one %v\nlist %v", one, item)
			}

			w.exec(t, `UPDATE client_submissions SET status='withdrawn' WHERE participation_id=$1`, f.pid)
			body["consent_basis"], body["share"] = "explicit_consent", map[string]any{"cv": true, "salary": true, "contact": true}
			laura, item = open()
			if item["candidate_email"] == nil || item["candidate_salary"].(map[string]any)["amount"] != float64(3200000) || item["has_cv"] != true || item["cv_type"] != "application/pdf" {
				t.Error(item)
			}
			cv := laura.do(t, "GET", "/submissions/"+item["id"].(string)+"/cv", "")
			if cv.status != 200 || string(cv.body) != "%PDF-original" || cv.header.Get("Content-Type") != "application/pdf" || cv.header.Get("X-Content-Type-Options") != "nosniff" {
				t.Fatalf("%d %s %v", cv.status, cv.body, cv.header)
			}
			if how := cv.header.Get("Content-Disposition"); !strings.HasPrefix(how, "inline") || strings.Contains(how, "original") {
				t.Errorf("disposition %q", how)
			}
			// A withdrawn candidate leaves only the name; the file is gone too.
			if r := send.h.do(t, "POST", draftFlowV2Path+"/"+vacancy+"/submissions/"+item["id"].(string)+"/withdraw", "", f.owner.token, nil); r.status != 200 {
				t.Fatalf("%d %s", r.status, r.body)
			}
			gone := laura.items(t)[0]
			for field, value := range gone {
				switch field {
				case "id", "batch_id", "vacancy_title", "recruiter_name", "status", "candidate_name", "withdrawn_at":
				default:
					if value != nil && value != false && !reflect.DeepEqual(value, []any{}) {
						t.Errorf("a withdrawn candidate still shows %s=%v", field, value)
					}
				}
			}
			if gone["status"] != "withdrawn" || gone["withdrawn_at"] == nil {
				t.Error(gone)
			}
			draftFlowAssertCatalogError(t, laura.do(t, "GET", "/submissions/"+item["id"].(string)+"/cv", ""), 404, "not_found")
		})
	}
}

func TestPortalReview_TheFirstToAnswerDecides(t *testing.T) {
	w, laura, roberto, looker, ids := twoReviewers(t)
	path := "/submissions/" + ids[0] + "/answer"
	draftFlowAssertCatalogError(t, looker.do(t, "PUT", path, approve), 403, "forbidden")
	before := w.stage(t, w.participation(t, ids[0]))
	got := laura.ok(t, "PUT", path, approve)
	if got["status"] != "approved" || got["can_change"] != true || got["decided_by_me"] != true || got["decided_by"] != "Laura Méndez" {
		t.Fatal(got)
	}
	decided, effective := portalTime(t, got["decided_at"]), portalTime(t, got["effective_at"])
	if effective.Sub(decided) != 10*time.Minute || time.Since(decided) > time.Minute {
		t.Errorf("window %v to %v", decided, effective)
	}
	// Nothing happens to the candidate yet.
	if w.stage(t, w.participation(t, ids[0])) != before {
		t.Error("the candidate moved before the ten minutes")
	}
	for _, body := range []string{approve, reject} {
		draftFlowAssertCatalogError(t, roberto.do(t, "PUT", path, body), 409, "already_decided")
	}
	for _, item := range roberto.items(t) {
		if item["id"] == ids[0] && (item["decided_by"] != "Laura Méndez" || item["decided_by_me"] != false || item["can_change"] != false) {
			t.Error(item)
		}
	}
	draftFlowAssertCatalogError(t, looker.do(t, "PUT", path, approve), 403, "forbidden")
}

func TestPortalReview_TenMinutesToChange(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	path := "/submissions/" + ids[0] + "/answer"
	first := laura.ok(t, "PUT", path, approve)
	// The same answer again is a retry: it neither starts the ten minutes over nor adds history.
	if again := laura.ok(t, "PUT", path, approve); !reflect.DeepEqual(again, first) {
		t.Errorf("a retry changed %v\ninto %v", first, again)
	}
	w.exec(t, `UPDATE client_submissions SET decided_at=decided_at-interval '9 minutes',effective_at=effective_at-interval '9 minutes' WHERE id=$1`, ids[0])
	changed := laura.ok(t, "PUT", path, reject)
	if changed["status"] != "rejected" || !portalTime(t, changed["effective_at"]).After(portalTime(t, first["effective_at"]).Add(-time.Second)) {
		t.Errorf("changing starts ten new minutes: %v", changed)
	}
	var reason, comment *string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT decision_reason_code,decision_comment FROM client_submissions WHERE id=$1`, ids[0]).Scan(&reason, &comment); err != nil || reason == nil || *reason != "wrong_profile" || *comment != "Busco WMS" {
		t.Error(reason, comment, err)
	}
	if back := laura.ok(t, "PUT", path, approve); back["status"] != "approved" {
		t.Error(back)
	}
	if n := draftFlowCount(t, w.h.pool, `SELECT count(*) FROM client_submissions WHERE id=$1 AND decision_reason_code IS NULL AND decision_comment IS NULL`, ids[0]); n != 1 {
		t.Error("an approval keeps the reason of the old rejection")
	}
	w.exec(t, `UPDATE client_submissions SET effective_at=clock_timestamp() WHERE id=$1`, ids[0])
	draftFlowAssertCatalogError(t, laura.do(t, "PUT", path, reject), 409, "answer_final")
	if late := laura.ok(t, "PUT", path, approve); late["status"] != "approved" || late["can_change"] != false {
		t.Errorf("a late retry of the same answer is still fine: %v", late)
	}
	id := uuid.MustParse(ids[0])
	if a, b := draftFlowAuditCount(t, w.h.pool, id, audit.EventSubmissionDecided), draftFlowAuditCount(t, w.h.pool, id, audit.EventSubmissionDecisionChanged); a != 1 || b != 2 {
		t.Errorf("history: %d decided, %d changed", a, b)
	}
	var raw string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT string_agg(metadata::text,'') FROM audit_events WHERE entity_id=$1`, id).Scan(&raw); err != nil || strings.Contains(raw, "Busco") {
		t.Error("the comment reached the audit log", err)
	}
}

func TestPortalReview_TwoAtOnceOneDecides(t *testing.T) {
	w, laura, roberto, _, ids := twoReviewers(t)
	// Both requests are inside before either can write: the row is held until the two wait for it.
	hold, err := w.h.pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer hold.Rollback(context.Background())
	if _, err := hold.Exec(t.Context(), `SELECT 1 FROM client_submissions WHERE id=$1 FOR UPDATE`, ids[1]); err != nil {
		t.Fatal(err)
	}
	statuses := make([]int, 2)
	var wg sync.WaitGroup
	wg.Go(func() { statuses[0] = laura.do(t, "PUT", "/submissions/"+ids[1]+"/answer", approve).status })
	wg.Go(func() { statuses[1] = roberto.do(t, "PUT", "/submissions/"+ids[1]+"/answer", reject).status })
	for deadline := time.Now().Add(5 * time.Second); draftFlowCount(t, w.h.pool, `SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%client_submissions%'`) < 2; {
		if time.Now().After(deadline) {
			t.Error("the two answers never met")
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if err := hold.Commit(t.Context()); err != nil {
		t.Fatal(err)
	}
	wg.Wait()
	if statuses[0]+statuses[1] != 200+409 {
		t.Fatal(statuses)
	}
	if n := draftFlowAuditCount(t, w.h.pool, uuid.MustParse(ids[1]), audit.EventSubmissionDecided); n != 1 {
		t.Errorf("%d decisions recorded", n)
	}
}

func TestPortalReview_WithdrawnDuringTheWindow(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	if r := w.h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+ids[0]+"/withdraw", "", w.actor.token, nil); r.status != 200 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	draftFlowAssertCatalogError(t, laura.do(t, "PUT", "/submissions/"+ids[0]+"/answer", reject), 409, "submission_withdrawn")
	draftFlowAssertCatalogError(t, laura.do(t, "POST", "/submissions/"+ids[0]+"/messages", `{"body":"¿Por qué?"}`), 409, "submission_withdrawn")
	batch := laura.ok(t, "GET", "/batches", "")["items"].([]any)[0].(map[string]any)
	if batch["total"] != float64(1) || batch["answered"] != float64(0) {
		t.Error(batch)
	}
	// The group says who is still there, by the name that was sent.
	var stays string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT disclosed->>'full_name' FROM client_submissions WHERE id=$1`, ids[1]).Scan(&stays); err != nil || stays == "" {
		t.Fatal(stays, err)
	}
	w.exec(t, `UPDATE users SET full_name='Another Name' WHERE id=(SELECT p.candidate_id FROM process_participations p JOIN client_submissions s ON s.participation_id=p.id WHERE s.id=$1)`, ids[1])
	if got := laura.ok(t, "GET", "/batches", "")["items"].([]any)[0].(map[string]any)["candidate_names"]; !reflect.DeepEqual(got, []any{stays}) {
		t.Errorf("candidate_names = %v, want [%s]", got, stays)
	}
}

func TestPortalReview_AskingDoesNotDecide(t *testing.T) {
	w, laura, roberto, looker, ids := twoReviewers(t)
	path := "/submissions/" + ids[0]
	r := looker.do(t, "POST", path+"/messages", `{"body":" ¿Puede viajar?\n¿Y los sábados? "}`)
	if r.status != 201 {
		t.Fatalf("someone who only looks may ask: %d %s", r.status, r.body)
	}
	if reply := w.h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+ids[0]+"/messages", `{"body":"Sí, puede."}`, w.actor.token, nil); reply.status != 201 {
		t.Fatalf("%d %s", reply.status, reply.body)
	}
	got := laura.ok(t, "GET", path, "")
	if got["status"] != "sent" {
		t.Error("asking decided")
	}
	messages := got["messages"].([]any)
	if len(messages) != 2 {
		t.Fatal(messages)
	}
	first, second := messages[0].(map[string]any), messages[1].(map[string]any)
	if first["body"] != "¿Puede viajar?\n¿Y los sábados?" || first["mine"] != false || first["author_kind"] != "client_contact" || second["author_kind"] != "recruiter" || second["author_name"] != "Draft Flow" {
		t.Error(messages)
	}
	if mine := looker.ok(t, "GET", path, "")["messages"].([]any)[0].(map[string]any)["mine"]; mine != true {
		t.Error("the author does not recognise their own message")
	}
	for _, body := range []string{`{"body":"  "}`, `{}`, `{"body":"x","author_id":"y"}`} {
		if r := roberto.do(t, "POST", path+"/messages", body); r.status != 400 {
			t.Errorf("%s: %d", body, r.status)
		}
	}
}

func TestPortalReview_ClosingTheGroup(t *testing.T) {
	w, laura, roberto, looker, ids := twoReviewers(t)
	path := "/batches/" + w.batch + "/closing"
	draftFlowAssertCatalogError(t, laura.do(t, "PUT", path, `{"days":["2099-01-07"],"note":null}`), 409, "nothing_approved")
	if got := laura.ok(t, "PUT", path, `{"days":[],"note":"Busco a alguien con más años"}`); got["client_note"] != "Busco a alguien con más años" {
		t.Error("a note needs no approval", got)
	}
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	draftFlowAssertCatalogError(t, looker.do(t, "PUT", path, `{"days":["2099-01-07"],"note":null}`), 403, "forbidden")
	got := laura.ok(t, "PUT", path, `{"days":["2099-01-08","2099-01-07"],"note":"Por la mañana"}`)
	if !reflect.DeepEqual(got["availability_days"], []any{"2099-01-07", "2099-01-08"}) || got["answered"] != float64(1) || got["total"] != float64(2) {
		t.Error(got)
	}
	if seen := roberto.ok(t, "GET", "/batches", "")["items"].([]any)[0].(map[string]any); !reflect.DeepEqual(seen, got) {
		t.Errorf("another contact sees %v, want %v", seen, got)
	}
	if got = laura.ok(t, "PUT", path, `{"days":[],"note":null}`); !reflect.DeepEqual(got["availability_days"], []any{}) || got["client_note"] != nil {
		t.Error("the set is replaced", got)
	}
	if r := laura.do(t, "PUT", path, `{"days":["2020-01-01"],"note":null}`); r.status != 400 {
		t.Error(r.status)
	}
}

// The recruiter reads what the client left for the group, and who the client is, in the list the board already asks for.
func TestSubmissionsList_CarriesTheClientAndTheirClosing(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	laura.ok(t, "PUT", "/batches/"+w.batch+"/closing", `{"days":["2099-01-08","2099-01-07"],"note":"Por la mañana"}`)
	list := func() map[string]any {
		t.Helper()
		r := w.h.do(t, "GET", draftFlowV2Path+"/"+w.vacancy+"/submissions", "", w.actor.token, nil)
		if r.status != 200 {
			t.Fatalf("%d %s", r.status, r.body)
		}
		return draftFlowObject(t, r.body)
	}
	got := list()
	var name, kind string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT name,kind FROM job_draft_requesters WHERE id=$1`, w.client).Scan(&name, &kind); err != nil {
		t.Fatal(err)
	}
	editJSONEqual(t, got["client"], map[string]any{"id": w.client, "name": name, "kind": kind})
	if got["sending_enabled"] != true || len(got["items"].([]any)) != 2 {
		t.Error(got)
	}
	for _, raw := range got["items"].([]any) {
		item := raw.(map[string]any)
		if !reflect.DeepEqual(item["availability_days"], []any{"2099-01-07", "2099-01-08"}) || item["client_note"] != "Por la mañana" {
			t.Error(item)
		}
	}
	w.exec(t, `UPDATE job_drafts SET requester_id=NULL WHERE id=$1`, w.vacancy)
	t.Cleanup(func() {
		_, _ = w.h.pool.Exec(context.Background(), `UPDATE job_drafts SET requester_id=$2 WHERE id=$1`, w.vacancy, w.client)
	})
	if got := list(); got["client"] != nil || len(got["items"].([]any)) != 2 {
		t.Error("a vacancy without a client still shows what was sent", got)
	}
}

func TestPortalReview_ViewsAreRecordedOnce(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	seen := func() string {
		t.Helper()
		var out string
		if err := w.h.pool.QueryRow(t.Context(), `SELECT (SELECT first_viewed_at::text FROM client_batch_recipients WHERE batch_id=$1 AND contact_id=$2)||(SELECT string_agg(viewed_at::text,',') FROM client_submission_views WHERE contact_id=$2)`, w.batch, w.contact).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	if n := draftFlowCount(t, w.h.pool, `SELECT count(*) FROM client_submission_views v JOIN client_submissions s ON s.id=v.submission_id WHERE s.batch_id=$1`, w.batch); n != 0 {
		t.Fatal("the list counts as opening a candidate")
	}
	laura.ok(t, "GET", "/submissions/"+ids[0], "")
	first := seen()
	laura.ok(t, "GET", "/submissions/"+ids[0], "")
	laura.items(t)
	if seen() != first {
		t.Error("the first view moved")
	}
}

// The message may say who the recruiter would choose, so the client reads the candidates in the order they were put.
func TestPortalReview_KeepsTheRecruitersOrder(t *testing.T) {
	h, company, actor := sendHarness(t)
	send := newSendWorld(t, h, actor)
	pids := []string{send.seed(t, 0), send.seed(t, 0), send.seed(t, 0), send.seed(t, 0)}
	// Neither ascending nor descending: no sorted order can pass by chance.
	slices.Sort(pids)
	want := []string{pids[2], pids[0], pids[3], pids[1]}
	body := send.body(want...)
	send.mustSend(t, body)
	w := &portalWorld{sendWorld: send, company: company, batch: body["batch_id"].(string)}
	got := []string{}
	for _, item := range w.reviewer(t, send.contact).items(t) {
		got = append(got, w.participation(t, item["id"].(string)))
	}
	if !slices.Equal(got, want) {
		t.Errorf("order %v, want %v", got, want)
	}
}

// A contact reaches only the groups they received, also inside the same client.
func TestPortalReview_ForeignGroupsDoNotExist(t *testing.T) {
	w, _, _, _, ids := twoReviewers(t)
	own := w.batch
	colleague := w.addContact(t, "otra@cliente.example", true)
	body := w.body(w.seed(t, 0))
	body["contact_ids"] = []string{colleague}
	w.mustSend(t, body)
	w.batch = body["batch_id"].(string)
	stranger := w.reviewer(t, colleague)
	if batches := stranger.ok(t, "GET", "/batches", "")["items"].([]any); len(batches) != 1 {
		t.Errorf("%d groups", len(batches))
	}
	for _, id := range []string{ids[0], uuid.NewString(), "x"} {
		for _, call := range [][3]string{{"GET", "", ""}, {"GET", "/cv", ""}, {"PUT", "/answer", approve}, {"POST", "/messages", `{"body":"Hola"}`}} {
			draftFlowAssertCatalogError(t, stranger.do(t, call[0], "/submissions/"+id+call[1], call[2]), 404, "not_found")
		}
	}
	draftFlowAssertCatalogError(t, stranger.do(t, "GET", "/batches/"+own+"/submissions", ""), 404, "not_found")
	draftFlowAssertCatalogError(t, stranger.do(t, "PUT", "/batches/"+own+"/closing", `{"days":[],"note":"x"}`), 404, "not_found")
	if n := draftFlowCount(t, w.h.pool, `SELECT count(*) FROM client_submissions WHERE batch_id=$1 AND status<>'sent'`, own); n != 0 {
		t.Error("a stranger answered")
	}
	for _, path := range []string{"/batches", "/batches/" + own + "/submissions", "/submissions/" + ids[0], "/submissions/" + ids[0] + "/cv"} {
		if r := (reviewer{w, ""}).do(t, "GET", path, ""); r.status != 401 {
			t.Errorf("%s without a session: %d", path, r.status)
		}
	}
}

func (w *sendWorld) participation(t *testing.T, submission string) (id string) {
	t.Helper()
	if err := w.h.pool.QueryRow(t.Context(), `SELECT participation_id::text FROM client_submissions WHERE id=$1`, submission).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return
}

func portalTime(t *testing.T, value any) time.Time {
	t.Helper()
	var out time.Time
	raw, _ := json.Marshal(value)
	if err := json.Unmarshal(raw, &out); err != nil || out.IsZero() {
		t.Fatalf("time %v: %v", value, err)
	}
	return out
}

// Reading does not depend on writing down that somebody read.
func TestPortalReview_ReadsEvenWhenTheViewIsNotRecorded(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	w.exec(t, `UPDATE client_batch_recipients SET first_viewed_at=NULL WHERE batch_id=$1`, w.batch)
	w.exec(t, `CREATE FUNCTION refuse_views() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'no views today'; END $$`)
	t.Cleanup(func() { _, _ = w.h.pool.Exec(context.Background(), `DROP FUNCTION IF EXISTS refuse_views() CASCADE`) })
	w.exec(t, `CREATE TRIGGER refuse_views BEFORE UPDATE ON client_batch_recipients FOR EACH ROW EXECUTE FUNCTION refuse_views()`)
	if got := laura.items(t); len(got) != len(ids) {
		t.Errorf("%d candidates", len(got))
	}
}

func TestPortalReview_SaysThatTheCVStorageIsOut(t *testing.T) {
	f := newCandidateCVFixture(t, "manual")
	var vacancy string
	if err := f.h.pool.QueryRow(t.Context(), `SELECT process_id::text FROM process_participations WHERE id=$1`, f.pid).Scan(&vacancy); err != nil {
		t.Fatal(err)
	}
	send := sendWorldFor(t, f.h, f.owner, vacancy)
	send.cleanup(t, f.pid.String())
	body := send.body(f.pid.String())
	body["share"].(map[string]any)["cv"] = true
	send.mustSend(t, body)
	w := &portalWorld{sendWorld: send, company: f.company, batch: body["batch_id"].(string)}
	laura := w.reviewer(t, send.contact)
	id := laura.items(t)[0]["id"].(string)
	router := chi.NewRouter()
	clientportal.NewHandler(clientportal.NewStore(f.h.pool, auditpostgres.NewAuditEventRepository(), nil), clientportal.NewLimiter(), draftjson.Decode).RegisterRoutes(router)
	request := httptest.NewRequest("GET", "/v2/portal/submissions/"+id+"/cv", nil)
	request.Header.Set("X-PF-Portal-Session", laura.session)
	answer := httptest.NewRecorder()
	router.ServeHTTP(answer, request)
	if answer.Code != 503 || !strings.Contains(answer.Body.String(), "cv_storage_unavailable") {
		t.Errorf("%d %s", answer.Code, answer.Body)
	}
}
