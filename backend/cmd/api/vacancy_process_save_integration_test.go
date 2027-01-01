//go:build integration

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/google/uuid"
)

// processCase is a published vacancy made from «Con visto bueno del cliente», with what was read of its process.
type processCase struct {
	*processWorld
	id   string
	read processRead
}

type processRead struct {
	processResponse
	Version string `json:"version"`
}

func newProcessCase(t *testing.T) *processCase {
	t.Helper()
	w := newProcessWorld(t)
	c := &processCase{processWorld: w, id: w.draftWithTemplate(t, w.createTemplate(t))}
	w.publish(t, c.id)
	t.Cleanup(func() {
		for _, table := range []string{"psychometric_invitations", "team_approvals", "participation_stage_history"} {
			_, _ = w.pool.Exec(context.Background(), `DELETE FROM `+table+` WHERE participation_id IN (SELECT id FROM process_participations WHERE process_id=$1)`, c.id)
		}
		_, _ = w.pool.Exec(context.Background(), `DELETE FROM process_participations WHERE process_id=$1`, c.id)
	})
	c.reload(t)
	return c
}

func (c *processCase) reload(t *testing.T) {
	t.Helper()
	r := c.getProcess(t, c.owner, c.id)
	if r.status != 200 {
		t.Fatalf("read: %d %s", r.status, r.body)
	}
	c.read = processRead{}
	if err := json.Unmarshal(r.body, &c.read); err != nil {
		t.Fatal(err)
	}
}

func (c *processCase) column(key string) *processtemplate.Column {
	i := slices.IndexFunc(c.read.Definition.Columns, func(column processtemplate.Column) bool { return column.Key == key })
	return &c.read.Definition.Columns[i]
}

func (c *processCase) without(key string) string {
	id := c.read.IDs[key]
	c.read.Definition.Columns = slices.DeleteFunc(c.read.Definition.Columns, func(column processtemplate.Column) bool { return column.Key == key })
	delete(c.read.IDs, key)
	delete(c.read.StepIDs, key)
	return id
}

func (c *processCase) send(t *testing.T, as draftFlowActor, method, path string, more map[string]any) draftFlowResponse {
	t.Helper()
	body := map[string]any{"version": c.read.Version, "definition": c.read.Definition, "ids": c.read.IDs, "step_ids": c.read.StepIDs}
	for key, value := range more {
		body[key] = value
	}
	encoded, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	return c.do(t, method, "/v2/me/company/job-drafts/"+c.id+"/process"+path, string(encoded), as.token, map[string]string{"Content-Type": "application/json"})
}

func (c *processCase) save(t *testing.T, more map[string]any) draftFlowResponse {
	t.Helper()
	return c.send(t, c.owner, "PUT", "", more)
}

func (c *processCase) want(t *testing.T, r draftFlowResponse, status int, code string) {
	t.Helper()
	if r.status != status || code != "" && !strings.Contains(string(r.body), `"code":"`+code+`"`) {
		t.Fatalf("want %d %s, got %d %s", status, code, r.status, r.body)
	}
}

func (c *processCase) count(t *testing.T, query string, args ...any) int {
	t.Helper()
	var n int
	if err := c.pool.QueryRow(context.Background(), query, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func (c *processCase) stageOf(t *testing.T, person uuid.UUID) string {
	t.Helper()
	var stage string
	if err := c.pool.QueryRow(context.Background(), `SELECT stage_id::text FROM process_participations WHERE id=$1`, person).Scan(&stage); err != nil {
		t.Fatal(err)
	}
	return stage
}

type impactAnswer struct {
	Moves []struct {
		From   struct{ ID, Name string }
		People []struct {
			ParticipationID string `json:"participation_id"`
			FullName        string `json:"full_name"`
		}
		To []string
	}
	NotApplicable     []touchedAnswer `json:"not_applicable"`
	Recovery          []struct{ To string }
	ApprovalsClosed   []touchedAnswer `json:"approvals_closed"`
	InterviewsMissing []touchedAnswer `json:"interviews_missing"`
	TouchesPeople     bool            `json:"touches_people"`
}

type touchedAnswer struct {
	Column string
	People []struct {
		ParticipationID string `json:"participation_id"`
	}
}

func (c *processCase) preview(t *testing.T, more map[string]any) impactAnswer {
	t.Helper()
	r := c.send(t, c.owner, "POST", "/preview", more)
	if r.status != 200 {
		t.Fatalf("preview: %d %s", r.status, r.body)
	}
	var out impactAnswer
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func sentProfile(t *testing.T) []byte {
	t.Helper()
	profile, err := emptyPsychometricProfile()
	if err != nil {
		t.Fatal(err)
	}
	return profile
}

func TestVacancyProcessSave_TheSameChangesNothing(t *testing.T) {
	c := newProcessCase(t)
	before := c.read.Version
	c.want(t, c.save(t, nil), 200, "")
	c.reload(t)
	if c.read.Version != before {
		t.Errorf("the version changed: %s to %s", before, c.read.Version)
	}
	if n := c.count(t, `SELECT count(*) FROM audit_events WHERE entity_id=$1 AND event_type='VacancyProcessChanged'`, c.id); n != 0 {
		t.Errorf("%d records of nothing", n)
	}
}

func TestVacancyProcessSave_WhatItsTemplateDidNotHave(t *testing.T) {
	c := newProcessCase(t)
	person := c.addPerson(t, c.id, c.read.IDs["screening"])
	text, days := "Revisa su CV", 4
	*c.column("screening") = processtemplate.Column{Key: "screening", Name: "Filtro", MaxDays: &days, Interview: &processtemplate.ColumnInterview{With: "recruiter", Minutes: 20, Mode: "phone"},
		Advance: &processtemplate.Advance{When: "interview_done", Mode: "propose"}, Notice: &processtemplate.Notice{To: "team", Text: text}}
	c.read.Definition.DeliveredIn = "screening_ok"
	impact := c.preview(t, nil)
	if !impact.TouchesPeople || len(impact.InterviewsMissing) != 1 || impact.InterviewsMissing[0].Column != "screening" || impact.InterviewsMissing[0].People[0].ParticipationID != person.String() {
		t.Errorf("whoever is there lacks the interview: %+v", impact)
	}
	c.want(t, c.save(t, nil), 409, "impact_confirmation_required")
	if c.stageOf(t, person) != c.read.IDs["screening"] {
		t.Error("somebody moved")
	}
	c.want(t, c.save(t, map[string]any{"confirm_impact": true}), 200, "")
	wrote := *c.column("screening")
	c.reload(t)
	got, _ := json.Marshal(c.column("screening"))
	want, _ := json.Marshal(wrote)
	if string(got) != string(want) || c.read.Definition.DeliveredIn != "screening_ok" {
		t.Errorf("\n%s\n%s\n%s", got, want, c.read.Definition.DeliveredIn)
	}
	// The template keeps being what it was.
	if n := c.count(t, `SELECT count(*) FROM process_templates WHERE company_id=$1 AND definition::text LIKE '%Filtro%'`, c.company); n != 0 {
		t.Error("the template changed")
	}
}

func TestVacancyProcessSave_AColumnWithPeople(t *testing.T) {
	c := newProcessCase(t)
	inside, other := c.addPerson(t, c.id, c.read.IDs["own_1"]), c.addPerson(t, c.id, c.read.IDs["screening"])
	out := c.addPerson(t, c.id, c.read.IDs["own_1"])
	c.discardPerson(t, c.id, out, c.read.IDs["own_1"])
	gone := c.without("own_1")
	impact := c.preview(t, nil)
	if len(impact.Moves) != 1 || impact.Moves[0].From.Name != "Validación interna" || len(impact.Moves[0].People) != 1 || impact.Moves[0].People[0].ParticipationID != inside.String() ||
		!slices.Equal(impact.Moves[0].To, []string{"new", "screening", "screening_ok", "own_2", "own_3", "in_process"}) || len(impact.Recovery) != 1 || impact.Recovery[0].To != "screening_ok" {
		t.Errorf("%+v", impact)
	}
	r := c.save(t, map[string]any{"confirm_impact": true})
	c.want(t, r, 409, "stage_occupied")
	if !strings.Contains(string(r.body), gone) || c.stageOf(t, inside) != gone {
		t.Errorf("%s", r.body)
	}
	move := func(to string) map[string]any {
		return map[string]any{"confirm_impact": true, "moves": []map[string]string{{"from": gone, "to": to}}}
	}
	for _, to := range []string{"placement", "own_1", "nada"} {
		c.want(t, c.save(t, move(to)), 422, "invalid_move")
	}
	c.want(t, c.save(t, map[string]any{"confirm_impact": true, "moves": []map[string]string{{"from": gone, "to": "new"}, {"from": c.read.IDs["screening"], "to": "new"}}}), 422, "invalid_move")
	// The column they are sent to sends the test to whoever arrives, and it is on.
	if _, err := c.pool.Exec(context.Background(), `INSERT INTO job_draft_psychometric_profiles(draft_id,version,profile) VALUES($1,1,jsonb_set(jsonb_set($2::jsonb,'{enabled}','true'),'{auto_send_stage_ids}',to_jsonb(ARRAY[$3::text])))`, c.id, sentProfile(t), c.read.IDs["in_process"]); err != nil {
		t.Fatal(err)
	}
	c.reload(t)
	c.without("own_1")
	if !c.column("in_process").Psychometric {
		t.Fatal("the column does not send the test")
	}
	mails := c.count(t, `SELECT count(*) FROM psychometric_invitations`)
	// Further than one column: the one they were in is not there any more.
	c.want(t, c.save(t, move("in_process")), 200, "")
	if c.stageOf(t, inside) != c.read.IDs["in_process"] || c.stageOf(t, other) != c.read.IDs["screening"] {
		t.Error("the wrong people moved")
	}
	if n := c.count(t, `SELECT count(*) FROM participation_stage_history WHERE participation_id=$1 AND event_kind='move' AND from_stage_id=$2 AND stage_id=$3 AND actor_id=$4 AND NOT hire AND NOT departure`, inside, gone, c.read.IDs["in_process"], c.ownerID); n != 1 {
		t.Errorf("%d moves in their history", n)
	}
	if n := c.count(t, `SELECT count(*) FROM audit_events WHERE entity_id=$1 AND event_type='ParticipationMoved'`, inside); n != 1 {
		t.Errorf("%d records of the move", n)
	}
	if n := c.count(t, `SELECT count(*) FROM audit_events WHERE entity_id=$1 AND event_type='VacancyProcessChanged' AND metadata->>'people_moved'='1' AND metadata->>'columns_removed'='1'`, c.id); n != 1 {
		t.Errorf("%d records of the process", n)
	}
	if n := c.count(t, `SELECT count(*) FROM psychometric_invitations`); n != mails {
		t.Error("the candidate was sent something")
	}
	c.reload(t)
	if len(c.read.IDs) != 7 || c.read.People["in_process"] != 1 {
		t.Errorf("%+v", c.read)
	}
	// Their board, their history and their recovery still open.
	board := c.do(t, "GET", "/v2/me/company/job-drafts/"+c.id+"/board", "", c.owner.token, nil)
	if board.status != 200 {
		t.Errorf("board: %d %s", board.status, board.body)
	}
	history := c.do(t, "GET", fmt.Sprintf("/v2/me/company/job-drafts/%s/participations/%s/history", c.id, inside), "", c.owner.token, nil)
	if history.status != 200 || !strings.Contains(string(history.body), gone) {
		t.Errorf("history: %d %s", history.status, history.body)
	}
}

// Another that takes the same key is another column, and the one that went away is still in the history.
func TestVacancyProcessSave_TheKeyIsNotTheColumn(t *testing.T) {
	c := newProcessCase(t)
	gone, second := c.without("own_1"), c.read.IDs["own_2"]
	purpose := "other"
	c.read.Definition.Columns = slices.Insert(c.read.Definition.Columns, 2, processtemplate.Column{Key: "own_1", Name: "Referencias", Purpose: &purpose})
	c.want(t, c.save(t, nil), 200, "")
	c.reload(t)
	if c.read.IDs["own_1"] == gone || c.column("own_1").Name != "Referencias" || c.read.IDs["own_2"] != second {
		t.Errorf("%+v", c.read.IDs)
	}
	if n := c.count(t, `SELECT count(*) FROM job_draft_pipeline_configs WHERE draft_id=$1 AND convert_from(configuration,'UTF8')::jsonb->'retired' @> $2::jsonb`, c.id, `[{"id":"`+gone+`"}]`); n != 1 {
		t.Error("the old one was forgotten")
	}
	// And two that change places are still themselves.
	i := slices.IndexFunc(c.read.Definition.Columns, func(column processtemplate.Column) bool { return column.Key == "own_2" })
	columns := c.read.Definition.Columns
	columns[i], columns[i+1] = columns[i+1], columns[i]
	names := map[string]string{c.read.IDs["own_2"]: "Visto bueno del cliente", c.read.IDs["own_3"]: "Entrevista con el cliente"}
	c.want(t, c.save(t, nil), 200, "")
	c.reload(t)
	for _, key := range []string{"own_2", "own_3"} {
		if c.column(key).Name != names[c.read.IDs[key]] {
			t.Errorf("%s is %s and should be %s", key, c.column(key).Name, names[c.read.IDs[key]])
		}
	}
}

func TestVacancyProcessSave_WhoMay(t *testing.T) {
	c := newProcessCase(t)
	c.column("screening").Name = "Filtro"
	c.want(t, c.send(t, c.recruiter, "PUT", "", nil), 404, "")
	c.want(t, c.send(t, c.recruiter, "POST", "/preview", nil), 404, "")
	c.want(t, c.send(t, c.stakeholder, "PUT", "", nil), 403, "")
	c.addTeamMember(t, c.id, c.recruiterID, "collaborator")
	for _, path := range []struct{ method, path string }{{"PUT", ""}, {"POST", "/preview"}} {
		c.want(t, c.send(t, c.recruiter, path.method, path.path, nil), 403, "process_edit_forbidden")
	}
	if _, err := c.pool.Exec(context.Background(), `UPDATE vacancy_assignment_functions SET ended_at=now(),end_cause='reassignment' WHERE draft_id=$1 AND ended_at IS NULL`, c.id); err != nil {
		t.Fatal(err)
	}
	if _, err := c.pool.Exec(context.Background(), `INSERT INTO vacancy_assignment_functions(id,assignment_id,draft_id,function,started_at,start_cause) SELECT $1,id,draft_id,'responsible',now(),'reassignment' FROM vacancy_assignments WHERE draft_id=$2 AND user_id=$3 AND ended_at IS NULL`, uuid.New(), c.id, c.recruiterID); err != nil {
		t.Fatal(err)
	}
	c.want(t, c.send(t, c.recruiter, "PUT", "", nil), 200, "")
}

func TestVacancyProcessSave_AFinishedOneIsOnlyRead(t *testing.T) {
	w := newProcessWorld(t)
	c := &processCase{processWorld: w, id: w.draftWithTemplate(t, w.createTemplate(t))}
	w.finish(t, c.id)
	c.reload(t)
	c.column("screening").Name = "Filtro"
	c.want(t, c.save(t, nil), 409, "process_finished")
}

func TestVacancyProcessSave_SomebodySavedBefore(t *testing.T) {
	c := newProcessCase(t)
	c.column("screening").Name = "Filtro"
	if _, err := c.pool.Exec(context.Background(), `UPDATE job_draft_substate_catalogs SET version=version+1 WHERE draft_id=$1`, c.id); err != nil {
		t.Fatal(err)
	}
	c.want(t, c.save(t, nil), 409, "vacancy_process_changed")
	c.reload(t)
	if c.column("screening").Name != "Screening" {
		t.Error("it was written")
	}
}

func TestVacancyProcessSave_Steps(t *testing.T) {
	c := newProcessCase(t)
	person := c.addPerson(t, c.id, c.read.IDs["in_process"])
	offer := c.read.StepIDs["in_process"]["Oferta"]
	if _, err := c.pool.Exec(context.Background(), `UPDATE process_participations SET substate_id=$2 WHERE id=$1`, person, offer); err != nil {
		t.Fatal(err)
	}
	column := c.column("in_process")
	steps := column.Steps
	column.Steps, c.read.StepIDs["in_process"] = []string{"Fecha de ingreso"}, map[string]string{"Fecha de ingreso": c.read.StepIDs["in_process"]["Fecha de ingreso"]}
	r := c.save(t, nil)
	c.want(t, r, 409, "substate_in_use")
	if !strings.Contains(string(r.body), offer) {
		t.Errorf("%s", r.body)
	}
	// With another name it is the same one, and whoever is in it stays.
	c.reload(t)
	c.column("in_process").Steps = append([]string{"Oferta final"}, steps[1:]...)
	c.read.StepIDs["in_process"]["Oferta final"] = offer
	delete(c.read.StepIDs["in_process"], "Oferta")
	c.want(t, c.save(t, nil), 200, "")
	c.reload(t)
	if c.read.StepIDs["in_process"]["Oferta final"] != offer || !slices.Equal(c.read.StepsInUse["in_process"], []string{"Oferta final"}) {
		t.Errorf("%+v %v", c.read.StepIDs, c.read.StepsInUse)
	}
}

// Each column has its own steps (column-questions-v1 §4): they are chosen there, left behind on moving, and go away with it.
func TestVacancyProcessSave_StepsOfAnyColumn(t *testing.T) {
	c := newProcessCase(t)
	person := c.addPerson(t, c.id, c.read.IDs["own_1"])
	c.column("own_1").Steps, c.column("screening").Steps, c.column("screening").Space = []string{"No contesta", "Le interesa"}, []string{"No contesta"}, 120
	c.want(t, c.save(t, nil), 200, "")
	c.reload(t)
	mine, theirs := c.read.StepIDs["own_1"]["No contesta"], c.read.StepIDs["screening"]["No contesta"]
	if mine == "" || theirs == "" || mine == theirs || c.column("screening").Space != 120 {
		t.Fatalf("%+v", c.read.StepIDs)
	}
	item := "/v2/me/company/job-drafts/" + c.id + "/participations/" + person.String()
	step := func(id string) draftFlowResponse {
		read := draftFlowObject(t, c.do(t, "GET", item, "", c.owner.token, nil).body)
		return c.do(t, "POST", item+"/substate", `{"substate_id":"`+id+`"}`, c.owner.token, map[string]string{"If-Match": read["etag"].(string), "Content-Type": "application/json"})
	}
	c.want(t, step(theirs), 409, "step_of_another_column")
	c.want(t, step(mine), 200, "")
	board := c.do(t, "GET", "/v2/me/company/job-drafts/"+c.id+"/board", "", c.owner.token, nil)
	if !strings.Contains(string(board.body), `{"id":"`+mine+`","name":"No contesta","stage_id":"`+c.read.IDs["own_1"]+`"}`) {
		t.Errorf("the board says the column of each step: %d %.600s", board.status, board.body)
	}
	// The column goes away with somebody in one of its steps: they are moved, and their history says which one it was.
	c.reload(t)
	if !slices.Equal(c.read.StepsInUse["own_1"], []string{"No contesta"}) {
		t.Errorf("%+v", c.read.StepsInUse)
	}
	gone := c.without("own_1")
	c.want(t, c.save(t, map[string]any{"confirm_impact": true, "moves": []map[string]string{{"from": gone, "to": "screening"}}}), 200, "")
	if c.stageOf(t, person) != c.read.IDs["screening"] || c.count(t, `SELECT count(*) FROM process_participations WHERE id=$1 AND substate_id IS NULL`, person) != 1 ||
		c.count(t, `SELECT count(*) FROM participation_stage_history WHERE participation_id=$1 AND event_kind='substate' AND from_substate_name='No contesta' AND to_substate_id IS NULL`, person) != 1 {
		t.Error("they start without a step, and nothing is forgotten")
	}
}

// The pages from before go on writing the shape of before while they are changed (§4.3).
func TestVacancyProcessSave_StepsAsBefore(t *testing.T) {
	c := newProcessCase(t)
	steps, ids := c.column("in_process").Steps, c.read.StepIDs["in_process"]
	c.column("in_process").Steps, c.read.Definition.Substates = nil, append(slices.Clone(steps), "Alta en nómina")
	body, err := json.Marshal(map[string]any{"version": c.read.Version, "definition": c.read.Definition, "ids": c.read.IDs, "step_ids": ids})
	if err != nil {
		t.Fatal(err)
	}
	c.want(t, c.do(t, "PUT", "/v2/me/company/job-drafts/"+c.id+"/process", string(body), c.owner.token, map[string]string{"Content-Type": "application/json"}), 200, "")
	c.reload(t)
	if got := c.column("in_process").Steps; len(got) != len(steps)+1 || len(c.read.Definition.Substates) != 0 || c.read.StepIDs["in_process"]["Oferta"] != ids["Oferta"] {
		t.Errorf("%v %+v", got, c.read.StepIDs)
	}
}

// What a column asks of the team happens to whoever arrives; and it stops being asked when the column does not ask any more.
func TestVacancyProcessSave_Approvals(t *testing.T) {
	c := newProcessCase(t)
	inside := c.addPerson(t, c.id, c.read.IDs["own_3"])
	c.column("own_1").Approval = &processtemplate.Approval{Mode: "auto", Days: 2}
	gone := c.without("own_3")
	c.want(t, c.save(t, map[string]any{"confirm_impact": true, "moves": []map[string]string{{"from": gone, "to": "own_1"}}}), 200, "")
	waiting := `SELECT count(*) FROM team_approvals WHERE participation_id=$1 AND status='waiting'`
	if n := c.count(t, waiting, inside); n != 1 {
		t.Fatalf("%d questions for whoever arrived", n)
	}
	c.reload(t)
	c.column("own_1").Approval = nil
	impact := c.preview(t, nil)
	if len(impact.ApprovalsClosed) != 1 || impact.ApprovalsClosed[0].Column != "own_1" || c.count(t, waiting, inside) != 1 {
		t.Errorf("%+v", impact)
	}
	c.want(t, c.save(t, map[string]any{"confirm_impact": true}), 200, "")
	if n := c.count(t, waiting, inside); n != 0 {
		t.Error("it is still asked")
	}
}

func TestVacancyProcessSave_WhereTheDeliveryCounts(t *testing.T) {
	c := newProcessCase(t)
	// Three were promised, and three already passed by «Screening OK».
	for range 3 {
		c.addPerson(t, c.id, c.read.IDs["screening_ok"])
	}
	c.read.Definition.DeliveredIn = "screening_ok"
	c.want(t, c.save(t, map[string]any{"confirm_impact": true}), 409, "fulfillment_confirmation_required")
	c.reload(t)
	if c.read.Definition.DeliveredIn != "own_2" {
		t.Errorf("it was written: %s", c.read.Definition.DeliveredIn)
	}
}

func TestVacancyProcessSave_WhatDoesNotHold(t *testing.T) {
	c := newProcessCase(t)
	c.column("screening").Name = ""
	c.want(t, c.save(t, nil), 400, "validation_error")
	c.reload(t)
	c.read.IDs["own_1"] = uuid.NewString()
	c.want(t, c.save(t, nil), 400, "invalid_request")
	c.reload(t)
	c.want(t, c.save(t, map[string]any{"otra": 1}), 400, "invalid_request")
	c.want(t, c.save(t, map[string]any{"version": nil}), 400, "invalid_request")
	// What the vacancy asks and requires is changed elsewhere, whatever comes here.
	c.read.Definition.Questions, c.read.Definition.Delivery = json.RawMessage(`[{"id":"`+uuid.NewString()+`","type":"open","prompt":"¿?"}]`), nil
	c.want(t, c.save(t, nil), 200, "")
	c.reload(t)
	if string(c.read.Definition.Questions) != "[]" || c.read.Definition.Delivery == nil {
		t.Errorf("%s %+v", c.read.Definition.Questions, c.read.Definition.Delivery)
	}
}

// The addresses from before change the same process, so they ask for the same permission (S3): a colleague of the team only reads.
func TestVacancyProcessSave_TheOldAddressesAskForTheSame(t *testing.T) {
	c := newProcessCase(t)
	c.addTeamMember(t, c.id, c.recruiterID, "collaborator")
	base := "/v2/me/company/job-drafts/" + c.id
	pipeline := c.do(t, "GET", base+"/pipeline", "", c.recruiter.token, nil)
	substates := c.do(t, "GET", base+"/pipeline/substates", "", c.recruiter.token, nil)
	if pipeline.status != 200 || substates.status != 200 {
		t.Fatalf("a colleague reads them: %d %d", pipeline.status, substates.status)
	}
	columns := `{"stages":[{"name":"Una"}],"exit":{"name":"Fuera"}}`
	for _, one := range []struct{ method, path, body, tag string }{
		{"PUT", "/pipeline", columns, pipeline.header.Get("ETag")},
		{"POST", "/pipeline/preview", columns, ""},
		{"PUT", "/pipeline/substates", `{"substates":[]}`, substates.header.Get("ETag")},
		{"PUT", "/automations/" + c.read.IDs["own_2"] + "/advance", `{"version":1,"enabled":false}`, ""},
	} {
		headers := map[string]string{"Content-Type": "application/json"}
		if one.tag != "" {
			headers["If-Match"] = one.tag
		}
		c.want(t, c.do(t, one.method, base+one.path, one.body, c.recruiter.token, headers), 403, "process_edit_forbidden")
	}
	// What is not the process stays as it was for them.
	if r := c.do(t, "GET", base+"/pipeline/delivery", "", c.recruiter.token, nil); r.status != 200 {
		t.Errorf("delivery: %d", r.status)
	}
	var template string
	if err := c.pool.QueryRow(context.Background(), `SELECT id::text FROM process_templates WHERE company_id=$1 AND archived_at IS NULL LIMIT 1`, c.company).Scan(&template); err != nil {
		t.Fatal(err)
	}
	draft := c.draft(t)
	c.addTeamMember(t, draft, c.recruiterID, "collaborator")
	c.want(t, c.do(t, "PUT", "/v2/me/company/job-drafts/"+draft+"/process-template", `{"template_id":"`+template+`"}`, c.recruiter.token, map[string]string{"Content-Type": "application/json"}), 403, "process_edit_forbidden")
}

// Somebody added further on never went through the columns before, and that is not something that an edit does to them.
func TestVacancyProcessSave_OnlyWhatTheEditPutsBehindThem(t *testing.T) {
	c := newProcessCase(t)
	person := c.addPerson(t, c.id, c.read.IDs["own_1"])
	marks := `SELECT count(*) FROM participation_stage_history WHERE participation_id=$1 AND event_kind='not_applicable'`
	c.column("screening").Name = "Filtro"
	if impact := c.preview(t, nil); impact.TouchesPeople || len(impact.NotApplicable) != 0 {
		t.Errorf("a new name touches nobody: %+v", impact)
	}
	if r := c.save(t, nil); r.status != 200 || c.count(t, marks, person) != 0 {
		t.Errorf("%d %s", r.status, r.body)
	}
	c.reload(t)
	// The column that comes before them now does not apply, and only that one.
	columns := c.read.Definition.Columns
	from, to := slices.IndexFunc(columns, func(one processtemplate.Column) bool { return one.Key == "own_3" }), slices.IndexFunc(columns, func(one processtemplate.Column) bool { return one.Key == "own_1" })
	moved := columns[from]
	c.read.Definition.Columns = slices.Insert(slices.Delete(columns, from, from+1), to, moved)
	impact := c.preview(t, nil)
	if !impact.TouchesPeople || len(impact.NotApplicable) != 1 || impact.NotApplicable[0].Column != "own_3" || impact.NotApplicable[0].People[0].ParticipationID != person.String() {
		t.Errorf("%+v", impact)
	}
	if r := c.save(t, map[string]any{"confirm_impact": true}); r.status != 200 || c.count(t, marks, person) != 1 {
		t.Errorf("%d %s", r.status, r.body)
	}
}
