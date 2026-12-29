//go:build integration

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/clientportal"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// What the client sees of their vacancies (client-portal-v1 §3, §5, §8).

// shows sets what the vacancy lets its client see, as a vacancy from before templates has it.
func (w *portalWorld) shows(t *testing.T, vacancy, portal string) {
	t.Helper()
	w.exec(t, `INSERT INTO job_draft_process_settings(draft_id,version,settings) VALUES($1,1,jsonb_build_object('schema_version',1,'columns','{}'::jsonb,'client',jsonb_build_object('portal',$2::jsonb)))
 ON CONFLICT (draft_id) DO UPDATE SET settings=jsonb_set(job_draft_process_settings.settings,'{client,portal}',$2::jsonb)`, vacancy, portal)
}

const progressOnly = `{"progress":true,"people":false,"agreements":true,"documents":true,"times":false}`

func (w *portalWorld) named(t *testing.T, stage int, name string) string {
	t.Helper()
	pid := w.seed(t, stage)
	w.exec(t, `UPDATE users SET full_name=$2 WHERE id=(SELECT candidate_id FROM process_participations WHERE id=$1)`, pid, name)
	return pid
}

func (w *portalWorld) sends(t *testing.T, contacts []string, pids ...string) (batch string, submissions map[string]string) {
	t.Helper()
	body := w.body(pids...)
	body["contact_ids"] = contacts
	w.mustSend(t, body)
	batch, submissions = body["batch_id"].(string), map[string]string{}
	for _, pid := range pids {
		var id string
		if err := w.h.pool.QueryRow(t.Context(), `SELECT id::text FROM client_submissions WHERE batch_id=$1 AND participation_id=$2`, batch, pid).Scan(&id); err != nil {
			t.Fatal(err)
		}
		submissions[pid] = id
	}
	return
}

// visitor enters without having received anything: today a link belongs to a send, so it takes a session of somebody else.
func (w *portalWorld) visitor(t *testing.T, contact string) reviewer {
	t.Helper()
	who := w.reviewer(t, w.contact)
	w.exec(t, `UPDATE client_portal_sessions SET contact_id=$1 WHERE id=(SELECT id FROM client_portal_sessions ORDER BY id DESC LIMIT 1)`, contact)
	return who
}

// anotherClient is one of the same company.
func (w *portalWorld) anotherClient(t *testing.T) (id string) {
	t.Helper()
	other := publicationFlowReady(t, w.h, w.actor)
	w.exec(t, `INSERT INTO clients(company_id,requester_id) SELECT company_id,requester_id FROM job_drafts WHERE id=$1 ON CONFLICT DO NOTHING`, other)
	if err := w.h.pool.QueryRow(t.Context(), `SELECT requester_id::text FROM job_drafts WHERE id=$1`, other).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return
}

func (p reviewer) home(t *testing.T) map[string]any { t.Helper(); return p.ok(t, "GET", "/home", "") }

func (p reviewer) listed(t *testing.T, list string) (out []string) {
	t.Helper()
	for _, v := range p.home(t)[list].([]any) {
		out = append(out, v.(map[string]any)["id"].(string))
	}
	return
}

func (p reviewer) unseen(t *testing.T, why, vacancy string) {
	t.Helper()
	if got := p.listed(t, "vacancies"); len(got) != 0 {
		t.Errorf("%s: the home still has %v", why, got)
	}
	if r := p.do(t, "GET", "/vacancies/"+vacancy, ""); r.status != 404 {
		t.Errorf("%s: %d %s", why, r.status, r.body)
	}
}

func TestPortalVacancies_OnlyTheirs(t *testing.T) {
	w := newPortalWorld(t)
	laura := w.reviewer(t, w.contact)
	if got := laura.listed(t, "vacancies"); !reflect.DeepEqual(got, []string{w.vacancy}) {
		t.Fatalf("whoever receives candidates sees their vacancy: %v", got)
	}
	// Somebody else of the same client, who can enter and was not told of this vacancy.
	other := w.addContact(t, "otra@cliente.example", true)
	ana := w.visitor(t, other)
	ana.unseen(t, "not shared", w.vacancy)
	for _, id := range []string{uuid.NewString(), "nada"} {
		if r := laura.do(t, "GET", "/vacancies/"+id, ""); r.status != 404 {
			t.Errorf("%s: %d", id, r.status)
		}
	}
	// A draft is not a vacancy of anybody yet, even if it was shared.
	draft := publicationFlowReady(t, w.h, w.actor)
	w.exec(t, `UPDATE job_drafts SET requester_id=$2 WHERE id=$1`, draft, w.client)
	w.exec(t, `INSERT INTO vacancy_client_contacts(vacancy_id,contact_id,company_id,added_at) VALUES($1,$2,$3,now())`, draft, other, w.company.companyID)
	ana.unseen(t, "never published", draft)
	// The vacancy is not of this client any more: whoever was here has nothing to see.
	w.exec(t, `UPDATE job_drafts SET requester_id=NULL WHERE id=$1`, w.vacancy)
	laura.unseen(t, "not of this client", w.vacancy)
	w.exec(t, `UPDATE job_drafts SET requester_id=$2 WHERE id=$1`, w.vacancy, w.client)

	w.exec(t, `UPDATE vacancy_client_contacts SET removed_at=now() WHERE contact_id=$1`, w.contact)
	laura.unseen(t, "taken out", w.vacancy)
	if got := len(laura.items(t)); got != 2 {
		t.Errorf("what they received stays: %d", got)
	}
	// Receiving candidates again shares it again.
	w.sends(t, []string{w.contact}, w.seed(t, 0))
	if got := laura.listed(t, "vacancies"); len(got) != 1 {
		t.Errorf("after another send: %v", got)
	}
	var rows string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT count(*)||' '||count(removed_at)||' '||count(added_by) FROM vacancy_client_contacts WHERE vacancy_id=$1`, w.vacancy).Scan(&rows); err != nil || rows != "1 0 0" {
		t.Errorf("rows %q %v", rows, err)
	}
	w.exec(t, `UPDATE client_contacts SET disabled_at=now() WHERE id=$1`, w.contact)
	for _, path := range []string{"/home", "/vacancies/" + w.vacancy} {
		if r := laura.do(t, "GET", path, ""); r.status != 401 {
			t.Errorf("disabled %s: %d", path, r.status)
		}
	}
}

func TestPortalVacancies_FromBeforeShowNothingNew(t *testing.T) {
	w := newPortalWorld(t)
	w.exec(t, `UPDATE job_draft_process_settings SET settings=settings #- '{client,portal}' WHERE draft_id=$1`, w.vacancy)
	laura := w.reviewer(t, w.contact)
	home := laura.home(t)
	exactKeys(t, home, "waiting", "vacancies", "covered")
	waiting := exactKeys(t, home["waiting"], "people", "batches", "agreements")
	batch := exactKeys(t, waiting["batches"].([]any)[0], "id", "vacancy_title", "people", "due_at")
	if waiting["people"] != 2.0 || waiting["agreements"] != 0.0 || batch["people"] != 2.0 || batch["id"] != w.batch || batch["vacancy_title"] != "Backend Go" {
		t.Errorf("waiting %v", waiting)
	}
	if sent := laura.ok(t, "GET", "/batches", "")["items"].([]any)[0].(map[string]any); sent["vacancy_id"] != w.vacancy {
		t.Errorf("a send says which vacancy it is of: %v", sent)
	}
	vacancy := exactKeys(t, home["vacancies"].([]any)[0], "id", "title", "openings", "hired", "since", "target_date", "contact", "path")
	if vacancy["path"] != nil || vacancy["hired"] != nil || vacancy["openings"] != 2.0 || vacancy["title"] != "Backend Go" || vacancy["target_date"] != nil {
		t.Errorf("vacancy %v", vacancy)
	}
	contact := exactKeys(t, vacancy["contact"], "name", "email")
	var name, email string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT full_name,email FROM users WHERE id=$1`, w.actor.userID).Scan(&name, &email); err != nil || contact["name"] != name || contact["email"] != email {
		t.Errorf("contact %v, want %s %s (%v)", contact, name, email, err)
	}
	detail := exactKeys(t, laura.ok(t, "GET", "/vacancies/"+w.vacancy, ""), "id", "title", "openings", "hired", "since", "target_date", "contact", "path", "stops", "agreements", "documents", "times")
	for _, key := range []string{"path", "hired", "stops", "agreements", "documents", "times"} {
		if detail[key] != nil {
			t.Errorf("%s: %v", key, detail[key])
		}
	}
	// Answered: nothing waits for them any more.
	for _, item := range laura.items(t) {
		laura.ok(t, "PUT", "/submissions/"+item["id"].(string)+"/answer", approve)
	}
	if got := laura.home(t)["waiting"].(map[string]any); got["people"] != 0.0 || len(got["batches"].([]any)) != 0 {
		t.Errorf("answered: %v", got)
	}
}

func TestPortalVacancies_PathComesFromFacts(t *testing.T) {
	w := newPortalWorld(t)
	other := w.addContact(t, "otra@cliente.example", true)
	w.shows(t, w.vacancy, progressOnly)
	w.exec(t, `INSERT INTO vacancy_client_contacts(vacancy_id,contact_id,company_id,added_at) VALUES($1,$2,$3,now())`, w.vacancy, other, w.company.companyID)
	w.exec(t, `DELETE FROM client_submissions WHERE batch_id=$1`, w.batch)
	w.exec(t, `UPDATE process_participations SET stage_id=$2 WHERE process_id=$1`, w.vacancy, w.stages[1].ID)

	// Never presented: counted, and nobody says who they are.
	w.named(t, 0, "Nadia Nueva")
	w.named(t, 2, "Rita Revisada")
	w.named(t, 3, "Pedro Proceso")
	w.named(t, 4, "Hugo Contratado")
	gone := w.named(t, 0, "Dora Descartada")
	w.discards(t, gone)
	waits, liked, refused, back, hired, foreign := w.named(t, 0, "Wendy Espera"), w.named(t, 1, "Alma Aprobada"), w.named(t, 1, "Raúl Rechazado"), w.named(t, 0, "Rosa Retirada"), w.named(t, 1, "Clara Colocada"), w.named(t, 0, "Félix Ajeno")
	batch, sent := w.sends(t, []string{w.contact}, waits, liked, refused, back, hired, foreign)
	w.batch = batch
	laura, ana := w.reviewer(t, w.contact), w.visitor(t, other)
	laura.ok(t, "PUT", "/submissions/"+sent[liked]+"/answer", approve)
	laura.ok(t, "PUT", "/submissions/"+sent[hired]+"/answer", approve)
	laura.ok(t, "PUT", "/submissions/"+sent[refused]+"/answer", reject)
	if r := w.recruiter(t, "POST", "/submissions/"+sent[back]+"/withdraw", "", nil); r.status >= 300 {
		t.Fatalf("withdraw %d %s", r.status, r.body)
	}
	w.exec(t, `UPDATE process_participations SET stage_id=$2 WHERE id=$1`, hired, w.stages[4].ID)
	// Taken back, she went on by herself: she is where a name would show, and has none.
	w.exec(t, `UPDATE process_participations SET stage_id=$2 WHERE id=$1`, back, w.stages[3].ID)
	// It was sent to another client, when the vacancy was theirs.
	w.exec(t, `UPDATE client_submissions SET client_id=$2 WHERE id=$1`, sent[foreign], w.anotherClient(t))
	w.exec(t, `UPDATE users SET full_name='Otro Nombre' WHERE id=(SELECT candidate_id FROM process_participations WHERE id=$1)`, waits)

	detail := laura.ok(t, "GET", "/vacancies/"+w.vacancy, "")
	// Sending took Félix out of the first column: he is reviewed with Rita and the two of the world. Advancing are Pedro and
	// Rosa, by their column, and Alma.
	want := map[string]any{"searching": 1.0, "reviewing": 4.0, "with_you": 1.0, "advancing": 3.0, "hired": 2.0}
	if !reflect.DeepEqual(detail["path"], want) || detail["hired"] != 2.0 {
		t.Errorf("path %v hired %v", detail["path"], detail["hired"])
	}
	if home := laura.home(t)["vacancies"].([]any)[0].(map[string]any); !reflect.DeepEqual(home["path"], want) {
		t.Errorf("the home says %v", home["path"])
	}
	person := func(pid, name string, ids bool) map[string]any {
		out := map[string]any{"name": name, "title": nil, "interview_at": nil, "submission_id": nil, "batch_id": nil}
		if ids {
			out["submission_id"], out["batch_id"] = sent[pid], batch
		}
		return out
	}
	stops := func(ids bool) map[string]any {
		return map[string]any{"searching": nil, "reviewing": nil, "with_you": []any{person(waits, "Wendy Espera", ids)}, "advancing": []any{person(liked, "Alma Aprobada", ids)}, "hired": []any{person(hired, "Clara Colocada", ids)}}
	}
	if !reflect.DeepEqual(detail["stops"], stops(true)) {
		t.Errorf("stops %v", detail["stops"])
	}
	// Somebody of the same client who did not get that send knows their names, and cannot open them.
	if got := ana.ok(t, "GET", "/vacancies/"+w.vacancy, ""); !reflect.DeepEqual(got["path"], want) || !reflect.DeepEqual(got["stops"], stops(false)) {
		t.Errorf("for the other contact: %v", got)
	}
	if got := ana.home(t)["waiting"].(map[string]any); got["people"] != 0.0 {
		t.Errorf("nothing waits for the other contact: %v", got)
	}
}

func TestPortalVacancies_ColumnsOfTheVacancy(t *testing.T) {
	w := newPortalWorld(t)
	laura := w.reviewer(t, w.contact)
	w.exec(t, `DELETE FROM client_submissions WHERE batch_id=$1`, w.batch)
	w.shows(t, w.vacancy, progressOnly)
	own := uuid.NewString()
	var stages []map[string]string
	for _, s := range w.stages {
		stages = append(stages, map[string]string{"id": s.ID, "kind": s.Kind, "name": s.Name})
	}
	stages = append(stages, map[string]string{"id": own, "kind": "custom", "name": "Plática secreta"})
	config, _ := json.Marshal(map[string]any{"schema_version": 2, "stages": stages, "exit": map[string]string{"id": uuid.NewString(), "kind": "discarded", "name": "Fuera"}, "retired": []any{}})
	w.exec(t, `INSERT INTO job_draft_pipeline_configs(draft_id,version,configuration) VALUES($1,1,$2) ON CONFLICT (draft_id) DO UPDATE SET configuration=EXCLUDED.configuration`, w.vacancy, config)
	w.exec(t, `UPDATE process_participations SET stage_id=$2 WHERE process_id=$1`, w.vacancy, own)
	for purpose, stop := range map[string]string{`"client_interview"`: "advancing", `"client_approval"`: "reviewing", `"internal_validation"`: "reviewing", `null`: "reviewing"} {
		w.exec(t, `UPDATE job_draft_process_settings SET settings=jsonb_set(settings,'{columns}',jsonb_build_object($2::text,jsonb_build_object('purpose',$3::jsonb))) WHERE draft_id=$1`, w.vacancy, own, purpose)
		r := laura.do(t, "GET", "/vacancies/"+w.vacancy, "")
		if path := draftFlowObject(t, r.body)["path"].(map[string]any); path[stop] != 2.0 {
			t.Errorf("%s: %v", purpose, path)
		}
		if strings.Contains(string(r.body), "secreta") || strings.Contains(string(r.body), own) {
			t.Errorf("a column of the agency leaves: %s", r.body)
		}
	}
}

func TestPortalVacancies_InterviewOnlyIfTheyAreInvited(t *testing.T) {
	w := newPortalWorld(t)
	w.shows(t, w.vacancy, progressOnly)
	laura := w.reviewer(t, w.contact)
	var pid string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT participation_id::text FROM client_submissions WHERE batch_id=$1 ORDER BY position LIMIT 1`, w.batch).Scan(&pid); err != nil {
		t.Fatal(err)
	}
	at := func() any {
		t.Helper()
		return laura.ok(t, "GET", "/vacancies/"+w.vacancy, "")["stops"].(map[string]any)["with_you"].([]any)[0].(map[string]any)["interview_at"]
	}
	alone := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, tomorrow)), 201)
	w.aMinuteLater(t)
	if got := at(); got != nil {
		t.Errorf("one of the agency alone: %v", got)
	}
	w.exec(t, `WITH c AS (INSERT INTO client_contacts(id,company_id,client_id,full_name,email,email_normalized) VALUES(gen_random_uuid(),$2,$3,'Olga Otra','olga@otro.example','olga@otro.example') RETURNING id)
 INSERT INTO interview_guests(id,interview_id,kind,contact_id,created_at) SELECT gen_random_uuid(),$1,'contact',c.id,now()-interval '1 hour' FROM c`, alone.ID, w.company.companyID, w.anotherClient(t))
	if got := at(); got != nil {
		t.Errorf("with somebody of another client: %v", got)
	}
	theirs := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, inFiveDays).with(meeting{"guests": meeting{"contact_ids": []string{w.contact}}})), 201)
	if got := at(); got != nil {
		t.Errorf("before its invitation leaves: %v", got)
	}
	w.aMinuteLater(t)
	var starts time.Time
	if err := w.h.pool.QueryRow(t.Context(), `SELECT starts_at FROM interviews WHERE id=$1`, theirs.ID).Scan(&starts); err != nil {
		t.Fatal(err)
	}
	if got := at(); got != starts.UTC().Format(time.RFC3339) {
		t.Errorf("theirs: %v, want %s", got, starts)
	}
	w.exec(t, `UPDATE interviews SET status='cancelled',cancelled_at=now(),cancelled_by=scheduled_by WHERE id=$1`, theirs.ID)
	if got := at(); got != nil {
		t.Errorf("cancelled: %v", got)
	}
}

func TestPortalVacancies_PeopleWithoutTheirData(t *testing.T) {
	w := newPortalWorld(t)
	laura := w.reviewer(t, w.contact)
	w.exec(t, `DELETE FROM client_submissions WHERE batch_id=$1`, w.batch)
	w.exec(t, `UPDATE process_participations SET stage_id=$2 WHERE process_id=$1`, w.vacancy, w.stages[1].ID)
	w.shows(t, w.vacancy, `{"progress":true,"people":true,"agreements":true,"documents":true,"times":false}`)
	w.exec(t, `UPDATE job_drafts SET fields=convert_to(jsonb_set(convert_from(fields,'UTF8')::jsonb,'{fields,skills}','["Excel","Logística","SAP","Inglés","Rutas"]')::text,'UTF8') WHERE id=$1`, w.vacancy)
	w.exec(t, `INSERT INTO job_draft_checklists(draft_id,version,checklist) VALUES($1,1,$2) ON CONFLICT (draft_id) DO UPDATE SET checklist=EXCLUDED.checklist`, w.vacancy,
		`{"criteria":[{"id":"`+uuid.NewString()+`","kind":"skill","label":"Power BI","importance":"required","params":{"name":"Power BI"}}],"reminder_stage_ids":[]}`)
	profile := func(pid, body string) {
		t.Helper()
		w.exec(t, `UPDATE process_participations SET profile_snapshot=$2 WHERE id=$1`, pid, body)
	}
	const rest = `"location":null,"seniority":null,"education":{"highest_completed":null,"in_progress":null},"languages":[]`
	profile(w.named(t, 0, "Nadia Uno"), `{"professional_title":"Gerente de Compras en Bimbo","years_of_experience":"4.5","skills":["excel","COBOL","POWER BI","logistica"],`+rest+`}`)
	profile(w.named(t, 0, "Nadia Dos"), `{"professional_title":null,"years_of_experience":null,"skills":["Excel","Logística","SAP","Inglés","Rutas"],`+rest+`}`)
	stops := func() (map[string]any, string) {
		t.Helper()
		r := laura.do(t, "GET", "/vacancies/"+w.vacancy, "")
		if r.status != 200 {
			t.Fatalf("%d %s", r.status, r.body)
		}
		return draftFlowObject(t, r.body)["stops"].(map[string]any), string(r.body)
	}
	if got, _ := stops(); got["searching"] != nil || got["reviewing"] != nil {
		t.Fatalf("two people give themselves away: %v", got)
	}
	third := w.named(t, 0, "Nadia Tres")
	got, body := stops()
	if got["reviewing"] != nil || len(got["searching"].([]any)) != 3 {
		t.Fatalf("three people: %v", got)
	}
	want := []map[string]any{
		{"title": "Gerente de Compras", "years": "3-5", "skills": []any{"Excel", "Logística", "Power BI"}},
		{"title": nil, "years": nil, "skills": []any{"Excel", "Logística", "SAP", "Inglés"}},
		{"title": nil, "years": nil, "skills": []any{}},
	}
	for _, person := range want {
		found := false
		for _, item := range got["searching"].([]any) {
			found = found || reflect.DeepEqual(item, person)
		}
		if !found {
			t.Errorf("missing %v in %v", person, got["searching"])
		}
	}
	for _, private := range []string{"Bimbo", "COBOL", "Nadia", third, "private-"} {
		if strings.Contains(body, private) {
			t.Errorf("%s leaves: %s", private, body)
		}
	}
	// Never more than twelve, and the number is still the whole.
	for i := range 11 {
		w.named(t, 0, fmt.Sprintf("Nadia %d", i))
	}
	if got := laura.ok(t, "GET", "/vacancies/"+w.vacancy, ""); len(got["stops"].(map[string]any)["searching"].([]any)) != 12 || got["path"].(map[string]any)["searching"] != 14.0 {
		t.Errorf("fourteen people: %v", got)
	}
	// Without the switch of the platform nobody is shown, whatever the vacancy says.
	who, err := clientportal.NewStore(w.h.pool, nil, nil).Session(t.Context(), laura.session)
	if err != nil {
		t.Fatal(err)
	}
	off, err := newPortalVacancies(w.h.pool, false).Detail(t.Context(), who, uuid.MustParse(w.vacancy))
	if err != nil || off.Stops == nil || off.Stops.Searching != nil || off.Path.Searching != 14 {
		t.Errorf("switched off: %+v %v", off.Stops, err)
	}
	w.shows(t, w.vacancy, progressOnly)
	if got, _ := stops(); got["searching"] != nil {
		t.Errorf("without the setting: %v", got)
	}
	w.shows(t, w.vacancy, `{"progress":false,"people":true,"agreements":true,"documents":true,"times":false}`)
	if got := laura.ok(t, "GET", "/vacancies/"+w.vacancy, ""); got["stops"] != nil || got["path"] != nil {
		t.Errorf("people without progress: %v", got)
	}
}

func TestPortalVacancies_Times(t *testing.T) {
	w := newPortalWorld(t)
	w.shows(t, w.vacancy, `{"progress":false,"people":false,"agreements":true,"documents":true,"times":true}`)
	laura := w.reviewer(t, w.contact)
	times := func(name string, ours, yours float64) {
		t.Helper()
		if got := laura.ok(t, "GET", "/vacancies/"+w.vacancy, "")["times"]; !reflect.DeepEqual(got, map[string]any{"ours": ours, "yours": yours}) {
			t.Errorf("%s: %v, want %v and %v", name, got, ours, yours)
		}
	}
	// Published at 23:30 of Mexico City, that is already the next day in UTC; it ended ten days later.
	w.exec(t, `UPDATE vacancy_processes SET published_at='2026-03-02T05:30:00Z',status='closed',process_status='finished',closed_at='2026-03-11T18:00:00Z',process_finished_at='2026-03-12T18:00:00Z' WHERE id=$1`, w.vacancy)
	set := func(position int, sent, answered string) {
		t.Helper()
		w.exec(t, `UPDATE client_submissions SET created_at=$3::timestamptz,decided_at=$4::timestamptz,status=CASE WHEN $4::timestamptz IS NULL THEN 'sent' ELSE 'approved' END,decided_by_contact=CASE WHEN $4::timestamptz IS NULL THEN NULL ELSE $5::uuid END,effective_at=$4::timestamptz WHERE batch_id=$1 AND position=$2`, w.batch, position, sent, nullable(answered), w.contact)
	}
	set(0, "2026-03-03T18:00:00Z", "2026-03-06T18:00:00Z")
	set(1, "2026-03-05T18:00:00Z", "2026-03-08T18:00:00Z")
	times("two that overlap: from the 3rd to the 8th", 5, 5)
	set(1, "2026-03-06T15:00:00Z", "2026-03-06T23:00:00Z")
	times("answered the same day", 7, 3)
	set(1, "2026-03-07T04:00:00Z", "2026-03-07T07:00:00Z")
	times("sent on the 6th in Mexico City, answered after its midnight", 6, 4)
	set(1, "2026-03-09T18:00:00Z", "")
	times("one that waits until it ended", 5, 5)
	w.exec(t, `UPDATE process_participations SET discarded_at='2026-03-10T18:00:00Z',previous_stage_id=stage_id,stage_id=$2,reason_group='recruiter',reason_code='profile_mismatch' WHERE id=(SELECT participation_id FROM client_submissions WHERE batch_id=$1 AND position=1)`, w.batch, pipelineconfig.Defaults(uuid.MustParse(w.vacancy)).Exit.ID)
	times("discarded while they waited", 6, 4)
}

func nullable(text string) any {
	if text == "" {
		return nil
	}
	return text
}

func TestPortalVacancies_Covered(t *testing.T) {
	w := newPortalWorld(t)
	w.shows(t, w.vacancy, progressOnly)
	laura := w.reviewer(t, w.contact)
	finish := func(vacancy, closed string) {
		t.Helper()
		w.exec(t, `UPDATE vacancy_processes SET published_at='2026-03-02T18:00:00Z',status='closed',process_status='finished',closed_at=$2::timestamptz,process_finished_at=now() WHERE id=$1`, vacancy, closed)
	}
	w.seed(t, 4)
	finish(w.vacancy, "2026-04-05T18:00:00Z")
	home := laura.home(t)
	if len(home["vacancies"].([]any))+len(home["covered"].([]any)) != 0 || home["waiting"].(map[string]any)["people"] != 0.0 {
		t.Errorf("one of two hired is not covered, and nothing waits in what is over: %v", home)
	}
	if got := laura.ok(t, "GET", "/vacancies/"+w.vacancy, ""); got["hired"] != 1.0 {
		t.Errorf("it still opens: %v", got)
	}
	w.seed(t, 4)
	covered := laura.home(t)["covered"].([]any)
	if len(covered) != 1 || !reflect.DeepEqual(exactKeys(t, covered[0], "id", "title", "days"), map[string]any{"id": w.vacancy, "title": "Backend Go", "days": 34.0}) {
		t.Errorf("covered %v", covered)
	}
	w.shows(t, w.vacancy, `{"progress":false,"people":false,"agreements":true,"documents":true,"times":false}`)
	if got := laura.listed(t, "covered"); len(got) != 0 {
		t.Errorf("a vacancy that shows nothing: %v", got)
	}
}

// counted says how many questions a page makes to the database.
type counted struct{ n atomic.Int64 }

func (c *counted) TraceQueryStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryStartData) context.Context {
	c.n.Add(1)
	return ctx
}
func (*counted) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func TestPortalVacancies_TheHomeAsksTheSameForOneAsForMany(t *testing.T) {
	w := newPortalWorld(t)
	w.shows(t, w.vacancy, progressOnly)
	who, err := clientportal.NewStore(w.h.pool, nil, nil).Session(t.Context(), w.reviewer(t, w.contact).session)
	if err != nil {
		t.Fatal(err)
	}
	config, trace := w.h.pool.Config().Copy(), &counted{}
	config.ConnConfig.Tracer = trace
	pool, err := pgxpool.NewWithConfig(t.Context(), config)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	ask := func(want int) int64 {
		t.Helper()
		trace.n.Store(0)
		home, err := newPortalVacancies(pool, true).Home(t.Context(), who)
		if err != nil || len(home.Vacancies) != want {
			t.Fatalf("%d vacancies %v", len(home.Vacancies), err)
		}
		return trace.n.Load()
	}
	ask(1)
	one := ask(1)
	for range 2 {
		more := publicationFlowReady(t, w.h, w.actor)
		publicFlowPublish(t, w.h, more, w.actor)
		w.exec(t, `UPDATE job_drafts SET requester_id=$2 WHERE id=$1`, more, w.client)
		w.exec(t, `INSERT INTO vacancy_client_contacts(vacancy_id,contact_id,company_id,added_at) VALUES($1,$2,$3,now())`, more, w.contact, w.company.companyID)
		w.shows(t, more, progressOnly)
	}
	if many := ask(3); one == 0 || many != one {
		t.Errorf("%d questions for one vacancy and %d for three", one, many)
	}
}
