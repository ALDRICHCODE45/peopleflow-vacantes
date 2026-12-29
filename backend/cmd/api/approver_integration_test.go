//go:build integration

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"github.com/google/uuid"
)

// Who of the company says yes or no in a vacancy (column-questions-v1 §2.1, §2.2).

type approverPerson struct {
	ID   string
	Name string `json:"full_name"`
}

type approverAnswer struct {
	Version   int64
	Approver  *approverPerson
	CanAnswer bool `json:"can_answer"`
	Suggested *approverPerson
	Options   []struct {
		approverPerson
		Role string
	}
}

// approverWorld is a company with a vacancy of its recruiter, and another recruiter who is not in its team.
type approverWorld struct {
	*templatesWorld
	vacancy, outside           string
	recruiterID, outsideID, op string
}

func newApproverWorld(t *testing.T) *approverWorld {
	t.Helper()
	h := newDraftFlowHarness(t)
	company, ownerID, ownerSub := draftFlowNewPrincipal(t, h.pool, "active")
	token := func(role string) (string, string) {
		id, sub := company.addUser(t, role)
		return h.actor(t, id, sub).token, id.String()
	}
	w := &approverWorld{templatesWorld: &templatesWorld{draftFlowHarness: h, ownerID: ownerID, owner: h.actor(t, ownerID, ownerSub).token}}
	w.recruiter, w.recruiterID = token("recruiter")
	w.outside, w.outsideID = token("recruiter")
	w.stakeholder, w.op = token("stakeholder")
	if err := h.pool.QueryRow(context.Background(), `SELECT company_id::text FROM company_members WHERE user_id=$1`, ownerID).Scan(&w.company); err != nil {
		t.Fatal(err)
	}
	w.vacancy = w.made(t, w.templatesWorld.vacancy(t, w.recruiter, "", "", ""))
	return w
}

func (w *approverWorld) get(t *testing.T, vacancy string) (out approverAnswer) {
	t.Helper()
	r := w.ask(t, w.owner, "GET", "job-drafts/"+vacancy+"/approver", "")
	w.want(t, r, 200)
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func (w *approverWorld) choose(t *testing.T, token, vacancy string, version int64, user string) draftFlowResponse {
	t.Helper()
	who := "null"
	if user != "" {
		who = fmt.Sprintf("%q", user)
	}
	return w.ask(t, token, "PUT", "job-drafts/"+vacancy+"/approver", fmt.Sprintf(`{"version":%d,"user_id":%s}`, version, who))
}

func (w *approverWorld) recorded(t *testing.T, want string) {
	t.Helper()
	var got string
	if err := w.pool.QueryRow(context.Background(), `SELECT COALESCE(string_agg(metadata::text,' ' ORDER BY occurred_at,id),'') FROM audit_events WHERE company_id=$1 AND event_type='VacancyApproverChanged'`, w.company).Scan(&got); err != nil {
		t.Fatal(err)
	}
	if got != want {
		t.Errorf("recorded %s, want %s", got, want)
	}
}

func TestApprover_ChosenChangedAndTakenAway(t *testing.T) {
	w := newApproverWorld(t)
	start := w.get(t, w.vacancy)
	if start.Version != 0 || start.Approver != nil || start.CanAnswer || start.Suggested != nil {
		t.Fatalf("%+v", start)
	}
	// Owners and recruiters, in the team or not; never a stakeholder.
	roles := map[string]string{}
	for _, option := range start.Options {
		roles[option.ID] = option.Role
	}
	if len(roles) != 3 || roles[w.ownerID.String()] != "owner" || roles[w.recruiterID] != "recruiter" || roles[w.outsideID] != "recruiter" {
		t.Errorf("%v", roles)
	}

	w.want(t, w.choose(t, w.recruiter, w.vacancy, 0, w.outsideID), 200, `"version":1`, `"can_answer":true`)
	// The same again is nothing new.
	w.want(t, w.choose(t, w.recruiter, w.vacancy, 1, w.outsideID), 200, `"version":1`)
	// A page opened before does not write over it, and is told how it is.
	w.want(t, w.choose(t, w.recruiter, w.vacancy, 0, w.recruiterID), 409, "process_settings_changed", `"current"`, `"version":1`)
	w.want(t, w.choose(t, w.owner, w.vacancy, 1, w.ownerID.String()), 200, `"version":2`)
	w.want(t, w.choose(t, w.owner, w.vacancy, 2, ""), 200, `"version":3`, `"approver":null`)
	// Nobody left does not start the count again: what was open at the beginning is still old.
	w.want(t, w.choose(t, w.owner, w.vacancy, 0, w.recruiterID), 409, `"version":3`)
	w.recorded(t, fmt.Sprintf(`{"user_id": %q} {"user_id": %q, "previous_user_id": %q} {"previous_user_id": %q}`, w.outsideID, w.ownerID, w.outsideID, w.ownerID))

	// It does not enter the team of the vacancy (E3).
	var team int
	if err := w.pool.QueryRow(context.Background(), `SELECT count(*) FROM vacancy_assignments WHERE draft_id=$1 AND user_id=$2`, w.vacancy, w.outsideID).Scan(&team); err != nil || team != 0 {
		t.Errorf("%d in the team, %v", team, err)
	}
}

func TestApprover_WhoMayBeAndWhoMayChoose(t *testing.T) {
	w := newApproverWorld(t)
	other := newApproverWorld(t)
	path := "job-drafts/" + w.vacancy + "/approver"
	for name, tc := range map[string]struct {
		body string
		says []string
	}{
		"a stakeholder":           {fmt.Sprintf(`{"version":0,"user_id":%q}`, w.op), []string{`"user_id"`, `"invalid"`}},
		"somebody of another one": {fmt.Sprintf(`{"version":0,"user_id":%q}`, other.recruiterID), []string{`"user_id"`, `"invalid"`}},
		"nobody that exists":      {fmt.Sprintf(`{"version":0,"user_id":%q}`, uuid.NewString()), []string{`"user_id"`, `"invalid"`}},
		"not an id":               {`{"version":0,"user_id":"Rafa"}`, []string{`"user_id"`, `"invalid"`}},
		"an empty one":            {`{"version":0,"user_id":""}`, []string{`"user_id"`, `"invalid"`}},
		"the person forgotten":    {`{"version":0}`, []string{`"user_id"`, `"required"`}},
		"the version forgotten":   {`{"user_id":null}`, []string{`"version"`, `"required"`}},
		"something else":          {`{"version":0,"user_id":null,"name":"Rafa"}`, []string{"invalid_request"}},
	} {
		t.Run(name, func(t *testing.T) { w.want(t, w.ask(t, w.recruiter, "PUT", path, tc.body), 400, tc.says...) })
	}
	for name, tc := range map[string]struct {
		token  string
		status int
	}{
		"a recruiter outside the team": {w.outside, 404},
		"a stakeholder":                {w.stakeholder, 403},
		"the owner of another company": {other.owner, 404},
		"the recruiter of another one": {other.recruiter, 404},
	} {
		t.Run(name, func(t *testing.T) {
			w.want(t, w.ask(t, tc.token, "GET", path, ""), tc.status)
			w.want(t, w.choose(t, tc.token, w.vacancy, 0, w.recruiterID), tc.status)
		})
	}
	// Being chosen does not open the vacancy either (E3).
	w.want(t, w.choose(t, w.recruiter, w.vacancy, 0, w.outsideID), 200)
	w.want(t, w.ask(t, w.outside, "GET", path, ""), 404)
	w.want(t, w.ask(t, w.outside, "GET", "job-drafts/"+w.vacancy, ""), 404)
}

func TestApprover_WhoLeavesAndWhoIsSuggested(t *testing.T) {
	w := newApproverWorld(t)
	second := w.made(t, w.templatesWorld.vacancy(t, w.recruiter, "", "", ""))
	suggested := func() string {
		t.Helper()
		if got := w.get(t, second).Suggested; got != nil {
			return got.ID
		}
		return ""
	}
	if suggested() != "" {
		t.Error("somebody suggested before anybody was chosen")
	}
	w.want(t, w.choose(t, w.recruiter, w.vacancy, 0, w.outsideID), 200)
	if suggested() != w.outsideID {
		t.Errorf("suggested %q", suggested())
	}
	if w.get(t, w.vacancy).Suggested != nil {
		t.Error("suggested where there is one")
	}
	if got := newApproverWorld(t); got.get(t, got.vacancy).Suggested != nil {
		t.Error("the one of another company is suggested")
	}
	for _, change := range []string{`UPDATE company_members SET role='stakeholder' WHERE user_id=$1`, `DELETE FROM company_members WHERE user_id=$1`} {
		if _, err := w.pool.Exec(context.Background(), change, w.outsideID); err != nil {
			t.Fatal(err)
		}
		// Still named, so that somebody notices; nobody else suggests them.
		if got := w.get(t, w.vacancy); got.CanAnswer || got.Approver == nil || got.Approver.ID != w.outsideID || got.Approver.Name == "" || suggested() != "" {
			t.Errorf("%s: %+v", change, got)
		}
	}
	w.want(t, w.choose(t, w.recruiter, w.vacancy, 1, w.recruiterID), 200, `"version":2`, `"can_answer":true`)
}

func TestApprover_NotInAFinishedVacancyAndKeptByItsReplacement(t *testing.T) {
	f := newReplFlow(t)
	src, _ := f.draftWithConfiguration()
	path := draftFlowV2Path + "/" + src + "/approver"
	owner := f.owner.userID
	if r := f.h.do(t, "PUT", path, fmt.Sprintf(`{"version":0,"user_id":%q}`, owner), f.owner.token, nil); r.status != 200 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	f.closeIt(src, "finish")
	draftFlowAssertCatalogError(t, f.h.do(t, "PUT", path, `{"version":1,"user_id":null}`, f.owner.token, nil), 409, "process_finished")
	f.cover(src)
	id := f.startOK(src, replBody(t, "", f.credit(src, "did_not_hold")))["id"].(string)
	r := f.h.do(t, "GET", draftFlowV2Path+"/"+id+"/approver", "", f.owner.token, nil)
	if !strings.Contains(string(r.body), `"version":1`) || !strings.Contains(string(r.body), `"approver":{"id":"`+owner.String()) {
		t.Errorf("%d %s", r.status, r.body)
	}
}

func TestApproval_InATemplateAndItsVacancy(t *testing.T) {
	w := newApproverWorld(t)
	var d map[string]any
	if err := json.Unmarshal([]byte(definition(t, 1)), &d); err != nil {
		t.Fatal(err)
	}
	for _, column := range d["columns"].([]any) {
		if one := column.(map[string]any); one["purpose"] == "internal_validation" {
			one["approval"], one["on_no"] = map[string]any{"mode": "auto", "days": 2}, map[string]any{"to": "screening"}
		}
	}
	raw, err := json.Marshal(d)
	if err != nil {
		t.Fatal(err)
	}
	template := uuid.NewString()
	w.want(t, w.ask(t, w.owner, "POST", "process-templates", written(template, "Con encargado", string(raw))), 201, `"approval":{"days":2,"mode":"auto"}`)
	id := w.made(t, w.templatesWorld.vacancy(t, w.recruiter, "?process_template="+template, "", ""))
	r := w.ask(t, w.recruiter, "GET", "job-drafts/"+id+"/process-template", "")
	w.want(t, r, 200)
	var out struct {
		Automations []struct {
			StageID string `json:"stage_id"`
			Kind    string
			When    *string
		}
	}
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	stage, order := "", []string{}
	for _, one := range out.Automations {
		if one.Kind == "approval" {
			stage = one.StageID
		}
		if one.When != nil {
			order = append(order, one.Kind+":"+*one.When)
		}
	}
	if got := strings.Join(order, " "); got != "approval:team_approved return:team_rejected advance:client_approved" {
		t.Fatal(got)
	}
	put := func(body string) draftFlowResponse {
		return w.ask(t, w.recruiter, "PUT", "job-drafts/"+id+"/automations/"+stage+"/approval", body)
	}
	w.want(t, put(`{"version":1,"enabled":true,"mode":"propose"}`), 200, `"version":2`)
	w.want(t, w.ask(t, w.owner, "GET", "job-drafts/"+id+"/as-template", ""), 200, `"approval":{"mode":"propose","days":2}`)
	w.want(t, put(`{"version":2,"enabled":false}`), 200, `"version":3`)
	// Off, it is not in a template saved from it, nor is its way back, that only makes sense with it.
	r = w.ask(t, w.owner, "GET", "job-drafts/"+id+"/as-template", "")
	w.want(t, r, 200)
	if strings.Contains(string(r.body), `"approval"`) || strings.Contains(string(r.body), `"on_no"`) {
		t.Errorf("%s", r.body)
	}
}

// The way back of the team is not the one of the client: a rejection of the client in that column only informs.
func TestApproval_TheClientsNoDoesNotUseItsWayBack(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	w.sentLongAgo(t)
	w.saysNo(t, w.stages[1].ID, w.stages[0].ID, false)
	w.exec(t, `UPDATE job_draft_process_settings SET settings=jsonb_set(settings,ARRAY['columns',$2::text,'purpose'],'"internal_validation"') WHERE draft_id=$1`, w.vacancy, w.stages[1].ID)
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", reject)
	w.expire(t)
	if n := w.tick(t); n != 1 || w.stage(t, w.participation(t, ids[0])) != w.stages[1].ID || w.outcome(t, ids[0])["moved"] != false {
		t.Errorf("%d carried out, %v", n, w.outcome(t, ids[0]))
	}
}
