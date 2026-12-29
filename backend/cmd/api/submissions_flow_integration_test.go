//go:build integration

package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	auditpostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/checklist"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Sending candidates to a client through the real router and database (client-approval-v1 §3, §5.2).
type sendWorld struct {
	h                        *draftFlowHarness
	actor                    draftFlowActor
	vacancy, client, contact string
	stages                   []pipelineconfig.Stage
}

func newSendWorld(t *testing.T, h *draftFlowHarness, actor draftFlowActor) *sendWorld {
	t.Helper()
	vacancy := publicationFlowReady(t, h, actor)
	publicFlowPublish(t, h, vacancy, actor)
	return sendWorldFor(t, h, actor, vacancy)
}

func sendWorldFor(t *testing.T, h *draftFlowHarness, actor draftFlowActor, vacancy string) *sendWorld {
	t.Helper()
	w := &sendWorld{h: h, actor: actor, vacancy: vacancy, stages: pipelineconfig.Defaults(uuid.MustParse(vacancy)).Stages}
	if err := h.pool.QueryRow(t.Context(), `SELECT requester_id::text FROM job_drafts WHERE id=$1`, vacancy).Scan(&w.client); err != nil {
		t.Fatal(err)
	}
	w.contact = w.addContact(t, "laura@cliente.example", true)
	return w
}

func (w *sendWorld) addContact(t *testing.T, email string, decides bool) string {
	t.Helper()
	r := w.h.do(t, "POST", "/v2/me/company/clients/"+w.client+"/contacts", fmt.Sprintf(`{"full_name":"Laura Méndez","email":%q,"phone":null,"can_decide":%t}`, email, decides), w.actor.token, nil)
	if r.status != http.StatusCreated {
		t.Fatalf("contact %d %s", r.status, r.body)
	}
	return draftFlowObject(t, r.body)["id"].(string)
}

// seed adds an organic candidate at a stage; its submissions are cleaned before it.
func (w *sendWorld) seed(t *testing.T, stage int) string {
	t.Helper()
	pid := draftListCandidateSeed(t, w.h, w.vacancy, w.stages[stage].ID)
	w.cleanup(t, pid)
	return pid
}

func (w *sendWorld) cleanup(t *testing.T, pid string) {
	t.Helper()
	t.Cleanup(func() {
		if _, err := w.h.pool.Exec(context.Background(), `DELETE FROM interview_emails WHERE interview_id IN (SELECT id FROM interviews WHERE participation_id=$1)`, pid); err != nil {
			t.Error(err)
		}
		if _, err := w.h.pool.Exec(context.Background(), `DELETE FROM interview_links WHERE guest_id IN (SELECT id FROM interview_guests WHERE interview_id IN (SELECT id FROM interviews WHERE participation_id=$1))`, pid); err != nil {
			t.Error(err)
		}
		if _, err := w.h.pool.Exec(context.Background(), `DELETE FROM interview_guests WHERE interview_id IN (SELECT id FROM interviews WHERE participation_id=$1)`, pid); err != nil {
			t.Error(err)
		}
		if _, err := w.h.pool.Exec(context.Background(), `DELETE FROM interviews WHERE participation_id=$1`, pid); err != nil {
			t.Error(err)
		}
		if _, err := w.h.pool.Exec(context.Background(), `DELETE FROM client_submission_messages WHERE submission_id IN (SELECT id FROM client_submissions WHERE participation_id=$1)`, pid); err != nil {
			t.Error(err)
		}
		if _, err := w.h.pool.Exec(context.Background(), `DELETE FROM client_submission_views WHERE submission_id IN (SELECT id FROM client_submissions WHERE participation_id=$1)`, pid); err != nil {
			t.Error(err)
		}
		if _, err := w.h.pool.Exec(context.Background(), `DELETE FROM client_submissions WHERE participation_id=$1`, pid); err != nil {
			t.Error(err)
		}
	})
}

type sendBody map[string]any

func (w *sendWorld) body(pids ...string) sendBody {
	candidates := []any{}
	for _, pid := range pids {
		candidates = append(candidates, map[string]any{"participation_id": pid, "recruiter_note": "Su equipo la sigue.", "can_start": nil, "expected_salary": nil, "checklist": nil})
	}
	return sendBody{"batch_id": uuid.NewString(), "client_id": w.client, "contact_ids": []string{w.contact}, "message": "Laura, ya hablé con ellos.", "due_at": nil,
		"target_stage_id": nil, "consent_basis": "candidate_informed", "share": map[string]any{"cv": false, "salary": false, "contact": false}, "candidates": candidates}
}

func (w *sendWorld) send(t *testing.T, body sendBody) draftFlowResponse {
	t.Helper()
	raw, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	r := w.h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions", string(raw), w.actor.token, nil)
	draftFlowAssertNoStore(t, r)
	return r
}

func (w *sendWorld) mustSend(t *testing.T, body sendBody) []any {
	t.Helper()
	r := w.send(t, body)
	if r.status != http.StatusCreated {
		t.Fatalf("send %d %s", r.status, r.body)
	}
	return draftFlowObject(t, r.body)["submissions"].([]any)
}

// state is every row a refused send could have touched.
func (w *sendWorld) state(t *testing.T) string {
	t.Helper()
	var raw string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT jsonb_build_object(
 'participations',(SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM process_participations p WHERE process_id=$1),
 'history',(SELECT jsonb_agg(to_jsonb(h) ORDER BY h.id) FROM participation_stage_history h JOIN process_participations p ON p.id=h.participation_id WHERE p.process_id=$1),
 'batches',(SELECT count(*) FROM client_batches WHERE vacancy_id=$1),
 'recipients',(SELECT count(*) FROM client_batch_recipients r JOIN client_batches b ON b.id=r.batch_id WHERE b.vacancy_id=$1),
 'submissions',(SELECT count(*) FROM client_submissions WHERE vacancy_id=$1),
 'audit',(SELECT count(*) FROM audit_events WHERE vacancy_id=$1))::text`, w.vacancy).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	return raw
}

func (w *sendWorld) assertRejected(t *testing.T, r draftFlowResponse, want map[string]string) {
	t.Helper()
	draftFlowAssertCatalogError(t, r, 422, "send_validation_failed")
	got := map[string]string{}
	for _, raw := range draftFlowObject(t, r.body)["data"].(map[string]any)["items"].([]any) {
		item := raw.(map[string]any)
		got[item["participation_id"].(string)] = item["reason"].(string)
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("reasons %v, want %v", got, want)
	}
}

func (w *sendWorld) stage(t *testing.T, pid string) string {
	t.Helper()
	var stage string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT stage_id::text FROM process_participations WHERE id=$1`, pid).Scan(&stage); err != nil {
		t.Fatal(err)
	}
	return stage
}

func sendHarness(t *testing.T) (*draftFlowHarness, *draftFlowCompany, draftFlowActor) {
	t.Helper()
	h := newDraftFlowHarness(t)
	company, id, sub := draftFlowNewPrincipal(t, h.pool, "active")
	return h, company, h.actor(t, id, sub)
}

func TestSubmissionsSend_MovesEachToItsNextStageAndRecordsTheBatch(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	first, second := w.seed(t, 0), w.seed(t, 1)
	body := w.body(first, second)
	sent := w.mustSend(t, body)
	if len(sent) != 2 {
		t.Fatal(sent)
	}
	for pid, from := range map[string]int{first: 0, second: 1} {
		if got := w.stage(t, pid); got != w.stages[from+1].ID {
			t.Errorf("%s is at %s, want the stage after its own", pid, got)
		}
		var status, sentFrom, awaiting, consent, note string
		if err := h.pool.QueryRow(t.Context(), `SELECT status,sent_from_stage::text,awaiting_stage_id::text,consent_basis,recruiter_note FROM client_submissions WHERE participation_id=$1`, pid).Scan(&status, &sentFrom, &awaiting, &consent, &note); err != nil {
			t.Fatal(err)
		}
		if status != "sent" || sentFrom != w.stages[from].ID || awaiting != w.stages[from+1].ID || consent != "candidate_informed" || note != "Su equipo la sigue." {
			t.Error(status, sentFrom, awaiting, consent, note)
		}
		// It is the ordinary move: one history row by the recruiter and its own audit event.
		if n := draftFlowCount(t, h.pool, `SELECT count(*) FROM participation_stage_history WHERE participation_id=$1 AND actor_kind='recruiter' AND event_kind='move'`, pid); n != 1 {
			t.Errorf("history rows %d", n)
		}
		if n := draftFlowAuditCount(t, h.pool, uuid.MustParse(pid), "ParticipationMoved"); n != 1 {
			t.Errorf("move audit events %d", n)
		}
	}
	var message, recipient string
	if err := h.pool.QueryRow(t.Context(), `SELECT b.message,r.contact_id::text FROM client_batches b JOIN client_batch_recipients r ON r.batch_id=b.id WHERE b.id=$1`, body["batch_id"]).Scan(&message, &recipient); err != nil || message != "Laura, ya hablé con ellos." || recipient != w.contact {
		t.Fatal(message, recipient, err)
	}
	var metadata string
	if err := h.pool.QueryRow(t.Context(), `SELECT metadata::text FROM audit_events WHERE entity_id=$1 AND event_type='SubmissionSent'`, body["batch_id"]).Scan(&metadata); err != nil {
		t.Fatal(err)
	}
	for _, private := range []string{"candidate-private-sentinel", "equipo", "Laura"} {
		if strings.Contains(metadata, private) {
			t.Errorf("audit metadata carries %q: %s", private, metadata)
		}
	}
}

// What is not shared is not in the row, whoever reads it later.
func TestSubmissionsSend_StoresOnlyWhatTheRecruiterShares(t *testing.T) {
	for _, kind := range []string{"manual", "organic"} {
		t.Run(kind, func(t *testing.T) {
			f := newCandidateCVFixture(t, kind)
			var vacancy string
			if err := f.h.pool.QueryRow(t.Context(), `SELECT process_id::text FROM process_participations WHERE id=$1`, f.pid).Scan(&vacancy); err != nil {
				t.Fatal(err)
			}
			w := sendWorldFor(t, f.h, f.owner, vacancy)
			w.cleanup(t, f.pid.String())
			row := func() (values map[string]any, source, cv *string) {
				t.Helper()
				var raw []byte
				if err := f.h.pool.QueryRow(t.Context(), `SELECT disclosed,cv_source,cv_version_ref::text FROM client_submissions WHERE participation_id=$1 AND status='sent'`, f.pid).Scan(&raw, &source, &cv); err != nil {
					t.Fatal(err)
				}
				if err := json.Unmarshal(raw, &values); err != nil {
					t.Fatal(err)
				}
				return
			}
			body := w.body(f.pid.String())
			candidate := body["candidates"].([]any)[0].(map[string]any)
			candidate["can_start"] = "en 2 semanas"
			candidate["expected_salary"] = map[string]any{"amount": 3200000, "currency": "MXN", "period": "monthly"}
			w.mustSend(t, body)
			values, source, cv := row()
			for _, private := range []string{"salary", "phone", "email"} {
				if _, found := values[private]; found {
					t.Errorf("%s stored without being shared: %v", private, values)
				}
			}
			if source != nil || cv != nil {
				t.Error("CV referenced without being shared")
			}
			if values["full_name"] == "" || values["can_start"] != "en 2 semanas" {
				t.Error(values)
			}
			// An organic candidate's own current company stays private: the board never shows it either.
			if raw, _ := json.Marshal(values); strings.Contains(string(raw), "PRIVATE") {
				t.Errorf("private profile data disclosed: %s", raw)
			}

			if _, err := f.h.pool.Exec(t.Context(), `UPDATE client_submissions SET status='withdrawn' WHERE participation_id=$1`, f.pid); err != nil {
				t.Fatal(err)
			}
			body["batch_id"], body["consent_basis"] = uuid.NewString(), "explicit_consent"
			body["share"] = map[string]any{"cv": true, "salary": true, "contact": true}
			w.mustSend(t, body)
			values, source, cv = row()
			if values["salary"].(map[string]any)["amount"] != float64(3200000) || values["email"] == nil {
				t.Error(values)
			}
			want := map[string]string{"manual": "company", "organic": "candidate"}[kind]
			if source == nil || *source != want || cv == nil {
				t.Fatalf("cv %v %v, want source %s", source, cv, want)
			}
			table := map[string]string{"company": "company_candidate_cvs", "candidate": "candidate_cv_versions"}[want]
			if n := draftFlowCount(t, f.h.pool, `SELECT count(*) FROM `+pgx.Identifier{table}.Sanitize()+` WHERE id=$1`, *cv); n != 1 {
				t.Errorf("cv_version_ref does not point to %s", table)
			}
		})
	}
}

// The preview is what the send stores: same person, same words, and it leaves no trace.
func TestSubmissionsPreview_IsWhatTheSendStores(t *testing.T) {
	for _, kind := range []string{"manual", "organic"} {
		t.Run(kind, func(t *testing.T) {
			f := newCandidateCVFixture(t, kind)
			var vacancy string
			if err := f.h.pool.QueryRow(t.Context(), `SELECT process_id::text FROM process_participations WHERE id=$1`, f.pid).Scan(&vacancy); err != nil {
				t.Fatal(err)
			}
			w := sendWorldFor(t, f.h, f.owner, vacancy)
			w.cleanup(t, f.pid.String())
			before := w.state(t)
			path := draftFlowV2Path + "/" + vacancy + "/submissions/preview?participation_id="
			r := f.h.do(t, "GET", path+f.pid.String()+"&participation_id="+uuid.NewString()+"&participation_id="+f.pid.String(), "", f.owner.token, nil)
			if r.status != http.StatusOK {
				t.Fatalf("%d %s", r.status, r.body)
			}
			items := draftFlowObject(t, r.body)["items"].([]any)
			if len(items) != 1 {
				t.Fatalf("a foreign or repeated candidate appears: %s", r.body)
			}
			if w.state(t) != before {
				t.Error("the preview wrote something")
			}
			body := w.body(f.pid.String())
			body["share"] = map[string]any{"cv": true, "salary": false, "contact": true}
			w.mustSend(t, body)
			var raw []byte
			if err := f.h.pool.QueryRow(t.Context(), `SELECT disclosed FROM client_submissions WHERE participation_id=$1`, f.pid).Scan(&raw); err != nil {
				t.Fatal(err)
			}
			item := items[0].(map[string]any)
			editJSONEqual(t, item["disclosed"], draftFlowObject(t, raw))
			if item["has_cv"] != true || item["disclosed"].(map[string]any)["email"] == nil {
				t.Error(item)
			}
			for _, query := range []string{"", "x"} {
				if r := f.h.do(t, "GET", path+query, "", f.owner.token, nil); r.status != http.StatusBadRequest {
					t.Errorf("%q: %d", query, r.status)
				}
			}
		})
	}
}

func TestSubmissionsSend_AllOrNothing(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	ok, last, open := w.seed(t, 1), w.seed(t, len(w.stages)-2), w.seed(t, 1)
	w.mustSend(t, w.body(open))
	discarded := w.seed(t, 1)
	detail := h.do(t, "GET", draftFlowV2Path+"/"+w.vacancy+"/participations/"+discarded, "", actor.token, nil)
	if r := h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/participations/"+discarded+"/discard", `{"reason":{"group":"candidate","key":"unresponsive"},"comment":"No contesta","candidate_message":"Gracias por participar"}`, actor.token, map[string]string{"If-Match": draftFlowObject(t, detail.body)["etag"].(string)}); r.status != 200 {
		t.Fatalf("discard %d %s", r.status, r.body)
	}
	foreign := uuid.NewString()
	before := w.state(t)
	w.assertRejected(t, w.send(t, w.body(ok, last, open, discarded, foreign)), map[string]string{
		last: "placement", open: "submission_open", discarded: "discarded", foreign: "not_found",
	})
	if w.state(t) != before {
		t.Fatal("a refused batch changed something")
	}
}

// A column for the client's approval is where they wait for it: sending from there moves nobody, and the others go to their next.
func TestSubmissionsSend_StaysWhereTheClientIsWaitedFor(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	if _, err := h.pool.Exec(t.Context(), `INSERT INTO job_draft_process_settings (draft_id,version,settings,template_name) VALUES ($1,1,jsonb_build_object('schema_version',1,'columns',jsonb_build_object($2::text,jsonb_build_object('purpose','client_approval','max_days',null))),'Prueba') ON CONFLICT (draft_id) DO UPDATE SET version=job_draft_process_settings.version+1,settings=job_draft_process_settings.settings||EXCLUDED.settings`, w.vacancy, w.stages[1].ID); err != nil {
		t.Fatal(err)
	}
	there, before := w.seed(t, 1), w.seed(t, 0)
	if board := string(w.h.do(t, "GET", "/v2/me/company/job-drafts/"+w.vacancy+"/board", "", w.actor.token, nil).body); !strings.Contains(board, `"client_stage_ids":["`+w.stages[1].ID+`"]`) || strings.Contains(board, "approval_stage_ids") {
		t.Error("the board does not say where they wait for the client")
	}
	awaiting := map[string]any{}
	for _, sent := range w.mustSend(t, w.body(there, before)) {
		item := sent.(map[string]any)
		awaiting[item["participation_id"].(string)] = item["awaiting_stage_id"]
	}
	for _, pid := range []string{there, before} {
		if w.stage(t, pid) != w.stages[1].ID || awaiting[pid] != w.stages[1].ID {
			t.Errorf("%s is in %s and waits in %v, want %s", pid, w.stage(t, pid), awaiting[pid], w.stages[1].ID)
		}
	}
}

func TestSubmissionsSend_ExplicitStage(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 2)
	to := func(stage int) sendBody { b := w.body(pid); b["target_stage_id"] = w.stages[stage].ID; return b }
	before := w.state(t)
	w.assertRejected(t, w.send(t, to(len(w.stages)-1)), map[string]string{pid: map[bool]string{true: "placement", false: "stage_skip"}[len(w.stages)-1 == 3]})
	missing := w.body(pid)
	missing["target_stage_id"] = uuid.NewString()
	w.assertRejected(t, w.send(t, missing), map[string]string{pid: "invalid_stage"})
	if w.state(t) != before {
		t.Fatal("refused stages changed something")
	}
	// Staying is not a move: same version, no new history.
	version := func() (v int64) {
		if err := h.pool.QueryRow(t.Context(), `SELECT version FROM process_participations WHERE id=$1`, pid).Scan(&v); err != nil {
			t.Fatal(err)
		}
		return
	}
	at := version()
	sent := w.mustSend(t, to(2))[0].(map[string]any)
	if w.stage(t, pid) != w.stages[2].ID || version() != at || sent["awaiting_stage_id"] != w.stages[2].ID || sent["sent_from_stage_id"] != w.stages[2].ID {
		t.Fatalf("staying must not move: %v", sent)
	}
	if _, err := h.pool.Exec(t.Context(), `UPDATE client_submissions SET status='withdrawn' WHERE participation_id=$1`, pid); err != nil {
		t.Fatal(err)
	}
	w.mustSend(t, to(0))
	if w.stage(t, pid) != w.stages[0].ID || version() != at+1 {
		t.Fatal("going back is an ordinary move")
	}
}

func TestSubmissionsSend_ReplayAndReusedID(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	body := w.body(pid)
	first := w.send(t, body)
	after := w.state(t)
	again := w.send(t, body)
	if first.status != 201 || again.status != 201 || !reflect.DeepEqual(draftFlowObject(t, first.body), draftFlowObject(t, again.body)) || w.state(t) != after {
		t.Fatalf("retry %d %s, first %s", again.status, again.body, first.body)
	}
	other := w.body(pid)
	other["batch_id"], other["message"] = body["batch_id"], "Otro mensaje"
	draftFlowAssertCatalogError(t, w.send(t, other), 409, "batch_exists")

	_, foreignID, foreignSub := draftFlowNewPrincipal(t, h.pool, "active")
	foreign := newSendWorld(t, h, h.actor(t, foreignID, foreignSub))
	stolen := foreign.body(foreign.seed(t, 0))
	stolen["batch_id"] = body["batch_id"]
	untouched := foreign.state(t)
	r := foreign.send(t, stolen)
	draftFlowAssertCatalogError(t, r, 409, "batch_exists")
	if strings.Contains(string(r.body), pid) || foreign.state(t) != untouched || w.state(t) != after {
		t.Fatalf("a foreign id leaked or changed something: %s", r.body)
	}
}

func TestSubmissionsSend_Recipients(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	reader := w.addContact(t, "lector@cliente.example", false)
	gone := w.addContact(t, "baja@cliente.example", true)
	if r := h.do(t, "DELETE", "/v2/me/company/clients/"+w.client+"/contacts/"+gone, "", actor.token, nil); r.status != 204 {
		t.Fatal(r.status)
	}
	other := newSendWorld(t, h, actor)
	before := w.state(t)
	field := func(name string, contacts []string, code string) {
		t.Helper()
		body := w.body(pid)
		body["contact_ids"] = contacts
		r := w.send(t, body)
		draftFlowAssertCatalogError(t, r, 400, "validation_error")
		if !strings.Contains(string(r.body), `"contact_ids"`) || !strings.Contains(string(r.body), code) {
			t.Errorf("%s: %s", name, r.body)
		}
	}
	field("disabled", []string{w.contact, gone}, "invalid")
	field("another client's", []string{other.contact}, "invalid")
	field("nobody decides", []string{reader}, "no_decider")
	body := w.body(pid)
	body["client_id"], body["contact_ids"] = other.client, []string{other.contact}
	draftFlowAssertCatalogError(t, w.send(t, body), 404, "not_found")
	if w.state(t) != before {
		t.Fatal("refused recipients changed something")
	}
	body = w.body(pid)
	body["contact_ids"] = []string{w.contact, reader}
	w.mustSend(t, body)
}

func TestSubmissionsSend_ChecklistIsTheVacancysOwn(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	cid := uuid.NewString()
	saved := h.do(t, "PUT", draftFlowV2Path+"/"+w.vacancy+"/checklist", checklistFlowBody(cid, "[]"), actor.token, map[string]string{"If-Match": checklist.ETag(uuid.MustParse(w.vacancy), 0)})
	if saved.status != 200 {
		t.Fatalf("checklist %d %s", saved.status, saved.body)
	}
	if r := h.do(t, "PUT", draftFlowV2Path+"/"+w.vacancy+"/participations/"+pid+"/checklist-marks/"+cid, `{"verdict":"not_met","note":"Nota interna"}`, actor.token, nil); r.status != 200 {
		t.Fatalf("mark %d %s", r.status, r.body)
	}
	with := func(id string, note bool) sendBody {
		body := w.body(pid)
		body["candidates"].([]any)[0].(map[string]any)["checklist"] = []any{map[string]any{"id": id, "result": "met", "share_note": note}}
		return body
	}
	before := w.state(t)
	w.assertRejected(t, w.send(t, with(uuid.NewString(), false)), map[string]string{pid: "checklist_changed"})
	if w.state(t) != before {
		t.Fatal("an unknown criterion changed something")
	}
	for _, shared := range []bool{false, true} {
		w.mustSend(t, with(cid, shared))
		var raw []byte
		if err := h.pool.QueryRow(t.Context(), `UPDATE client_submissions SET status='withdrawn' WHERE participation_id=$1 AND status='sent' RETURNING checklist_snapshot`, pid).Scan(&raw); err != nil {
			t.Fatal(err)
		}
		var items []map[string]any
		if err := json.Unmarshal(raw, &items); err != nil || len(items) != 1 {
			t.Fatal(string(raw), err)
		}
		keys := []string{}
		for key := range items[0] {
			keys = append(keys, key)
		}
		slices.Sort(keys)
		if !reflect.DeepEqual(keys, []string{"id", "importance", "label", "note", "result"}) {
			t.Errorf("snapshot keys %v", keys)
		}
		// The recruiter's mark wins over what the browser computed.
		if items[0]["result"] != "not_met" || (items[0]["note"] == "Nota interna") != shared || (items[0]["note"] == nil) == shared {
			t.Errorf("shared=%t: %s", shared, raw)
		}
	}
}

func TestSubmissionsSend_ConcurrentSends(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	a, b := w.seed(t, 0), w.seed(t, 0)
	bodies := []sendBody{}
	for i := range 8 {
		if i%2 == 0 {
			bodies = append(bodies, w.body(a, b))
		} else {
			bodies = append(bodies, w.body(b, a))
		}
	}
	raws := make([]string, len(bodies))
	for i, body := range bodies {
		raw, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		raws[i] = string(raw)
	}
	statuses := make([]int, len(raws))
	var wg sync.WaitGroup
	for i := range raws {
		wg.Go(func() {
			statuses[i] = h.do(t, "POST", draftFlowV2Path+"/"+w.vacancy+"/submissions", raws[i], actor.token, nil).status
		})
	}
	wg.Wait()
	slices.Sort(statuses)
	if statuses[0] != 201 || statuses[1] != 422 || statuses[7] != 422 {
		t.Fatalf("exactly one send wins and nobody deadlocks: %v", statuses)
	}
	if n := draftFlowCount(t, h.pool, `SELECT count(*) FROM client_submissions WHERE vacancy_id=$1`, w.vacancy); n != 2 {
		t.Fatalf("%d submissions, want one per candidate", n)
	}
	if w.stage(t, a) != w.stages[1].ID || w.stage(t, b) != w.stages[1].ID {
		t.Fatal("candidates moved more than once")
	}
}

type refusingAudit struct {
	auditport.AuditEventRepository
	refuse string
}

func (r refusingAudit) Append(ctx context.Context, tx pgx.Tx, event audit.AuditEvent) error {
	if event.EventType == r.refuse {
		return errors.New("audit store down")
	}
	return r.AuditEventRepository.Append(ctx, tx, event)
}

// The last write of the batch fails after every candidate already moved: all of it must go back.
func TestSubmissionsSend_LastWriteFailsNothingRemains(t *testing.T) {
	h := newDraftFlowHarnessWithAudit(t, refusingAudit{auditpostgres.NewAuditEventRepository(), audit.EventSubmissionSent})
	_, id, sub := draftFlowNewPrincipal(t, h.pool, "active")
	w := newSendWorld(t, h, h.actor(t, id, sub))
	first, second := w.seed(t, 0), w.seed(t, 1)
	before := w.state(t)
	draftFlowAssertCatalogError(t, w.send(t, w.body(first, second)), 500, "internal_error")
	if w.state(t) != before {
		t.Fatal("a failed send left something behind")
	}
}

func TestSubmissionsSend_OnlyTheVacancyTeamOfAnOpenProcess(t *testing.T) {
	h, company, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	pid := w.seed(t, 0)
	before := w.state(t)
	outsiderID, outsiderSub := company.addUser(t, "recruiter")
	outsider := *w
	outsider.actor = h.actor(t, outsiderID, outsiderSub)
	draftFlowAssertCatalogError(t, outsider.send(t, w.body(pid)), 404, "not_found")
	_, foreignID, foreignSub := draftFlowNewPrincipal(t, h.pool, "active")
	outsider.actor = h.actor(t, foreignID, foreignSub)
	draftFlowAssertCatalogError(t, outsider.send(t, w.body(pid)), 404, "not_found")
	if w.state(t) != before {
		t.Fatal("refused senders changed something")
	}
	base := draftFlowV2Path + "/" + w.vacancy
	current := h.do(t, "GET", base+"/lifecycle", "", actor.token, nil)
	if r := h.do(t, "POST", base+"/lifecycle/close", `{"process":"finish","reason":"cancelled","reason_note":null}`, actor.token, map[string]string{"If-Match": current.header.Get("ETag"), "Idempotency-Key": uuid.NewString()}); r.status != 200 {
		t.Fatalf("close %d %s", r.status, r.body)
	}
	before = w.state(t)
	r := w.send(t, w.body(pid))
	if r.status != 409 || draftFlowObject(t, r.body)["code"] != "process_finished" || w.state(t) != before {
		t.Fatalf("a finished process sent: %d %s", r.status, r.body)
	}
}

func (w *sendWorld) seedManualWithEmail(t *testing.T, company *draftFlowCompany, stage int, email string) string {
	t.Helper()
	cc, cv, pid := uuid.New(), uuid.New(), uuid.NewString()
	ctx := t.Context()
	tag, err := w.h.pool.Exec(ctx, `INSERT INTO geo_countries(code,name_es,name_en) VALUES('US','Estados Unidos','United States') ON CONFLICT DO NOTHING`)
	if err != nil {
		t.Fatal(err)
	}
	if tag.RowsAffected() == 1 {
		t.Cleanup(func() { w.h.pool.Exec(context.Background(), `DELETE FROM geo_countries WHERE code='US'`) })
	}
	if _, err := w.h.pool.Exec(ctx, `INSERT INTO company_candidates(id,company_id,full_name,email,email_normalized,country_code,created_by) VALUES($1,$2,'Manual Match',$3,$3,'US',$4)`, cc, company.companyID, email, w.actor.userID); err != nil {
		t.Fatal(err)
	}
	key := strings.ReplaceAll(uuid.NewString()+uuid.NewString(), "-", "")
	if _, err := w.h.pool.Exec(ctx, `INSERT INTO company_candidate_cvs(id,company_id,company_candidate_id,storage_key,size,content_type,file_name) VALUES($1,$2,$3,$4,6,'application/pdf','cv.pdf')`, cv, company.companyID, cc, key); err != nil {
		t.Fatal(err)
	}
	if _, err := w.h.pool.Exec(ctx, `INSERT INTO process_participations(id,process_id,company_candidate_id,company_candidate_cv_id,stage_id,source,added_by,profile_snapshot,questions_snapshot,answers_snapshot) VALUES($1,$2,$3,$4,$5,'manual',$6,'{`+snapshot00061Fields+`,"professional_title":"Test"}','[]','[]')`, pid, w.vacancy, cc, cv, w.stages[stage].ID, w.actor.userID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		w.h.pool.Exec(context.Background(), `DELETE FROM participation_stage_history WHERE participation_id=$1`, pid)
		w.h.pool.Exec(context.Background(), `DELETE FROM process_participations WHERE id=$1`, pid)
		w.h.pool.Exec(context.Background(), `DELETE FROM company_candidate_cvs WHERE id=$1`, cv)
		w.h.pool.Exec(context.Background(), `DELETE FROM company_candidates WHERE id=$1`, cc)
	})
	w.cleanup(t, pid)
	return pid
}

func TestSubmissionsSend_OwnContact(t *testing.T) {
	h, company, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)

	setOrganicEmail := func(pid, email string) {
		t.Helper()
		if _, err := h.pool.Exec(t.Context(), `UPDATE users SET email=$1 WHERE id=(SELECT candidate_id FROM process_participations WHERE id=$2)`, email, pid); err != nil {
			t.Fatal(err)
		}
	}

	// Organic candidate with matching email (different case proves case-insensitivity).
	organic := w.seed(t, 1)
	setOrganicEmail(organic, "LAURA@Cliente.Example")

	// Manual candidate with matching email.
	manual := w.seedManualWithEmail(t, company, 1, "laura@cliente.example")

	// Both are refused with own_contact and nothing is written.
	before := w.state(t)
	w.assertRejected(t, w.send(t, w.body(organic, manual)), map[string]string{
		organic: "own_contact",
		manual:  "own_contact",
	})
	if w.state(t) != before {
		t.Fatal("a refused batch changed something")
	}

	// A corrected email also counts: organic with a random original but a correction that matches.
	corrected := w.seed(t, 1)
	if _, err := h.pool.Exec(t.Context(), `INSERT INTO company_candidate_corrections(company_id,user_id,corrections) SELECT $1,candidate_id,'{"email":"laura@cliente.example"}'::jsonb FROM process_participations WHERE id=$2`, company.companyID, corrected); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		h.pool.Exec(context.Background(), `DELETE FROM company_candidate_corrections WHERE user_id=(SELECT candidate_id FROM process_participations WHERE id=$1)`, corrected)
	})
	w.assertRejected(t, w.send(t, w.body(corrected)), map[string]string{corrected: "own_contact"})

	// Another contact of the same client that was NOT chosen does not refuse.
	_ = w.addContact(t, "otro@cliente.example", true)
	otro := w.seed(t, 1)
	setOrganicEmail(otro, "otro@cliente.example")
	w.mustSend(t, w.body(otro))

	// A + variant goes through: laura+test@ is a different address from laura@.
	plus := w.seed(t, 1)
	setOrganicEmail(plus, "laura+test@cliente.example")
	w.mustSend(t, w.body(plus))

	// The same candidates with another contact that does not match go through.
	safe := w.addContact(t, "seguro@cliente.example", true)
	body := w.body(organic, manual)
	body["contact_ids"] = []string{safe}
	w.mustSend(t, body)
	afterSent := w.state(t)

	// A retry of a send that went through still answers the first result.
	replay := w.send(t, body)
	if replay.status != 201 || w.state(t) != afterSent {
		t.Fatalf("replay %d %s", replay.status, replay.body)
	}
}

func TestSubmissionsSend_WhoMovesTheApproved(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	frozen := func(body map[string]any) (on bool) {
		t.Helper()
		if err := h.pool.QueryRow(t.Context(), `SELECT auto_advance FROM client_batches WHERE id=$1`, body["batch_id"]).Scan(&on); err != nil {
			t.Fatal(err)
		}
		return on
	}
	// Nothing said is today's behaviour, and saying it is the same request.
	usual := w.body(w.seed(t, 1))
	w.mustSend(t, usual)
	usual["auto_advance"] = true
	if r := w.send(t, usual); r.status != 201 || !frozen(usual) {
		t.Fatalf("the same send, said aloud: %d %s", r.status, r.body)
	}
	usual["auto_advance"] = false
	draftFlowAssertCatalogError(t, w.send(t, usual), 409, "batch_exists")

	manual := w.body(w.seed(t, 1))
	manual["auto_advance"] = false
	w.mustSend(t, manual)
	if r := w.send(t, manual); r.status != 201 || frozen(manual) {
		t.Fatalf("its retry: %d %s", r.status, r.body)
	}
	delete(manual, "auto_advance")
	draftFlowAssertCatalogError(t, w.send(t, manual), 409, "batch_exists")
}
