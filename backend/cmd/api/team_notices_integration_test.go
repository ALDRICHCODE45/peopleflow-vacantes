//go:build integration

package main

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/postgres/board"
	auditpostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/capture"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/domain"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/fanout"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/sender"
	"github.com/google/uuid"
)

// What the recruiters of a vacancy are told of its candidates (column-questions-v1 §2.6).

type noticeWorld struct {
	*approvalWorld
	// colleague is in the team of the vacancy beside its recruiter; the boss, who answers, is not.
	colleague draftFlowActor
}

func newNoticeWorld(t *testing.T) *noticeWorld {
	t.Helper()
	events := capture.New(auditpostgres.NewAuditEventRepository())
	w := &noticeWorld{approvalWorld: newApprovalWorldIn(t, newDraftFlowHarnessWithAudit(t, events), events)}
	w.colleague = joins(t, w.draftFlowHarness, w.company, w.vacancy)
	w.tell(t)
	w.exec(t, `DELETE FROM notifications WHERE job_id=$1`, w.vacancy)
	return w
}

// forget takes away what was told, before the people of the test go: whoever was told cannot be deleted. Deferred, because the
// candidates of a test clean after themselves before anything registered here.
func (w *noticeWorld) forget(t *testing.T) {
	t.Helper()
	for _, table := range []string{"notification_email_deliveries", "notifications", "notification_events"} {
		if _, err := w.pool.Exec(context.Background(), `DELETE FROM `+table+` WHERE job_id=$1`, w.vacancy); err != nil {
			t.Error(err)
		}
	}
}

// joins is a new recruiter of the company, in the team of the vacancy.
func joins(t *testing.T, h *draftFlowHarness, company, vacancy string) draftFlowActor {
	t.Helper()
	id, sub := draftFlowInsertUser(t, h.pool)
	draftFlowInsertMembership(t, h.pool, uuid.MustParse(company), id, "recruiter")
	if _, err := h.pool.Exec(t.Context(), `INSERT INTO vacancy_assignments(id,draft_id,company_id,user_id,started_at,start_cause) VALUES(gen_random_uuid(),$1,$2,$3,now(),'added')`, vacancy, company, id); err != nil {
		t.Fatal(err)
	}
	return h.actor(t, id, sub)
}

// tell does what the loop of the notices does.
func (w *noticeWorld) tell(t *testing.T) { t.Helper(); tellNotices(t, w.draftFlowHarness) }

func tellNotices(t *testing.T, h *draftFlowHarness) {
	t.Helper()
	if _, err := fanout.NewProcessor(h.pool, fanout.NewPlanner(candidateVisibleStatus{}), nil).WithEmailDeliveries(true).Tick(t.Context()); err != nil {
		t.Fatal(err)
	}
}

// bellSays is every item of the bell of somebody in one line, newest first. A stakeholder has none.
func bellSays(t *testing.T, h *draftFlowHarness, who draftFlowActor) []string {
	t.Helper()
	r := h.do(t, "GET", "/v2/me/company/notifications", "", who.token, nil)
	if r.status == 403 {
		return []string{}
	}
	if r.status != 200 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	out := []string{}
	for _, raw := range draftFlowObject(t, r.body)["items"].([]any) {
		item := raw.(map[string]any)
		latest := item["latest"].(map[string]any)
		payload := latest["payload"].(map[string]any)
		said := []string{fmt.Sprint(item["type"]), fmt.Sprint(item["count"])}
		for _, field := range []string{"change", "decision", "outcome", "reason_code"} {
			if value, ok := payload[field]; ok {
				said = append(said, fmt.Sprint(value))
			}
		}
		if stage, ok := item["stage_name"]; ok {
			said = append(said, "to "+fmt.Sprint(stage))
		}
		if latest["actor"] == nil {
			said = append(said, "by nobody")
		}
		said = append(said, fmt.Sprint(item["link"].(map[string]any)["kind"]))
		out = append(out, strings.Join(said, " "))
	}
	return out
}

func (w *noticeWorld) wantBell(t *testing.T, who draftFlowActor, name string, want ...string) {
	t.Helper()
	if got := bellSays(t, w.draftFlowHarness, who); !slices.Equal(got, append([]string{}, want...)) {
		t.Errorf("%s reads %q, want %q", name, got, want)
	}
}

// nobodyElse is who must never know: not in the team, no recruiter, or another company.
func (w *noticeWorld) nobodyElse(t *testing.T) {
	t.Helper()
	w.wantBell(t, w.outside, "a recruiter outside the team")
	w.wantBell(t, w.client, "a stakeholder")
	w.wantBell(t, w.foreign, "another company")
}

func TestTeamNotices_WhatAColleagueDoes(t *testing.T) {
	w := newNoticeWorld(t)
	defer w.forget(t)
	w.asks(t, 1, "")
	first, second := draftListCandidateSeed(t, w.draftFlowHarness, w.vacancy, w.stages[0].ID), draftListCandidateSeed(t, w.draftFlowHarness, w.vacancy, w.stages[0].ID)
	w.move(t, first, 1)
	w.tell(t)
	w.wantBell(t, w.colleague, "the colleague", "candidate_moved 1 moved to "+w.stages[1].Name+" participation")
	w.wantBell(t, w.recruiter, "whoever moved them")
	w.nobodyElse(t)
	// What happens in a vacancy in one day is one item, with everybody in it.
	w.move(t, second, 1)
	w.act(t, first, "discard", `{"reason":{"group":"recruiter","key":"profile_mismatch"}}`)
	w.tell(t)
	w.wantBell(t, w.colleague, "the colleague", "candidate_moved 3 discarded vacancy_candidates")
	w.act(t, first, "recover", `{}`)
	w.tell(t)
	w.tell(t)
	w.wantBell(t, w.colleague, "the colleague", "candidate_moved 4 recovered to "+w.stages[1].Name+" vacancy_candidates")
	w.wantBell(t, w.recruiter, "whoever did it all")
}

func TestTeamNotices_WhatWhoeverIsInChargeSays(t *testing.T) {
	for name, tc := range map[string]struct {
		column, answer, want string
	}{
		"a no that takes them back":     {`"approval":{"mode":"auto","days":2},"on_no":{"to":"%s"}`, no, "team_answered 1 rejected returned wrong_profile to Nuevos participation"},
		"a no that asks":                {`"approval":{"mode":"auto","days":2}`, no, "team_answered 1 rejected stayed wrong_profile participation"},
		"a yes that moves them":         {`"approval":{"mode":"auto","days":2}`, yes, "team_answered 1 approved moved to Screening OK participation"},
		"a yes that is only a proposal": {`"approval":{"mode":"propose","days":2}`, yes, "team_answered 1 approved proposed participation"},
	} {
		t.Run(name, func(t *testing.T) {
			w := newNoticeWorld(t)
			defer w.forget(t)
			w.asks(t, 1, strings.ReplaceAll(tc.column, "%s", w.stages[0].ID))
			_, id := w.came(t)
			w.tell(t)
			w.exec(t, `DELETE FROM notifications WHERE job_id=$1`, w.vacancy)
			w.says(t, w.boss, id, tc.answer, 204)
			w.tell(t)
			w.wantBell(t, w.recruiter, "the recruiter, while it can be undone")
			w.pass(t)
			w.tell(t)
			w.tell(t)
			// One fact, one notice: the move that it made is not told again.
			w.wantBell(t, w.recruiter, "the recruiter", tc.want)
			w.wantBell(t, w.colleague, "the colleague", tc.want)
			w.wantBell(t, w.boss, "whoever answered")
			w.nobodyElse(t)
			if strings.Contains(string(w.as(t, w.recruiter, "GET", "notifications", "").body), "Busco WMS") {
				t.Error("the bell copies the comment")
			}
		})
	}
	t.Run("nothing when it is undone in time", func(t *testing.T) {
		w := newNoticeWorld(t)
		defer w.forget(t)
		_, id := w.came(t)
		w.tell(t)
		w.exec(t, `DELETE FROM notifications WHERE job_id=$1`, w.vacancy)
		w.says(t, w.boss, id, no, 204)
		w.check(t, w.as(t, w.boss, "POST", "approvals/"+id+"/undo", ""), 200)
		w.pass(t)
		w.tell(t)
		w.wantBell(t, w.recruiter, "the recruiter")
	})
	t.Run("without asking anything when they were already moved", func(t *testing.T) {
		w := newNoticeWorld(t)
		defer w.forget(t)
		pid, id := w.came(t)
		w.says(t, w.boss, id, no, 204)
		w.move(t, pid, 0)
		w.tell(t)
		w.exec(t, `DELETE FROM notifications WHERE job_id=$1`, w.vacancy)
		w.pass(t)
		w.tell(t)
		w.wantBell(t, w.recruiter, "the recruiter", "team_answered 1 rejected left wrong_profile participation")
	})
}

func TestTeamNotices_WhatARuleDoes(t *testing.T) {
	w := newNoticeWorld(t)
	defer w.forget(t)
	w.asks(t, 1, "")
	pid := draftListCandidateSeed(t, w.draftFlowHarness, w.vacancy, w.stages[0].ID)
	if err := w.board().MutateAsSystem(t.Context(), uuid.MustParse(w.company), uuid.MustParse(w.vacancy), func(ctx context.Context, m *board.Mutation, _ bool) error {
		item, err := m.Lock(ctx, uuid.MustParse(pid))
		if err != nil {
			return err
		}
		return m.Move(ctx, &item, w.stages[1].ID)
	}); err != nil {
		t.Fatal(err)
	}
	w.tell(t)
	for name, who := range map[string]draftFlowActor{"the recruiter": w.recruiter, "the colleague": w.colleague} {
		w.wantBell(t, who, name, "candidate_moved 1 moved to "+w.stages[1].Name+" by nobody participation")
	}
	w.nobodyElse(t)
}

// Who sent them already knows it by the client's answer; the rest of the team, by the move.
func TestTeamNotices_WhatTheClientSays(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	colleague := joins(t, w.h, w.company.companyID.String(), w.vacancy)
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	w.expire(t)
	w.told(t)
	kinds := func(who draftFlowActor) string {
		out := []string{}
		for _, line := range bellSays(t, w.h, who) {
			out = append(out, strings.Fields(line)[0])
		}
		return strings.Join(out, " ")
	}
	if got := kinds(w.actor); got != "client_answered" {
		t.Errorf("whoever sent them reads %q", got)
	}
	if got := kinds(colleague); got != "candidate_moved" {
		t.Errorf("the colleague reads %q", got)
	}
}

// postbox keeps what would be sent.
type postbox struct{ sent []email.Message }

func (p *postbox) Send(_ context.Context, m email.Message) (string, error) {
	p.sent = append(p.sent, m)
	return "sent", nil
}

type noSigner struct{}

func (noSigner) Sign(domain.PreferenceKey) (string, error) { return "token", nil }

// emails is what somebody gets when the ten minutes are over, by the start of each subject.
func (w *noticeWorld) emails(t *testing.T, who draftFlowActor) []string {
	t.Helper()
	w.exec(t, `UPDATE notification_email_deliveries SET send_after=now() - interval '1 second' WHERE job_id=$1 AND status='pending'`, w.vacancy)
	renderer, err := email.NewRenderer(email.Settings{From: "PeopleFlow <no-reply@example.test>", AppBaseURL: "https://app.example.test", UnsubscribeURL: "https://api.example.test/u"}, noSigner{})
	if err != nil {
		t.Fatal(err)
	}
	box := &postbox{}
	if _, err := sender.New(w.pool, renderer, box, sender.NewBucket(1000, nil, nil), nil).Tick(t.Context()); err != nil {
		t.Fatal(err)
	}
	address, out := w.one(t, `SELECT email FROM users WHERE id=$1`, who.userID), []string{}
	for _, m := range box.sent {
		if m.To == address {
			subject, _, _ := strings.Cut(m.Subject, " en ")
			subject, _, _ = strings.Cut(subject, " de ")
			out = append(out, subject)
		}
		for _, private := range []string{"Busco WMS", "Ada", "wrong_profile"} {
			if strings.Contains(m.Subject+m.Text, private) {
				t.Errorf("the email says %q: %s", private, m.Text)
			}
		}
	}
	return out
}

func TestTeamNotices_Emails(t *testing.T) {
	w := newNoticeWorld(t)
	defer w.forget(t)
	w.asks(t, 1, `"approval":{"mode":"auto","days":2}`)
	_, first := w.came(t)
	_, second := w.came(t)
	w.tell(t)
	if got := w.emails(t, w.colleague); !slices.Equal(got, []string{"2 cambios"}) {
		t.Errorf("the colleague gets %q", got)
	}
	w.says(t, w.boss, first, yes, 204)
	w.says(t, w.boss, second, no, 204)
	w.pass(t)
	w.tell(t)
	// They answer in a row: the bell tells them one by one and the email once.
	if got := bellSays(t, w.draftFlowHarness, w.recruiter); len(got) != 2 {
		t.Errorf("the bell: %q", got)
	}
	w.check(t, w.as(t, w.colleague, "PUT", "notifications/preferences", `{"preferences":[{"type":"team_answered","channel":"email","enabled":false}]}`), 200)
	if got := w.emails(t, w.recruiter); !slices.Equal(got, []string{"El encargado respondió por 2 candidatos"}) {
		t.Errorf("the recruiter gets %q", got)
	}
	if left := w.one(t, `SELECT string_agg(status||coalesce(' '||skip_reason,''), ',' ORDER BY status) FROM notification_email_deliveries WHERE type='team_answered' AND job_id=$1`, w.vacancy); left != "sent,skipped preference_off" {
		t.Errorf("emails: %s", left)
	}
	// Whoever answered, and whoever is not of the vacancy, get nothing.
	if got := w.one(t, `SELECT count(DISTINCT recipient_user_id)::text FROM notification_email_deliveries WHERE type IN ('candidate_moved','team_answered') AND job_id=$1`, w.vacancy); got != "2" {
		t.Errorf("%s people got an email", got)
	}
}
