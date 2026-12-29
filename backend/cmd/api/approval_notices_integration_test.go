//go:build integration

package main

import (
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/schedule"
	"github.com/google/uuid"
)

// What is told of a yes or a no that is asked to somebody of the team (column-questions-v1 §2.5). In this world whoever
// answers (the boss) is not in the team of the vacancy.

// schedules does what the scheduler of the notices does.
func (w *noticeWorld) schedules(t *testing.T) {
	t.Helper()
	if _, err := schedule.NewRunner(w.pool, time.Now).WithEmailDeliveries(true).RunOnce(t.Context()); err != nil {
		t.Fatal(err)
	}
	w.tell(t)
}

// wantOnly is as wantBell, of the types that start with approval.
func (w *noticeWorld) wantOnly(t *testing.T, who draftFlowActor, name string, want ...string) {
	t.Helper()
	got := []string{}
	for _, line := range bellSays(t, w.draftFlowHarness, who) {
		if strings.HasPrefix(line, "approval") {
			got = append(got, line)
		}
	}
	if !slices.Equal(got, append([]string{}, want...)) {
		t.Errorf("%s reads %q, want %q", name, got, want)
	}
}

func (w *noticeWorld) bellOf(t *testing.T, who draftFlowActor) string {
	t.Helper()
	return string(w.as(t, who, "GET", "notifications", "").body)
}

func (w *noticeWorld) clean(t *testing.T) { t.Helper(); w.tell(t); w.forget(t) }

func (w *noticeWorld) path(pid string) string {
	return "job-drafts/" + w.vacancy + "/participations/" + pid + "/approval"
}

func TestApprovalNotices_WhoIsAsked(t *testing.T) {
	w := newNoticeWorld(t)
	defer w.forget(t)
	_, first := w.came(t)
	w.tell(t)
	// The chosen one follows nothing here, and still reads whose it is.
	w.wantOnly(t, w.boss, "the chosen one", "approval_asked 1 asked inbox")
	if got := w.bellOf(t, w.boss); !strings.Contains(got, `"item_id":"approval:`+first+`"`) || !strings.Contains(got, `"sample":[{`) || strings.Contains(got, `"name":null`) {
		t.Errorf("the chosen one cannot tell who it is or get there: %s", got)
	}
	for name, who := range map[string]draftFlowActor{"an owner, with somebody chosen": w.owner, "who sends them": w.recruiter, "a colleague": w.colleague, "a stakeholder": w.client, "a recruiter outside the team": w.outside, "another company": w.foreign} {
		w.wantOnly(t, who, name)
	}
	w.came(t)
	w.tell(t)
	w.wantOnly(t, w.boss, "the chosen one", "approval_asked 2 asked inbox")
	if got := w.emails(t, w.boss); !slices.Equal(got, []string{"2 candidatos esperan tu visto bueno"}) {
		t.Errorf("the chosen one gets %q", got)
	}
	// Nobody chosen, or who no longer may: the owners.
	w.clean(t)
	w.exec(t, `UPDATE company_members SET role='stakeholder' WHERE user_id=$1`, w.boss.userID)
	w.came(t)
	w.tell(t)
	w.wantOnly(t, w.owner, "an owner", "approval_asked 1 asked inbox")
	w.wantOnly(t, w.boss, "who was chosen and may not any more")
}

// Who answers and is also of the team is told once: they are asked, and not also that somebody moved.
func TestApprovalNotices_OneFactOneNotice(t *testing.T) {
	w := newNoticeWorld(t)
	defer w.forget(t)
	w.exec(t, `UPDATE vacancy_approvers SET user_id=$1 WHERE draft_id=$2`, w.colleague.userID, w.vacancy)
	pid, _ := w.came(t)
	w.tell(t)
	w.wantBell(t, w.colleague, "who answers and is of the team", "approval_asked 1 asked inbox")
	// Asked by hand again nothing new is asked, and coming back asks once more.
	w.clean(t)
	w.move(t, pid, 0)
	w.move(t, pid, 1)
	w.tell(t)
	w.wantOnly(t, w.colleague, "who answers", "approval_asked 1 asked inbox")
}

func TestApprovalNotices_AskingAndReplying(t *testing.T) {
	w := newNoticeWorld(t)
	defer w.forget(t)
	pid, id := w.came(t)
	w.clean(t)
	w.writes(t, w.boss, "approvals/"+id, uuid.NewString(), "¿Busco WMS?", 201)
	w.tell(t)
	for name, who := range map[string]draftFlowActor{"who sends them": w.recruiter, "a colleague": w.colleague} {
		w.wantOnly(t, who, name, "approval_question 1 inbox")
	}
	w.wantOnly(t, w.boss, "who asks")
	w.wantOnly(t, w.outside, "a recruiter outside the team")
	w.wantOnly(t, w.client, "a stakeholder")
	if got := w.bellOf(t, w.recruiter); strings.Contains(got, "WMS") || !strings.Contains(got, `"item_id":"approval_question:`+id+`"`) {
		t.Errorf("the bell has the text, or does not lead there: %s", got)
	}
	// A colleague replies: the question is nobody's any more, and its email does not leave.
	w.writes(t, w.colleague, w.path(pid), uuid.NewString(), "Sí, dos años", 201)
	w.tell(t)
	w.wantOnly(t, w.boss, "who asked", "approval_asked 1 replied inbox")
	if got := w.one(t, `SELECT count(*)::text FROM notifications WHERE job_id=$1 AND type='approval_question' AND resolved_at IS NULL`, w.vacancy); got != "0" {
		t.Errorf("%s questions still open", got)
	}
	if got := w.emails(t, w.recruiter); len(got) != 0 {
		t.Errorf("the recruiter gets %q of a question that has its reply", got)
	}
	if got := w.one(t, `SELECT string_agg(DISTINCT status||' '||coalesce(skip_reason,''), ',') FROM notification_email_deliveries WHERE job_id=$1 AND type='approval_question'`, w.vacancy); got != "skipped resolved" {
		t.Errorf("the emails of the question: %s", got)
	}
}

func TestApprovalNotices_AnsweredBeforeTheEmailLeaves(t *testing.T) {
	w := newNoticeWorld(t)
	defer w.forget(t)
	_, id := w.came(t)
	w.tell(t)
	w.says(t, w.boss, id, yes, 204)
	w.tell(t)
	if got := w.emails(t, w.boss); len(got) != 0 {
		t.Errorf("they are asked by email for what they answered: %q", got)
	}
}

func TestApprovalNotices_Late(t *testing.T) {
	w := newNoticeWorld(t)
	defer w.forget(t)
	pid, id := w.came(t)
	_, other := w.came(t)
	w.clean(t)
	late := func(id string) { w.exec(t, `UPDATE team_approvals SET due_at=now()-interval '1 hour' WHERE id=$1`, id) }
	w.schedules(t)
	w.wantOnly(t, w.boss, "before the date")
	late(id)
	late(other)
	w.schedules(t)
	w.schedules(t)
	// Two of a vacancy the same day are two, once each; and the owners know.
	for name, who := range map[string]draftFlowActor{"the chosen one": w.boss, "an owner": w.owner} {
		w.wantOnly(t, who, name, "approval_late 1 by nobody inbox", "approval_late 1 by nobody inbox")
		if got := w.bellOf(t, who); strings.Contains(got, `"name":null`) || !strings.Contains(got, `"sample":[{`) {
			t.Errorf("%s does not know who it is: %s", name, got)
		}
	}
	if got := w.emails(t, w.boss); !slices.Equal(got, []string{"2 vistos buenos pasados"}) {
		t.Errorf("the chosen one gets %q", got)
	}
	w.wantOnly(t, w.recruiter, "who sends them")
	// While a reply is awaited it is not late, and the reply gives the days again: another date may be told again.
	w.clean(t)
	w.writes(t, w.boss, "approvals/"+id, uuid.NewString(), "¿Viaja?", 201)
	w.says(t, w.boss, other, yes, 204)
	w.clean(t)
	w.schedules(t)
	w.wantOnly(t, w.owner, "an owner, while a reply is awaited")
	w.writes(t, w.recruiter, w.path(pid), uuid.NewString(), "Sí", 201)
	w.schedules(t)
	w.wantOnly(t, w.owner, "an owner, with days again")
	late(id)
	w.schedules(t)
	w.wantOnly(t, w.owner, "an owner, late again", "approval_late 1 by nobody inbox")
}

// The owner who is chosen is one person.
func TestApprovalNotices_LateOnceForAnOwner(t *testing.T) {
	w := newNoticeWorld(t)
	defer w.forget(t)
	w.exec(t, `UPDATE vacancy_approvers SET user_id=$1 WHERE draft_id=$2`, w.owner.userID, w.vacancy)
	_, id := w.came(t)
	w.clean(t)
	w.exec(t, `UPDATE team_approvals SET due_at=now()-interval '1 hour' WHERE id=$1`, id)
	w.schedules(t)
	w.wantOnly(t, w.owner, "the owner", "approval_late 1 by nobody inbox")
}
