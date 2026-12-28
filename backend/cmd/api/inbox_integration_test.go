//go:build integration

package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

// The recruiter's inbox through the real router and database (recruiter-inbox-v1).

type inboxEntry struct {
	ID         string `json:"id"`
	Kind       string `json:"kind"`
	Late       bool   `json:"late"`
	Client     *struct{ ID, Name string }
	Stage      *struct{ ID, Name string }
	Candidates []struct {
		Participation string  `json:"participation_id"`
		Submission    *string `json:"submission_id"`
		Days          int     `json:"business_days_in_stage"`
	}
	Total    int              `json:"candidates_total"`
	Contacts []map[string]any `json:"contacts"`
	Contact  *string          `json:"contact_name"`
	Text     *string
	Reason   *string `json:"reason_code"`
	Snoozed  *string `json:"snoozed_until"`
	Done     *struct {
		By     *string `json:"by_name"`
		Result string
	}
}

type inboxTypes struct{ Question, Decide, Delivery, Stalled, Interview int }

type inboxAnswer struct {
	Counts  struct{ Todo, Waiting, Snoozed int }
	Types   inboxTypes
	Clients []struct {
		ID    string
		Count int
	}
	Items []inboxEntry
	Next  *string `json:"next_cursor"`
}

func (w *sendWorld) inbox(t *testing.T, who draftFlowActor, query string) (out inboxAnswer) {
	t.Helper()
	r := w.h.do(t, "GET", "/v2/me/company/inbox?"+query, "", who.token, nil)
	draftFlowAssertNoStore(t, r)
	if r.status != http.StatusOK {
		t.Fatalf("inbox %d %s", r.status, r.body)
	}
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	c := w.h.do(t, "GET", "/v2/me/company/inbox/count", "", who.token, nil)
	if !strings.Contains(query, "client_id") && !strings.Contains(string(c.body), fmt.Sprintf(`"todo":%d}`, out.Counts.Todo)) {
		t.Errorf("the menu says %s and the page %d", c.body, out.Counts.Todo)
	}
	return out
}

// kinds is every view of one person: «todo: question; waiting: waiting».
func (w *sendWorld) kinds(t *testing.T, who draftFlowActor) string {
	t.Helper()
	out := []string{}
	for _, view := range []string{"todo", "waiting", "snoozed"} {
		found := []string{}
		for _, item := range w.inbox(t, who, "view="+view).Items {
			found = append(found, item.Kind)
		}
		if len(found) > 0 {
			slices.Sort(found)
			out = append(out, view+": "+strings.Join(found, " "))
		}
	}
	return strings.Join(out, "; ")
}

func (w *portalWorld) wantKinds(t *testing.T, when, want string) {
	t.Helper()
	if got := w.kinds(t, w.actor); got != want {
		t.Errorf("%s: %q, want %q", when, got, want)
	}
}

func (w *portalWorld) reply(t *testing.T, submission string) {
	t.Helper()
	if r := w.recruiter(t, "POST", "/submissions/"+submission+"/messages", `{"body":"Sí puede."}`, nil); r.status != http.StatusCreated {
		t.Fatalf("reply %d %s", r.status, r.body)
	}
}

// sentLongAgo puts the send before the answers whose ten minutes a test ends early.
func (w *portalWorld) sentLongAgo(t *testing.T) {
	t.Helper()
	w.exec(t, `UPDATE participation_stage_history SET created_at=created_at-interval '1 hour' WHERE participation_id IN (SELECT participation_id FROM client_submissions WHERE batch_id=$1)`, w.batch)
}

func TestInbox_AQuestionAppearsAndLeavesWithItsAnswer(t *testing.T) {
	w, _, _, _, ids := twoReviewers(t)
	w.wantKinds(t, "just sent", "waiting: waiting")
	waiting := w.inbox(t, w.actor, "view=waiting").Items[0]
	if waiting.ID != "waiting:"+w.batch || waiting.Total != 2 || len(waiting.Contacts) != 3 || waiting.Contacts[0]["contact_id"] == nil || waiting.Client == nil || waiting.Client.ID != w.client {
		t.Errorf("%+v", waiting)
	}
	w.ask(t, w.contact, ids[0], "¿Puede viajar?")
	w.wantKinds(t, "they ask about one", "todo: question; waiting: waiting")
	item := w.inbox(t, w.actor, "").Items[0]
	if item.ID != "question:"+ids[0] || *item.Text != "¿Puede viajar?" || *item.Contact != "Laura Méndez" || item.Candidates[0].Participation != w.participation(t, ids[0]) || item.Stage == nil || item.Stage.Name == "" {
		t.Errorf("%+v", item)
	}
	if left := w.inbox(t, w.actor, "view=waiting").Items[0]; left.Total != 1 {
		t.Errorf("the one with a question is still counted in the send: %+v", left)
	}
	w.reply(t, ids[0])
	w.wantKinds(t, "answered", "waiting: waiting")
	done := w.inbox(t, w.actor, "view=done").Items
	if len(done) != 1 || done[0].Done.Result != "answered" || done[0].Done.By == nil || *done[0].Text != "¿Puede viajar?" {
		t.Errorf("%+v", done)
	}
}

func TestInbox_WhatTheClientAnswers(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	w.sentLongAgo(t)
	w.exec(t, `UPDATE client_batches SET auto_advance=false WHERE id=$1`, w.batch)
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	laura.ok(t, "PUT", "/submissions/"+ids[1]+"/answer", reject)
	w.wantKinds(t, "in the ten minutes they may change it", "")
	w.expire(t)
	w.tick(t)
	w.wantKinds(t, "both took effect", "todo: declined to_move")
	declined := w.inbox(t, w.actor, "").Items
	if len(declined) != 2 {
		t.FailNow()
	}
	i := slices.IndexFunc(declined, func(item inboxEntry) bool { return item.Kind == "declined" })
	if *declined[i].Text != "Busco WMS" || *declined[i].Reason != "wrong_profile" || *declined[i].Contact != "Laura Méndez" {
		t.Errorf("%+v", declined[i])
	}
	// Solved in the board, it leaves the inbox.
	first, second := w.participation(t, ids[0]), w.participation(t, ids[1])
	w.moveTo(t, first, w.stages[2].ID)
	w.wantKinds(t, "one was moved", "todo: declined")
	item := w.recruiter(t, "GET", "/participations/"+second, "", nil)
	if r := w.recruiter(t, "POST", "/participations/"+second+"/discard", `{"reason":{"group":"recruiter","key":"profile_mismatch"}}`, map[string]string{"If-Match": draftFlowObject(t, item.body)["etag"].(string)}); r.status != 200 {
		t.Fatalf("discard %d %s", r.status, r.body)
	}
	w.wantKinds(t, "and the other discarded", "")
	results := []string{}
	for _, item := range w.inbox(t, w.actor, "view=done").Items {
		results = append(results, item.Kind+" "+item.Done.Result)
		if item.Done.By == nil {
			t.Errorf("nobody did it: %+v", item)
		}
	}
	slices.Sort(results)
	if got := strings.Join(results, ", "); got != "declined discarded, to_move moved" {
		t.Error(got)
	}
	w.exec(t, `UPDATE client_submissions SET effective_at=effective_at-interval '15 days' WHERE batch_id=$1`, w.batch)
	w.exec(t, `UPDATE participation_stage_history SET created_at=created_at-interval '14 days 1 minute' WHERE participation_id IN ($1,$2)`, first, second)
	if old := w.inbox(t, w.actor, "view=done").Items; len(old) != 0 {
		t.Errorf("%d older than 14 days", len(old))
	}
}

func TestInbox_WhatAdvancedOnItsOwnIsAlreadyDone(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	w.expire(t)
	w.tick(t)
	w.wantKinds(t, "it moved on its own", "waiting: waiting")
	done := w.inbox(t, w.actor, "view=done").Items
	if len(done) != 1 || done[0].Done.Result != "advanced" || done[0].Done.By != nil || done[0].Stage.ID != w.stages[2].ID {
		t.Errorf("%+v", done)
	}
}

func TestInbox_WhatDidNotArriveAndWhatIsLate(t *testing.T) {
	w, _, _, _, _ := twoReviewers(t)
	w.exec(t, `UPDATE client_batches SET due_at=now()-interval '1 hour' WHERE id=$1`, w.batch)
	w.wantKinds(t, "the day passed", "todo: overdue")
	if item := w.inbox(t, w.actor, "").Items[0]; !item.Late || item.Total != 2 {
		t.Errorf("%+v", item)
	}
	w.exec(t, `UPDATE client_batch_recipients SET first_viewed_at=NULL WHERE batch_id=$1`, w.batch)
	w.exec(t, `UPDATE client_email_deliveries SET status='failed' WHERE batch_id=$1 AND contact_id=$2`, w.batch, w.contact)
	w.wantKinds(t, "one of the three did not get it", "todo: overdue")
	w.exec(t, `UPDATE client_email_deliveries SET status='failed' WHERE batch_id=$1`, w.batch)
	w.wantKinds(t, "nobody got it", "todo: undelivered")
	w.exec(t, `UPDATE client_submissions SET status='withdrawn' WHERE batch_id=$1`, w.batch)
	w.wantKinds(t, "taken back", "")
}

// stay makes a candidate enter their stage that many days ago.
func (w *sendWorld) stay(t *testing.T, participation string, days int) {
	t.Helper()
	for _, query := range []string{`UPDATE process_participations SET created_at=created_at-make_interval(days=>$2) WHERE id=$1`, `UPDATE participation_stage_history SET created_at=created_at-make_interval(days=>$2) WHERE participation_id=$1`} {
		if _, err := w.h.pool.Exec(t.Context(), query, participation, days); err != nil {
			t.Fatal(err)
		}
	}
}

func TestInbox_StalledIsTheSameInTheBoard(t *testing.T) {
	h, company, actor := sendHarness(t)
	w := &portalWorld{sendWorld: newSendWorld(t, h, actor), company: company}
	recent, old, older, hired := w.seed(t, 0), w.seed(t, 0), w.seed(t, 0), w.seed(t, len(w.stages)-1)
	w.stay(t, recent, 3)
	w.stay(t, old, 30)
	w.stay(t, older, 60)
	w.stay(t, hired, 60)
	w.wantKinds(t, "two of them for long", "todo: stalled")
	item := w.inbox(t, w.actor, "").Items[0]
	if item.ID != "stalled:"+w.vacancy+":"+w.stages[0].ID || item.Total != 2 || item.Candidates[0].Participation != older || item.Candidates[0].Submission != nil || !item.Late {
		t.Errorf("%+v", item)
	}
	board := draftFlowObject(t, w.recruiter(t, "GET", "/board", "", nil).body)
	stalled := map[string]float64{}
	for _, raw := range board["participations"].([]any) {
		if p := raw.(map[string]any); p["stalled"].(bool) {
			stalled[p["id"].(string)] = p["business_days_in_stage"].(float64)
		}
	}
	for _, candidate := range item.Candidates {
		if stalled[candidate.Participation] != float64(candidate.Days) {
			t.Errorf("the board says %v and the inbox %d", stalled[candidate.Participation], candidate.Days)
		}
	}
	if len(stalled) != 2 {
		t.Errorf("the board has %d stalled", len(stalled))
	}
	w.moveTo(t, old, w.stages[1].ID)
	if item := w.inbox(t, w.actor, "").Items[0]; item.Total != 1 {
		t.Errorf("%+v", item)
	}
	w.mustSend(t, w.body(older))
	w.wantKinds(t, "the last one went to the client", "waiting: waiting")
	w.exec(t, `UPDATE vacancy_processes SET status='closed',process_status='finished' WHERE id=$1`, w.vacancy)
	w.wantKinds(t, "the process ended", "")
}

// A column says how long somebody may stay, and every page counts with it (process-templates-v1 §5).
func TestInbox_TheLimitOfTheColumn(t *testing.T) {
	h, company, actor := sendHarness(t)
	w := &portalWorld{sendWorld: newSendWorld(t, h, actor), company: company}
	recent, older := w.seed(t, 0), w.seed(t, 0)
	w.stay(t, recent, 5)
	w.stay(t, older, 60)
	at := time.Now()
	period := "from=" + at.AddDate(0, -1, 0).Format(time.DateOnly) + "&to=" + at.AddDate(0, 0, -1).Format(time.DateOnly)
	t.Cleanup(func() { h.metrics.WithClock(time.Now) })
	for _, test := range []struct {
		limit any
		want  int
	}{{nil, 1}, {1, 2}, {60, 0}} {
		w.exec(t, `UPDATE job_draft_process_settings SET settings=jsonb_set(settings,'{columns}',jsonb_build_object($2::text,jsonb_build_object('purpose',null,'max_days',$3::int))) WHERE draft_id=$1`, w.vacancy, w.stages[0].ID, test.limit)
		// The metrics keep what they read for a while.
		at = at.Add(time.Hour)
		h.metrics.WithClock(func() time.Time { return at })
		got := map[string]int{}
		for _, item := range w.inbox(t, w.actor, "").Items {
			got["inbox"] += item.Total
		}
		for _, raw := range draftFlowObject(t, w.recruiter(t, "GET", "/board", "", nil).body)["participations"].([]any) {
			if raw.(map[string]any)["stalled"].(bool) {
				got["board"]++
			}
		}
		read := func(path string) map[string]any {
			r := h.do(t, "GET", "/v2/me/company/"+path, "", w.actor.token, nil)
			if r.status != 200 {
				t.Fatalf("%s: %d %s", path, r.status, r.body)
			}
			return draftFlowObject(t, r.body)
		}
		for _, raw := range read("metrics/pipeline?" + period)["stages"].([]any) {
			got["metrics"] += int(raw.(map[string]any)["stalled"].(float64))
		}
		got["metrics list"] = int(read("metrics/candidates?stalled=true&" + period)["total"].(float64))
		got["dashboard list"] = int(read("dashboard/lists/candidates?stalled=true")["total"].(float64))
		for _, page := range []string{"inbox", "board", "metrics", "metrics list", "dashboard list"} {
			if got[page] != test.want {
				t.Errorf("limit %v: the %s says %d, want %d", test.limit, page, got[page], test.want)
			}
		}
	}
}

func (w *portalWorld) member(t *testing.T, role string, functions ...string) draftFlowActor {
	t.Helper()
	id, sub := w.company.addUser(t, role)
	if len(functions) > 0 {
		w.exec(t, `WITH a AS (INSERT INTO vacancy_assignments(id,draft_id,company_id,user_id,started_at,start_cause) VALUES(gen_random_uuid(),$1,$2,$3,now(),'added') RETURNING id)
 INSERT INTO vacancy_assignment_functions(id,assignment_id,draft_id,function,started_at,start_cause) SELECT gen_random_uuid(),a.id,$1,f,now(),'added' FROM a,unnest($4::text[]) f`, w.vacancy, w.company.companyID, id, functions)
	}
	return w.h.actor(t, id, sub)
}

func (w *portalWorld) leaves(t *testing.T, who draftFlowActor) {
	t.Helper()
	w.exec(t, `UPDATE vacancy_assignment_functions SET ended_at=now(),end_cause='tramo_ended' WHERE ended_at IS NULL AND assignment_id IN (SELECT id FROM vacancy_assignments WHERE draft_id=$1 AND user_id=$2)`, w.vacancy, who.userID)
	w.exec(t, `UPDATE vacancy_assignments SET ended_at=now(),end_cause='removed' WHERE ended_at IS NULL AND draft_id=$1 AND user_id=$2`, w.vacancy, who.userID)
}

func TestInbox_Whose(t *testing.T) {
	w, _, _, _, ids := twoReviewers(t)
	w.ask(t, w.contact, ids[0], "¿Puede viajar?")
	owner := w.member(t, "owner")
	w.leaves(t, w.actor)
	sender, other := w.member(t, "recruiter", "collaborator"), w.member(t, "recruiter", "collaborator")
	outside := w.member(t, "recruiter")
	w.exec(t, `UPDATE client_batches SET sent_by=$2 WHERE id=$1`, w.batch, sender.userID)
	const all = "todo: question; waiting: waiting"
	check := func(when string, want map[string]draftFlowActor, nobody ...draftFlowActor) {
		t.Helper()
		for name, who := range want {
			if got := w.kinds(t, who); got != all {
				t.Errorf("%s, the %s has %q", when, name, got)
			}
		}
		for i, who := range nobody {
			if got := w.kinds(t, who) + fmt.Sprint(len(w.inbox(t, who, "view=done").Items)); got != "0" {
				t.Errorf("%s, somebody else (%d) has %q", when, i, got)
			}
		}
	}
	// A recruiter who does not own the company gets what they sent.
	check("sent by a recruiter", map[string]draftFlowActor{"sender": sender}, other, outside, owner, w.actor)
	w.leaves(t, sender)
	check("the sender left and nobody is responsible", map[string]draftFlowActor{"owner": owner, "first owner": w.actor}, sender, other, outside)
	responsible := w.member(t, "recruiter", "responsible")
	check("the sender left", map[string]draftFlowActor{"responsible": responsible}, sender, other, outside, owner, w.actor)

	_, id, sub := draftFlowNewPrincipal(t, w.h.pool, "active")
	check("another company", nil, w.h.actor(t, id, sub))
	stakeholder := w.member(t, "stakeholder")
	for _, path := range []string{"", "/count"} {
		if r := w.h.do(t, "GET", "/v2/me/company/inbox"+path, "", stakeholder.token, nil); r.status != http.StatusForbidden {
			t.Errorf("a stakeholder reads %q: %d", path, r.status)
		}
	}
	if r := w.postpone(t, stakeholder, "question:"+ids[0], time.Now().Add(time.Hour)); r.status != http.StatusForbidden {
		t.Errorf("a stakeholder postpones: %d", r.status)
	}
	if r := w.postpone(t, other, "question:"+ids[0], time.Now().Add(time.Hour)); r.status != http.StatusNotFound {
		t.Errorf("somebody postpones what is not theirs: %d", r.status)
	}
	if r := w.h.do(t, "GET", "/v2/me/company/inbox", "", "", nil); r.status != http.StatusUnauthorized {
		t.Errorf("without a session: %d", r.status)
	}
}

func (w *portalWorld) postpone(t *testing.T, who draftFlowActor, item string, until time.Time) draftFlowResponse {
	t.Helper()
	return w.h.do(t, "PUT", "/v2/me/company/inbox/"+item+"/snooze", fmt.Sprintf(`{"until":%q}`, until.Format(time.RFC3339)), who.token, nil)
}

func TestInbox_Postponing(t *testing.T) {
	w, _, _, _, ids := twoReviewers(t)
	w.ask(t, w.contact, ids[0], "¿Puede viajar?")
	item := "question:" + ids[0]
	tomorrow := time.Now().Add(24 * time.Hour)
	for range 2 {
		if r := w.postpone(t, w.actor, item, tomorrow); r.status != http.StatusNoContent {
			t.Fatalf("%d %s", r.status, r.body)
		}
	}
	w.wantKinds(t, "postponed", "waiting: waiting; snoozed: question")
	if got := w.inbox(t, w.actor, "view=snoozed").Items[0]; got.Snoozed == nil {
		t.Errorf("%+v", got)
	}
	w.exec(t, `UPDATE inbox_snoozes SET until=now()-interval '1 second' WHERE user_id=$1`, w.actor.userID)
	w.wantKinds(t, "its moment came", "todo: question; waiting: waiting")
	w.postpone(t, w.actor, item, tomorrow)
	w.ask(t, w.contact, ids[0], "¿Y habla inglés?")
	w.wantKinds(t, "they asked again", "todo: question; waiting: waiting")
	w.postpone(t, w.actor, item, tomorrow)
	for range 2 {
		if r := w.h.do(t, "DELETE", "/v2/me/company/inbox/"+item+"/snooze", "", w.actor.token, nil); r.status != http.StatusNoContent {
			t.Fatalf("%d %s", r.status, r.body)
		}
	}
	w.wantKinds(t, "brought back", "todo: question; waiting: waiting")

	path := "/v2/me/company/inbox/" + item + "/snooze"
	for body, want := range map[string]int{
		`{"until":"2020-01-01T00:00:00Z"}`: 400, `{"until":"2099-01-01T00:00:00Z"}`: 400, `{}`: 400, `{"until":null}`: 400,
		`{"until":"tomorrow"}`: 400, `{"until":"2099-01-01T00:00:00Z","x":1}`: 400, `[]`: 400, `null`: 400, ``: 400, `{"x":1}`: 400,
	} {
		if r := w.h.do(t, "PUT", path, body, w.actor.token, nil); r.status != want {
			t.Errorf("%s: %d %s", body, r.status, r.body)
		}
	}
	for _, missing := range []string{"question:" + uuid.NewString(), "waiting:" + w.batch, "nonsense"} {
		if r := w.postpone(t, w.actor, missing, tomorrow); r.status != http.StatusNotFound {
			t.Errorf("%s: %d", missing, r.status)
		}
	}
}

func TestInbox_Pages(t *testing.T) {
	h, company, actor := sendHarness(t)
	w := &portalWorld{sendWorld: newSendWorld(t, h, actor), company: company}
	for range 5 {
		w.mustSend(t, w.body(w.seed(t, 0)))
	}
	seen, cursor := []string{}, ""
	for {
		page := w.inbox(t, w.actor, "view=waiting&limit=2&cursor="+url.QueryEscape(cursor))
		if page.Counts.Waiting != 5 || len(page.Items) > 2 {
			t.Fatalf("%+v", page)
		}
		for _, item := range page.Items {
			seen = append(seen, item.ID)
		}
		if page.Next == nil {
			break
		}
		cursor = *page.Next
	}
	slices.Sort(seen)
	if len(slices.Compact(seen)) != 5 {
		t.Errorf("%v", seen)
	}
	if page := w.inbox(t, w.actor, "view=waiting&client_id="+w.client); len(page.Items) != 5 || len(page.Clients) != 1 || page.Clients[0].Count != 5 {
		t.Errorf("%+v", page)
	}
	if page := w.inbox(t, w.actor, "view=waiting&client_id="+uuid.NewString()); len(page.Items) != 0 || page.Counts.Waiting != 0 {
		t.Errorf("%+v", page)
	}
	if page := w.inbox(t, w.actor, "view=waiting&q=nobody-has-this-name"); len(page.Items) != 0 || page.Counts.Waiting != 5 {
		t.Errorf("%+v", page)
	}
	if page := w.inbox(t, w.actor, "view=waiting&type=question"); len(page.Items) != 0 || page.Types != (inboxTypes{}) {
		t.Errorf("%+v", page)
	}
	for _, query := range []string{"view=all", "limit=0", "limit=51", "limit=x", "cursor=%25", "client_id=1", "type=waiting", "q=" + strings.Repeat("a", 101)} {
		if r := w.h.do(t, "GET", "/v2/me/company/inbox?"+query, "", w.actor.token, nil); r.status != http.StatusBadRequest {
			t.Errorf("%s: %d", query, r.status)
		}
	}
}
