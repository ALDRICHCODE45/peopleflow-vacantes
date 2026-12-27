//go:build integration

package main

import (
	"encoding/json"
	"fmt"
	"testing"
	"time"
)

// The interviews of a client's contact, in the link where they approve candidates (interviews-v1 §7).

type portalInterview struct {
	ID         string
	Submission *string `json:"submission_id"`
	Batch      *string `json:"batch_id"`
	guestAnswer
}

func (p reviewer) interviews(t *testing.T) []portalInterview {
	t.Helper()
	r := p.do(t, "GET", "/interviews", "")
	var out struct{ Items []portalInterview }
	if err := json.Unmarshal(r.body, &out); err != nil || r.status != 200 || out.Items == nil {
		t.Fatalf("%d %s", r.status, r.body)
	}
	return out.Items
}

// aMinuteLater is when the invitation leaves and nobody can take the interview back.
func (w *portalWorld) aMinuteLater(t *testing.T) {
	t.Helper()
	w.exec(t, `UPDATE interview_guests SET created_at=created_at-interval '1 minute' WHERE interview_id IN (SELECT id FROM interviews WHERE company_id=$1)`, w.company.companyID)
}

func TestInterviewsPortal_SeesAndAnswersTheirs(t *testing.T) {
	w, laura, roberto, looker, ids := twoReviewers(t)
	var pid, robertoID string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT participation_id::text,(SELECT id::text FROM client_contacts WHERE email='roberto@cliente.example' AND company_id=client_submissions.company_id) FROM client_submissions WHERE id=$1`, ids[0]).Scan(&pid, &robertoID); err != nil {
		t.Fatal(err)
	}
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, inFiveDays).with(meeting{"place": "https://meet.example/a", "guests": meeting{"contact_ids": []string{w.contact}}})), 201)
	if got := laura.interviews(t); len(got) != 0 {
		t.Errorf("before its invitation leaves: %+v", got)
	}
	w.aMinuteLater(t)
	got := laura.interviews(t)
	if len(got) != 1 || got[0].ID != out.ID || got[0].Submission == nil || *got[0].Submission != ids[0] || got[0].Batch == nil || *got[0].Batch != w.batch ||
		got[0].State != "open" || !got[0].CanAnswer || got[0].Guest.Kind != "contact" || got[0].Candidate != out.Candidate.Name || got[0].Answer.Response != "pending" || *got[0].Place != "https://meet.example/a" {
		t.Fatalf("%+v", got)
	}
	for name, other := range map[string]reviewer{"roberto": roberto, "the one who only looks": looker} {
		if got := other.interviews(t); len(got) != 0 {
			t.Errorf("%s was not invited: %+v", name, got)
		}
		w.refused(t, name, other.do(t, "POST", "/interviews/"+out.ID+"/confirm", `{"sequence":1}`), 404, "not_found")
	}

	path := "/interviews/" + out.ID
	yes := laura.ok(t, "POST", path+"/confirm", `{"sequence":1}`)
	if yes["answer"].(map[string]any)["response"] != "confirmed" || yes["id"] != out.ID || yes["submission_id"] != ids[0] {
		t.Errorf("%v", yes)
	}
	once := w.rows(t)
	laura.ok(t, "POST", path+"/confirm", `{"sequence":1}`)
	is(t, "twice", w.rows(t), once)
	day := time.Now().Add(3 * tomorrow).UTC().Format(time.DateOnly)
	laura.ok(t, "POST", path+"/decline", fmt.Sprintf(`{"sequence":1,"days":[%q],"part":"morning","note":"Tengo comité"}`, day))
	if guests := w.calendar(t, w.actor).Items[0].Guests; guests[1].Response != "declined" {
		t.Errorf("%+v", guests)
	}

	before := w.rows(t)
	w.refused(t, "another hour", laura.do(t, "POST", path+"/confirm", `{"sequence":2}`), 409, "interview_changed")
	w.refused(t, "only the candidate leaves", laura.do(t, "POST", path+"/decline", `{"sequence":1,"leaves_process":true}`), 400, "validation_error", "leaves_process")
	w.refused(t, "a key nobody knows", laura.do(t, "POST", path+"/confirm", `{"sequence":1,"x":1}`), 400, "invalid_request")
	w.refused(t, "not an id", laura.do(t, "POST", "/interviews/x/confirm", `{"sequence":1}`), 404, "not_found")
	is(t, "refused", w.rows(t), before)
	var events string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT string_agg(concat_ws(' ',actor_type,actor_id=$2::uuid,metadata->>'response'),', ' ORDER BY occurred_at,id) FROM audit_events WHERE company_id=$1 AND event_type='InterviewAnswered'`, w.company.companyID, w.contact).Scan(&events); err != nil {
		t.Fatal(err)
	}
	is(t, "audit", events, "client_contact t confirmed, client_contact t declined")
}

func TestInterviewsPortal_WhatLeavesTheList(t *testing.T) {
	w := newPortalWorld(t)
	laura := w.reviewer(t, w.contact)
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(w.seed(t, 0), inFiveDays).with(meeting{"guests": meeting{"contact_ids": []string{w.contact}}})), 201)
	w.aMinuteLater(t)
	count := func(when string, want int) {
		t.Helper()
		if got := laura.interviews(t); len(got) != want {
			t.Errorf("%s: %d, want %d", when, len(got), want)
		}
	}
	if got := laura.interviews(t); len(got) != 1 || got[0].Submission != nil || got[0].Batch != nil {
		t.Fatalf("of somebody they were never sent: %+v", got)
	}
	w.exec(t, `UPDATE interviews SET starts_at=now()-interval '10 minutes' WHERE id=$1`, out.ID)
	count("it is going on", 1)
	w.refused(t, "and it is late to answer", laura.do(t, "POST", "/interviews/"+out.ID+"/confirm", `{"sequence":1}`), 409, "interview_closed")
	w.exec(t, `UPDATE interviews SET starts_at=now()-interval '2 hours' WHERE id=$1`, out.ID)
	count("it ended", 0)
	w.exec(t, `UPDATE interviews SET starts_at=now()+interval '3 days' WHERE id=$1`, out.ID)
	count("it is to come again", 1)
	w.exec(t, `UPDATE interview_guests SET removed_at=now() WHERE interview_id=$1 AND contact_id=$2`, out.ID, w.contact)
	count("taken out", 0)
	w.refused(t, "taken out", laura.do(t, "POST", "/interviews/"+out.ID+"/confirm", `{"sequence":1}`), 404, "not_found")
	w.exec(t, `UPDATE interview_guests SET removed_at=NULL WHERE interview_id=$1`, out.ID)
	w.met(t, w.meet(t, w.actor, "POST", "/"+out.ID+"/cancel", meeting{"version": out.Version, "message": nil}), 200)
	count("cancelled", 0)
	w.exec(t, `UPDATE client_contacts SET disabled_at=now() WHERE id=$1`, w.contact)
	w.refused(t, "whoever is no longer a contact", laura.do(t, "GET", "/interviews", ""), 401, "unauthenticated")
}
