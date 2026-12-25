//go:build integration

package main

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"testing"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditpostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/capture"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/domain"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/fanout"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/sender"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/clientportal"
	"github.com/google/uuid"
)

// What the recruiter is told about the client (client-approval-v1 §2.1, §8), from the act to the bell and the inbox.

// told carries out the answers whose time is over, tells about them and delivers the notices. It returns what reached
// the people of the company by email.
func (w *portalWorld) told(t *testing.T) []email.Message {
	t.Helper()
	effects := w.effects(capture.New(auditpostgres.NewAuditEventRepository()))
	if _, err := effects.Tick(t.Context()); err != nil {
		t.Fatal(err)
	}
	if _, err := effects.Notify(t.Context()); err != nil {
		t.Fatal(err)
	}
	return w.fanOut(t)
}

func (w *portalWorld) fanOut(t *testing.T) []email.Message {
	t.Helper()
	if _, err := fanout.NewProcessor(w.h.pool, fanout.NewPlanner(candidateVisibleStatus{}), nil).WithEmailDeliveries(true).Tick(t.Context()); err != nil {
		t.Fatal(err)
	}
	renderer, err := email.NewRenderer(email.Settings{From: "PeopleFlow <avisos@peopleflow.example>", AppBaseURL: "https://app.peopleflow.example", UnsubscribeURL: "https://api.peopleflow.example/u"}, anySigner{})
	if err != nil {
		t.Fatal(err)
	}
	o := &outbox{}
	if _, err := sender.New(w.h.pool, renderer, o, noPace{}, slog.Default()).Tick(t.Context()); err != nil {
		t.Fatal(err)
	}
	return o.take()
}

type anySigner struct{}

func (anySigner) Sign(domain.PreferenceKey) (string, error) { return "stop", nil }

// bell is what the recruiter's own bell answers, newest first.
func (w *portalWorld) bell(t *testing.T, who draftFlowActor) []map[string]any {
	t.Helper()
	r := w.h.do(t, "GET", "/v2/me/company/notifications", "", who.token, nil)
	if r.status != 200 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	if strings.Contains(string(r.body), "Pregunta privada") {
		t.Error("the bell carries the question")
	}
	out := []map[string]any{}
	for _, item := range draftFlowObject(t, r.body)["items"].([]any) {
		out = append(out, item.(map[string]any))
	}
	return out
}

func answers(item map[string]any) string {
	payload := item["latest"].(map[string]any)["payload"].(map[string]any)
	return fmt.Sprintf("%v: %v yes, %v no", item["contact_first_name"], payload["approved"], payload["rejected"])
}

func TestClientNotices_OneForTheWholeGroupOnceItIsFinal(t *testing.T) {
	w, laura, roberto, _, ids := twoReviewers(t)
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	if got := w.told(t); len(got) != 0 || len(w.bell(t, w.actor)) != 0 {
		t.Fatal("told while the answer could still change")
	}
	w.expire(t)
	// The second one is answered just now: the first waits for it.
	roberto.ok(t, "PUT", "/submissions/"+ids[1]+"/answer", reject)
	if got := w.told(t); len(got) != 0 || len(w.bell(t, w.actor)) != 0 {
		t.Fatal("told with an answer still open")
	}
	w.expire(t)
	messages := w.told(t)
	bell := w.bell(t, w.actor)
	if len(bell) != 1 || bell[0]["type"] != "client_answered" || answers(bell[0]) != "Roberto: 1 yes, 1 no" {
		t.Fatalf("bell %v", bell)
	}
	editJSONEqual(t, bell[0]["link"], map[string]any{"kind": "vacancy_candidates", "job_id": w.vacancy})
	if len(messages) != 1 || messages[0].Subject != "Roberto respondió por 2 candidatos de Backend Go" || !strings.Contains(messages[0].Text, "Le interesa 1 candidato para Backend Go y 1 no.\n") {
		t.Fatalf("%d emails: %+v", len(messages), messages)
	}
	if strings.Contains(messages[0].Text+messages[0].HTML, "candidate-private-sentinel") {
		t.Error("the email names a candidate")
	}
	if again := w.told(t); len(again) != 0 || len(w.bell(t, w.actor)) != 1 {
		t.Error("told twice")
	}
	var seq, untold int
	if err := w.h.pool.QueryRow(t.Context(), `SELECT notice_seq,(SELECT count(*) FROM client_submissions s WHERE s.batch_id=b.id AND s.notified_at IS NULL) FROM client_batches b WHERE id=$1`, w.batch).Scan(&seq, &untold); err != nil {
		t.Fatal(err)
	}
	if seq != 1 || untold != 0 {
		t.Errorf("notice %d, %d left", seq, untold)
	}
}

func TestClientNotices_WhatTheGroupDoesMeanwhile(t *testing.T) {
	t.Run("one never answered does not hold the rest", func(t *testing.T) {
		w, laura, _, _, ids := twoReviewers(t)
		laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
		w.expire(t)
		messages := w.told(t)
		bell := w.bell(t, w.actor)
		if len(bell) != 1 || answers(bell[0]) != "Laura: 1 yes, 0 no" || len(messages) != 1 {
			t.Fatalf("%v, %d emails", bell, len(messages))
		}
		participation := w.participation(t, ids[0])
		editJSONEqual(t, bell[0]["link"], map[string]any{"kind": "client", "job_id": w.vacancy, "participation_id": participation})
		if !strings.Contains(messages[0].Text, "/pipeline?candidato="+participation+"&ver=cliente") {
			t.Errorf("the email does not open the candidate:\n%s", messages[0].Text)
		}
		// The other one is answered later: that is a second notice, and only about that one.
		laura.ok(t, "PUT", "/submissions/"+ids[1]+"/answer", reject)
		w.expire(t)
		w.told(t)
		if bell := w.bell(t, w.actor); len(bell) != 2 || answers(bell[0]) != "Laura: 0 yes, 1 no" {
			t.Errorf("second notice: %v", bell)
		}
	})
	t.Run("a withdrawal closes the last window", func(t *testing.T) {
		w, laura, _, _, ids := twoReviewers(t)
		laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
		w.expire(t)
		laura.ok(t, "PUT", "/submissions/"+ids[1]+"/answer", approve)
		if got := w.told(t); len(got) != 0 {
			t.Fatal("told with an answer still open")
		}
		if r := w.recruiter(t, "POST", "/submissions/"+ids[1]+"/withdraw", "", nil); r.status != 200 {
			t.Fatalf("%d %s", r.status, r.body)
		}
		w.told(t)
		if bell := w.bell(t, w.actor); len(bell) != 1 || answers(bell[0]) != "Laura: 1 yes, 0 no" {
			t.Errorf("bell %v", bell)
		}
	})
	t.Run("an undo before the notice does not change what the client said", func(t *testing.T) {
		w, laura, _, _, ids := twoReviewers(t)
		laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
		w.expire(t)
		w.tick(t)
		if r := w.recruiter(t, "POST", "/submissions/"+ids[0]+"/undo-advance", "", nil); r.status != 200 {
			t.Fatalf("%d %s", r.status, r.body)
		}
		w.told(t)
		if bell := w.bell(t, w.actor); len(bell) != 1 || answers(bell[0]) != "Laura: 1 yes, 0 no" {
			t.Errorf("bell %v", bell)
		}
	})
}

func TestClientNotices_ManyInstancesTellOnce(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	for _, id := range ids {
		laura.ok(t, "PUT", "/submissions/"+id+"/answer", approve)
	}
	w.expire(t)
	w.tick(t)
	var group sync.WaitGroup
	for range 6 {
		effects := w.effects(capture.New(auditpostgres.NewAuditEventRepository()))
		group.Go(func() {
			if _, err := effects.Notify(context.Background()); err != nil {
				t.Error(err)
			}
		})
	}
	group.Wait()
	w.fanOut(t)
	if bell := w.bell(t, w.actor); len(bell) != 1 || answers(bell[0]) != "Laura: 2 yes, 0 no" {
		t.Errorf("bell %v", bell)
	}
}

func TestClientNotices_OneThatFailsNeitherIsLostNorBlocksTheRest(t *testing.T) {
	first, laura, _, _, ids := twoReviewers(t)
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	first.expire(t)
	first.exec(t, `UPDATE client_submissions SET effective_at=effective_at-interval '1 day',decided_at=decided_at-interval '1 day' WHERE id=$1`, ids[0]) // the oldest
	second, pedro, _, _, others := twoReviewers(t)
	pedro.ok(t, "PUT", "/submissions/"+others[0]+"/answer", approve)
	second.expire(t)
	first.tick(t)
	broken := first.effects(onlyRefuses{capture.New(auditpostgres.NewAuditEventRepository()), first.batch})
	n, err := broken.Notify(t.Context())
	if err == nil || n < 1 {
		t.Fatalf("told %d, error %v", n, err)
	}
	second.fanOut(t)
	if len(second.bell(t, second.actor)) != 1 || len(first.bell(t, first.actor)) != 0 {
		t.Error("the one that failed stopped the other, or was told halfway")
	}
	var marked int
	if err := first.h.pool.QueryRow(t.Context(), `SELECT count(*)+(SELECT notice_seq FROM client_batches WHERE id=$1) FROM client_submissions WHERE batch_id=$1 AND notified_at IS NOT NULL`, first.batch).Scan(&marked); err != nil || marked != 0 {
		t.Errorf("marked as told: %d %v", marked, err)
	}
	first.told(t)
	if len(first.bell(t, first.actor)) != 1 {
		t.Error("the one that failed was never told")
	}
}

// ask writes through the same store as the portal, with the capture that production has.
func (w *portalWorld) ask(t *testing.T, contact, submission, body string) {
	t.Helper()
	store := clientportal.NewStore(w.h.pool, capture.New(auditpostgres.NewAuditEventRepository()), nil)
	entered, err := store.Enter(t.Context(), w.newLink(t, contact))
	if err != nil {
		t.Fatal(err)
	}
	session, err := store.Session(t.Context(), entered.Token)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := store.Ask(t.Context(), session, uuid.MustParse(submission), body); err != nil {
		t.Fatal(err)
	}
}

func TestClientNotices_EveryQuestionOnceAndNeverItsText(t *testing.T) {
	w, _, _, _, ids := twoReviewers(t)
	w.ask(t, w.contact, ids[0], "Pregunta privada: ¿puede viajar?")
	w.ask(t, w.contact, ids[1], "Pregunta privada: ¿y este?")
	messages := w.fanOut(t)
	bell := w.bell(t, w.actor)
	if len(bell) != 2 || len(messages) != 2 {
		t.Fatalf("%d in the bell, %d emails", len(bell), len(messages))
	}
	item := bell[1]
	if item["type"] != "client_question" || item["contact_first_name"] != "Laura" {
		t.Errorf("%v", item)
	}
	editJSONEqual(t, item["link"], map[string]any{"kind": "client", "job_id": w.vacancy, "participation_id": w.participation(t, ids[0])})
	for _, m := range messages {
		if m.Subject != "Laura tiene una pregunta sobre Backend Go" || strings.Contains(m.Text+m.HTML, "Pregunta privada") || strings.Contains(m.Text+m.HTML, "candidate-private-sentinel") {
			t.Errorf("%q\n%s", m.Subject, m.Text)
		}
	}
	// What the recruiter answers is news for the client, not for the recruiter.
	event := audit.AuditEvent{ID: uuid.New(), ActorType: audit.ActorTypeUser, ActorID: &w.actor.userID, EventType: audit.EventSubmissionMessageSent, EntityType: audit.EntityClientSubmission, EntityID: uuid.MustParse(ids[0]),
		CompanyID: &w.company.companyID, StructuredMetadata: map[string]any{"submission_id": ids[0], "author_kind": "recruiter"}}
	if _, notifiable, err := domain.BuildEvent(event); notifiable || err != nil {
		t.Errorf("the recruiter's own message: %v %v", notifiable, err)
	}
	var stored string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT COALESCE(string_agg(to_jsonb(n)::text||to_jsonb(e)::text,''),'') FROM notifications n JOIN notification_events e ON e.id=n.source_event_id WHERE n.company_id=$1`, w.company.companyID).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if stored == "" || strings.Contains(stored, "Pregunta privada") || strings.Contains(stored, "Laura") {
		t.Error("a notice stores a name or the question")
	}
}

func TestClientNotices_WhoIsTold(t *testing.T) {
	member := func(t *testing.T, w *portalWorld, role string, functions ...string) draftFlowActor {
		t.Helper()
		id, sub := w.company.addUser(t, role)
		if len(functions) > 0 {
			w.exec(t, `WITH a AS (INSERT INTO vacancy_assignments(id,draft_id,company_id,user_id,started_at,start_cause) VALUES(gen_random_uuid(),$1,$2,$3,now(),'added') RETURNING id)
 INSERT INTO vacancy_assignment_functions(id,assignment_id,draft_id,function,started_at,start_cause) SELECT gen_random_uuid(),a.id,$1,f,now(),'added' FROM a,unnest($4::text[]) f`, w.vacancy, w.company.companyID, id, functions)
		}
		return w.h.actor(t, id, sub)
	}
	leave := func(t *testing.T, w *portalWorld, who draftFlowActor) {
		t.Helper()
		w.exec(t, `UPDATE vacancy_assignment_functions SET ended_at=now(),end_cause='tramo_ended' WHERE ended_at IS NULL AND assignment_id IN (SELECT id FROM vacancy_assignments WHERE draft_id=$1 AND user_id=$2)`, w.vacancy, who.userID)
		w.exec(t, `UPDATE vacancy_assignments SET ended_at=now(),end_cause='removed' WHERE ended_at IS NULL AND draft_id=$1 AND user_id=$2`, w.vacancy, who.userID)
		w.exec(t, `UPDATE company_members SET role='recruiter' WHERE user_id=$1`, who.userID)
	}
	t.Run("the responsible when the sender left the vacancy", func(t *testing.T) {
		w, _, _, _, ids := twoReviewers(t)
		member(t, w, "owner")
		leave(t, w, w.actor)
		responsible := member(t, w, "recruiter", "responsible")
		other := member(t, w, "recruiter", "collaborator")
		w.ask(t, w.contact, ids[0], "Pregunta privada")
		w.fanOut(t)
		if len(w.bell(t, responsible)) != 1 || len(w.bell(t, other)) != 0 || len(w.bell(t, w.actor)) != 0 {
			t.Errorf("responsible %d, collaborator %d, sender %d", len(w.bell(t, responsible)), len(w.bell(t, other)), len(w.bell(t, w.actor)))
		}
	})
	t.Run("only the bell when the emails are off", func(t *testing.T) {
		w, _, _, _, ids := twoReviewers(t)
		w.exec(t, `INSERT INTO notification_preferences(user_id,company_id,type,channel,enabled,source) VALUES($1,$2,'client_question','email',false,'settings')`, w.actor.userID, w.company.companyID)
		w.ask(t, w.contact, ids[0], "Pregunta privada")
		if messages := w.fanOut(t); len(messages) != 0 || len(w.bell(t, w.actor)) != 1 {
			t.Errorf("%d emails, %d in the bell", len(messages), len(w.bell(t, w.actor)))
		}
	})
}
