//go:build integration

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	auditentities "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/google/uuid"
)

// Questions of the team approval (column-questions-v1 §2.5, E11–E14).

// TestTeamApprovalQuestion_ApproverAsksAndRecruiterReplies is E11+E12: a question and a reply while it waits.
func TestTeamApprovalQuestion_ApproverAsksAndRecruiterReplies(t *testing.T) {
	w := newApprovalWorld(t)
	pid, aid := w.came(t)

	msgID := uuid.New()
	body := "¿Tiene experiencia en Go?"
	r := w.as(t, w.boss, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":%q}`, msgID, body))
	if r.status != 201 {
		t.Fatalf("approver question: %d %s", r.status, r.body)
	}

	// The approval is still waiting.
	w.wantStory(t, pid, "waiting", 1)

	// Read the approval: messages are there.
	reading := draftFlowObject(t, w.as(t, w.boss, "GET", "approvals/"+aid, "").body)
	msgs := reading["messages"].([]any)
	if len(msgs) != 1 {
		t.Fatalf("messages count: got %d", len(msgs))
	}
	msg0 := msgs[0].(map[string]any)
	if msg0["side"] != "approver" || msg0["body"] != body || msg0["id"] != msgID.String() {
		t.Fatalf("message: %v", msg0)
	}

	// Recruiter replies.
	replyID := uuid.New()
	replyBody := "Sí, 3 años"
	r = w.as(t, w.recruiter, "POST", "job-drafts/"+w.vacancy+"/participations/"+pid+"/approval/messages", fmt.Sprintf(`{"id":%q,"body":%q}`, replyID, replyBody))
	if r.status != 201 {
		t.Fatalf("recruiter reply: %d %s", r.status, r.body)
	}

	// Now two messages in order.
	reading = draftFlowObject(t, w.as(t, w.boss, "GET", "approvals/"+aid, "").body)
	msgs = reading["messages"].([]any)
	if len(msgs) != 2 {
		t.Fatalf("messages count after reply: got %d", len(msgs))
	}
	if msgs[0].(map[string]any)["side"] != "approver" || msgs[1].(map[string]any)["side"] != "recruiter" {
		t.Fatalf("messages order: %v %v", msgs[0], msgs[1])
	}
}

// TestTeamApprovalQuestion_Idempotent is §2.5: the same id+author+body twice is written once and answers 201 again.
func TestTeamApprovalQuestion_Idempotent(t *testing.T) {
	w := newApprovalWorld(t)
	_, aid := w.came(t)

	msgID := uuid.New()
	body := "¿Puede relocarse?"
	for i := 0; i < 2; i++ {
		r := w.as(t, w.boss, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":%q}`, msgID, body))
		if r.status != 201 {
			t.Fatalf("attempt %d: %d %s", i, r.status, r.body)
		}
	}
	// Only one message.
	reading := draftFlowObject(t, w.as(t, w.boss, "GET", "approvals/"+aid, "").body)
	if msgs := reading["messages"].([]any); len(msgs) != 1 {
		t.Fatalf("got %d messages, want 1", len(msgs))
	}
}

// TestTeamApprovalQuestion_IdConflict: same id with another body or author is 409.
func TestTeamApprovalQuestion_IdConflict(t *testing.T) {
	w := newApprovalWorld(t)
	_, aid := w.came(t)

	msgID := uuid.New()
	r := w.as(t, w.boss, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":"primera pregunta"}`, msgID))
	if r.status != 201 {
		t.Fatalf("first: %d %s", r.status, r.body)
	}
	// Same id, different body.
	r = w.as(t, w.boss, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":"otra pregunta"}`, msgID))
	if r.status != 409 {
		t.Fatalf("conflict expected: %d %s", r.status, r.body)
	}
	got := draftFlowObject(t, r.body)
	if got["code"] != "idempotency_conflict" {
		t.Fatalf("code: %v", got["code"])
	}
}

// TestTeamApprovalQuestion_AfterAnswer: message after an answer is 409 approval_already_answered.
func TestTeamApprovalQuestion_AfterAnswer(t *testing.T) {
	w := newApprovalWorld(t)
	_, aid := w.came(t)

	r := w.as(t, w.boss, "PUT", "approvals/"+aid+"/answer", `{"decision":"approved"}`)
	if r.status != 204 {
		t.Fatalf("answer: %d %s", r.status, r.body)
	}
	r = w.as(t, w.boss, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":"pregunta tarde"}`, uuid.New()))
	if r.status != 409 {
		t.Fatalf("expected 409: %d %s", r.status, r.body)
	}
	got := draftFlowObject(t, r.body)
	if got["code"] != "approval_already_answered" {
		t.Fatalf("code: %v", got["code"])
	}
}

// TestTeamApprovalQuestion_AfterMoveOut: message after the person was moved out is 409 approval_closed.
func TestTeamApprovalQuestion_AfterMoveOut(t *testing.T) {
	w := newApprovalWorld(t)
	pid, aid := w.came(t)

	// Move them to another column.
	w.move(t, pid, 2)
	r := w.as(t, w.boss, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":"pregunta tarde"}`, uuid.New()))
	if r.status != 409 {
		t.Fatalf("expected 409: %d %s", r.status, r.body)
	}
	got := draftFlowObject(t, r.body)
	if got["code"] != "approval_closed" {
		t.Fatalf("code: %v", got["code"])
	}
}

// TestTeamApprovalQuestion_OutsideRecruiterGets404: a recruiter not in the team, a stakeholder, another company get 404.
func TestTeamApprovalQuestion_OutsideRecruiterGets404(t *testing.T) {
	w := newApprovalWorld(t)
	_, aid := w.came(t)

	// Outside recruiter and foreign company get 404 (they never learn it exists).
	for _, who := range []struct {
		name  string
		actor draftFlowActor
		want  int
	}{
		{"outside recruiter", w.outside, 404},
		{"stakeholder", w.client, 403},
		{"foreign company", w.foreign, 404},
	} {
		r := w.as(t, who.actor, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":"pregunta"}`, uuid.New()))
		if r.status != who.want {
			t.Fatalf("%s: expected %d, got %d %s", who.name, who.want, r.status, r.body)
		}
	}
}

// TestTeamApprovalQuestion_Validation: blank body, >1000 chars, missing id, unknown fields.
func TestTeamApprovalQuestion_Validation(t *testing.T) {
	w := newApprovalWorld(t)
	_, aid := w.came(t)

	for _, tc := range []struct {
		name string
		body string
		code int
	}{
		{"blank body", fmt.Sprintf(`{"id":%q,"body":""}`, uuid.New()), 400},
		{"spaces only", fmt.Sprintf(`{"id":%q,"body":"   "}`, uuid.New()), 400},
		{"too long", fmt.Sprintf(`{"id":%q,"body":"%s"}`, uuid.New(), strings.Repeat("a", 1001)), 400},
		{"no id", `{"body":"hola"}`, 400},
		{"bad id", `{"id":"not-uuid","body":"hola"}`, 400},
		{"unknown field", fmt.Sprintf(`{"id":%q,"body":"hola","extra":1}`, uuid.New()), 400},
	} {
		r := w.as(t, w.boss, "POST", "approvals/"+aid+"/messages", tc.body)
		if r.status != tc.code {
			t.Fatalf("%s: expected %d, got %d %s", tc.name, tc.code, r.status, r.body)
		}
	}
}

// TestTeamApprovalQuestion_LateBeforeAndAfterReply: E13 — while the last message is from the approver, not late; a reply resets due_at.
func TestTeamApprovalQuestion_LateBeforeAndAfterReply(t *testing.T) {
	w := newApprovalWorld(t)
	pid, aid := w.came(t)

	// Make the approval late by setting due_at to the past.
	w.exec(t, `UPDATE team_approvals SET due_at=now()-interval '1 day' WHERE id=$1`, aid)

	// Without a question, it should be late.
	reading := draftFlowObject(t, w.as(t, w.boss, "GET", "approvals/"+aid, "").body)
	if reading["late"] != true {
		t.Fatalf("should be late before question")
	}

	// Ask a question.
	w.as(t, w.boss, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":"pregunta"}`, uuid.New()))

	// Now not late.
	reading = draftFlowObject(t, w.as(t, w.boss, "GET", "approvals/"+aid, "").body)
	if reading["late"] != false {
		t.Fatalf("should NOT be late while question waits")
	}

	// Record due_at before reply.
	dueBefore := w.one(t, `SELECT due_at::text FROM team_approvals WHERE id=$1`, aid)

	// Recruiter replies — resets due_at.
	w.as(t, w.recruiter, "POST", "job-drafts/"+w.vacancy+"/participations/"+pid+"/approval/messages", fmt.Sprintf(`{"id":%q,"body":"respuesta"}`, uuid.New()))

	dueAfter := w.one(t, `SELECT due_at::text FROM team_approvals WHERE id=$1`, aid)
	if dueBefore == dueAfter {
		t.Fatal("due_at should have been reset by the reply")
	}

	// After reply, late check is normal again (due_at was just reset, so it should not be late).
	reading = draftFlowObject(t, w.as(t, w.boss, "GET", "approvals/"+aid, "").body)
	if reading["late"] != false {
		t.Fatalf("should not be late right after reply reset due_at")
	}
}

// TestTeamApprovalQuestion_UndoAsksAgainWithoutMessages: E14 — undo that asks again starts without messages.
func TestTeamApprovalQuestion_UndoAsksAgainWithoutMessages(t *testing.T) {
	w := newApprovalWorld(t)
	pid, aid := w.came(t)

	// Ask a question.
	w.as(t, w.boss, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":"pregunta"}`, uuid.New()))

	// Answer.
	r := w.as(t, w.boss, "PUT", "approvals/"+aid+"/answer", `{"decision":"approved"}`)
	if r.status != 204 {
		t.Fatalf("answer: %d %s", r.status, r.body)
	}

	// Undo.
	r = w.as(t, w.boss, "POST", "approvals/"+aid+"/undo", "")
	if r.status != 200 {
		t.Fatalf("undo: %d %s", r.status, r.body)
	}
	undone := draftFlowObject(t, r.body)
	newAID, ok := undone["asked_id"].(string)
	if !ok || newAID == "" {
		t.Fatalf("undo should have asked again, got %v", undone)
	}

	// The old approval's messages are still readable.
	oldCount := w.one(t, `SELECT count(*)::text FROM team_approval_messages WHERE approval_id=$1`, aid)
	if oldCount != "1" {
		t.Fatalf("old messages should still exist: %s", oldCount)
	}

	// The new approval has no messages.
	newCount := w.one(t, `SELECT count(*)::text FROM team_approval_messages WHERE approval_id=$1`, newAID)
	if newCount != "0" {
		t.Fatalf("new approval should have no messages: %s", newCount)
	}

	// Person is still in the approval stage.
	w.wantStory(t, pid, "approved:undone waiting", 1)
}

// TestTeamApprovalQuestion_BoardQuestion: the board has only `question: true` while a question has no reply.
func TestTeamApprovalQuestion_BoardQuestion(t *testing.T) {
	w := newApprovalWorld(t)
	pid, aid := w.came(t)

	boardApproval := func() map[string]any {
		var board struct {
			Participations []json.RawMessage `json:"participations"`
		}
		if err := json.Unmarshal(w.as(t, w.recruiter, "GET", "job-drafts/"+w.vacancy+"/board", "").body, &board); err != nil {
			t.Fatal(err)
		}
		for _, raw := range board.Participations {
			var p map[string]any
			if err := json.Unmarshal(raw, &p); err != nil {
				t.Fatal(err)
			}
			if p["id"] == pid {
				if a, ok := p["approval"]; ok && a != nil {
					return a.(map[string]any)
				}
				return nil
			}
		}
		return nil
	}

	// Before question: no question field.
	a := boardApproval()
	if a == nil {
		t.Fatal("approval should be present on board")
	}
	if _, has := a["question"]; has && a["question"] == true {
		t.Fatal("question should not be true before asking")
	}

	// Ask a question.
	w.as(t, w.boss, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":"pregunta"}`, uuid.New()))

	// Now question: true.
	a = boardApproval()
	if a["question"] != true {
		t.Fatalf("question should be true; got %v", a["question"])
	}

	// Board must NOT carry message text in messages field.
	if msgs, has := a["messages"]; has && msgs != nil {
		if arr, ok := msgs.([]any); ok && len(arr) > 0 {
			t.Fatal("board must not carry messages")
		}
	}

	// Reply.
	w.as(t, w.recruiter, "POST", "job-drafts/"+w.vacancy+"/participations/"+pid+"/approval/messages", fmt.Sprintf(`{"id":%q,"body":"respuesta"}`, uuid.New()))

	// question is gone.
	a = boardApproval()
	if q, has := a["question"]; has && q == true {
		t.Fatal("question should be false after reply")
	}
}

// TestTeamApprovalQuestion_BoardNotLateWhileQuestion: E13 — board says not late while question waits.
func TestTeamApprovalQuestion_BoardNotLateWhileQuestion(t *testing.T) {
	w := newApprovalWorld(t)
	pid, aid := w.came(t)

	w.exec(t, `UPDATE team_approvals SET due_at=now()-interval '1 day' WHERE id=$1`, aid)

	boardLate := func() bool {
		var board struct {
			Participations []json.RawMessage `json:"participations"`
		}
		if err := json.Unmarshal(w.as(t, w.recruiter, "GET", "job-drafts/"+w.vacancy+"/board", "").body, &board); err != nil {
			t.Fatal(err)
		}
		for _, raw := range board.Participations {
			var p map[string]any
			if err := json.Unmarshal(raw, &p); err != nil {
				t.Fatal(err)
			}
			if p["id"] == pid {
				if a, ok := p["approval"]; ok && a != nil {
					return a.(map[string]any)["late"] == true
				}
			}
		}
		return false
	}

	if !boardLate() {
		t.Fatal("should be late before question")
	}

	w.as(t, w.boss, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":"pregunta"}`, uuid.New()))

	if boardLate() {
		t.Fatal("should NOT be late while question waits")
	}
}

// TestTeamApprovalQuestion_DetailMessages: the detail has messages in its approval.
func TestTeamApprovalQuestion_DetailMessages(t *testing.T) {
	w := newApprovalWorld(t)
	pid, aid := w.came(t)

	w.as(t, w.boss, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":"pregunta"}`, uuid.New()))
	w.as(t, w.recruiter, "POST", "job-drafts/"+w.vacancy+"/participations/"+pid+"/approval/messages", fmt.Sprintf(`{"id":%q,"body":"respuesta"}`, uuid.New()))

	r := w.as(t, w.recruiter, "GET", "job-drafts/"+w.vacancy+"/participations/"+pid, "")
	detail := draftFlowObject(t, r.body)
	appr, ok := detail["approval"].(map[string]any)
	if !ok || appr == nil {
		t.Fatal("detail should have approval")
	}
	msgs, ok := appr["messages"].([]any)
	if !ok || len(msgs) != 2 {
		t.Fatalf("detail approval should have 2 messages; got %v", appr["messages"])
	}
	if msgs[0].(map[string]any)["side"] != "approver" || msgs[1].(map[string]any)["side"] != "recruiter" {
		t.Fatalf("messages order: %v", msgs)
	}
}

// TestTeamApprovalQuestion_AuditEvent: TeamApprovalQuestionSent is audited without the text.
func TestTeamApprovalQuestion_AuditEvent(t *testing.T) {
	w := newApprovalWorld(t)
	_, aid := w.came(t)

	msgID := uuid.New()
	w.as(t, w.boss, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":"pregunta secreta"}`, msgID))

	var eventType, metadata string
	err := w.pool.QueryRow(context.Background(),
		`SELECT event_type,metadata::text FROM audit_events WHERE event_type=$1 AND metadata->>'message_id'=$2`,
		auditentities.EventTeamApprovalQuestionSent, msgID.String()).Scan(&eventType, &metadata)
	if err != nil {
		t.Fatalf("audit row: %v", err)
	}
	if eventType != "TeamApprovalQuestionSent" {
		t.Fatalf("event_type: %s", eventType)
	}
	// Must NOT contain the body text.
	if strings.Contains(metadata, "pregunta secreta") {
		t.Fatal("audit must not contain the message body")
	}
	// Must contain ids.
	var meta map[string]any
	if err := json.Unmarshal([]byte(metadata), &meta); err != nil {
		t.Fatalf("metadata JSON: %v", err)
	}
	for _, key := range []string{"approval_id", "message_id", "vacancy_id", "side"} {
		if _, ok := meta[key]; !ok {
			t.Fatalf("metadata missing %s", key)
		}
	}
	if meta["side"] != "approver" {
		t.Fatalf("side: %v", meta["side"])
	}
}

// TestTeamApprovalQuestion_OwnerCanSendBothSides: an owner who is also the approver may use both routes.
func TestTeamApprovalQuestion_OwnerCanSendBothSides(t *testing.T) {
	w := newApprovalWorld(t)
	pid, aid := w.came(t)

	// Choose the owner as the approver.
	w.exec(t, `UPDATE vacancy_approvers SET user_id=$2 WHERE draft_id=$1`, w.vacancy, w.owner.userID)

	// Owner asks via the approver route.
	r := w.as(t, w.owner, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":"pregunta del dueño"}`, uuid.New()))
	if r.status != 201 {
		t.Fatalf("owner as approver: %d %s", r.status, r.body)
	}

	// Owner replies via the recruiter route.
	r = w.as(t, w.owner, "POST", "job-drafts/"+w.vacancy+"/participations/"+pid+"/approval/messages", fmt.Sprintf(`{"id":%q,"body":"respuesta del dueño"}`, uuid.New()))
	if r.status != 201 {
		t.Fatalf("owner as recruiter: %d %s", r.status, r.body)
	}
}

// TestTeamApprovalQuestion_InboxQuestion: §2.5 inbox — approval_question in «Por hacer» for who follows.
func TestTeamApprovalQuestion_InboxQuestion(t *testing.T) {
	w := newApprovalWorld(t)
	pid, aid := w.came(t)

	// Ask a question.
	w.as(t, w.boss, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":"pregunta inbox"}`, uuid.New()))

	// The recruiter (who follows the vacancy) should see approval_question in todo.
	inboxOf := func(who draftFlowActor) map[string]any {
		r := w.as(t, who, "GET", "inbox?view=todo", "")
		return draftFlowObject(t, r.body)
	}

	inbox := inboxOf(w.recruiter)
	items := inbox["items"].([]any)
	found := false
	for _, it := range items {
		item := it.(map[string]any)
		if item["kind"] == "approval_question" {
			found = true
			if item["text"] != "pregunta inbox" {
				t.Fatalf("question text: %v", item["text"])
			}
			appr := item["approval"].(map[string]any)
			if appr["id"] != aid {
				t.Fatalf("approval id: %v", appr["id"])
			}
			break
		}
	}
	if !found {
		t.Fatal("recruiter should see approval_question in todo")
	}

	// The boss (who asked) should see approval in «Esperando».
	bossInbox := func(view string) []any {
		r := w.as(t, w.boss, "GET", "inbox?view="+view, "")
		return draftFlowObject(t, r.body)["items"].([]any)
	}
	waitingItems := bossInbox("waiting")
	foundWaiting := false
	for _, it := range waitingItems {
		item := it.(map[string]any)
		if item["kind"] == "approval" {
			foundWaiting = true
			break
		}
	}
	if !foundWaiting {
		t.Fatal("boss should see approval in waiting while question waits")
	}

	// Reply.
	w.as(t, w.recruiter, "POST", "job-drafts/"+w.vacancy+"/participations/"+pid+"/approval/messages", fmt.Sprintf(`{"id":%q,"body":"respuesta"}`, uuid.New()))

	// Now the recruiter should NOT see approval_question (replied).
	inbox = inboxOf(w.recruiter)
	items = inbox["items"].([]any)
	for _, it := range items {
		item := it.(map[string]any)
		if item["kind"] == "approval_question" {
			t.Fatal("approval_question should be gone after reply")
		}
	}

	// The boss should see approval back in «Por decidir» (todo).
	todoItems := bossInbox("todo")
	foundTodo := false
	for _, it := range todoItems {
		item := it.(map[string]any)
		if item["kind"] == "approval" {
			foundTodo = true
			break
		}
	}
	if !foundTodo {
		t.Fatal("boss should see approval back in todo after reply")
	}
}

// TestTeamApprovalQuestion_InboxCount: count agrees with the list.
func TestTeamApprovalQuestion_InboxCount(t *testing.T) {
	w := newApprovalWorld(t)
	_, aid := w.came(t)

	w.as(t, w.boss, "POST", "approvals/"+aid+"/messages", fmt.Sprintf(`{"id":%q,"body":"pregunta"}`, uuid.New()))

	countOf := func(who draftFlowActor) int {
		r := w.as(t, who, "GET", "inbox/count", "")
		out := draftFlowObject(t, r.body)
		return int(out["todo"].(float64))
	}

	listCount := func(who draftFlowActor) int {
		r := w.as(t, who, "GET", "inbox?view=todo", "")
		out := draftFlowObject(t, r.body)
		items, ok := out["items"].([]any)
		if !ok {
			return 0
		}
		return len(items)
	}

	if c := countOf(w.recruiter); c != listCount(w.recruiter) {
		t.Fatalf("recruiter count %v != list %d", c, listCount(w.recruiter))
	}
}

// TestTeamApprovalQuestion_RecruiterRouteNeedsTeam: the recruiter route for messages requires following the vacancy.
func TestTeamApprovalQuestion_RecruiterRouteNeedsTeam(t *testing.T) {
	w := newApprovalWorld(t)
	pid, _ := w.came(t)

	for _, who := range []struct {
		name  string
		actor draftFlowActor
		want  int
	}{
		{"outside recruiter", w.outside, 404},
		{"stakeholder", w.client, 403},
		{"foreign company", w.foreign, 404},
	} {
		r := w.as(t, who.actor, "POST", "job-drafts/"+w.vacancy+"/participations/"+pid+"/approval/messages", fmt.Sprintf(`{"id":%q,"body":"pregunta"}`, uuid.New()))
		if r.status != who.want {
			t.Fatalf("%s: expected %d, got %d %s", who.name, who.want, r.status, r.body)
		}
	}
}

func (w *approvalWorld) writes(t *testing.T, who draftFlowActor, path, id, body string, status int, parts ...string) {
	t.Helper()
	w.check(t, w.as(t, who, "POST", path+"/messages", fmt.Sprintf(`{"id":%q,"body":%q}`, id, body)), status, parts...)
}

// wantInbox reads what somebody has in a view, by kind, with who and what it says, and that the count is the same.
func (w *approvalWorld) wantInbox(t *testing.T, who draftFlowActor, view string, want ...string) {
	t.Helper()
	got := []string{}
	for _, raw := range draftFlowObject(t, w.as(t, who, "GET", "inbox?view="+view, "").body)["items"].([]any) {
		item := raw.(map[string]any)
		if kind := item["kind"].(string); strings.HasPrefix(kind, "approval") {
			got = append(got, fmt.Sprintf("%s %v %v", kind, item["contact_name"], item["text"]))
		}
	}
	if !slices.Equal(got, append([]string{}, want...)) {
		t.Errorf("%s: %q, want %q", view, got, want)
	}
}

// A question is one matter: of the team while nobody replies, and of whoever asks again when they do.
func TestTeamApprovalQuestion_OneMatterForEach(t *testing.T) {
	w := newApprovalWorld(t)
	w.exec(t, `UPDATE users SET full_name='Olga Boss' WHERE id=$1`, w.boss.userID)
	w.exec(t, `UPDATE users SET full_name='Rafa Recruiter' WHERE id=$1`, w.recruiter.userID)
	pid, id := w.came(t)
	mine, theirs := "approvals/"+id, "job-drafts/"+w.vacancy+"/participations/"+pid+"/approval"
	w.wantInbox(t, w.recruiter, "waiting", "approval_waiting Olga Boss <nil>")
	w.writes(t, w.boss, mine, uuid.NewString(), "¿Llevó un almacén?", 201)
	w.wantInbox(t, w.recruiter, "todo", "approval_question Olga Boss ¿Llevó un almacén?")
	w.wantInbox(t, w.recruiter, "waiting")
	w.wantInbox(t, w.boss, "todo")
	w.wantInbox(t, w.boss, "waiting", "approval Rafa Recruiter <nil>")
	w.wantInbox(t, w.outside, "todo")
	if got := string(w.as(t, w.boss, "GET", "inbox?view=waiting", "").body); !strings.Contains(got, `"asked":true`) {
		t.Errorf("their page cannot say that they wait: %s", got)
	}
	w.writes(t, w.recruiter, theirs, uuid.NewString(), "Sí, dos", 201)
	w.wantInbox(t, w.recruiter, "todo")
	w.wantInbox(t, w.recruiter, "waiting", "approval_waiting Olga Boss <nil>")
	w.wantInbox(t, w.boss, "todo", "approval Rafa Recruiter <nil>")
	// Put off until next week, it comes back with something new.
	w.check(t, w.as(t, w.boss, "PUT", "inbox/approval:"+id+"/snooze", `{"until":"`+time.Now().Add(72*time.Hour).UTC().Format(time.RFC3339)+`"}`), 204)
	w.wantInbox(t, w.boss, "todo")
	w.writes(t, w.recruiter, theirs, uuid.NewString(), "Y uno más", 201)
	w.wantInbox(t, w.boss, "todo", "approval Rafa Recruiter <nil>")
	// Deciding with a question open leaves nothing to reply.
	w.writes(t, w.boss, mine, uuid.NewString(), "¿Y SAP?", 201)
	w.says(t, w.boss, id, no, 204)
	w.wantInbox(t, w.recruiter, "todo")
	if board := string(w.as(t, w.recruiter, "GET", "job-drafts/"+w.vacancy+"/board", "").body); strings.Contains(board, `"question":`) || strings.Contains(board, "SAP") || strings.Contains(board, `"messages"`) {
		t.Error("the board still asks, or has the text")
	}
	w.writes(t, w.recruiter, theirs, uuid.NewString(), "Tarde", 409, "approval_already_answered", "Olga Boss")
}

// Only a reply gives the days again: writing without being asked does not move the date (E13).
func TestTeamApprovalQuestion_OnlyAReplyGivesTheDaysAgain(t *testing.T) {
	w := newApprovalWorld(t)
	pid, id := w.came(t)
	theirs := "job-drafts/" + w.vacancy + "/participations/" + pid + "/approval"
	w.exec(t, `UPDATE team_approvals SET due_at=now()-interval '1 day' WHERE id=$1`, id)
	late := func() string { return w.one(t, `SELECT (due_at<now())::text FROM team_approvals WHERE id=$1`, id) }
	w.writes(t, w.recruiter, theirs, uuid.NewString(), "¿Ya lo viste?", 201)
	if late() != "true" {
		t.Error("a message that nobody asked for gave them more days")
	}
	w.writes(t, w.boss, "approvals/"+id, uuid.NewString(), "¿Llevó un almacén?", 201)
	w.writes(t, w.recruiter, theirs, uuid.NewString(), "Sí", 201)
	if late() != "false" {
		t.Error("the reply did not give the days again")
	}
	w.exec(t, `UPDATE team_approvals SET due_at=now()-interval '1 day' WHERE id=$1`, id)
	w.writes(t, w.recruiter, theirs, uuid.NewString(), "Y otra cosa", 201)
	if late() != "true" {
		t.Error("a second message gave them more days")
	}
}

// The page tries again with the same id: what was written is written, whatever happened later, and never in another request.
func TestTeamApprovalQuestion_TheSameOneTwice(t *testing.T) {
	w := newApprovalWorld(t)
	pid, id := w.came(t)
	_, other := w.came(t)
	message := uuid.NewString()
	w.writes(t, w.boss, "approvals/"+id, message, "¿Llevó un almacén?", 201)
	w.writes(t, w.boss, "approvals/"+other, message, "¿Llevó un almacén?", 409, "idempotency_conflict")
	w.writes(t, w.recruiter, "job-drafts/"+w.vacancy+"/participations/"+pid+"/approval", message, "¿Llevó un almacén?", 409, "idempotency_conflict")
	w.says(t, w.boss, id, yes, 204)
	w.writes(t, w.boss, "approvals/"+id, message, "¿Llevó un almacén?", 201)
	if got := w.one(t, `SELECT count(*)::text FROM team_approval_messages m JOIN team_approvals a ON a.id=m.approval_id WHERE a.process_id=$1`, w.vacancy); got != "1" {
		t.Errorf("%s messages", got)
	}
}
