//go:build integration

package main

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/google/uuid"
)

type processWorld struct {
	*draftFlowHarness
	company     uuid.UUID
	ownerID     uuid.UUID
	recruiterID uuid.UUID
	owner       draftFlowActor
	recruiter   draftFlowActor
	stakeholder draftFlowActor
	fixture     *draftFlowCompany
}

func newProcessWorld(t *testing.T) *processWorld {
	t.Helper()
	h := newDraftFlowHarness(t)
	company := draftFlowNewCompany(t, h.pool, "active")
	ownerID, ownerSub := company.addUser(t, "owner")
	recruiterID, recruiterSub := company.addUser(t, "recruiter")
	stakeholderID, stakeholderSub := company.addUser(t, "stakeholder")
	return &processWorld{
		draftFlowHarness: h,
		company:          company.companyID,
		ownerID:          ownerID,
		recruiterID:      recruiterID,
		owner:            h.actor(t, ownerID, ownerSub),
		recruiter:        h.actor(t, recruiterID, recruiterSub),
		stakeholder:      h.actor(t, stakeholderID, stakeholderSub),
		fixture:          company,
	}
}

func (w *processWorld) draft(t *testing.T) string {
	t.Helper()
	r := w.do(t, "POST", draftFlowV2Path, draftFlowMinimalCreate, w.owner.token,
		map[string]string{"Content-Type": "application/json", "Idempotency-Key": uuid.NewString()})
	if r.status != 201 {
		t.Fatalf("create draft: %d %s", r.status, r.body)
	}
	return draftFlowObject(t, r.body)["id"].(string)
}

func (w *processWorld) publish(t *testing.T, id string) {
	t.Helper()
	if _, err := w.pool.Exec(context.Background(),
		`INSERT INTO vacancy_processes(id,company_id,status,published_at,published_by) VALUES($1,$2,'published',now(),$3)`,
		id, w.company, w.ownerID); err != nil {
		t.Fatal(err)
	}
}

func (w *processWorld) finish(t *testing.T, id string) {
	t.Helper()
	w.publish(t, id)
	if _, err := w.pool.Exec(context.Background(),
		`UPDATE vacancy_processes SET status='closed',closed_at=now(),lifecycle_version=2,process_status='finished',process_finished_at=now() WHERE id=$1`, id); err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(context.Background(),
		`INSERT INTO vacancy_lifecycle_events(id,process_id,lifecycle_version,action,actor_id,actor_name,created_at)
		 VALUES($1,$2,2,'finish_process',$3,'Test Owner',now())`,
		uuid.New(), id, w.ownerID); err != nil {
		t.Fatal(err)
	}
}

func (w *processWorld) addPerson(t *testing.T, id, stageID string) uuid.UUID {
	t.Helper()
	pid := uuid.Must(uuid.NewV7())
	candidate := uuid.Must(uuid.NewV7())
	cv := uuid.Must(uuid.NewV7())
	if _, err := w.pool.Exec(context.Background(),
		`INSERT INTO users(id,cognito_sub,email,full_name,user_type) VALUES($1,$2,$3,'Test Person','candidate')`,
		candidate, uuid.NewString(), uuid.NewString()+"@example.test"); err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(context.Background(),
		`INSERT INTO candidate_cv_versions(id,candidate_id,storage_key,size,content_type) VALUES($1,$2,$3,6,'application/pdf')`,
		cv, candidate, strings.ReplaceAll(uuid.NewString()+uuid.NewString(), "-", "")); err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(context.Background(),
		`INSERT INTO candidate_cv_library(id,candidate_id,version_id,name) VALUES($1,$2,$3,'cv.pdf')`, uuid.New(), candidate, cv); err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(context.Background(),
		`INSERT INTO process_participations(id,process_id,candidate_id,stage_id,cv_version_id,questions_snapshot,answers_snapshot,source) VALUES($1,$2,$3,$4,$5,'[]','[]','organic')`,
		pid, id, candidate, stageID, cv); err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(context.Background(),
		`INSERT INTO participation_stage_history(id,participation_id,stage_id,actor_id,actor_kind,event_kind,hire,departure) VALUES($1,$2,$3,$4,'recruiter','intake',false,false)`,
		uuid.New(), pid, stageID, w.ownerID); err != nil {
		t.Fatal(err)
	}
	return pid
}

func (w *processWorld) discardPerson(t *testing.T, processID string, pid uuid.UUID, stageID string) {
	t.Helper()
	exitStage := pipelineconfig.Defaults(uuid.MustParse(processID)).Exit.ID
	if _, err := w.pool.Exec(context.Background(),
		`UPDATE process_participations SET previous_stage_id=$2,stage_id=$3,reason_group='recruiter',reason_code='requirements_not_met',discarded_at=now() WHERE id=$1`,
		pid, stageID, exitStage); err != nil {
		t.Fatal(err)
	}
}

func (w *processWorld) addTeamMember(t *testing.T, id string, userID uuid.UUID, fn string) {
	t.Helper()
	assignmentID := uuid.Must(uuid.NewV7())
	if _, err := w.pool.Exec(context.Background(),
		`INSERT INTO vacancy_assignments(id,draft_id,company_id,user_id,started_at,started_by,start_cause)
		 VALUES($1,$2,$3,$4,now(),$5,'creation')`,
		assignmentID, id, w.company, userID, w.ownerID); err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(context.Background(),
		`INSERT INTO vacancy_assignment_functions(id,assignment_id,draft_id,function,started_at,start_cause)
		 VALUES($1,$2,$3,$4,now(),'creation')`,
		uuid.Must(uuid.NewV7()), assignmentID, id, fn); err != nil {
		t.Fatal(err)
	}
}

func (w *processWorld) getProcess(t *testing.T, actor draftFlowActor, id string) draftFlowResponse {
	t.Helper()
	return w.do(t, http.MethodGet, "/v2/me/company/job-drafts/"+id+"/process", "", actor.token, nil)
}

type processResponse struct {
	CanEdit        bool                         `json:"can_edit"`
	ReadOnlyReason *string                      `json:"read_only_reason"`
	Definition     processtemplate.Definition   `json:"definition"`
	IDs            map[string]string            `json:"ids"`
	StepIDs        map[string]map[string]string `json:"step_ids"`
	People         map[string]int               `json:"people"`
	StepsInUse     map[string][]string          `json:"steps_in_use"`
}

func parseProcess(t *testing.T, r draftFlowResponse) processResponse {
	t.Helper()
	if r.status != 200 {
		t.Fatalf("want 200, got %d %s", r.status, r.body)
	}
	var out processResponse
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

// --- P3: who edits ---

func TestVacancyProcess_OwnerCanEdit(t *testing.T) {
	w := newProcessWorld(t)
	id := w.draft(t)
	r := w.getProcess(t, w.owner, id)
	got := parseProcess(t, r)
	if !got.CanEdit || got.ReadOnlyReason != nil {
		t.Fatalf("owner should can_edit: %+v", got)
	}
	if versionOf(t, r) == "" {
		t.Fatal("missing version")
	}
}

func TestVacancyProcess_ResponsibleCanEdit(t *testing.T) {
	w := newProcessWorld(t)
	id := w.draft(t)
	// End the owner's responsible and make the recruiter the responsible.
	if _, err := w.pool.Exec(context.Background(),
		`UPDATE vacancy_assignment_functions SET ended_at=now(),end_cause='reassignment' WHERE draft_id=$1 AND function='responsible' AND ended_at IS NULL`, id); err != nil {
		t.Fatal(err)
	}
	w.addTeamMember(t, id, w.recruiterID, "responsible")
	got := parseProcess(t, w.getProcess(t, w.recruiter, id))
	if !got.CanEdit || got.ReadOnlyReason != nil {
		t.Fatalf("responsible recruiter should can_edit: %+v", got)
	}
}

func TestVacancyProcess_ColleagueReadOnly(t *testing.T) {
	w := newProcessWorld(t)
	id := w.draft(t)
	colleague := uuid.Must(uuid.NewV7())
	colleagueSub := uuid.NewString()
	if _, err := w.pool.Exec(context.Background(),
		`INSERT INTO users(id,cognito_sub,email,full_name,user_type) VALUES($1,$2,$3,'Colleague','recruiter')`,
		colleague, colleagueSub, colleagueSub+"@example.test"); err != nil {
		t.Fatal(err)
	}
	w.fixture.userIDs = append(w.fixture.userIDs, colleague)
	draftFlowInsertMembership(t, w.pool, w.company, colleague, "recruiter")
	w.addTeamMember(t, id, colleague, "member")
	actor := w.actor(t, colleague, colleagueSub)
	got := parseProcess(t, w.getProcess(t, actor, id))
	if got.CanEdit || got.ReadOnlyReason == nil || *got.ReadOnlyReason != "not_responsible" {
		t.Fatalf("colleague should be read-only: %+v", got)
	}
}

func TestVacancyProcess_SharedTeamRecruiterCanEdit(t *testing.T) {
	w := newProcessWorld(t)
	id := w.draft(t)
	if _, err := w.pool.Exec(context.Background(),
		`UPDATE vacancy_teams SET mode='shared' WHERE draft_id=$1`, id); err != nil {
		t.Fatal(err)
	}
	colleague := uuid.Must(uuid.NewV7())
	colleagueSub := uuid.NewString()
	if _, err := w.pool.Exec(context.Background(),
		`INSERT INTO users(id,cognito_sub,email,full_name,user_type) VALUES($1,$2,$3,'SharedRecruiter','recruiter')`,
		colleague, colleagueSub, colleagueSub+"@example.test"); err != nil {
		t.Fatal(err)
	}
	w.fixture.userIDs = append(w.fixture.userIDs, colleague)
	draftFlowInsertMembership(t, w.pool, w.company, colleague, "recruiter")
	w.addTeamMember(t, id, colleague, "member")
	actor := w.actor(t, colleague, colleagueSub)
	got := parseProcess(t, w.getProcess(t, actor, id))
	if !got.CanEdit || got.ReadOnlyReason != nil {
		t.Fatalf("shared team recruiter should can_edit: %+v", got)
	}
}

func TestVacancyProcess_OutsideTeam404(t *testing.T) {
	w := newProcessWorld(t)
	// The recruiter is of the company, and not of the team of this vacancy.
	if r := w.getProcess(t, w.recruiter, w.draft(t)); r.status != 404 {
		t.Fatalf("want 404, got %d %s", r.status, r.body)
	}
}

func TestVacancyProcess_AnotherCompany404(t *testing.T) {
	w := newProcessWorld(t)
	id := w.draft(t)
	other := newProcessWorld(t)
	r := other.getProcess(t, other.owner, id)
	if r.status != 404 {
		t.Fatalf("want 404, got %d %s", r.status, r.body)
	}
}

func TestVacancyProcess_Stakeholder403(t *testing.T) {
	w := newProcessWorld(t)
	id := w.draft(t)
	r := w.getProcess(t, w.stakeholder, id)
	if r.status != 403 {
		t.Fatalf("want 403, got %d %s", r.status, r.body)
	}
}

// --- P13: finished ---

func TestVacancyProcess_Finished(t *testing.T) {
	w := newProcessWorld(t)
	id := w.draft(t)
	w.finish(t, id)
	got := parseProcess(t, w.getProcess(t, w.owner, id))
	if got.CanEdit || got.ReadOnlyReason == nil || *got.ReadOnlyReason != "finished" {
		t.Fatalf("finished should be read-only: %+v", got)
	}
}

// --- P2: the columns and their ids ---

func TestVacancyProcess_NoConfigurationRows(t *testing.T) {
	w := newProcessWorld(t)
	id := w.draft(t)
	got := parseProcess(t, w.getProcess(t, w.owner, id))
	if got.Definition.SchemaVersion != 1 || len(got.Definition.Columns) == 0 || len(got.IDs) == 0 {
		t.Fatalf("factory columns expected: %+v", got)
	}
	for _, key := range []string{"new", "screening", "screening_ok", "in_process", "placement"} {
		if _, ok := got.IDs[key]; !ok {
			t.Errorf("missing id for %s", key)
		}
		if _, ok := got.People[key]; !ok {
			t.Errorf("missing people for %s", key)
		}
	}
}

func TestVacancyProcess_OwnColumnOrderKeepsIDs(t *testing.T) {
	w := newProcessWorld(t)
	template := w.createTemplate(t)
	id := w.draftWithTemplate(t, template)

	got := parseProcess(t, w.getProcess(t, w.owner, id))
	ownKeys := []string{}
	for _, col := range got.Definition.Columns {
		if strings.HasPrefix(col.Key, "own_") {
			ownKeys = append(ownKeys, col.Key)
		}
	}
	if len(ownKeys) < 2 {
		t.Fatalf("need at least 2 own columns, got %d", len(ownKeys))
	}
	seen := map[string]bool{}
	for _, key := range ownKeys {
		stageID := got.IDs[key]
		if stageID == "" {
			t.Errorf("key %s has no id", key)
		}
		if seen[stageID] {
			t.Errorf("stage id %s used twice", stageID)
		}
		seen[stageID] = true
	}

	// Read the pipeline, swap the first two custom stages, and verify the ids follow.
	var pipelineRaw []byte
	if err := w.pool.QueryRow(context.Background(),
		`SELECT configuration FROM job_draft_pipeline_configs WHERE draft_id=$1`, id).Scan(&pipelineRaw); err != nil {
		t.Fatal(err)
	}
	var pipeline struct {
		SchemaVersion int             `json:"schema_version"`
		Stages        json.RawMessage `json:"stages"`
		Exit          json.RawMessage `json:"exit"`
		Retired       json.RawMessage `json:"retired"`
	}
	if err := json.Unmarshal(pipelineRaw, &pipeline); err != nil {
		t.Fatal(err)
	}
	var stages []map[string]any
	if err := json.Unmarshal(pipeline.Stages, &stages); err != nil {
		t.Fatal(err)
	}
	customIndices := []int{}
	for i, s := range stages {
		if s["kind"] == "custom" {
			customIndices = append(customIndices, i)
		}
	}
	if len(customIndices) < 2 {
		t.Fatal("need at least 2 custom stages")
	}
	ci, cj := customIndices[0], customIndices[1]
	stages[ci], stages[cj] = stages[cj], stages[ci]
	newStages, _ := json.Marshal(stages)
	pipeline.Stages = newStages
	newConfig, _ := json.Marshal(pipeline)
	if _, err := w.pool.Exec(context.Background(),
		`UPDATE job_draft_pipeline_configs SET version=version+1,configuration=$2 WHERE draft_id=$1`,
		id, newConfig); err != nil {
		t.Fatal(err)
	}

	got2 := parseProcess(t, w.getProcess(t, w.owner, id))
	// After swapping custom[0] and custom[1]: own_1 gets custom[1]'s old id, own_2 gets custom[0]'s old id.
	if got2.IDs[ownKeys[0]] != got.IDs[ownKeys[1]] || got2.IDs[ownKeys[1]] != got.IDs[ownKeys[0]] {
		t.Errorf("ids did not follow the swap:\nbefore: %v\nafter:  %v", got.IDs, got2.IDs)
	}
	// All other keys unchanged.
	for _, key := range ownKeys[2:] {
		if got2.IDs[key] != got.IDs[key] {
			t.Errorf("key %s changed: %s -> %s", key, got.IDs[key], got2.IDs[key])
		}
	}
}

// --- Who is inside ---

func TestVacancyProcess_PeopleAndStepsInUse(t *testing.T) {
	w := newProcessWorld(t)
	id := w.draft(t)
	w.publish(t, id)
	t.Cleanup(func() {
		w.pool.Exec(context.Background(), `DELETE FROM participation_stage_history WHERE participation_id IN (SELECT id FROM process_participations WHERE process_id=$1)`, id)
		w.pool.Exec(context.Background(), `DELETE FROM process_participations WHERE process_id=$1`, id)
	})

	defaults := pipelineconfig.Defaults(uuid.MustParse(id))
	newStage := defaults.Stages[0].ID

	p1 := w.addPerson(t, id, newStage)
	w.addPerson(t, id, newStage)
	discarded := w.addPerson(t, id, newStage)
	w.discardPerson(t, id, discarded, newStage)

	got := parseProcess(t, w.getProcess(t, w.owner, id))
	if got.People["new"] != 2 {
		t.Fatalf("want 2 in new, got %d", got.People["new"])
	}
	for key, count := range got.People {
		if key != "new" && count != 0 {
			t.Errorf("want 0 in %s, got %d", key, count)
		}
	}

	// Set a substate on one non-discarded person.
	substateUUID := uuid.NewString()
	if _, err := w.pool.Exec(context.Background(),
		`INSERT INTO job_draft_substate_catalogs(draft_id,version,catalog) VALUES($1,1,$2)
		 ON CONFLICT(draft_id) DO UPDATE SET catalog=$2,version=job_draft_substate_catalogs.version+1`,
		id, `{"substates":[{"id":"`+substateUUID+`","name":"Entrevista técnica"}]}`); err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(context.Background(),
		`UPDATE process_participations SET substate_id=$1::uuid WHERE id=$2`, substateUUID, p1); err != nil {
		t.Fatal(err)
	}

	got = parseProcess(t, w.getProcess(t, w.owner, id))
	if len(got.StepsInUse) != 1 || !slices.Equal(got.StepsInUse["in_process"], []string{"Entrevista técnica"}) || got.StepIDs["in_process"]["Entrevista técnica"] != substateUUID {
		t.Fatalf("want [Entrevista técnica], got %v", got.StepsInUse)
	}
}

// --- Version ---

func versionOf(t *testing.T, r draftFlowResponse) string {
	t.Helper()
	var out struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	return out.Version
}

func TestVacancyProcess_VersionStable(t *testing.T) {
	w := newProcessWorld(t)
	id := w.draft(t)
	r1 := w.getProcess(t, w.owner, id)
	r2 := w.getProcess(t, w.owner, id)
	e1 := versionOf(t, r1)
	e2 := versionOf(t, r2)
	if e1 == "" {
		t.Fatal("missing version")
	}
	if e1 != e2 {
		t.Fatalf("ETag must be stable: %s vs %s", e1, e2)
	}
}

func TestVacancyProcess_VersionChangesWithEachPiece(t *testing.T) {
	w := newProcessWorld(t)
	id := w.draft(t)

	base := w.getProcess(t, w.owner, id)
	baseETag := versionOf(t, base)

	bumps := []struct {
		name  string
		query string
		args  []any
	}{
		{"pipeline",
			`INSERT INTO job_draft_pipeline_configs(draft_id,version,configuration) VALUES($1,1,$2)
			 ON CONFLICT(draft_id) DO UPDATE SET version=job_draft_pipeline_configs.version+1`,
			[]any{id, pipelineJSON(t, id)}},
		{"substates",
			`INSERT INTO job_draft_substate_catalogs(draft_id,version,catalog) VALUES($1,1,'{"substates":[]}')
			 ON CONFLICT(draft_id) DO UPDATE SET version=job_draft_substate_catalogs.version+1`,
			[]any{id}},
		{"checklist",
			`INSERT INTO job_draft_checklists(draft_id,version,checklist) VALUES($1,1,'{"criteria":[],"reminder_stage_ids":[]}')
			 ON CONFLICT(draft_id) DO UPDATE SET version=job_draft_checklists.version+1`,
			[]any{id}},
		{"psychometric",
			`INSERT INTO job_draft_psychometric_profiles(draft_id,version,profile) VALUES($1,1,'{"auto_send_stage_ids":[]}')
			 ON CONFLICT(draft_id) DO UPDATE SET version=job_draft_psychometric_profiles.version+1`,
			[]any{id}},
		{"delivery",
			`INSERT INTO job_draft_delivery_configs(draft_id,version) VALUES($1,1)
			 ON CONFLICT(draft_id) DO UPDATE SET version=job_draft_delivery_configs.version+1`,
			[]any{id}},
		{"settings",
			`INSERT INTO job_draft_process_settings(draft_id,version,settings) VALUES($1,1,'{"schema_version":1,"columns":{}}')
			 ON CONFLICT(draft_id) DO UPDATE SET version=job_draft_process_settings.version+1`,
			[]any{id}},
	}

	prev := baseETag
	for _, b := range bumps {
		if _, err := w.pool.Exec(context.Background(), b.query, b.args...); err != nil {
			t.Fatalf("%s: %v", b.name, err)
		}
		r := w.getProcess(t, w.owner, id)
		if r.status != 200 {
			t.Fatalf("%s: got %d %s", b.name, r.status, r.body)
		}
		etag := versionOf(t, r)
		if etag == prev {
			t.Fatalf("%s: ETag did not change", b.name)
		}
		prev = etag
	}
}

// The definition is the one that draws the map, with the delivery it has, and with the same ids for the same columns.
func TestVacancyProcess_SaysTheSameAsTheMap(t *testing.T) {
	w := newProcessWorld(t)
	id := w.draftWithTemplate(t, w.createTemplate(t))
	r := w.do(t, http.MethodGet, "/v2/me/company/job-drafts/"+id+"/as-template", "", w.owner.token, nil)
	var asTemplate, process struct {
		Definition json.RawMessage `json:"definition"`
	}
	if err := json.Unmarshal(r.body, &asTemplate); err != nil || r.status != 200 {
		t.Fatalf("%d %s %v", r.status, r.body, err)
	}
	if err := json.Unmarshal(w.getProcess(t, w.owner, id).body, &process); err != nil {
		t.Fatal(err)
	}
	if string(process.Definition) != string(asTemplate.Definition) || !strings.Contains(string(process.Definition), `"business_days"`) {
		t.Fatalf("\n%s\n%s", process.Definition, asTemplate.Definition)
	}
}

func pipelineJSON(t *testing.T, id string) []byte {
	t.Helper()
	defaults := pipelineconfig.Defaults(uuid.MustParse(id))
	raw, err := json.Marshal(defaults)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

// createTemplate creates a template with own columns.
func (w *processWorld) createTemplate(t *testing.T) string {
	t.Helper()
	def := processtemplate.Ready()[1].Definition
	raw, err := json.Marshal(def)
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.NewString()
	body := `{"id":"` + id + `","name":"Test Template","definition":` + string(raw) + `}`
	r := w.do(t, "POST", "/v2/me/company/process-templates", body, w.owner.token, map[string]string{"Content-Type": "application/json"})
	if r.status != 201 {
		t.Fatalf("create template: %d %s", r.status, r.body)
	}
	return id
}

func (w *processWorld) draftWithTemplate(t *testing.T, template string) string {
	t.Helper()
	r := w.do(t, "POST", draftFlowV2Path+"?process_template="+template,
		draftFlowMinimalCreate, w.owner.token,
		map[string]string{"Content-Type": "application/json", "Idempotency-Key": uuid.NewString()})
	if r.status != 201 {
		t.Fatalf("create with template: %d %s", r.status, r.body)
	}
	return draftFlowObject(t, r.body)["id"].(string)
}
