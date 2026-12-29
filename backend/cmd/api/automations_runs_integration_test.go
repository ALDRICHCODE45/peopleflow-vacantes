//go:build integration

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"testing"

	intake "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/v2"
	boardstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/postgres/board"
	intakepg "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/postgres/v2"
	auditpostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres/audittest"
	automationsstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/automations/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftjson"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/postgres/draftstore"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// What a rule does when something happens to somebody (automations-v1 §4).

type automationFixture struct {
	pool    *pgxpool.Pool
	store   *draftstore.Store
	vacancy string
}

func automationsOf(t *testing.T, h *draftFlowHarness, vacancy string) automationFixture {
	t.Helper()
	f := automationFixture{pool: h.pool, store: h.store, vacancy: vacancy}
	t.Cleanup(func() {
		if _, err := h.pool.Exec(context.Background(), `DELETE FROM automation_runs WHERE process_id=$1`, vacancy); err != nil {
			t.Error(err)
		}
	})
	return f
}

func (f automationFixture) effects() *automationsstore.Effects {
	return newAutomations(f.pool, boardstore.NewStore(f.pool, auditpostgres.NewAuditEventRepository(), movementContext{f.store}, nil, draftjson.Decode))
}

// rule leaves one in a column, and nothing in the others.
func (f automationFixture) rule(t *testing.T, stage, when, mode string, off bool) {
	t.Helper()
	settings := fmt.Sprintf(`{"schema_version":1,"columns":{%q:{"purpose":null,"max_days":null,"advance":{"when":%q,"mode":%q,"off":%v}}},"client":{"cv":true,"requirements":false,"days":7,"auto_advance":true,"message":null},"interview":{"minutes":45,"mode":"video","message":null}}`, stage, when, mode, off)
	f.exec(t, `INSERT INTO job_draft_process_settings (draft_id,version,settings,template_name) VALUES ($1,1,$2,'Prueba') ON CONFLICT (draft_id) DO UPDATE SET version=job_draft_process_settings.version+1,settings=EXCLUDED.settings`, f.vacancy, settings)
}

func (f automationFixture) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := f.pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatal(err)
	}
}

// act passes the ten seconds and lets the effects do what is due.
func (f automationFixture) act(t *testing.T) int {
	t.Helper()
	f.exec(t, `UPDATE automation_runs SET due_at=due_at-interval '11 seconds' WHERE process_id=$1 AND outcome IS NULL`, f.vacancy)
	n, err := f.effects().Tick(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	return n
}

func (f automationFixture) runs(t *testing.T) string {
	t.Helper()
	var out string
	if err := f.pool.QueryRow(t.Context(), `SELECT COALESCE(string_agg(concat_ws(':',trigger,COALESCE(outcome,'waiting'),reason,answered),' ' ORDER BY created_at,id),'') FROM automation_runs WHERE process_id=$1`, f.vacancy).Scan(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

func (f automationFixture) lastRun(t *testing.T) string {
	t.Helper()
	var id string
	if err := f.pool.QueryRow(t.Context(), `SELECT id FROM automation_runs WHERE process_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1`, f.vacancy).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

// interviewed schedules an interview that is over, and answers how it went.
func (w *portalWorld) interviewed(t *testing.T, pid, outcome string) string {
	t.Helper()
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, tomorrow)), 201)
	w.exec(t, `UPDATE interviews SET starts_at=now()-interval '2 hours' WHERE id=$1`, out.ID)
	w.met(t, w.meet(t, w.actor, "PUT", "/"+out.ID+"/outcome", meeting{"version": 1, "outcome": outcome}), 200)
	return out.ID
}

func (w *portalWorld) answers(t *testing.T, run, as string) draftFlowResponse {
	t.Helper()
	return w.recruiter(t, "POST", "/automation-runs/"+run+"/"+as, "", nil)
}

type historyEntry struct {
	To         string `json:"to_stage_id"`
	Actor      struct{ Kind string }
	Automation *struct {
		Run     string `json:"run_id"`
		Trigger string
		CanUndo bool `json:"can_undo"`
	}
}

func (w *portalWorld) history(t *testing.T, pid string) []historyEntry {
	t.Helper()
	r := w.recruiter(t, "GET", "/participations/"+pid+"/history", "", nil)
	var out struct{ Items []historyEntry }
	if err := json.Unmarshal(r.body, &out); r.status != 200 || err != nil {
		t.Fatal(r.status, err)
	}
	return out.Items
}

func TestAutomations_AnInterviewMovesOnce(t *testing.T) {
	w := newPortalWorld(t)
	f, pid := automationsOf(t, w.h, w.vacancy), w.seed(t, 0)
	from, to := w.stage(t, pid), w.stages[1].ID
	f.rule(t, from, "interview_done", "auto", false)
	iid := w.interviewed(t, pid, "took_place")
	if n, err := f.effects().Tick(t.Context()); n != 0 || err != nil || w.stage(t, pid) != from {
		t.Fatal("it did not wait the ten seconds", n, err)
	}
	if n := f.act(t); n != 1 || w.stage(t, pid) != to || f.runs(t) != "interview_done:moved" {
		t.Fatal(n, w.stage(t, pid), f.runs(t))
	}
	items := w.history(t, pid)
	last := items[len(items)-1]
	if last.Actor.Kind != "system" || last.Automation == nil || last.Automation.Trigger != "interview_done" || !last.Automation.CanUndo || last.Automation.Run != f.lastRun(t) {
		t.Fatalf("%+v", last)
	}
	run := f.lastRun(t)
	if r := w.answers(t, run, "accept"); r.status != 409 {
		t.Errorf("accept what already moved: %d", r.status)
	}
	for range 2 {
		if r := w.answers(t, run, "undo"); r.status != 204 || w.stage(t, pid) != from {
			t.Fatal(r.status, string(r.body), w.stage(t, pid))
		}
	}
	for _, item := range w.history(t, pid) {
		if item.Automation != nil && item.Automation.CanUndo {
			t.Errorf("undone and can be undone: %+v", item)
		}
	}
	// Taken back by hand, the same rule does not move them again (A3).
	w.met(t, w.meet(t, w.actor, "PUT", "/"+iid+"/outcome", meeting{"version": 2, "outcome": nil}), 200)
	w.met(t, w.meet(t, w.actor, "PUT", "/"+iid+"/outcome", meeting{"version": 3, "outcome": "took_place"}), 200)
	if n := f.act(t); n != 0 || w.stage(t, pid) != from || f.runs(t) != "interview_done:moved:undone" {
		t.Error(n, f.runs(t))
	}
}

func TestAutomations_LooksAgainBeforeActing(t *testing.T) {
	for name, tc := range map[string]struct {
		before func(t *testing.T, w *portalWorld, f automationFixture, pid, iid string)
		want   string
	}{
		"somebody moved them": {func(t *testing.T, w *portalWorld, _ automationFixture, pid, _ string) {
			w.moveTo(t, pid, w.stages[1].ID)
		}, "already_moved"},
		"somebody discarded them": {func(t *testing.T, w *portalWorld, _ automationFixture, pid, _ string) { w.discards(t, pid) }, "already_moved"},
		"the answer changed": {func(t *testing.T, w *portalWorld, _ automationFixture, _, iid string) {
			w.met(t, w.meet(t, w.actor, "PUT", "/"+iid+"/outcome", meeting{"version": 2, "outcome": "no_show"}), 200)
		}, "not_met"},
		"it was turned off": {func(t *testing.T, w *portalWorld, f automationFixture, _, _ string) {
			f.rule(t, w.stages[0].ID, "interview_done", "auto", true)
		}, "turned_off"},
		"it waits for something else": {func(t *testing.T, w *portalWorld, f automationFixture, _, _ string) {
			f.rule(t, w.stages[0].ID, "test_finished", "auto", false)
		}, "turned_off"},
		"the vacancy finished": {func(t *testing.T, w *portalWorld, _ automationFixture, _, _ string) {
			w.exec(t, `UPDATE vacancy_processes SET status='closed',process_status='finished' WHERE id=$1`, w.vacancy)
		}, "vacancy_closed"},
	} {
		t.Run(name, func(t *testing.T) {
			w := newPortalWorld(t)
			f, pid := automationsOf(t, w.h, w.vacancy), w.seed(t, 0)
			f.rule(t, w.stages[0].ID, "interview_done", "auto", false)
			iid := w.interviewed(t, pid, "took_place")
			tc.before(t, w, f, pid, iid)
			at := w.stage(t, pid)
			if n := f.act(t); n != 1 || w.stage(t, pid) != at || f.runs(t) != "interview_done:skipped:"+tc.want {
				t.Error(n, f.runs(t), at, w.stage(t, pid))
			}
			if r := w.answers(t, f.lastRun(t), "undo"); r.status != 404 && r.status != 409 {
				t.Error(r.status)
			}
		})
	}
}

// Whoever is before Placement stays: only a person hires (A6).
func TestAutomations_NobodyIsHired(t *testing.T) {
	w := newPortalWorld(t)
	f, pid := automationsOf(t, w.h, w.vacancy), w.seed(t, 0)
	before := w.stages[len(w.stages)-2].ID
	for _, stage := range w.stages[1 : len(w.stages)-1] {
		w.moveTo(t, pid, stage.ID)
	}
	f.rule(t, before, "interview_done", "auto", false)
	w.interviewed(t, pid, "took_place")
	if n := f.act(t); n != 1 || w.stage(t, pid) != before || f.runs(t) != "interview_done:skipped:not_applicable" {
		t.Error(n, f.runs(t))
	}
}

func TestAutomations_NothingIsWrittenWithoutARule(t *testing.T) {
	w := newPortalWorld(t)
	f, pid := automationsOf(t, w.h, w.vacancy), w.seed(t, 0)
	w.interviewed(t, pid, "took_place")
	f.rule(t, w.stages[1].ID, "interview_done", "auto", false)
	w.interviewed(t, w.seed(t, 0), "took_place")
	f.rule(t, w.stages[0].ID, "interview_done", "auto", true)
	w.interviewed(t, w.seed(t, 0), "took_place")
	f.rule(t, w.stages[0].ID, "interview_done", "auto", false)
	w.interviewed(t, w.seed(t, 0), "no_show")
	if got := f.runs(t); got != "" {
		t.Error(got)
	}
}

func TestAutomations_WhatIsProposed(t *testing.T) {
	w := newPortalWorld(t)
	f, pid, other, third := automationsOf(t, w.h, w.vacancy), w.seed(t, 0), w.seed(t, 0), w.seed(t, 0)
	from, to := w.stages[0].ID, w.stages[1].ID
	f.rule(t, from, "interview_done", "propose", false)
	propose := func(pid string) string {
		w.interviewed(t, pid, "took_place")
		if n := f.act(t); n != 1 || w.stage(t, pid) != from {
			t.Fatal(n, f.runs(t))
		}
		return f.lastRun(t)
	}
	run := propose(pid)
	for range 2 {
		if r := w.answers(t, run, "accept"); r.status != 204 || w.stage(t, pid) != to {
			t.Fatal(r.status, string(r.body))
		}
	}
	// It is a move of whoever accepted, and there is no undo of the rule.
	items := w.history(t, pid)
	if last := items[len(items)-1]; last.Actor.Kind != "recruiter" || last.Automation != nil {
		t.Errorf("%+v", last)
	}
	draftFlowAssertCatalogError(t, w.answers(t, run, "undo"), 409, "automation_cannot_undo")
	draftFlowAssertCatalogError(t, w.answers(t, run, "dismiss"), 409, "automation_already_solved")

	run = propose(other)
	for range 2 {
		if r := w.answers(t, run, "dismiss"); r.status != 204 || w.stage(t, other) != from {
			t.Fatal(r.status, string(r.body))
		}
	}
	draftFlowAssertCatalogError(t, w.answers(t, run, "accept"), 409, "automation_already_solved")

	// Moved and brought back meanwhile, it is an old question.
	run = propose(third)
	w.moveTo(t, third, to)
	draftFlowAssertCatalogError(t, w.answers(t, run, "accept"), 409, "automation_already_solved")
	w.moveTo(t, third, from)
	draftFlowAssertCatalogError(t, w.answers(t, run, "accept"), 409, "automation_already_solved")

	for name, r := range map[string]draftFlowResponse{
		"one that is not there": w.answers(t, uuid.NewString(), "accept"), "not an id": w.answers(t, "x", "accept"),
		"another vacancy": w.h.do(t, "POST", draftFlowV2Path+"/"+uuid.NewString()+"/automation-runs/"+run+"/dismiss", "", w.actor.token, nil),
	} {
		if r.status != 404 {
			t.Errorf("%s: %d", name, r.status)
		}
	}
	if r := w.h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/automation-runs/"+run+"/dismiss", "", "", nil); r.status != 401 {
		t.Error(r.status)
	}
}

func TestAutomations_ManyInstancesMoveOnce(t *testing.T) {
	w := newPortalWorld(t)
	f, pid := automationsOf(t, w.h, w.vacancy), w.seed(t, 0)
	f.rule(t, w.stages[0].ID, "interview_done", "auto", false)
	w.interviewed(t, pid, "took_place")
	f.exec(t, `UPDATE automation_runs SET due_at=now()-interval '1 second' WHERE process_id=$1`, w.vacancy)
	var all sync.WaitGroup
	for range 6 {
		all.Go(func() {
			if _, err := f.effects().Tick(context.Background()); err != nil {
				t.Error(err)
			}
		})
	}
	all.Wait()
	if w.stage(t, pid) != w.stages[1].ID || f.runs(t) != "interview_done:moved" || len(w.history(t, pid)) != 2 {
		t.Error(w.stage(t, pid), f.runs(t), len(w.history(t, pid)))
	}
}

// The last mark is the one that finishes: from then on, ten seconds.
func TestAutomations_TheChecklistIsComplete(t *testing.T) {
	w := newPortalWorld(t)
	f, pid := automationsOf(t, w.h, w.vacancy), w.seed(t, 0)
	from, to := w.stages[0].ID, w.stages[1].ID
	one, two, wish := uuid.NewString(), uuid.NewString(), uuid.NewString()
	criterion := func(id, importance string) string {
		return fmt.Sprintf(`{"id":%q,"label":"Criterio %s","importance":%q,"kind":"manual","params":{}}`, id, id[:4], importance)
	}
	checklist := func(stage string) {
		f.exec(t, `INSERT INTO job_draft_checklists (draft_id,version,checklist) VALUES ($1,1,$2) ON CONFLICT (draft_id) DO UPDATE SET version=job_draft_checklists.version+1,checklist=EXCLUDED.checklist`, w.vacancy,
			`{"criteria":[`+criterion(one, "required")+","+criterion(two, "required")+","+criterion(wish, "desirable")+`],"reminder_stage_ids":["`+stage+`"]}`)
	}
	t.Cleanup(func() { f.exec(t, `DELETE FROM participation_checklist_marks WHERE participation_id=$1`, pid) })
	checklist(from)
	f.rule(t, from, "checklist_done", "auto", false)
	mark := func(id, verdict string) {
		t.Helper()
		if r := w.recruiter(t, "PUT", "/participations/"+pid+"/checklist-marks/"+id, `{"verdict":"`+verdict+`","note":null}`, nil); r.status != 200 {
			t.Fatal(r.status, string(r.body))
		}
	}
	mark(one, "met")
	if n := f.act(t); n != 1 || f.runs(t) != "checklist_done:skipped:not_met" || w.stage(t, pid) != from {
		t.Fatal(n, f.runs(t))
	}
	mark(two, "not_met")
	if n := f.act(t); n != 0 {
		t.Fatal("a criterion that is not met finishes nothing", f.runs(t))
	}
	mark(two, "met")
	// Another mark while it waits starts the ten seconds again.
	f.exec(t, `UPDATE automation_runs SET due_at=now()-interval '1 second' WHERE process_id=$1 AND outcome IS NULL`, w.vacancy)
	mark(wish, "met")
	if n, err := f.effects().Tick(t.Context()); n != 0 || err != nil {
		t.Fatal("it did not wait since the last mark", n, err)
	}
	if n := f.act(t); n != 1 || w.stage(t, pid) != to || f.runs(t) != "checklist_done:skipped:not_met checklist_done:moved" {
		t.Fatal(n, f.runs(t), w.stage(t, pid))
	}

	// A mark taken back in time leaves them where they are, and so does a column that no longer reviews the checklist.
	pid = w.seed(t, 0)
	other := pid
	t.Cleanup(func() { f.exec(t, `DELETE FROM participation_checklist_marks WHERE participation_id=$1`, other) })
	mark(one, "met")
	mark(two, "met")
	if r := w.recruiter(t, "DELETE", "/participations/"+pid+"/checklist-marks/"+two, "", nil); r.status != 204 {
		t.Fatal(r.status, string(r.body))
	}
	if n := f.act(t); n != 1 || w.stage(t, pid) != from {
		t.Error(n, f.runs(t))
	}
	mark(two, "met")
	checklist(to)
	if n := f.act(t); n != 1 || w.stage(t, pid) != from {
		t.Error(n, f.runs(t))
	}
}

func TestAutomations_ATestThatFinishes(t *testing.T) {
	a := assessmentSetup(t)
	f := automationsOf(t, a.h, a.id)
	stages := pipelineconfig.Defaults(uuid.MustParse(a.id)).Stages
	at := func() (stage string) {
		if err := a.h.pool.QueryRow(t.Context(), `SELECT stage_id FROM process_participations WHERE id=$1`, a.pid).Scan(&stage); err != nil {
			t.Fatal(err)
		}
		return stage
	}
	here := 0
	for stages[here].ID != at() {
		here++
	}
	f.rule(t, stages[here].ID, "test_finished", "auto", false)
	finishConsent(t, a)
	finishAnswers(t, a)
	if got := f.runs(t); got != "" {
		t.Fatal("it had not finished", got)
	}
	finishResponse(t, a.h.do(t, "POST", a.public+"/finish", "", "", nil))
	if n := f.act(t); n != 1 || at() != stages[here+1].ID || f.runs(t) != "test_finished:moved" {
		t.Error(n, at(), f.runs(t))
	}
}

func TestAutomations_SomebodyAppliesAndAnswersWhatIsWanted(t *testing.T) {
	const question, yes, no, some = "0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c41", "0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c42", "0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c43", "0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c44"
	for name, tc := range map[string]struct{ option, want string }{"what is wanted": {yes, "answers_wanted:moved"}, "another good one": {some, "answers_wanted:moved"}, "something else": {no, "answers_wanted:skipped:not_met"}} {
		t.Run(name, func(t *testing.T) {
			v, other := invitationSetup(t), invitationSetup(t)
			stages := pipelineconfig.Defaults(uuid.MustParse(v.id)).Stages
			f := automationsOf(t, v.h, v.id)
			f.rule(t, stages[0].ID, "answers_wanted", "auto", false)
			var raw []byte
			if err := v.h.pool.QueryRow(t.Context(), `SELECT fields FROM job_drafts WHERE id=$1`, v.id).Scan(&raw); err != nil {
				t.Fatal(err)
			}
			var document map[string]any
			if err := json.Unmarshal(raw, &document); err != nil {
				t.Fatal(err)
			}
			document["schema_version"] = 2
			document["fields"].(map[string]any)["screening_questions"] = []any{map[string]any{"id": question, "type": "single_choice_evaluated", "prompt": "¿Rolas turnos?", "correct_option_id": yes, "other_correct_option_ids": []any{some},
				"options": []any{map[string]any{"id": yes, "label": "Sí"}, map[string]any{"id": no, "label": "No"}, map[string]any{"id": some, "label": "A veces"}}}}
			fields, err := json.Marshal(document)
			if err != nil {
				t.Fatal(err)
			}
			f.exec(t, `UPDATE job_drafts SET fields=$2 WHERE id=$1`, v.id, fields)
			form, err := (participationRules{}).Screening(fields)
			if err != nil {
				t.Fatal(err)
			}
			if len(form.Questions) != 1 || strings.Contains(fmt.Sprintf("%+v", form), "correct") {
				t.Fatalf("%+v", form)
			}
			var sub string
			var cv, candidate uuid.UUID
			if err := v.h.pool.QueryRow(t.Context(), `SELECT u.cognito_sub,l.id,u.id FROM process_participations p JOIN users u ON u.id=p.candidate_id JOIN candidate_cv_library l ON l.candidate_id=u.id WHERE p.id=$1`, other.pid).Scan(&sub, &cv, &candidate); err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() {
				const mine = `(SELECT id FROM process_participations WHERE process_id=$1 AND candidate_id=$2)`
				if err := audittest.Delete(context.Background(), v.h.pool, `DELETE FROM audit_events WHERE entity_id IN `+mine, v.id, candidate); err != nil {
					t.Error(err)
				}
				for _, q := range []string{`DELETE FROM automation_runs WHERE participation_id IN ` + mine, `DELETE FROM participation_stage_history WHERE participation_id IN ` + mine,
					`DELETE FROM participation_idempotency WHERE process_id=$1 AND candidate_id=$2`, `DELETE FROM process_participations WHERE process_id=$1 AND candidate_id=$2`} {
					if _, err := v.h.pool.Exec(context.Background(), q, v.id, candidate); err != nil {
						t.Error(err)
					}
				}
			})
			jobs := draftstore.NewStore(v.h.pool, auditpostgres.NewAuditEventRepository())
			store := intakepg.NewStore(v.h.pool, auditpostgres.NewAuditEventRepository(), participationRules{}, jobs).WithStageEntryHook(entered{newPsychometricStageEntryHook(jobs)})
			if _, err := store.Apply(t.Context(), sub, uuid.MustParse(v.id), uuid.New(), intake.Request{CVID: cv, Revision: form.Revision, Answers: []intake.Answer{{QuestionID: question, OptionID: tc.option, HasOption: true}}}); err != nil {
				t.Fatal(err)
			}
			if n := f.act(t); n != 1 || f.runs(t) != tc.want {
				t.Error(n, f.runs(t))
			}
			var stage string
			if err := v.h.pool.QueryRow(t.Context(), `SELECT stage_id FROM process_participations WHERE process_id=$1 AND candidate_id=$2`, v.id, candidate).Scan(&stage); err != nil {
				t.Fatal(err)
			}
			if want := map[string]string{yes: stages[1].ID, some: stages[1].ID, no: stages[0].ID}[tc.option]; stage != want {
				t.Error(stage, want)
			}
		})
	}
}
