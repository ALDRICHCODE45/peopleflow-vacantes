//go:build integration

package main

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	boardstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/postgres/board"
	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	auditpostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftjson"
	submissionsstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/infrastructure/postgres"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// What happens on its own when the ten minutes of an answer are over (client-approval-v1 §2, §4).
func (w *portalWorld) effects(events auditport.AuditEventRepository) *submissionsstore.Effects {
	board := boardstore.NewStore(w.h.pool, events, movementContext{w.h.store}, nil, draftjson.Decode)
	return newClientAnswers(w.h.pool, board, events)
}

func (w *portalWorld) tick(t *testing.T) int {
	t.Helper()
	n, err := w.effects(auditpostgres.NewAuditEventRepository()).Tick(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	return n
}

// expire ends the ten minutes of every answer of the group.
func (w *portalWorld) expire(t *testing.T) {
	t.Helper()
	w.exec(t, `UPDATE client_submissions SET decided_at=decided_at-interval '11 minutes',effective_at=effective_at-interval '11 minutes' WHERE batch_id=$1 AND effective_at IS NOT NULL`, w.batch)
}

func (w *portalWorld) outcome(t *testing.T, submission string) map[string]any {
	t.Helper()
	var raw []byte
	if err := w.h.pool.QueryRow(t.Context(), `SELECT COALESCE(outcome,'null') FROM client_submissions WHERE id=$1`, submission).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func (w *portalWorld) recruiter(t *testing.T, method, path, body string, headers map[string]string) draftFlowResponse {
	t.Helper()
	return w.h.do(t, method, draftFlowV2Path+"/"+w.vacancy+path, body, w.actor.token, headers)
}

func (w *portalWorld) moveTo(t *testing.T, participation, stage string) {
	t.Helper()
	item := w.recruiter(t, "GET", "/participations/"+participation, "", nil)
	if r := w.recruiter(t, "POST", "/participations/"+participation+"/moves", `{"to_stage_id":"`+stage+`"}`, map[string]string{"If-Match": draftFlowObject(t, item.body)["etag"].(string)}); r.status != 200 {
		t.Fatalf("move %d %s", r.status, r.body)
	}
}

func TestClientAnswers_AnApprovalMovesTheCandidateAfterTheWindow(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	pid := w.participation(t, ids[0])
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	laura.ok(t, "PUT", "/submissions/"+ids[1]+"/answer", reject)
	awaiting := w.stage(t, pid)
	if n := w.tick(t); n != 0 || w.stage(t, pid) != awaiting {
		t.Fatalf("%d answers carried out inside the ten minutes", n)
	}
	w.expire(t)
	if n := w.tick(t); n != 2 {
		t.Fatalf("%d carried out, want 2", n)
	}
	want := w.stages[2].ID
	if awaiting != w.stages[1].ID || w.stage(t, pid) != want {
		t.Fatalf("from %s to %s, want %s", awaiting, w.stage(t, pid), want)
	}
	got := w.outcome(t, ids[0])
	if got["moved"] != true || got["from_stage_id"] != awaiting || got["to_stage_id"] != want || got["history_id"] == nil {
		t.Error(got)
	}
	// A rejection only informs: the candidate stays and nobody is discarded.
	rejected := w.participation(t, ids[1])
	if out := w.outcome(t, ids[1]); out["moved"] != false || out["reason"] != "rejected" || w.stage(t, rejected) != w.stages[1].ID {
		t.Error(out)
	}
	if n := w.tick(t); n != 0 {
		t.Errorf("%d carried out twice", n)
	}
	// The history of the candidate says that nobody of the team did it.
	r := w.recruiter(t, "GET", "/participations/"+pid+"/history", "", nil)
	if r.status != 200 {
		t.Fatalf("history %d %s", r.status, r.body)
	}
	items := draftFlowObject(t, r.body)["items"].([]any)
	editJSONEqual(t, items[len(items)-1].(map[string]any)["actor"], map[string]any{"kind": "system", "id": nil, "full_name": "Sistema"})
	if n := draftFlowAuditCount(t, w.h.pool, uuid.MustParse(pid), audit.EventSubmissionAdvanced); n != 1 {
		t.Errorf("%d advances recorded", n)
	}
	// The client's page knows that it can no longer change.
	draftFlowAssertCatalogError(t, laura.do(t, "PUT", "/submissions/"+ids[0]+"/answer", reject), 409, "answer_final")
	// Company-wide readers of the history accept a move without a person.
	// The delivery of this vacancy is counted at the stage the system moved them to.
	w.exec(t, `UPDATE job_draft_delivery_configs SET cutoff_stage_id=$2 WHERE draft_id=$1`, w.vacancy, want)
	period := "?from=" + time.Now().AddDate(0, 0, -7).Format("2006-01-02") + "&to=" + time.Now().Format("2006-01-02")
	for _, path := range []string{"/v2/me/company/metrics/summary" + period, "/v2/me/company/metrics/recruiters" + period, "/v2/me/company/audit-events"} {
		if r := w.h.do(t, "GET", path, "", w.actor.token, nil); r.status != 200 {
			t.Errorf("%s with a move of the system: %d %s", path, r.status, r.body)
		}
	}
}

// The recruiter chose to move the candidates: the approval counts, tells them once and moves nobody.
func TestClientAnswers_ASendThatDoesNotAdvance(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	w.exec(t, `UPDATE client_batches SET auto_advance=false WHERE id=(SELECT batch_id FROM client_submissions WHERE id=$1)`, ids[0])
	pid := w.participation(t, ids[0])
	awaiting := w.stage(t, pid)
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	laura.ok(t, "PUT", "/submissions/"+ids[1]+"/answer", reject)
	history := len(draftFlowObject(t, w.recruiter(t, "GET", "/participations/"+pid+"/history", "", nil).body)["items"].([]any))
	w.expire(t)
	if n := w.tick(t); n != 2 {
		t.Fatalf("%d carried out, want 2", n)
	}
	if out := w.outcome(t, ids[0]); out["moved"] != false || out["reason"] != "manual" || w.stage(t, pid) != awaiting {
		t.Errorf("%v in %s, want manual in %s", out, w.stage(t, pid), awaiting)
	}
	if out := w.outcome(t, ids[1]); out["reason"] != "rejected" {
		t.Error(out)
	}
	if n := len(draftFlowObject(t, w.recruiter(t, "GET", "/participations/"+pid+"/history", "", nil).body)["items"].([]any)); n != history {
		t.Errorf("%d steps in the history, want %d", n, history)
	}
	if n := draftFlowAuditCount(t, w.h.pool, uuid.MustParse(pid), audit.EventSubmissionAdvanced); n != 0 {
		t.Errorf("%d advances recorded", n)
	}
	draftFlowAssertCatalogError(t, w.recruiter(t, "POST", "/submissions/"+ids[0]+"/undo-advance", "", nil), 409, "undo_not_possible")
	if n := len(w.told(t)); n != 1 {
		t.Errorf("%d notices, want one", n)
	}
	// The recruiter sees how it was sent; the client does not.
	if got := draftFlowObject(t, w.recruiter(t, "GET", "/submissions/"+ids[0], "", nil).body); got["auto_advance"] != false {
		t.Errorf("auto_advance %v", got["auto_advance"])
	}
	if r := laura.do(t, "GET", "/submissions/"+ids[0], ""); strings.Contains(string(r.body), "auto_advance") {
		t.Errorf("the client learns it: %s", r.body)
	}
}

func TestClientAnswers_WhatStopsAnAdvanceKeepsTheAnswer(t *testing.T) {
	for reason, prepare := range map[string]func(*testing.T, *portalWorld, string){
		"already_moved": func(t *testing.T, w *portalWorld, pid string) { w.moveTo(t, pid, w.stages[2].ID) },
		"candidate_discarded": func(t *testing.T, w *portalWorld, pid string) {
			item := draftFlowObject(t, w.recruiter(t, "GET", "/participations/"+pid, "", nil).body)
			if r := w.recruiter(t, "POST", "/participations/"+pid+"/discard", `{"reason":{"group":"recruiter","key":"profile_mismatch"}}`, map[string]string{"If-Match": item["etag"].(string)}); r.status != 200 {
				t.Fatalf("discard %d %s", r.status, r.body)
			}
		},
		"next_is_placement": func(t *testing.T, w *portalWorld, pid string) {
			last := w.stages[len(w.stages)-2].ID
			for _, stage := range w.stages[2 : len(w.stages)-1] {
				w.moveTo(t, pid, stage.ID)
			}
			w.exec(t, `UPDATE client_submissions SET awaiting_stage_id=$2 WHERE participation_id=$1`, pid, last)
		},
		"vacancy_closed": func(t *testing.T, w *portalWorld, _ string) {
			w.exec(t, `UPDATE vacancy_processes SET status='closed',process_status='finished' WHERE id=$1`, w.vacancy)
		},
	} {
		t.Run(reason, func(t *testing.T) {
			w, laura, _, _, ids := twoReviewers(t)
			pid := w.participation(t, ids[0])
			laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
			prepare(t, w, pid)
			stage := w.stage(t, pid)
			w.expire(t)
			if n := w.tick(t); n != 1 {
				t.Fatalf("%d carried out", n)
			}
			if out := w.outcome(t, ids[0]); out["moved"] != false || out["reason"] != reason {
				t.Error(out)
			}
			if w.stage(t, pid) != stage {
				t.Error("the candidate moved anyway")
			}
			var status string
			if err := w.h.pool.QueryRow(t.Context(), `SELECT status FROM client_submissions WHERE id=$1`, ids[0]).Scan(&status); err != nil || status != "approved" {
				t.Error("the client's answer was lost", status, err)
			}
		})
	}
}

func TestClientAnswers_ManyInstancesMoveOnce(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	for _, id := range ids {
		laura.ok(t, "PUT", "/submissions/"+id+"/answer", approve)
	}
	w.expire(t)
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() {
			if _, err := w.effects(auditpostgres.NewAuditEventRepository()).Tick(t.Context()); err != nil {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	for _, id := range ids {
		pid := w.participation(t, id)
		if w.stage(t, pid) != w.stages[2].ID {
			t.Errorf("stage %s", w.stage(t, pid))
		}
		if n := draftFlowCount(t, w.h.pool, `SELECT count(*) FROM participation_stage_history WHERE participation_id=$1 AND actor_kind='system'`, pid); n != 1 {
			t.Errorf("%d moves of the system", n)
		}
	}
}

// onlyRefuses fails the audit of one candidate, as a broken row would.
type onlyRefuses struct {
	auditport.AuditEventRepository
	entity string
}

func (r onlyRefuses) Append(ctx context.Context, tx pgx.Tx, event audit.AuditEvent) error {
	if event.EntityID.String() == r.entity {
		return errors.New("refused")
	}
	return r.AuditEventRepository.Append(ctx, tx, event)
}

func TestClientAnswers_OneThatFailsNeitherMovesHalfwayNorBlocksTheRest(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	for _, id := range ids {
		laura.ok(t, "PUT", "/submissions/"+id+"/answer", approve)
	}
	w.expire(t)
	bad, good := w.participation(t, ids[0]), w.participation(t, ids[1])
	effects := w.effects(onlyRefuses{auditpostgres.NewAuditEventRepository(), bad})
	if n, err := effects.Tick(t.Context()); n != 1 || err == nil {
		t.Fatalf("%d carried out, %v", n, err)
	}
	if w.stage(t, bad) != w.stages[1].ID || w.outcome(t, ids[0]) != nil {
		t.Error("a failed advance left something behind")
	}
	if w.stage(t, good) != w.stages[2].ID {
		t.Error("the other one waited for it")
	}
	if n, err := effects.Tick(t.Context()); n != 0 || err != nil {
		t.Errorf("tried again at once: %d %v", n, err)
	}
	if w.tick(t) != 1 || w.stage(t, bad) != w.stages[2].ID {
		t.Error("it is never carried out")
	}
}

func TestClientAnswers_Undo(t *testing.T) {
	advanced := func(t *testing.T) (w *portalWorld, submission, pid string) {
		t.Helper()
		w, laura, _, _, ids := twoReviewers(t)
		laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
		w.expire(t)
		w.tick(t)
		return w, ids[0], w.participation(t, ids[0])
	}
	undo := func(t *testing.T, w *portalWorld, submission string) draftFlowResponse {
		t.Helper()
		return w.recruiter(t, "POST", "/submissions/"+submission+"/undo-advance", "", nil)
	}
	t.Run("goes back once and keeps the answer", func(t *testing.T) {
		w, submission, pid := advanced(t)
		for range 2 {
			r := undo(t, w, submission)
			if r.status != 200 || draftFlowObject(t, r.body)["status"] != "approved" {
				t.Fatalf("%d %s", r.status, r.body)
			}
		}
		if w.stage(t, pid) != w.stages[1].ID || w.outcome(t, submission)["reason"] != "undone" {
			t.Error(w.outcome(t, submission))
		}
		if n := draftFlowAuditCount(t, w.h.pool, uuid.MustParse(pid), audit.EventSubmissionAdvanceUndone); n != 1 {
			t.Errorf("%d undos recorded", n)
		}
		if w.tick(t) != 0 || w.stage(t, pid) != w.stages[1].ID {
			t.Error("the system moved the candidate again")
		}
	})
	for name, after := range map[string]func(*testing.T, *portalWorld, string){
		"moved on": func(t *testing.T, w *portalWorld, pid string) { w.moveTo(t, pid, w.stages[3].ID) },
		// Same stage as before, but somebody has worked on it since.
		"moved and returned": func(t *testing.T, w *portalWorld, pid string) {
			w.moveTo(t, pid, w.stages[3].ID)
			w.moveTo(t, pid, w.stages[2].ID)
		},
	} {
		t.Run(name, func(t *testing.T) {
			w, submission, pid := advanced(t)
			after(t, w, pid)
			stage := w.stage(t, pid)
			draftFlowAssertCatalogError(t, undo(t, w, submission), 409, "undo_not_possible")
			if w.stage(t, pid) != stage {
				t.Error("a refused undo moved the candidate")
			}
		})
	}
	t.Run("nothing to undo", func(t *testing.T) {
		w, _, _, _, ids := twoReviewers(t)
		draftFlowAssertCatalogError(t, undo(t, w, ids[0]), 409, "undo_not_possible")
		draftFlowAssertCatalogError(t, undo(t, w, uuid.NewString()), 404, "not_found")
	})
}

// The client answers at the very moment the recruiter takes the candidate back: both reach the row before either
// writes. Whatever wins, what each one was told is what is stored.
func TestClientAnswers_AnswerMeetsWithdrawal(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	hold, err := w.h.pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer hold.Rollback(context.Background())
	if _, err := hold.Exec(t.Context(), `SELECT 1 FROM client_submissions WHERE id=$1 FOR UPDATE`, ids[0]); err != nil {
		t.Fatal(err)
	}
	var answered, withdrawn draftFlowResponse
	var wg sync.WaitGroup
	wg.Go(func() { answered = laura.do(t, "PUT", "/submissions/"+ids[0]+"/answer", approve) })
	wg.Go(func() { withdrawn = w.recruiter(t, "POST", "/submissions/"+ids[0]+"/withdraw", "", nil) })
	for deadline := time.Now().Add(5 * time.Second); draftFlowCount(t, w.h.pool, `SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%client_submissions%'`) < 2; {
		if time.Now().After(deadline) {
			t.Error("the two never met")
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if err := hold.Commit(t.Context()); err != nil {
		t.Fatal(err)
	}
	wg.Wait()
	if withdrawn.status != 200 || (answered.status != 200 && answered.status != 409) {
		t.Fatalf("answer %d, withdrawal %d", answered.status, withdrawn.status)
	}
	w.expire(t)
	w.tick(t)
	if stage := w.stage(t, w.participation(t, ids[0])); stage != w.stages[1].ID {
		t.Error("a withdrawn candidate advanced")
	}
	for _, item := range laura.items(t) {
		if item["id"] == ids[0] && (item["status"] != "withdrawn" || item["candidate_role"] != nil) {
			t.Error(item)
		}
	}
}

// A person who is nobody never enters through the door of the system.
func TestBoardMutate_RefusesARequestWithoutAUser(t *testing.T) {
	w := newPortalWorld(t)
	board := boardstore.NewStore(w.h.pool, auditpostgres.NewAuditEventRepository(), movementContext{w.h.store}, nil, draftjson.Decode)
	err := board.Mutate(t.Context(), w.company.companyID, uuid.Nil, uuid.MustParse(w.vacancy), func(context.Context, *boardstore.Mutation) error {
		t.Error("a request without a user opened the board")
		return nil
	})
	if err == nil || strings.Contains(err.Error(), "SQLSTATE") {
		t.Errorf("refused with %v", err)
	}
}

// Undoing meets a person moving the same candidate, and another undo: they take turns, and the board ends where the last
// one that was allowed left it.
func TestClientAnswers_UndoMeetsAMove(t *testing.T) {
	wins := map[bool]int{}
	defer func() { t.Logf("the move won %d times, the undo %d", wins[true], wins[false]) }()
	for round := range 10 {
		w, laura, _, _, ids := twoReviewers(t)
		participation := w.participation(t, ids[0])
		laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
		w.expire(t)
		w.tick(t)
		etag := draftFlowObject(t, w.recruiter(t, "GET", "/participations/"+participation, "", nil).body)["etag"].(string)
		statuses := make([]int, 3)
		start := make(chan struct{})
		var group sync.WaitGroup
		for i := range statuses {
			group.Go(func() {
				<-start
				if i == 2 {
					statuses[i] = w.recruiter(t, "POST", "/participations/"+participation+"/moves", `{"to_stage_id":"`+w.stages[3].ID+`"}`, map[string]string{"If-Match": etag}).status
					return
				}
				statuses[i] = w.recruiter(t, "POST", "/submissions/"+ids[0]+"/undo-advance", "", nil).status
			})
		}
		close(start)
		group.Wait()
		stage, reason := w.stage(t, participation), w.outcome(t, ids[0])["reason"]
		if statuses[2] != 200 && statuses[2] != 409 && statuses[2] != 412 {
			t.Fatalf("round %d: that was not a move: %v", round, statuses)
		}
		moved := statuses[2] == 200
		wins[moved]++
		undone := statuses[0] == 200 || statuses[1] == 200
		switch {
		case moved == undone:
			t.Fatalf("round %d: the move and the undo both won or both lost: %v", round, statuses)
		case moved && (stage != w.stages[3].ID || reason != nil):
			t.Fatalf("round %d: moved, but at %s with outcome %v", round, stage, reason)
		case undone && (stage != w.stages[1].ID || reason != "undone" || statuses[0] != 200 || statuses[1] != 200):
			t.Fatalf("round %d: undone, but at %s with outcome %v: %v", round, stage, reason, statuses)
		}
		var undos int
		if err := w.h.pool.QueryRow(t.Context(), `SELECT count(*) FROM audit_events WHERE event_type='SubmissionAdvanceUndone' AND entity_id=$1`, participation).Scan(&undos); err != nil || (undos == 1) != undone || undos > 1 {
			t.Fatalf("round %d: %d undos recorded, %v", round, undos, err)
		}
	}
}
