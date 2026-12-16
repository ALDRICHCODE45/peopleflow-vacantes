//go:build integration

package main

import (
	"context"
	"encoding/json"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

// GET /v2/me/company/vacancy-permissions (docs/contracts/vacancy-permissions-v1.md) over the production router, the real
// RequireAuth/RequireCompanyRole gates and the real draft store: who sees which vacancy, the ids grammar, and allowed_actions
// equal to GET V/lifecycle for the same caller and vacancy.

const vacancyPermissionsFlowPath = "/v2/me/company/vacancy-permissions"

type vpItem struct {
	ID             string   `json:"id"`
	AllowedActions []string `json:"allowed_actions"`
}

func vpGet(t *testing.T, h *draftFlowHarness, token string, ids ...string) draftFlowResponse {
	t.Helper()
	r := h.do(t, "GET", vacancyPermissionsFlowPath+"?ids="+strings.Join(ids, ","), "", token, nil)
	draftFlowAssertNoStore(t, r)
	return r
}

// vpItems decodes a 200 body strictly: exactly the `items` key, each item exactly `id` and `allowed_actions` (an array).
func vpItems(t *testing.T, r draftFlowResponse) []vpItem {
	t.Helper()
	if r.status != 200 {
		t.Fatalf("status = %d; body=%s", r.status, r.body)
	}
	var raw struct {
		Items []map[string]json.RawMessage `json:"items"`
	}
	if obj := draftFlowObject(t, r.body); len(obj) != 1 {
		t.Fatalf("body keys: %s", r.body)
	}
	if err := json.Unmarshal(r.body, &raw); err != nil || raw.Items == nil {
		t.Fatalf("decode %s: %v", r.body, err)
	}
	out := make([]vpItem, 0, len(raw.Items))
	for _, item := range raw.Items {
		if len(item) != 2 || !strings.HasPrefix(string(item["allowed_actions"]), "[") {
			t.Fatalf("item shape: %s", r.body)
		}
		var it vpItem
		_ = json.Unmarshal(item["id"], &it.ID)
		_ = json.Unmarshal(item["allowed_actions"], &it.AllowedActions)
		out = append(out, it)
	}
	return out
}

func vpIDs(items []vpItem) []string {
	out := make([]string, len(items))
	for i, it := range items {
		out[i] = it.ID
	}
	return out
}

// vpLifecycleActions is GET V/lifecycle's allowed_actions for the caller.
func vpLifecycleActions(t *testing.T, h *draftFlowHarness, token, id string) []string {
	t.Helper()
	r := h.do(t, "GET", draftFlowV2Path+"/"+id+"/lifecycle", "", token, nil)
	if r.status != 200 {
		t.Fatalf("lifecycle %s: %d %s", id, r.status, r.body)
	}
	var view struct {
		AllowedActions []string `json:"allowed_actions"`
	}
	if err := json.Unmarshal(r.body, &view); err != nil || view.AllowedActions == nil {
		t.Fatalf("lifecycle body %s: %v", r.body, err)
	}
	return view.AllowedActions
}

func vpPublish(t *testing.T, h *draftFlowHarness, actor draftFlowActor, id string) {
	t.Helper()
	draft := h.do(t, "GET", draftFlowV2Path+"/"+id, "", actor.token, nil)
	published := h.do(t, "POST", draftFlowV2Path+"/"+id+"/publication", `{}`, actor.token, map[string]string{"If-Match": draft.header.Get("ETag"), "Idempotency-Key": uuid.NewString()})
	if published.status != 201 {
		t.Fatalf("publish %s: %d %s", id, published.status, published.body)
	}
}

func vpTransition(t *testing.T, h *draftFlowHarness, actor draftFlowActor, id, action, body string) {
	t.Helper()
	path := draftFlowV2Path + "/" + id + "/lifecycle"
	read := h.do(t, "GET", path, "", actor.token, nil)
	got := h.do(t, "POST", path+"/"+action, body, actor.token, map[string]string{"If-Match": read.header.Get("ETag"), "Idempotency-Key": uuid.NewString()})
	if got.status != 200 {
		t.Fatalf("%s %s: %d %s", action, id, got.status, got.body)
	}
}

func vpTeam(t *testing.T, h *draftFlowHarness, owner draftFlowActor, id string, user uuid.UUID, remove bool) {
	t.Helper()
	team := h.do(t, "GET", draftFlowV2Path+"/"+id+"/team", "", owner.token, nil)
	path, body := draftFlowV2Path+"/"+id+"/team/members", `{"user_id":"`+user.String()+`"}`
	if remove {
		path, body = path+"/"+user.String()+"/remove", `{}`
	}
	got := h.do(t, "POST", path, body, owner.token, map[string]string{"If-Match": team.header.Get("ETag"), "Idempotency-Key": uuid.NewString()})
	if got.status != 200 {
		t.Fatalf("team write %s: %d %s", path, got.status, got.body)
	}
}

func TestVacancyPermissionsFlow(t *testing.T) {
	h := newDraftFlowHarness(t)
	company, ownerID, ownerSub := draftFlowNewPrincipal(t, h.pool, "active")
	owner := h.actor(t, ownerID, ownerSub)
	collaboratorID, collaboratorSub := company.addUser(t, "recruiter")
	collaborator := h.actor(t, collaboratorID, collaboratorSub)
	endedID, endedSub := company.addUser(t, "recruiter")
	ended := h.actor(t, endedID, endedSub)
	_, stakeholderSub := company.addUser(t, "stakeholder")
	stakeholder := h.signer.validToken(t, stakeholderSub)
	_, foreignOwnerID, foreignOwnerSub := draftFlowNewPrincipal(t, h.pool, "active")
	foreignOwner := h.actor(t, foreignOwnerID, foreignOwnerSub)
	candidateID, candidateSub := draftFlowInsertUser(t, h.pool)
	t.Cleanup(func() { _, _ = h.pool.Exec(context.Background(), `DELETE FROM users WHERE id=$1`, candidateID) })
	if _, err := h.pool.Exec(context.Background(), `UPDATE users SET user_type='candidate' WHERE id=$1`, candidateID); err != nil {
		t.Fatal(err)
	}
	candidate := h.actor(t, candidateID, candidateSub)

	// published: the collaborator holds an active tramo. paused: the ended recruiter's tramo is over.
	// closed: closed and still active (finish_process + reopen). draft: never published, owner only.
	// byCollaborator: created by the collaborator, so the owner holds no tramo on it.
	published := publicationFlowReady(t, h, owner)
	vpPublish(t, h, owner, published)
	vpTeam(t, h, owner, published, collaboratorID, false)
	paused := publicationFlowReady(t, h, owner)
	vpPublish(t, h, owner, paused)
	vpTransition(t, h, owner, paused, "pause", `{}`)
	vpTeam(t, h, owner, paused, endedID, false)
	vpTeam(t, h, owner, paused, endedID, true)
	closed := publicationFlowReady(t, h, owner)
	vpPublish(t, h, owner, closed)
	vpTransition(t, h, owner, closed, "close", `{"process":"continue","reason":"cancelled","reason_note":null}`)
	draft := draftListFlowCreate(t, h, owner, `{"fields":{"title":"Owner only"}}`)
	byCollaborator := draftListFlowCreate(t, h, collaborator, `{"fields":{"title":"Collaborator's"}}`)
	foreign := draftListFlowCreate(t, h, foreignOwner, `{"fields":{"title":"Foreign"}}`)
	legacy := publicFlowLegacy(t, h, company.companyID, "Legacy vacancy", "Legacy", "Remote", time.Now().UTC(), nil)
	// A schema-1 draft has no v2 lifecycle (GET V/lifecycle hides it), so it is omitted too.
	schemaOne, _, _ := h.create(t, owner, uuid.NewString(), draftFlowMinimalCreate)
	unknown := uuid.NewString()
	all := []string{published, paused, closed, draft, byCollaborator, foreign, legacy, schemaOne, unknown, published, paused}

	t.Run("owner sees every company draft, in input order, duplicates collapsed", func(t *testing.T) {
		items := vpItems(t, vpGet(t, h, owner.token, all...))
		if want := []string{published, paused, closed, draft, byCollaborator}; !reflect.DeepEqual(vpIDs(items), want) {
			t.Fatalf("ids = %v, want %v", vpIDs(items), want)
		}
		pinned := map[string][]string{published: {"pause", "close"}, paused: {"resume", "close"}, closed: {"finish_process", "reopen"}, draft: {"publish"}, byCollaborator: {"publish"}}
		for _, it := range items {
			if !reflect.DeepEqual(it.AllowedActions, pinned[it.ID]) {
				t.Errorf("%s: allowed_actions = %v, want %v", it.ID, it.AllowedActions, pinned[it.ID])
			}
			if lifecycle := vpLifecycleActions(t, h, owner.token, it.ID); !reflect.DeepEqual(it.AllowedActions, lifecycle) {
				t.Errorf("%s: allowed_actions = %v, GET lifecycle = %v", it.ID, it.AllowedActions, lifecycle)
			}
		}
	})
	t.Run("active collaborator sees only assigned vacancies", func(t *testing.T) {
		items := vpItems(t, vpGet(t, h, collaborator.token, all...))
		if want := []string{published, byCollaborator}; !reflect.DeepEqual(vpIDs(items), want) {
			t.Fatalf("ids = %v, want %v", vpIDs(items), want)
		}
		for _, it := range items {
			if lifecycle := vpLifecycleActions(t, h, collaborator.token, it.ID); !reflect.DeepEqual(it.AllowedActions, lifecycle) {
				t.Errorf("%s: allowed_actions = %v, GET lifecycle = %v", it.ID, it.AllowedActions, lifecycle)
			}
		}
		// Order follows the request, not the store.
		if got := vpIDs(vpItems(t, vpGet(t, h, collaborator.token, byCollaborator, published))); !reflect.DeepEqual(got, []string{byCollaborator, published}) {
			t.Fatalf("reversed ids = %v", got)
		}
		if r := h.do(t, "GET", draftFlowV2Path+"/"+paused+"/lifecycle", "", collaborator.token, nil); r.status != 404 {
			t.Fatalf("unassigned lifecycle = %d %s", r.status, r.body)
		}
	})
	t.Run("an ended tramo is omitted and an empty result is an empty array", func(t *testing.T) {
		r := vpGet(t, h, ended.token, all...)
		if r.status != 200 || string(r.body) != `{"items":[]}`+"\n" {
			t.Fatalf("ended = %d %q", r.status, r.body)
		}
		if lc := h.do(t, "GET", draftFlowV2Path+"/"+paused+"/lifecycle", "", ended.token, nil); lc.status == 200 {
			t.Fatalf("ended lifecycle = %d %s", lc.status, lc.body)
		}
	})
	t.Run("foreign, unknown, legacy and schema-1 ids alone answer an empty list", func(t *testing.T) {
		r := vpGet(t, h, owner.token, foreign, legacy, schemaOne, unknown)
		if r.status != 200 || string(r.body) != `{"items":[]}`+"\n" {
			t.Fatalf("got %d %q", r.status, r.body)
		}
		if lc := h.do(t, "GET", draftFlowV2Path+"/"+schemaOne+"/lifecycle", "", owner.token, nil); lc.status != 404 {
			t.Fatalf("schema-1 lifecycle = %d %s", lc.status, lc.body)
		}
		// The foreign owner sees its own draft only.
		if got := vpIDs(vpItems(t, vpGet(t, h, foreignOwner.token, all...))); !reflect.DeepEqual(got, []string{foreign}) {
			t.Fatalf("foreign owner ids = %v", got)
		}
	})
	t.Run("gates", func(t *testing.T) {
		for _, tc := range []struct {
			name, token string
			status      int
			code        string
		}{{"stakeholder", stakeholder, 403, "forbidden"}, {"candidate", candidate.token, 403, "forbidden"}, {"anonymous", "", 401, "unauthenticated"}} {
			r := vpGet(t, h, tc.token, published)
			draftFlowAssertError(t, r, tc.status, tc.code)
		}
		// The gate runs before the query is read.
		draftFlowAssertError(t, h.do(t, "GET", vacancyPermissionsFlowPath+"?ids=nope", "", "", nil), 401, "unauthenticated")
	})
	t.Run("cap and grammar", func(t *testing.T) {
		fifty := []string{published}
		for len(fifty) < 50 {
			fifty = append(fifty, uuid.NewString())
		}
		withDuplicates := append(append([]string{}, fifty...), fifty...)
		if got := vpIDs(vpItems(t, vpGet(t, h, owner.token, withDuplicates...))); !reflect.DeepEqual(got, []string{published}) {
			t.Fatalf("50 distinct = %v", got)
		}
		over := vpGet(t, h, owner.token, append(fifty, uuid.NewString())...)
		if over.status != 400 || string(over.body) != `{"error":"validation failed","code":"validation_error","fields":[{"field":"ids","code":"too_many"}]}`+"\n" {
			t.Fatalf("51 distinct = %d %s", over.status, over.body)
		}
		for name, query := range map[string]string{
			"missing":        "",
			"empty":          "?ids=",
			"malformed":      "?ids=" + published + ",nope",
			"uppercase":      "?ids=" + strings.ToUpper(published),
			"trailing comma": "?ids=" + published + ",",
			"repeated key":   "?ids=" + published + "&ids=" + paused,
			"unknown key":    "?ids=" + published + "&limit=5",
			"legacy numeric": "?ids=42",
		} {
			r := h.do(t, "GET", vacancyPermissionsFlowPath+query, "", owner.token, nil)
			if r.status != 400 || string(r.body) != `{"error":"invalid request","code":"invalid_request"}`+"\n" {
				t.Errorf("%s: %d %s", name, r.status, r.body)
			}
			draftFlowAssertNoStore(t, r)
		}
	})
}
