//go:build integration

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/google/uuid"
)

// What is needed to leave a column (process-locks-v1).

type lockWorld struct {
	*portalWorld
	f         automationFixture
	criterion string
}

// newLockWorld is a published vacancy whose first column has a recruiter's interview and a checklist with one thing required.
func newLockWorld(t *testing.T) *lockWorld {
	t.Helper()
	w := newPortalWorld(t)
	out := &lockWorld{portalWorld: w, f: automationsOf(t, w.h, w.vacancy), criterion: uuid.NewString()}
	out.reviews(t, w.stages[0].ID)
	return out
}

func (w *lockWorld) reviews(t *testing.T, stages ...string) {
	t.Helper()
	ids, err := json.Marshal(append([]string{}, stages...))
	if err != nil {
		t.Fatal(err)
	}
	w.exec(t, `INSERT INTO job_draft_checklists (draft_id,version,checklist) VALUES ($1,1,$2) ON CONFLICT (draft_id) DO UPDATE SET version=job_draft_checklists.version+1,checklist=EXCLUDED.checklist`, w.vacancy,
		fmt.Sprintf(`{"criteria":[{"id":%q,"label":"Referencias","importance":"required","kind":"manual","params":{}}],"reminder_stage_ids":%s}`, w.criterion, ids))
}

// locks leaves what each column says, by its place, and nothing in the others.
func (w *lockWorld) locks(t *testing.T, columns map[int]string) {
	t.Helper()
	parts := []string{}
	for i, says := range columns {
		parts = append(parts, fmt.Sprintf(`%q:{"purpose":null,"max_days":null,"interview":{"with":"recruiter","minutes":30,"mode":"video","message":null},%s}`, w.stages[i].ID, says))
	}
	w.exec(t, `INSERT INTO job_draft_process_settings (draft_id,version,settings,template_name) VALUES ($1,1,$2,'Prueba') ON CONFLICT (draft_id) DO UPDATE SET version=job_draft_process_settings.version+1,settings=EXCLUDED.settings`, w.vacancy,
		`{"schema_version":1,"columns":{`+strings.Join(parts, ",")+`},"client":{"cv":true,"requirements":false,"days":7,"auto_advance":true,"message":null},"interview":{"minutes":45,"mode":"video","message":null}}`)
}

func (w *lockWorld) person(t *testing.T, stage int) string {
	t.Helper()
	pid := w.seed(t, stage)
	t.Cleanup(func() { w.f.exec(t, `DELETE FROM participation_checklist_marks WHERE participation_id=$1`, pid) })
	return pid
}

func (w *lockWorld) mark(t *testing.T, pid, verdict string) {
	t.Helper()
	if r := w.recruiter(t, "PUT", "/participations/"+pid+"/checklist-marks/"+w.criterion, `{"verdict":"`+verdict+`","note":null}`, nil); r.status != 200 {
		t.Fatal(r.status, string(r.body))
	}
}

func (w *lockWorld) moves(t *testing.T, pid string, to int, more string) draftFlowResponse {
	t.Helper()
	return w.does(t, pid, "moves", `{"to_stage_id":"`+w.stages[to].ID+`"`+more+`}`)
}

func (w *lockWorld) does(t *testing.T, pid, what, body string) draftFlowResponse {
	t.Helper()
	etag := draftFlowObject(t, w.recruiter(t, "GET", "/participations/"+pid, "", nil).body)["etag"].(string)
	return w.recruiter(t, "POST", "/participations/"+pid+"/"+what, body, map[string]string{"If-Match": etag})
}

// lacks is what the board and the sheet say of somebody, that is always the same.
func (w *lockWorld) lacks(t *testing.T, pid string) string {
	t.Helper()
	var board struct{ Participations []map[string]json.RawMessage }
	r := w.recruiter(t, "GET", "/board", "", nil)
	if err := json.Unmarshal(r.body, &board); r.status != 200 || err != nil {
		t.Fatal(r.status, err, string(r.body))
	}
	var sheet map[string]json.RawMessage
	if err := json.Unmarshal(w.recruiter(t, "GET", "/participations/"+pid, "", nil).body, &sheet); err != nil {
		t.Fatal(err)
	}
	for _, item := range board.Participations {
		if string(item["id"]) == `"`+pid+`"` {
			if string(item["needs"]) != string(sheet["needs"]) {
				t.Errorf("the board says %s and the sheet %s", item["needs"], sheet["needs"])
			}
			return string(item["needs"])
		}
	}
	t.Fatal("not on the board")
	return ""
}

// kept is everything a refused move could have touched. Opening the sheet leaves its own audit event.
func (w *lockWorld) kept(t *testing.T) string {
	t.Helper()
	return regexp.MustCompile(`"audit": \d+`).ReplaceAllString(w.state(t), "")
}

const (
	bothNeeds = `"needs":["interview_done","checklist_done"]`
	noneMet   = `[{"kind":"interview_done","met":false},{"kind":"checklist_done","met":false}]`
)

func (w *lockWorld) refused(t *testing.T, r draftFlowResponse, stage int, needs string, can bool) {
	t.Helper()
	if r.status != 409 {
		t.Fatalf("want 409, got %d %s", r.status, r.body)
	}
	var got, want any
	expected := fmt.Sprintf(`{"error":"stage needs pending","code":"stage_needs_pending","data":{"stage_id":%q,"stage_name":%q,"needs":%s,"can_skip":%t}}`, w.stages[stage].ID, w.stages[stage].Name, needs, can)
	if json.Unmarshal(r.body, &got) != nil || json.Unmarshal([]byte(expected), &want) != nil {
		t.Fatal(string(r.body))
	}
	editJSONEqual(t, got, want)
}

func TestLocks_NobodyGoesOnWithoutWhatIsNeeded(t *testing.T) {
	w := newLockWorld(t)
	pid, other := w.person(t, 0), w.person(t, 0)
	if r := w.recruiter(t, "GET", "/board", "", nil); strings.Contains(string(r.body), "can_skip_needs") {
		t.Error("said without anything to skip")
	}
	if got := w.lacks(t, pid); got != "" {
		t.Errorf("a column that asks for nothing says %s", got)
	}
	w.locks(t, map[int]string{0: bothNeeds})
	before := w.kept(t)
	w.refused(t, w.moves(t, pid, 1, ""), 0, noneMet, true)
	if w.kept(t) != before {
		t.Error("something was written")
	}
	if got := w.lacks(t, pid); got != noneMet {
		t.Errorf("%s", got)
	}

	// One that did not take place is not an interview, and a criterion that is not met finishes nothing.
	w.interviewed(t, pid, "no_show")
	w.mark(t, pid, "not_met")
	w.refused(t, w.moves(t, pid, 1, ""), 0, noneMet, true)
	w.interviewed(t, pid, "took_place")
	w.refused(t, w.moves(t, pid, 1, ""), 0, `[{"kind":"interview_done","met":true},{"kind":"checklist_done","met":false}]`, true)
	w.mark(t, pid, "met")
	if got := w.lacks(t, other); got != noneMet {
		t.Errorf("what one has is said of the other: %s", got)
	}
	r := w.moves(t, pid, 1, "")
	if r.status != 200 || w.stage(t, pid) != w.stages[1].ID || strings.Contains(string(r.body), `"needs"`) {
		t.Fatal(r.status, string(r.body))
	}
	if items := w.history(t, pid); len(items) != 2 {
		t.Errorf("%d entries", len(items))
	}
}

func TestLocks_SkippingSaysWhy(t *testing.T) {
	w := newLockWorld(t)
	pid := w.person(t, 0)
	w.locks(t, map[int]string{0: bothNeeds})
	before := w.kept(t)
	for name, reason := range map[string]string{"empty": `""`, "blank": `"  "`, "too long": `"` + strings.Repeat("á", 301) + `"`, "a number": `3`, "null": `null`} {
		if r := w.moves(t, pid, 1, `,"skip_reason":`+reason); r.status != 400 || w.kept(t) != before {
			t.Errorf("%s: %d %s", name, r.status, r.body)
		}
	}
	w.mark(t, pid, "met")
	if r := w.moves(t, pid, 1, `,"skip_reason":"  Ya lo entrevisté el año pasado "`); r.status != 200 || w.stage(t, pid) != w.stages[1].ID {
		t.Fatal(r.status, string(r.body))
	}
	r := w.recruiter(t, "GET", "/participations/"+pid+"/history", "", nil)
	items := draftFlowObject(t, r.body)["items"].([]any)
	editJSONEqual(t, items[len(items)-1].(map[string]any)["skipped"], map[string]any{"needs": []any{"interview_done"}, "reason": "Ya lo entrevisté el año pasado"})
	if _, said := items[0].(map[string]any)["skipped"]; said {
		t.Error("the entrance says something was skipped")
	}
	var metadata string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT metadata::text FROM audit_events WHERE entity_id=$1 AND event_type='ParticipationMoved'`, pid).Scan(&metadata); err != nil || !strings.Contains(metadata, `"skipped_needs": "interview_done"`) || strings.Contains(metadata, "pasado") {
		t.Error(err, metadata)
	}
	if r := w.h.do(t, "GET", "/v2/me/company/audit-events", "", w.actor.token, nil); r.status != 200 || strings.Contains(string(r.body), "pasado") {
		t.Error(r.status, string(r.body))
	}

	// With nothing to skip, a reason is not kept.
	ready := w.person(t, 0)
	w.interviewed(t, ready, "took_place")
	w.mark(t, ready, "met")
	if r := w.moves(t, ready, 1, `,"skip_reason":"Por si acaso"`); r.status != 200 {
		t.Fatal(r.status, string(r.body))
	}
	if r := w.recruiter(t, "GET", "/participations/"+ready+"/history", "", nil); strings.Contains(string(r.body), "skipped") || strings.Contains(string(r.body), "Por si acaso") {
		t.Error(string(r.body))
	}
}

func TestLocks_OnlyForward(t *testing.T) {
	w := newLockWorld(t)
	w.locks(t, map[int]string{1: bothNeeds})
	w.reviews(t, w.stages[1].ID)
	pid := w.person(t, 1)
	w.refused(t, w.moves(t, pid, 2, ""), 1, noneMet, true)
	if r := w.moves(t, pid, 0, ""); r.status != 200 || w.stage(t, pid) != w.stages[0].ID {
		t.Fatal(r.status, string(r.body))
	}
	r := w.moves(t, pid, 1, "")
	if r.status != 200 || !strings.Contains(string(r.body), `"needs":`+noneMet) {
		t.Fatal("the answer of a move says what the new column needs", r.status, string(r.body)[max(0, len(r.body)-700):])
	}
	if r := w.moves(t, pid, 3, ""); r.status != 409 || !strings.Contains(string(r.body), "stage_skip_not_allowed") {
		t.Error("an old answer changed", r.status, string(r.body))
	}
	if r := w.does(t, pid, "discard", `{"reason":{"group":"recruiter","key":"profile_mismatch"}}`); r.status != 200 || strings.Contains(string(r.body), `"needs"`) {
		t.Fatal(r.status, string(r.body))
	}
	if got := w.lacks(t, pid); got != "" {
		t.Errorf("who is out lacks %s", got)
	}
	if r := w.does(t, pid, "recover", `{}`); r.status != 200 {
		t.Fatal(r.status, string(r.body))
	}
}

// Hiring may ask too, and a column that lost what it asked for does not keep anybody (K8).
func TestLocks_BeforePlacementAndWithoutWhatTheyAskFor(t *testing.T) {
	w := newLockWorld(t)
	last := len(w.stages) - 1
	w.locks(t, map[int]string{last - 1: `"needs":["interview_done","checklist_done","test_finished"]`})
	pid := w.person(t, last-1)
	w.refused(t, w.moves(t, pid, last, ""), last-1, `[{"kind":"interview_done","met":false}]`, true)
	w.reviews(t, w.stages[last-1].ID)
	w.refused(t, w.moves(t, pid, last, ""), last-1, noneMet, true)
	w.reviews(t)
	w.interviewed(t, pid, "took_place")
	if r := w.moves(t, pid, last, ""); r.status != 200 || w.stage(t, pid) != w.stages[last].ID {
		t.Fatal(r.status, string(r.body))
	}
}

func TestLocks_TheTest(t *testing.T) {
	a := assessmentSetup(t)
	stages := pipelineconfig.Defaults(uuid.MustParse(a.id)).Stages
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := a.h.pool.Exec(context.Background(), sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	var at string
	if err := a.h.pool.QueryRow(t.Context(), `SELECT stage_id::text FROM process_participations WHERE id=$1`, a.pid).Scan(&at); err != nil {
		t.Fatal(err)
	}
	here := slices.IndexFunc(stages, func(stage pipelineconfig.Stage) bool { return stage.ID == at })
	exec(`INSERT INTO job_draft_process_settings (draft_id,version,settings) VALUES ($1,1,$2) ON CONFLICT (draft_id) DO UPDATE SET settings=EXCLUDED.settings`, a.id, `{"schema_version":1,"columns":{"`+at+`":{"purpose":null,"max_days":null,"needs":["test_finished"]}}}`)
	exec(`INSERT INTO job_draft_psychometric_profiles (draft_id,version,profile) VALUES ($1,1,$2) ON CONFLICT (draft_id) DO UPDATE SET profile=jsonb_set(job_draft_psychometric_profiles.profile,'{auto_send_stage_ids}',$2::jsonb->'auto_send_stage_ids')`, a.id, `{"auto_send_stage_ids":["`+at+`"]}`)
	path := draftFlowV2Path + "/" + a.id + "/participations/" + a.pid
	move := func() draftFlowResponse {
		t.Helper()
		etag := draftFlowObject(t, a.h.do(t, "GET", path, "", a.actor.token, nil).body)["etag"].(string)
		return a.h.do(t, "POST", path+"/moves", `{"to_stage_id":"`+stages[here+1].ID+`"}`, a.actor.token, map[string]string{"If-Match": etag})
	}
	if r := move(); r.status != 409 || !strings.Contains(string(r.body), `"needs":[{"kind":"test_finished","met":false}]`) {
		t.Fatal(r.status, string(r.body))
	}
	exec(`UPDATE psychometric_invitations SET finished_at=created_at WHERE participation_id=$1`, a.pid)
	if r := move(); r.status != 200 {
		t.Fatal(r.status, string(r.body))
	}
}

// Who answers for the vacancy may skip: the owner, its responsible, or anybody of a shared team (K4).
func TestLocks_WhoMaySkip(t *testing.T) {
	c := newProcessCase(t)
	screening := c.column("screening")
	screening.Interview = &processtemplate.ColumnInterview{With: "recruiter", Minutes: 30, Mode: "phone"}
	screening.Needs = []string{"interview_done"}
	c.want(t, c.save(t, nil), 200, "")
	c.reload(t)
	if got := c.column("screening").Needs; !slices.Equal(got, []string{"interview_done"}) {
		t.Fatalf("saved %v", got)
	}
	c.addTeamMember(t, c.id, c.recruiterID, "collaborator")
	pid := draftListCandidateSeed(t, c.draftFlowHarness, c.id, c.read.IDs["screening"])
	next := c.read.Definition.Columns[slices.IndexFunc(c.read.Definition.Columns, func(column processtemplate.Column) bool { return column.Key == "screening" })+1].Key
	path := "/v2/me/company/job-drafts/" + c.id + "/participations/" + pid
	move := func(who draftFlowActor, more string) draftFlowResponse {
		t.Helper()
		etag, _ := draftFlowObject(t, c.do(t, "GET", path, "", who.token, nil).body)["etag"].(string)
		return c.do(t, "POST", path+"/moves", `{"to_stage_id":"`+c.read.IDs[next]+`"`+more+`}`, who.token, map[string]string{"If-Match": etag})
	}
	const why = `,"skip_reason":"Lo conozco"`
	c.want(t, move(c.recruiter, ""), 409, "stage_needs_pending")
	if r := move(c.recruiter, ""); !strings.Contains(string(r.body), `"can_skip":false`) {
		t.Error(string(r.body))
	}
	c.want(t, move(c.recruiter, why), 403, "stage_needs_forbidden")
	for who, want := range map[string]bool{c.recruiter.token: false, c.owner.token: true} {
		if r := c.do(t, "GET", "/v2/me/company/job-drafts/"+c.id+"/board", "", who, nil); r.status != 200 || strings.Contains(string(r.body), `"can_skip_needs":true`) != want {
			t.Error(want, r.status, string(r.body))
		}
	}
	if got := c.stageOf(t, uuid.MustParse(pid)); got != c.read.IDs["screening"] {
		t.Error("moved by who may not")
	}
	if r := move(c.owner, ""); r.status != 409 || !strings.Contains(string(r.body), `"can_skip":true`) {
		t.Error(r.status, string(r.body))
	}
	if _, err := c.pool.Exec(context.Background(), `UPDATE vacancy_assignment_functions SET ended_at=now(),end_cause='reassignment' WHERE draft_id=$1 AND function='responsible' AND ended_at IS NULL`, c.id); err != nil {
		t.Fatal(err)
	}
	if _, err := c.pool.Exec(context.Background(), `UPDATE vacancy_teams SET mode='shared' WHERE draft_id=$1`, c.id); err != nil {
		t.Fatal(err)
	}
	c.want(t, move(c.recruiter, why), 200, "")
}

// A rule never skips: it proposes, and whoever accepts hears what is missing (K5).
func TestLocks_ARuleProposes(t *testing.T) {
	w := newLockWorld(t)
	pid := w.person(t, 0)
	w.locks(t, map[int]string{0: `"advance":{"when":"interview_done","mode":"auto"},` + bothNeeds})
	w.interviewed(t, pid, "took_place")
	if n := w.f.act(t); n != 1 || w.f.runs(t) != "interview_done:proposed" || w.stage(t, pid) != w.stages[0].ID {
		t.Fatal(n, w.f.runs(t))
	}
	if items := w.automationItems(t, w.actor, "todo", "proposed"); len(items) != 1 {
		t.Errorf("%+v", items)
	}
	run := "/automation-runs/" + w.f.lastRun(t) + "/accept"
	before := w.kept(t)
	w.refused(t, w.recruiter(t, "POST", run, "", nil), 0, `[{"kind":"interview_done","met":true},{"kind":"checklist_done","met":false}]`, true)
	for _, body := range []string{`{"skip_reason":" "}`, `{"why":"x"}`, `[]`} {
		if r := w.recruiter(t, "POST", run, body, nil); r.status != 400 {
			t.Errorf("%s: %d", body, r.status)
		}
	}
	if w.kept(t) != before || w.f.runs(t) != "interview_done:proposed" {
		t.Error("something was written", w.f.runs(t))
	}
	if r := w.recruiter(t, "POST", run, `{"skip_reason":"Urge"}`, nil); r.status != 204 || w.stage(t, pid) != w.stages[1].ID {
		t.Fatal(r.status, string(r.body))
	}
	if r := w.recruiter(t, "GET", "/participations/"+pid+"/history", "", nil); !strings.Contains(string(r.body), `"skipped":{"needs":["checklist_done"],"reason":"Urge"}`) {
		t.Error(string(r.body))
	}
}

// The rule whose thing was the last one needed moves them as always.
func TestLocks_ARuleWithNothingPending(t *testing.T) {
	w := newLockWorld(t)
	pid := w.person(t, 0)
	w.locks(t, map[int]string{0: `"advance":{"when":"interview_done","mode":"auto"},` + bothNeeds})
	w.mark(t, pid, "met")
	w.interviewed(t, pid, "took_place")
	if n := w.f.act(t); n != 1 || w.f.runs(t) != "interview_done:moved" || w.stage(t, pid) != w.stages[1].ID {
		t.Fatal(n, w.f.runs(t))
	}
}

func TestLocks_TheYesOfTheClient(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	w.sentLongAgo(t)
	l := &lockWorld{portalWorld: w, f: automationsOf(t, w.h, w.vacancy), criterion: uuid.NewString()}
	l.locks(t, map[int]string{1: `"needs":["interview_done"]`})
	pid := w.participation(t, ids[0])
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	w.expire(t)
	if n := w.tick(t); n != 1 {
		t.Fatalf("%d carried out", n)
	}
	if out := w.outcome(t, ids[0]); out["moved"] != false || out["reason"] != "manual" || w.stage(t, pid) != w.stages[1].ID {
		t.Fatal(out)
	}
	if n := w.tick(t); n != 0 {
		t.Error("it is tried again for ever")
	}
	if items := w.automationItems(t, w.actor, "todo", "to_move"); len(items) != 1 {
		t.Errorf("the recruiter is not told: %+v", items)
	}
}

func TestLocks_TheYesOfTheTeam(t *testing.T) {
	w := newApprovalWorld(t)
	w.asks(t, 1, `"approval":{"mode":"auto","days":2},"interview":{"with":"recruiter","minutes":30,"mode":"video","message":null},"needs":["interview_done"]`)
	pid, id := w.came(t)
	w.says(t, w.boss, id, yes, 204)
	if n := w.pass(t); n != 1 {
		t.Fatal(n)
	}
	w.wantStory(t, pid, "approved:proposed", 1)
	if n := w.pass(t); n != 0 {
		t.Error("it is tried again for ever")
	}
}

// Sending skips nothing: it says at once who lacks something, and nobody is sent (K9).
func TestLocks_SendingToTheClient(t *testing.T) {
	w := newLockWorld(t)
	w.locks(t, map[int]string{0: `"needs":["interview_done"]`})
	lacks, ready, also := w.person(t, 0), w.person(t, 0), w.person(t, 0)
	w.interviewed(t, ready, "took_place")
	before := w.kept(t)
	w.assertRejected(t, w.send(t, w.body(lacks, ready, also)), map[string]string{lacks: "needs_pending", also: "needs_pending"})
	if w.kept(t) != before {
		t.Error("something was written")
	}
	w.mustSend(t, w.body(ready))
}

func TestLocks_TeamApproved(t *testing.T) {
	w := newApprovalWorld(t)
	w.asks(t, 1, `"approval":{"mode":"auto","days":2},"needs":["team_approved"]`)
	pid, id := w.came(t)

	// Not met: the approval is waiting.
	path := "job-drafts/" + w.vacancy + "/participations/" + pid
	move := func(more string) draftFlowResponse {
		t.Helper()
		etag := draftFlowObject(t, w.as(t, w.recruiter, "GET", path, "").body)["etag"].(string)
		return w.do(t, "POST", "/v2/me/company/"+path+"/moves", `{"to_stage_id":"`+w.stages[2].ID+`"`+more+`}`, w.recruiter.token, map[string]string{"If-Match": etag})
	}
	before := w.one(t, `SELECT count(*)::text FROM participation_stage_history WHERE participation_id=$1`, pid)
	r := move("")
	if r.status != 409 || !strings.Contains(string(r.body), `"needs":[{"kind":"team_approved","met":false}]`) {
		t.Fatalf("want 409, got %d %s", r.status, r.body)
	}
	if after := w.one(t, `SELECT count(*)::text FROM participation_stage_history WHERE participation_id=$1`, pid); after != before {
		t.Error("something was written")
	}

	// Another person: not affected.
	pid2, _ := w.came(t)
	w.says(t, w.boss, id, yes, 204)
	etag2 := draftFlowObject(t, w.as(t, w.recruiter, "GET", "job-drafts/"+w.vacancy+"/participations/"+pid2, "").body)["etag"].(string)
	if r := w.do(t, "POST", "/v2/me/company/job-drafts/"+w.vacancy+"/participations/"+pid2+"/moves", `{"to_stage_id":"`+w.stages[2].ID+`"}`, w.recruiter.token, map[string]string{"If-Match": etag2}); r.status != 409 {
		t.Fatalf("the other person passed: %d %s", r.status, r.body)
	}

	// Met: the approval says yes. The system's yes moves them.
	if n := w.pass(t); n != 1 || w.stage(t, pid) != 2 {
		t.Fatalf("pass %d stage %d", n, w.stage(t, pid))
	}
	if n := w.pass(t); n != 0 {
		t.Error("it is tried again for ever")
	}

	// Another stay: the old yes does not count.
	w.move(t, pid, 0)
	w.move(t, pid, 1)
	if r := move(""); r.status != 409 || !strings.Contains(string(r.body), `"team_approved","met":false`) {
		t.Fatalf("the old yes counted: %d %s", r.status, r.body)
	}
}

// The system's yes of the team with only team_approved moves them by itself.
func TestLocks_TeamApprovedMovesAlone(t *testing.T) {
	w := newApprovalWorld(t)
	w.asks(t, 1, `"approval":{"mode":"auto","days":2},"needs":["team_approved"]`)
	pid, id := w.came(t)
	w.says(t, w.boss, id, yes, 204)
	if n := w.pass(t); n != 1 || w.stage(t, pid) != 2 {
		t.Fatalf("pass %d stage %d", n, w.stage(t, pid))
	}
}

// The system's yes of the team with another need pending proposes.
func TestLocks_TeamApprovedWithAnotherNeedProposes(t *testing.T) {
	w := newApprovalWorld(t)
	w.asks(t, 1, `"approval":{"mode":"auto","days":2},"interview":{"with":"recruiter","minutes":30,"mode":"video","message":null},"needs":["team_approved","interview_done"]`)
	pid, id := w.came(t)
	w.says(t, w.boss, id, yes, 204)
	if n := w.pass(t); n != 1 {
		t.Fatal(n)
	}
	w.wantStory(t, pid, "approved:proposed", 1)
}

// clientApprovedSettings writes the settings with purpose: client_approval on the given stage.
func clientApprovedSettings(t *testing.T, w *portalWorld, stage int, extra string) {
	t.Helper()
	says := `"purpose":"client_approval","max_days":null`
	if extra != "" {
		says += "," + extra
	}
	w.exec(t, `INSERT INTO job_draft_process_settings (draft_id,version,settings,template_name) VALUES ($1,1,$2,'Prueba') ON CONFLICT (draft_id) DO UPDATE SET version=job_draft_process_settings.version+1,settings=EXCLUDED.settings`, w.vacancy,
		fmt.Sprintf(`{"schema_version":1,"columns":{%q:{%s}},"client":{"cv":true,"requirements":false,"days":7,"auto_advance":true,"message":null},"interview":{"minutes":45,"mode":"video","message":null}}`, w.stages[stage].ID, says))
}

func TestLocks_ClientApproved(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	w.sentLongAgo(t)
	l := &lockWorld{portalWorld: w, f: automationsOf(t, w.h, w.vacancy), criterion: uuid.NewString()}
	clientApprovedSettings(t, w, 1, `"needs":["client_approved"]`)
	pid := w.participation(t, ids[0])

	// Not met: nobody answered yet. 409 exact body.
	etag := draftFlowObject(t, l.recruiter(t, "GET", "/participations/"+pid, "", nil).body)["etag"].(string)
	r := l.recruiter(t, "POST", "/participations/"+pid+"/moves", `{"to_stage_id":"`+w.stages[2].ID+`"}`, map[string]string{"If-Match": etag})
	l.refused(t, r, 1, `[{"kind":"client_approved","met":false}]`, true)

	// The other person's yes does not help.
	laura.ok(t, "PUT", "/submissions/"+ids[1]+"/answer", approve)
	w.expire(t)
	w.tick(t)
	etag = draftFlowObject(t, l.recruiter(t, "GET", "/participations/"+pid, "", nil).body)["etag"].(string)
	r = l.recruiter(t, "POST", "/participations/"+pid+"/moves", `{"to_stage_id":"`+w.stages[2].ID+`"}`, map[string]string{"If-Match": etag})
	if r.status != 409 {
		t.Fatalf("the other person's yes helped: %d %s", r.status, r.body)
	}

	// Met: the client approves this person.
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	w.expire(t)
	if n := w.tick(t); n != 1 {
		t.Fatalf("%d carried out", n)
	}
	// The system's yes with only client_approved moves them by itself.
	if w.stage(t, pid) != w.stages[2].ID {
		t.Fatalf("still in %s", w.stage(t, pid))
	}
}

// Sending writes what is sent an instant before they arrive at the column: it is still of this stay.
func TestLocks_ClientApprovedRightAfterSending(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	l := &lockWorld{portalWorld: w, f: automationsOf(t, w.h, w.vacancy), criterion: uuid.NewString()}
	clientApprovedSettings(t, w, 1, `"needs":["client_approved"]`)
	pid := w.participation(t, ids[0])
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	if got := l.lacks(t, pid); got != `[{"kind":"client_approved","met":true}]` {
		t.Fatalf("their yes does not count: %s", got)
	}
	// Somebody who leaves and comes back waits for another yes.
	w.moveTo(t, pid, w.stages[0].ID)
	w.moveTo(t, pid, w.stages[1].ID)
	l.refused(t, l.moves(t, pid, 2, ""), 1, `[{"kind":"client_approved","met":false}]`, true)
}

func TestLocks_ClientApprovedWithAnotherNeedProposes(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	w.sentLongAgo(t)
	l := &lockWorld{portalWorld: w, f: automationsOf(t, w.h, w.vacancy), criterion: uuid.NewString()}
	clientApprovedSettings(t, w, 1, `"interview":{"with":"recruiter","minutes":30,"mode":"video","message":null},"needs":["client_approved","interview_done"]`)
	pid := w.participation(t, ids[0])
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	w.expire(t)
	if n := w.tick(t); n != 1 {
		t.Fatalf("%d carried out", n)
	}
	// With interview_done still pending, it becomes a proposal.
	if w.stage(t, pid) != w.stages[1].ID {
		t.Fatalf("moved anyway to %s", w.stage(t, pid))
	}
	items := l.automationItems(t, w.actor, "todo", "to_move")
	if len(items) != 1 {
		t.Errorf("the recruiter is not told: %+v", items)
	}
}

func TestLocks_ChecklistAnswered(t *testing.T) {
	w := newLockWorld(t)
	w.locks(t, map[int]string{0: `"needs":["checklist_answered"]`})
	pid, other := w.person(t, 0), w.person(t, 0)

	// Not met: the manual criterion is unknown.
	before := w.kept(t)
	w.refused(t, w.moves(t, pid, 1, ""), 0, `[{"kind":"checklist_answered","met":false}]`, true)
	if w.kept(t) != before {
		t.Error("something was written")
	}

	// "not_met" is an answer: checklist_answered is met.
	w.mark(t, pid, "not_met")
	if r := w.moves(t, pid, 1, ""); r.status != 200 || w.stage(t, pid) != w.stages[1].ID {
		t.Fatal(r.status, string(r.body))
	}

	// The other person is not affected.
	w.refused(t, w.moves(t, other, 1, ""), 0, `[{"kind":"checklist_answered","met":false}]`, true)

	// "met" also counts.
	w.mark(t, other, "met")
	if r := w.moves(t, other, 1, ""); r.status != 200 {
		t.Fatal(r.status, string(r.body))
	}
}

// With nothing required, checklist_answered is not asked (K8).
func TestLocks_ChecklistAnsweredDropsWhenNothingRequired(t *testing.T) {
	w := newLockWorld(t)
	w.locks(t, map[int]string{0: `"needs":["checklist_answered"]`})
	// Replace checklist with nothing required.
	w.exec(t, `UPDATE job_draft_checklists SET checklist='{"criteria":[{"id":"`+w.criterion+`","label":"Nice","importance":"desirable","kind":"manual","params":{}}],"reminder_stage_ids":["`+w.stages[0].ID+`"]}' WHERE draft_id=$1`, w.vacancy)
	pid := w.person(t, 0)
	if got := w.lacks(t, pid); got != "" {
		t.Errorf("nothing required but needs %s", got)
	}
	if r := w.moves(t, pid, 1, ""); r.status != 200 {
		t.Fatal(r.status, string(r.body))
	}
}

func TestLocks_InATemplate(t *testing.T) {
	w := newInterviewWorld(t)
	with := func(needs string) string {
		var d map[string]any
		if err := json.Unmarshal([]byte(definition(t, 1)), &d); err != nil {
			t.Fatal(err)
		}
		column := d["columns"].([]any)[1].(map[string]any)
		column["interview"] = map[string]any{"with": "recruiter", "minutes": 20, "mode": "phone", "message": nil}
		column["needs"] = json.RawMessage(needs)
		raw, err := json.Marshal(d)
		if err != nil {
			t.Fatal(err)
		}
		return string(raw)
	}
	for needs, field := range map[string]string{`["interview_done","interview_done"]`: "columns[1].needs[1]", `["files"]`: "columns[1].needs[0]", `[3]`: "columns[1].needs[0]", `["test_finished"]`: "columns[1].needs[0]", `"interview_done"`: "columns[1].needs", `["team_approved"]`: "columns[1].needs[0]", `["client_approved"]`: "columns[1].needs[0]", `["checklist_answered"]`: "columns[1].needs[0]"} {
		r := w.ask(t, w.owner, "POST", "process-templates", written(uuid.NewString(), "Con candado", with(needs)))
		if r.status != 400 || !strings.Contains(string(r.body), `"`+field+`"`) {
			t.Errorf("%s: %d %s", needs, r.status, r.body)
		}
	}
	id := uuid.NewString()
	r := w.ask(t, w.owner, "POST", "process-templates", written(id, "Con candado", with(`["interview_done"]`)))
	w.want(t, r, 201)
	if !strings.Contains(string(r.body), `"needs":["interview_done"]`) {
		t.Error(string(r.body))
	}
	vacancy := w.vacancyFrom(t, id)
	if got := w.settings(t, vacancy).Columns[w.stageIDs(t, vacancy)[1].ID].Needs; !slices.Equal(got, []string{"interview_done"}) {
		t.Errorf("the vacancy has %v", got)
	}
	if r := w.ask(t, w.recruiter, "GET", "job-drafts/"+vacancy+"/as-template", ""); r.status != 200 || strings.Count(string(r.body), `"needs"`) != 1 {
		t.Error(r.status, string(r.body))
	}
	r = w.ask(t, w.owner, "POST", "process-templates", written(uuid.NewString(), "Sin candado", with(`[]`)))
	w.want(t, r, 201)
	if strings.Contains(string(r.body), `"needs"`) {
		t.Error("a column without needs says so", string(r.body))
	}
}
