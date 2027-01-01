//go:build integration

package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/google/uuid"
)

// What happens when the client says no (column-questions-v1 §1).

// saysNo leaves in the settings of the vacancy where a column sends whom the client rejects.
func (w *portalWorld) saysNo(t *testing.T, from, to string, off bool) {
	t.Helper()
	settings := fmt.Sprintf(`{"schema_version":1,"columns":{%q:{"purpose":"client_approval","max_days":null,"on_no":{"to":%q,"off":%v}}},"client":{"cv":true,"requirements":false,"days":7,"auto_advance":true,"message":null},"interview":{"minutes":45,"mode":"video","message":null}}`, from, to, off)
	w.exec(t, `INSERT INTO job_draft_process_settings (draft_id,version,settings,template_name) VALUES ($1,1,$2,'Prueba') ON CONFLICT (draft_id) DO UPDATE SET version=job_draft_process_settings.version+1,settings=EXCLUDED.settings`, w.vacancy, settings)
}

// seen is what the board and the detail say of N7: they always agree.
func (w *portalWorld) seen(t *testing.T, participation string) bool {
	t.Helper()
	var board struct {
		Participations []struct {
			ID   string
			Seen *bool `json:"seen_by_client"`
		}
	}
	if err := json.Unmarshal(w.recruiter(t, "GET", "/board", "", nil).body, &board); err != nil {
		t.Fatal(err)
	}
	detail := draftFlowObject(t, w.recruiter(t, "GET", "/participations/"+participation, "", nil).body)["seen_by_client"]
	for _, item := range board.Participations {
		if item.ID == participation {
			if item.Seen == nil || detail != *item.Seen {
				t.Fatalf("the board says %v and the detail %v", item.Seen, detail)
			}
			return *item.Seen
		}
	}
	t.Fatalf("%s is not in the board", participation)
	return false
}

// moves is which answer of the client moved them, entry by entry: "-" where none did.
func (w *portalWorld) moves(t *testing.T, participation string) string {
	t.Helper()
	out := []string{}
	for _, entry := range draftFlowObject(t, w.recruiter(t, "GET", "/participations/"+participation+"/history", "", nil).body)["items"].([]any) {
		answer, said := entry.(map[string]any)["client_answer"]
		if !said {
			answer = "-"
		}
		out = append(out, fmt.Sprint(answer))
	}
	return strings.Join(out, " ")
}

func (w *portalWorld) recorded(t *testing.T, participation, event string, want int) {
	t.Helper()
	if n := draftFlowAuditCount(t, w.h.pool, uuid.MustParse(participation), event); n != want {
		t.Errorf("%d %s recorded, want %d", n, event, want)
	}
}

func TestClientNo_GoesBackAfterTheWindow(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	w.sentLongAgo(t)
	first, waiting := w.stages[0].ID, w.stages[1].ID
	pid, other := w.participation(t, ids[0]), w.participation(t, ids[1])
	w.saysNo(t, waiting, first, false)
	before := w.moves(t, pid)
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", reject)
	laura.ok(t, "PUT", "/submissions/"+ids[1]+"/answer", approve)
	if n := w.tick(t); n != 0 || w.stage(t, pid) != waiting || w.seen(t, pid) {
		t.Fatalf("%d carried out inside the ten minutes", n)
	}
	w.expire(t)
	if n := w.tick(t); n != 2 || w.stage(t, pid) != first || w.stage(t, other) != w.stages[2].ID {
		t.Fatalf("%d carried out, one in %s and the other in %s", n, w.stage(t, pid), w.stage(t, other))
	}
	if got := w.outcome(t, ids[0]); got["moved"] != true || got["reason"] != "rejected" || got["from_stage_id"] != waiting || got["to_stage_id"] != first || got["history_id"] == nil {
		t.Error(got)
	}
	if !w.seen(t, pid) || w.seen(t, other) {
		t.Error("only whoever went back is marked as seen by the client")
	}
	if got := w.moves(t, pid); got != before+" rejected" {
		t.Errorf("%q", got)
	}
	if got := w.moves(t, other); got != before+" approved" {
		t.Errorf("%q", got)
	}
	w.recorded(t, pid, audit.EventSubmissionReturned, 1)
	w.recorded(t, pid, audit.EventSubmissionAdvanced, 0)
	w.recorded(t, other, audit.EventSubmissionAdvanced, 1)
	w.recorded(t, other, audit.EventSubmissionReturned, 0)
	// Nothing is asked: each one is done once, with what the client said.
	w.wantKinds(t, "both moved on their own", "")
	done := map[string]inboxEntry{}
	for _, item := range w.inbox(t, w.actor, "view=done").Items {
		done[item.Kind+" "+item.Done.Result] = item
	}
	back := done["declined returned"]
	if len(done) != 2 || done["to_move advanced"].Done == nil || back.Done == nil || back.Done.By != nil || back.Stage.ID != first || back.Text == nil || *back.Text != "Busco WMS" || back.Reason == nil {
		t.Errorf("%+v", done)
	}
	if n := w.tick(t); n != 0 {
		t.Errorf("%d carried out twice", n)
	}
	// Moving by hand says it at once: before where they waited, it is a fact; from there on, it is not.
	for _, stage := range []int{1, 2, 0} {
		want := stage == 0
		read := draftFlowObject(t, w.recruiter(t, "GET", "/participations/"+pid, "", nil).body)
		r := w.recruiter(t, "POST", "/participations/"+pid+"/moves", `{"to_stage_id":"`+w.stages[stage].ID+`"}`, map[string]string{"If-Match": read["etag"].(string)})
		// The answer to a write says it only when it is so.
		if said, _ := draftFlowObject(t, r.body)["seen_by_client"].(bool); r.status != 200 || said != want || w.seen(t, pid) != want {
			t.Fatalf("move to %d: %d %s", stage, r.status, r.body)
		}
	}
	// Whoever is sent again waits for another answer, and is not marked meanwhile.
	w.exec(t, `INSERT INTO client_submissions SELECT (jsonb_populate_record(cs,jsonb_build_object('id',gen_random_uuid(),'status','sent','outcome',NULL,'effective_at',NULL,'decided_at',NULL,'decided_by_contact',NULL,'decision_reason_code',NULL,'decision_comment',NULL,'notified_at',NULL,'created_at',clock_timestamp(),'batch_id',$2::text))).* FROM client_submissions cs WHERE cs.id=$1`, ids[0], w.anotherBatch(t))
	if w.seen(t, pid) {
		t.Error("marked while they wait for another answer")
	}
}

// anotherBatch is a second send of the same vacancy.
func (w *portalWorld) anotherBatch(t *testing.T) string {
	t.Helper()
	id := uuid.NewString()
	w.exec(t, `INSERT INTO client_batches SELECT (jsonb_populate_record(b,jsonb_build_object('id',$2::text))).* FROM client_batches b WHERE b.id=$1`, w.batch, id)
	return id
}

func TestClientNo_StaysAndAsks(t *testing.T) {
	for name, tc := range map[string]struct {
		prepare func(t *testing.T, w *portalWorld, pid string)
		stage   int
		inbox   string
	}{
		"nothing chosen":            {func(*testing.T, *portalWorld, string) {}, 1, "todo: declined; waiting: waiting"},
		"turned off in the vacancy": {func(t *testing.T, w *portalWorld, _ string) { w.saysNo(t, w.stages[1].ID, w.stages[0].ID, true) }, 1, "todo: declined; waiting: waiting"},
		"the column is not there":   {func(t *testing.T, w *portalWorld, _ string) { w.saysNo(t, w.stages[1].ID, uuid.NewString(), false) }, 1, "todo: declined; waiting: waiting"},
		"the column is after now":   {func(t *testing.T, w *portalWorld, _ string) { w.saysNo(t, w.stages[1].ID, w.stages[2].ID, false) }, 1, "todo: declined; waiting: waiting"},
		"it is of another column":   {func(t *testing.T, w *portalWorld, _ string) { w.saysNo(t, w.stages[2].ID, w.stages[0].ID, false) }, 1, "todo: declined; waiting: waiting"},
		"somebody moved them meanwhile": {func(t *testing.T, w *portalWorld, pid string) {
			w.saysNo(t, w.stages[1].ID, w.stages[0].ID, false)
			w.moveTo(t, pid, w.stages[2].ID)
		}, 2, "waiting: waiting"},
	} {
		t.Run(name, func(t *testing.T) {
			w, laura, _, _, ids := twoReviewers(t)
			w.sentLongAgo(t)
			pid := w.participation(t, ids[0])
			laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", reject)
			// What counts is what the vacancy says when the ten minutes are over (N5).
			tc.prepare(t, w, pid)
			w.expire(t)
			if n := w.tick(t); n != 1 || w.stage(t, pid) != w.stages[tc.stage].ID {
				t.Fatalf("%d carried out, in %s", n, w.stage(t, pid))
			}
			if got := w.outcome(t, ids[0]); got["moved"] != false || got["reason"] != "rejected" || len(got) != 2 {
				t.Error(got)
			}
			w.recorded(t, pid, audit.EventSubmissionReturned, 0)
			w.wantKinds(t, name, tc.inbox)
			if w.seen(t, pid) {
				t.Error("marked, and they are not before where they waited")
			}
		})
	}
}

func TestClientNo_Undo(t *testing.T) {
	returned := func(t *testing.T) (*portalWorld, string, string) {
		t.Helper()
		w, laura, _, _, ids := twoReviewers(t)
		w.sentLongAgo(t)
		w.saysNo(t, w.stages[1].ID, w.stages[0].ID, false)
		laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", reject)
		w.expire(t)
		w.tick(t)
		return w, ids[0], w.participation(t, ids[0])
	}
	undo := func(t *testing.T, w *portalWorld, submission string) draftFlowResponse {
		t.Helper()
		return w.recruiter(t, "POST", "/submissions/"+submission+"/undo-advance", "", nil)
	}
	t.Run("goes where they waited, once, and keeps the answer", func(t *testing.T) {
		w, submission, pid := returned(t)
		for range 2 {
			if r := undo(t, w, submission); r.status != 200 || draftFlowObject(t, r.body)["status"] != "rejected" {
				t.Fatalf("%d %s", r.status, r.body)
			}
		}
		if w.stage(t, pid) != w.stages[1].ID || w.outcome(t, submission)["reason"] != "undone" || w.seen(t, pid) {
			t.Error(w.outcome(t, submission))
		}
		w.recorded(t, pid, audit.EventSubmissionReturnUndone, 1)
		w.recorded(t, pid, audit.EventSubmissionAdvanceUndone, 0)
		if got := w.moves(t, pid); !strings.HasSuffix(got, " rejected -") {
			t.Errorf("%q", got)
		}
		// Whoever undid it knows it: nothing is asked again, and nothing happens again.
		w.wantKinds(t, "undone", "waiting: waiting")
		if w.tick(t) != 0 || w.stage(t, pid) != w.stages[1].ID {
			t.Error("the system moved them again")
		}
	})
	// Going forward by hand never skips a column, but this only takes back what went back.
	t.Run("over the columns it had gone back", func(t *testing.T) {
		w, laura, _, _, ids := twoReviewers(t)
		w.sentLongAgo(t)
		pid, waiting, first := w.participation(t, ids[0]), w.stages[2].ID, w.stages[0].ID
		w.moveTo(t, pid, waiting)
		w.exec(t, `UPDATE client_submissions SET awaiting_stage_id=$2 WHERE id=$1`, ids[0], waiting)
		w.saysNo(t, waiting, first, false)
		laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", reject)
		w.expire(t)
		w.tick(t)
		if w.stage(t, pid) != first {
			t.Fatal("they did not go back")
		}
		if r := undo(t, w, ids[0]); r.status != 200 {
			t.Fatalf("%d %s", r.status, r.body)
		}
		if w.stage(t, pid) != waiting || w.outcome(t, ids[0])["reason"] != "undone" {
			t.Error(w.outcome(t, ids[0]))
		}
		w.recorded(t, pid, audit.EventSubmissionReturnUndone, 1)
	})
	t.Run("not when something else happened", func(t *testing.T) {
		w, submission, pid := returned(t)
		w.moveTo(t, pid, w.stages[1].ID)
		draftFlowAssertCatalogError(t, undo(t, w, submission), 409, "undo_not_possible")
		w.recorded(t, pid, audit.EventSubmissionReturnUndone, 0)
	})
}

func TestClientNo_InATemplateAndItsVacancy(t *testing.T) {
	w := newTemplatesWorld(t)
	var d map[string]any
	if err := json.Unmarshal([]byte(definition(t, 1)), &d); err != nil {
		t.Fatal(err)
	}
	for _, column := range d["columns"].([]any) {
		if one := column.(map[string]any); one["purpose"] == "client_approval" {
			one["on_no"] = map[string]any{"to": "screening"}
		}
	}
	raw, err := json.Marshal(d)
	if err != nil {
		t.Fatal(err)
	}
	template := uuid.NewString()
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(template, "Regresa", string(raw))), 201, `"on_no":{"to":"screening"}`)
	id := w.made(t, w.vacancy(t, w.recruiter, "?process_template="+template, "", ""))
	path := "job-drafts/" + id
	type automation struct {
		StageID string  `json:"stage_id"`
		Next    *string `json:"next_name"`
		Kind    string
		When    *string
		Mode    *string
		Enabled bool
		Applies bool
	}
	read := func() automation {
		t.Helper()
		r := w.ask(t, w.recruiter, "GET", path+"/process-template", "")
		w.want(t, r, 200)
		var out struct{ Automations []automation }
		if err := json.Unmarshal(r.body, &out); err != nil {
			t.Fatal(err)
		}
		for _, one := range out.Automations {
			if one.Kind == "return" {
				return one
			}
		}
		t.Fatalf("no way back in %s", r.body)
		return automation{}
	}
	one := read()
	if one.Next == nil || *one.Next != "Screening" || one.When == nil || *one.When != "client_rejected" || one.Mode != nil || !one.Enabled || !one.Applies {
		t.Fatalf("%+v", one)
	}
	put := func(token, body string) draftFlowResponse {
		return w.ask(t, token, "PUT", path+"/automations/"+one.StageID+"/return", body)
	}
	w.want(t, put(w.recruiter, `{"version":1,"enabled":true,"mode":"auto"}`), 400, `"mode"`)
	w.want(t, put(w.stakeholder, `{"version":1,"enabled":false}`), 403)
	w.want(t, put(w.recruiter, `{"version":1,"enabled":false}`), 200, `"version":2`)
	if read().Enabled {
		t.Error("it is still on")
	}
	// Saved as a template, what is off is not there; on again, it is, by the key of the column.
	if r := w.ask(t, w.owner, "GET", path+"/as-template", ""); strings.Contains(string(r.body), "on_no") {
		t.Errorf("%s", r.body)
	}
	w.want(t, put(w.recruiter, `{"version":2,"enabled":true}`), 200, `"version":3`)
	w.want(t, w.ask(t, w.owner, "GET", path+"/as-template", ""), 200, `"on_no":{"to":"screening"}`)
}

// The no may leave them in a step of the same column (§4, ST5): the system changes it, and whoever follows the vacancy still decides.
func TestClientNo_StaysInAStep(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	w.sentLongAgo(t)
	waiting, step := w.stages[1].ID, uuid.NewString()
	pid, other := w.participation(t, ids[0]), w.participation(t, ids[1])
	w.exec(t, `INSERT INTO job_draft_substate_catalogs (draft_id,version,catalog) VALUES ($1,1,$2) ON CONFLICT (draft_id) DO UPDATE SET version=job_draft_substate_catalogs.version+1,catalog=EXCLUDED.catalog`,
		w.vacancy, fmt.Sprintf(`{"substates":[{"id":%q,"name":"Más adelante","stage_id":%q}]}`, step, waiting))
	w.saysNo(t, waiting, "", false)
	w.exec(t, `UPDATE job_draft_process_settings SET settings=replace(settings::text,'"to": ""',$2)::jsonb WHERE draft_id=$1`, w.vacancy, fmt.Sprintf(`"step": %q`, step))
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", reject)
	laura.ok(t, "PUT", "/submissions/"+ids[1]+"/answer", reject)
	in := func(person string) string {
		var is *string
		if err := w.h.pool.QueryRow(t.Context(), `SELECT substate_id::text FROM process_participations WHERE id=$1`, person).Scan(&is); err != nil {
			t.Fatal(err)
		}
		if is == nil {
			return ""
		}
		return *is
	}
	if n := w.tick(t); n != 0 || in(pid) != "" {
		t.Fatalf("%d carried out inside the ten minutes", n)
	}
	// Somebody moved the other one meanwhile: nothing is done to them.
	read := draftFlowObject(t, w.recruiter(t, "GET", "/participations/"+other, "", nil).body)
	if r := w.recruiter(t, "POST", "/participations/"+other+"/moves", `{"to_stage_id":"`+w.stages[2].ID+`"}`, map[string]string{"If-Match": read["etag"].(string)}); r.status != 200 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	w.expire(t)
	if n := w.tick(t); n != 2 || w.stage(t, pid) != waiting || in(pid) != step || w.stage(t, other) != w.stages[2].ID || in(other) != "" {
		t.Fatalf("%d carried out: %s in %q, %s in %q", n, w.stage(t, pid), in(pid), w.stage(t, other), in(other))
	}
	if got := w.outcome(t, ids[0]); got["moved"] != false || got["reason"] != "rejected" {
		t.Error(got)
	}
	history := string(w.recruiter(t, "GET", "/participations/"+pid+"/history", "", nil).body)
	if !strings.Contains(history, `"to_substate_name":"Más adelante"`) || !strings.Contains(history, `"full_name":"Sistema"`) {
		t.Error(history)
	}
	w.recorded(t, pid, audit.EventSubmissionReturned, 0)
	// The step that the system put is not somebody having seen the answer: the inbox still asks, and the board says that
	// nobody did anything since they came to the column.
	asks := func() bool {
		return strings.Contains(string(w.h.do(t, "GET", "/v2/me/company/inbox?limit=50", "", w.actor.token, nil).body), `"declined:`+ids[0]+`"`)
	}
	card := func() (moved, since string, item map[string]any) {
		for _, one := range draftFlowObject(t, w.recruiter(t, "GET", "/board", "", nil).body)["participations"].([]any) {
			if item := one.(map[string]any); item["id"] == pid {
				return item["moved_at"].(string), item["stage_since"].(string), item
			}
		}
		t.Fatal("not on the board")
		return
	}
	moved, since, item := card()
	if moved != since || item["substate_id"] != step || !asks() {
		t.Errorf("moved %s, since %s, in %v, the inbox asks: %t", moved, since, item["substate_id"], asks())
	}
	// One that somebody puts by hand is, and it is not a new stay.
	if r := w.recruiter(t, "POST", "/participations/"+pid+"/substate", `{"substate_id":null}`, map[string]string{"If-Match": item["etag"].(string)}); r.status != 200 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	if after, still, _ := card(); after == moved || still != since || asks() {
		t.Errorf("moved %s, since %s, the inbox asks: %t", after, still, asks())
	}
	// A step that was taken away since then changes nothing, and stops nobody.
	w.exec(t, `UPDATE job_draft_substate_catalogs SET catalog='{"substates":[]}' WHERE draft_id=$1`, w.vacancy)
	w.exec(t, `UPDATE process_participations SET substate_id=NULL WHERE id=$1`, pid)
	w.exec(t, `UPDATE client_submissions SET outcome=NULL WHERE id=$1`, ids[0])
	if n := w.tick(t); n != 1 || in(pid) != "" {
		t.Errorf("%d carried out, in %q", n, in(pid))
	}
}
