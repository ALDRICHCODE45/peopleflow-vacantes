//go:build integration

package main

import (
	"encoding/json"
	"strings"
	"sync"
	"testing"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditpostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres"
	"github.com/google/uuid"
)

// --- list ---

func TestSubmissionsList_ReturnsNewestFirst(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	a, b := w.seed(t, 0), w.seed(t, 1)
	w.mustSend(t, w.body(a))
	w.mustSend(t, w.body(b))
	r := h.do(t, "GET", draftFlowV2Path+"/"+w.vacancy+"/submissions", "", actor.token, nil)
	draftFlowAssertNoStore(t, r)
	if r.status != 200 {
		t.Fatalf("list %d %s", r.status, r.body)
	}
	items := draftFlowObject(t, r.body)["items"].([]any)
	if len(items) != 2 {
		t.Fatalf("items %d", len(items))
	}
	first := items[0].(map[string]any)
	second := items[1].(map[string]any)
	if first["participation_id"] != b || second["participation_id"] != a {
		t.Errorf("order: got %s then %s", first["participation_id"], second["participation_id"])
	}
	if first["candidate_name"] == nil || first["sent_by_name"] == nil || first["batch_id"] == nil || first["status"] != "sent" {
		t.Error("missing list fields", first)
	}
	if first["recipients"] == nil || len(first["recipients"].([]any)) == 0 {
		t.Error("missing recipients")
	}
}

func TestSubmissionsList_ForeignVacancy404(t *testing.T) {
	h, _, actor := sendHarness(t)
	r := h.do(t, "GET", draftFlowV2Path+"/"+uuid.NewString()+"/submissions", "", actor.token, nil)
	draftFlowAssertCatalogError(t, r, 404, "not_found")
}

func TestSubmissionsList_EmptyListForVacancyWithNoSubmissions(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	r := h.do(t, "GET", draftFlowV2Path+"/"+w.vacancy+"/submissions", "", actor.token, nil)
	if r.status != 200 {
		t.Fatalf("list %d %s", r.status, r.body)
	}
	items := draftFlowObject(t, r.body)["items"].([]any)
	if len(items) != 0 {
		t.Fatalf("expected empty, got %d", len(items))
	}
}

// --- detail ---

func TestSubmissionsDetail_ReturnsDisclosedAndChecklist(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	sent := w.mustSend(t, w.body(pid))
	sid := sent[0].(map[string]any)["id"].(string)
	r := h.do(t, "GET", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+sid, "", actor.token, nil)
	draftFlowAssertNoStore(t, r)
	if r.status != 200 {
		t.Fatalf("detail %d %s", r.status, r.body)
	}
	obj := draftFlowObject(t, r.body)
	if obj["id"] != sid || obj["status"] != "sent" || obj["disclosed"] == nil || obj["version"] == nil {
		t.Error("missing detail fields", obj)
	}
	if obj["recruiter_note"] != "Su equipo la sigue." {
		t.Error("recruiter_note missing or wrong", obj["recruiter_note"])
	}
}

func TestSubmissionsDetail_UnknownSubmission404(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	w.seed(t, 0)
	r := h.do(t, "GET", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+uuid.NewString(), "", actor.token, nil)
	draftFlowAssertCatalogError(t, r, 404, "not_found")
}

func TestSubmissionsDetail_OtherVacancySubmission404(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	sent := w.mustSend(t, w.body(pid))
	sid := sent[0].(map[string]any)["id"].(string)
	w2 := newSendWorld(t, h, actor)
	r := h.do(t, "GET", draftFlowV2Path+"/"+w2.vacancy+"/submissions/"+sid, "", actor.token, nil)
	draftFlowAssertCatalogError(t, r, 404, "not_found")
}

// --- withdraw ---

func TestSubmissionsWithdraw_FromSent(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	sent := w.mustSend(t, w.body(pid))
	sid := sent[0].(map[string]any)["id"].(string)
	r := h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+sid+"/withdraw", "", actor.token, nil)
	draftFlowAssertNoStore(t, r)
	if r.status != 200 {
		t.Fatalf("withdraw %d %s", r.status, r.body)
	}
	obj := draftFlowObject(t, r.body)
	if obj["status"] != "withdrawn" {
		t.Error("not withdrawn", obj["status"])
	}
	if n := draftFlowAuditCount(t, h.pool, uuid.MustParse(sid), audit.EventSubmissionWithdrawn); n != 1 {
		t.Errorf("withdraw audit events %d", n)
	}
	var raw json.RawMessage
	if err := h.pool.QueryRow(t.Context(), `SELECT metadata FROM audit_events WHERE entity_id=$1 AND event_type=$2`, sid, audit.EventSubmissionWithdrawn).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	var metadata map[string]any
	if err := json.Unmarshal(raw, &metadata); err != nil {
		t.Fatal(err)
	}
	if metadata["submission_id"] == nil || metadata["batch_id"] == nil {
		t.Errorf("audit metadata missing ids: %s", raw)
	}
}

func TestSubmissionsWithdraw_IdempotentNoSecondAudit(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	sent := w.mustSend(t, w.body(pid))
	sid := sent[0].(map[string]any)["id"].(string)
	first := h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+sid+"/withdraw", "", actor.token, nil)
	second := h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+sid+"/withdraw", "", actor.token, nil)
	if first.status != 200 || second.status != 200 {
		t.Fatalf("first %d second %d", first.status, second.status)
	}
	if n := draftFlowAuditCount(t, h.pool, uuid.MustParse(sid), audit.EventSubmissionWithdrawn); n != 1 {
		t.Errorf("expected 1 audit event, got %d", n)
	}
}

func TestSubmissionsWithdraw_ConcurrentWithdraws(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	sent := w.mustSend(t, w.body(pid))
	sid := sent[0].(map[string]any)["id"].(string)
	statuses := make([]int, 4)
	var wg sync.WaitGroup
	for i := range statuses {
		wg.Go(func() {
			statuses[i] = h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+sid+"/withdraw", "", actor.token, nil).status
		})
	}
	wg.Wait()
	for _, s := range statuses {
		if s != 200 {
			t.Fatalf("concurrent withdraw returned %d, expected all 200", s)
		}
	}
	if n := draftFlowAuditCount(t, h.pool, uuid.MustParse(sid), audit.EventSubmissionWithdrawn); n != 1 {
		t.Errorf("expected 1 audit event, got %d", n)
	}
}

func TestSubmissionsWithdraw_CanResendAfterWithdraw(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	sent := w.mustSend(t, w.body(pid))
	sid := sent[0].(map[string]any)["id"].(string)
	h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+sid+"/withdraw", "", actor.token, nil)
	w.mustSend(t, w.body(pid))
}

func TestSubmissionsWithdraw_UnknownSubmission404(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	w.seed(t, 0)
	r := h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+uuid.NewString()+"/withdraw", "", actor.token, nil)
	draftFlowAssertCatalogError(t, r, 404, "not_found")
}

func TestSubmissionsWithdraw_ForeignVacancy404(t *testing.T) {
	h, _, actor := sendHarness(t)
	r := h.do(t, "POST", draftFlowV2Path+"/"+uuid.NewString()+"/submissions/"+uuid.NewString()+"/withdraw", "", actor.token, nil)
	draftFlowAssertCatalogError(t, r, 404, "not_found")
}

func TestSubmissionsWithdraw_AlreadyEffective409(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	sent := w.mustSend(t, w.body(pid))
	sid := sent[0].(map[string]any)["id"].(string)
	if _, err := h.pool.Exec(t.Context(), `UPDATE client_submissions SET status='approved', decided_at=now()-interval '20 minutes', effective_at=now()-interval '10 minutes', outcome='{"moved":true}'::jsonb WHERE id=$1`, sid); err != nil {
		t.Fatal(err)
	}
	r := h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+sid+"/withdraw", "", actor.token, nil)
	draftFlowAssertCatalogError(t, r, 409, "withdraw_not_allowed")
}

func TestSubmissionsWithdraw_RollbackOnFailingAudit(t *testing.T) {
	h := newDraftFlowHarnessWithAudit(t, refusingAudit{
		AuditEventRepository: auditpostgres.NewAuditEventRepository(),
		refuse:               audit.EventSubmissionWithdrawn,
	})
	_, id, sub := draftFlowNewPrincipal(t, h.pool, "active")
	w := newSendWorld(t, h, h.actor(t, id, sub))
	pid := w.seed(t, 0)
	sent := w.mustSend(t, w.body(pid))
	sid := sent[0].(map[string]any)["id"].(string)
	before := w.state(t)
	draftFlowAssertCatalogError(t, h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+sid+"/withdraw", "", w.actor.token, nil), 500, "internal_error")
	if w.state(t) != before {
		t.Fatal("a failed withdraw changed something")
	}
}

// --- messages ---

func TestSubmissionsMessages_WriteAndRead(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	sent := w.mustSend(t, w.body(pid))
	sid := sent[0].(map[string]any)["id"].(string)
	wr := h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+sid+"/messages", `{"body":" Pregunta importante.\nSegunda línea. "}`, actor.token, nil)
	if wr.status != 201 {
		t.Fatalf("send message %d %s", wr.status, wr.body)
	}
	msg := draftFlowObject(t, wr.body)
	if msg["author_kind"] != "recruiter" || msg["body"] != "Pregunta importante.\nSegunda línea." || msg["author_name"] == nil {
		t.Error("unexpected message", msg)
	}
	if n := draftFlowAuditCount(t, h.pool, uuid.MustParse(sid), audit.EventSubmissionMessageSent); n != 1 {
		t.Errorf("message audit events %d", n)
	}
	var raw json.RawMessage
	if err := h.pool.QueryRow(t.Context(), `SELECT metadata FROM audit_events WHERE entity_id=$1 AND event_type=$2`, sid, audit.EventSubmissionMessageSent).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), "Pregunta") {
		t.Errorf("audit metadata carries message text: %s", raw)
	}
	rr := h.do(t, "GET", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+sid+"/messages", "", actor.token, nil)
	draftFlowAssertNoStore(t, rr)
	if rr.status != 200 {
		t.Fatalf("read messages %d %s", rr.status, rr.body)
	}
	items := draftFlowObject(t, rr.body)["items"].([]any)
	if len(items) != 1 {
		t.Fatalf("items %d", len(items))
	}
	if items[0].(map[string]any)["body"] != "Pregunta importante.\nSegunda línea." {
		t.Error("body trimmed incorrectly", items[0])
	}
}

func TestSubmissionsMessages_ValidationErrors(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	sent := w.mustSend(t, w.body(pid))
	sid := sent[0].(map[string]any)["id"].(string)
	for _, tc := range []struct {
		name, body string
	}{
		{"empty body", `{"body":"  "}`},
		{"null body", `{"body":null}`},
		{"missing body", `{}`},
		{"too long", `{"body":"` + strings.Repeat("x", 2001) + `"}`},
		{"unknown key", `{"body":"ok","extra":"x"}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+sid+"/messages", tc.body, actor.token, nil)
			if r.status != 400 {
				t.Fatalf("%d %s", r.status, r.body)
			}
		})
	}
}

func TestSubmissionsMessages_WithdrawnSubmission409(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	sent := w.mustSend(t, w.body(pid))
	sid := sent[0].(map[string]any)["id"].(string)
	h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+sid+"/withdraw", "", actor.token, nil)
	r := h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+sid+"/messages", `{"body":"Hola"}`, actor.token, nil)
	draftFlowAssertCatalogError(t, r, 409, "submission_withdrawn")
}

func TestSubmissionsMessages_UnknownSubmission404(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	w.seed(t, 0)
	r := h.do(t, "GET", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+uuid.NewString()+"/messages", "", actor.token, nil)
	draftFlowAssertCatalogError(t, r, 404, "not_found")
}

// --- cross-company ---

func TestSubmissions_CrossCompanyAccess(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	sent := w.mustSend(t, w.body(pid))
	sid := sent[0].(map[string]any)["id"].(string)
	_, foreignID, foreignSub := draftFlowNewPrincipal(t, h.pool, "active")
	foreign := h.actor(t, foreignID, foreignSub)
	for _, tc := range []struct{ method, path, body string }{
		{"GET", draftFlowV2Path + "/" + w.vacancy + "/submissions", ""},
		{"GET", draftFlowV2Path + "/" + w.vacancy + "/submissions/" + sid, ""},
		{"POST", draftFlowV2Path + "/" + w.vacancy + "/submissions/" + sid + "/withdraw", ""},
		{"GET", draftFlowV2Path + "/" + w.vacancy + "/submissions/" + sid + "/messages", ""},
		{"POST", draftFlowV2Path + "/" + w.vacancy + "/submissions/" + sid + "/messages", `{"body":"Hola"}`},
	} {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			r := h.do(t, tc.method, tc.path, tc.body, foreign.token, nil)
			draftFlowAssertCatalogError(t, r, 404, "not_found")
		})
	}
}

// --- has_unanswered_messages ---

func TestSubmissionsList_HasUnansweredMessages(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	sent := w.mustSend(t, w.body(pid))
	sid := sent[0].(map[string]any)["id"].(string)
	check := func(want bool) {
		t.Helper()
		r := h.do(t, "GET", draftFlowV2Path+"/"+w.vacancy+"/submissions", "", actor.token, nil)
		if r.status != 200 {
			t.Fatalf("%d %s", r.status, r.body)
		}
		items := draftFlowObject(t, r.body)["items"].([]any)
		if len(items) != 1 {
			t.Fatalf("items %d", len(items))
		}
		got := items[0].(map[string]any)["has_unanswered_messages"].(bool)
		if got != want {
			t.Errorf("has_unanswered=%v, want %v", got, want)
		}
	}
	check(false)
	// Simulate a client message by inserting directly.
	var companyID uuid.UUID
	if err := h.pool.QueryRow(t.Context(), `SELECT company_id FROM client_submissions WHERE id=$1`, sid).Scan(&companyID); err != nil {
		t.Fatal(err)
	}
	if _, err := h.pool.Exec(t.Context(), `INSERT INTO client_submission_messages(id,company_id,submission_id,author_kind,author_id,body) VALUES($1,$2,$3,'client_contact',$4,'Pregunta')`,
		uuid.New(), companyID, sid, uuid.New()); err != nil {
		t.Fatal(err)
	}
	check(true)
	h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+sid+"/messages", `{"body":"Respuesta"}`, actor.token, nil)
	check(false)
}

// --- migration ---

func TestSubmissionsMessagesMigration_UpDownUp(t *testing.T) {
	h, _, _ := sendHarness(t)
	var exists bool
	if err := h.pool.QueryRow(t.Context(), `SELECT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_name='client_submission_messages')`).Scan(&exists); err != nil {
		t.Fatal(err)
	}
	if !exists {
		t.Fatal("table client_submission_messages does not exist after up")
	}
}

// What the recruiter sees on the card: who received it, in a stable order, and when anyone first opened it.
func TestSubmissionsList_FirstViewComesFromTheRecipients(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	second := w.addContact(t, "ana@cliente.example", false)
	if _, err := h.pool.Exec(t.Context(), `UPDATE client_contacts SET full_name='Ana Ruiz' WHERE id=$1`, second); err != nil {
		t.Fatal(err)
	}
	body := w.body(pid)
	body["contact_ids"] = []string{w.contact, second}
	sid := w.mustSend(t, body)[0].(map[string]any)["id"].(string)
	read := func(path string) map[string]any {
		t.Helper()
		r := h.do(t, "GET", draftFlowV2Path+"/"+w.vacancy+"/submissions"+path, "", actor.token, nil)
		if r.status != 200 {
			t.Fatalf("%d %s", r.status, r.body)
		}
		if path != "" {
			return draftFlowObject(t, r.body)
		}
		return draftFlowObject(t, r.body)["items"].([]any)[0].(map[string]any)
	}
	for _, path := range []string{"", "/" + sid} {
		if got := read(path); got["first_viewed_at"] != nil {
			t.Fatalf("nobody opened it yet: %v", got["first_viewed_at"])
		}
	}
	if _, err := h.pool.Exec(t.Context(), `UPDATE client_batch_recipients SET first_viewed_at=CASE WHEN contact_id=$2 THEN '2027-01-05T16:36:00Z'::timestamptz ELSE '2027-01-05T17:00:00Z'::timestamptz END WHERE batch_id=$1`, body["batch_id"], second); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"", "/" + sid} {
		got := read(path)
		names := []string{}
		for _, recipient := range got["recipients"].([]any) {
			names = append(names, recipient.(map[string]any)["full_name"].(string))
		}
		if got["first_viewed_at"] != "2027-01-05T16:36:00Z" || strings.Join(names, ",") != "Ana Ruiz,Laura Méndez" {
			t.Errorf("%q: first view %v, recipients %v", path, got["first_viewed_at"], names)
		}
	}
}

func TestSubmissionsWithdraw_AdvancesTheVersionOnce(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	sid := w.mustSend(t, w.body(pid))[0].(map[string]any)["id"].(string)
	stage := w.stage(t, pid)
	for range 2 {
		r := h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions/"+sid+"/withdraw", "", actor.token, nil)
		if r.status != 200 || draftFlowObject(t, r.body)["version"] != float64(2) {
			t.Fatalf("%d %s", r.status, r.body)
		}
	}
	if w.stage(t, pid) != stage {
		t.Fatal("withdrawing must not move the candidate")
	}
}

func TestSubmissionsMessages_RefusesMalformedBodies(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	sid := w.mustSend(t, w.body(w.seed(t, 0)))[0].(map[string]any)["id"].(string)
	path := draftFlowV2Path + "/" + w.vacancy + "/submissions/" + sid + "/messages"
	for _, body := range []string{`{"body":"uno","body":"dos"}`, `{"body":"uno"}{"body":"dos"}`, `{"body":"uno","author_kind":"client_contact"}`, `[]`, ``} {
		draftFlowAssertCatalogError(t, h.do(t, "POST", path, body, actor.token, nil), 400, "invalid_request")
	}
	draftFlowAssertCatalogError(t, h.do(t, "POST", path, `{}`, actor.token, nil), 400, "validation_error")
	if n := draftFlowCount(t, h.pool, `SELECT count(*) FROM client_submission_messages WHERE submission_id=$1`, sid); n != 0 {
		t.Fatalf("%d messages stored from refused bodies", n)
	}
}
