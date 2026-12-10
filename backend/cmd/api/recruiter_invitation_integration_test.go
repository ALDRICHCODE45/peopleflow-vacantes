//go:build integration

package main

import (
	"net/http"
	"testing"

	"github.com/google/uuid"
)

// Recruiter invitations (stakeholder-metrics-v1 §1.3): the stakeholder
// invitation carries an optional `role` ("stakeholder" | "recruiter", default
// "stakeholder"); the accept creates the member with that role. Owner is never
// grantable by link.

func shStoredRole(t *testing.T, h *draftFlowHarness, id uuid.UUID) string {
	t.Helper()
	var role string
	if err := h.pool.QueryRow(t.Context(), `SELECT role FROM stakeholder_invitations WHERE id=$1`, id).Scan(&role); err != nil {
		t.Fatal(err)
	}
	return role
}

// shInviteWithBody creates an invitation with the given JSON body and returns
// its id, url token and response body.
func shInviteWithBody(t *testing.T, h *draftFlowHarness, ownerToken, body string) (uuid.UUID, string, map[string]any) {
	t.Helper()
	r := shCreateWithBody(t, h, ownerToken, body)
	if r.status != http.StatusCreated {
		t.Fatalf("create %s: %d %s", body, r.status, r.body)
	}
	obj := orgCandidateKeys(t, draftFlowObject(t, r.body), "id", "url_token", "expires_at", "created_at", "note", "role")
	return draftFlowUUID(t, obj["id"].(string)), obj["url_token"].(string), obj
}

// S1, S2: the role is stored, answered by the create and shown by the list;
// absent or null is stakeholder; the created audit row records it.
func TestRecruiterInvitations_RoleIsStoredAndReturned(t *testing.T) {
	h := newDraftFlowHarness(t)
	company, ownerID, ownerSub := draftFlowNewPrincipal(t, h.pool, "active")
	token := h.signer.validToken(t, ownerSub)
	want := map[uuid.UUID]string{}
	for _, tc := range []struct{ body, role string }{
		{``, "stakeholder"},
		{`{}`, "stakeholder"},
		{`{"role":null}`, "stakeholder"},
		{`{"role":"stakeholder"}`, "stakeholder"},
		{`{"role":"recruiter"}`, "recruiter"},
		{`{"role":"recruiter","note":"Ana"}`, "recruiter"},
	} {
		id, _, body := shInviteWithBody(t, h, token, tc.body)
		if body["role"] != tc.role || shStoredRole(t, h, id) != tc.role {
			t.Fatalf("%s: answered %v stored %s, want %s", tc.body, body["role"], shStoredRole(t, h, id), tc.role)
		}
		want[id] = tc.role
	}
	list := h.do(t, "GET", shInvitationsPath, "", token, nil)
	if list.status != 200 {
		t.Fatalf("list %d %s", list.status, list.body)
	}
	items := draftFlowObject(t, list.body)["items"].([]any)
	if len(items) != len(want) {
		t.Fatalf("items %d", len(items))
	}
	for _, raw := range items {
		item := orgCandidateKeys(t, raw, "id", "created_at", "created_by", "expires_at", "note", "role")
		if role, ok := want[draftFlowUUID(t, item["id"].(string))]; !ok || item["role"] != role {
			t.Fatalf("item %v, want role %s", item, role)
		}
	}
	rows := auditRowsOf(t, h.pool, company.companyID, "StakeholderInvitationCreated")
	if len(rows) != len(want) {
		t.Fatalf("audit rows %d", len(rows))
	}
	for _, row := range rows {
		assertAuditRow(t, row, wantAuditRow{actor: ownerID, eventType: "StakeholderInvitationCreated", entityType: "stakeholder_invitation", entityID: row.EntityID, company: company.companyID,
			metadata: map[string]any{"invitation_id": row.EntityID.String(), "expires_at": row.Metadata["expires_at"], "role": want[row.EntityID]}})
	}
}

// S1: any other role (owner included, any non-string) is a validation error
// that writes nothing.
func TestRecruiterInvitations_InvalidRoleIsRejectedWithoutWrites(t *testing.T) {
	h := newDraftFlowHarness(t)
	company, _, ownerSub := draftFlowNewPrincipal(t, h.pool, "active")
	token := h.signer.validToken(t, ownerSub)
	for name, body := range map[string]string{
		"owner":      `{"role":"owner"}`,
		"Owner":      `{"role":"Owner"}`,
		"empty":      `{"role":""}`,
		"unknown":    `{"role":"admin"}`,
		"upper":      `{"role":"Recruiter"}`,
		"padded":     `{"role":" recruiter "}`,
		"number":     `{"role":1}`,
		"boolean":    `{"role":true}`,
		"object":     `{"role":{}}`,
		"array":      `{"role":["recruiter"]}`,
		"valid note": `{"role":"owner","note":"Ana"}`,
	} {
		t.Run(name, func(t *testing.T) {
			before := shInvitationState(t, h, company.companyID)
			r := shCreateWithBody(t, h, token, body)
			if r.status != 400 {
				t.Fatalf("%d %s", r.status, r.body)
			}
			editJSONEqual(t, draftFlowObject(t, r.body), map[string]any{"error": "validation failed", "code": "validation_error", "fields": []any{map[string]any{"field": "role", "code": "invalid"}}})
			if shInvitationState(t, h, company.companyID) != before {
				t.Fatal("rejected role changed invitations, members or audit")
			}
		})
	}
}

// S3, S4: an employer account accepting a recruiter invitation becomes a
// recruiter; the replay answers the same and writes nothing.
func TestRecruiterInvitations_AcceptAndReplay(t *testing.T) {
	h := newDraftFlowHarness(t)
	company, _, ownerSub := draftFlowNewPrincipal(t, h.pool, "active")
	// The shared fixture RFC is not a valid RFC; GET /me/company rehydrates the
	// company, so give it a valid one (as TestStakeholderInvitations_AcceptAndReplay does).
	shReadableCompany(t, h, company.companyID)
	id, urlToken, _ := shInviteWithBody(t, h, h.signer.validToken(t, ownerSub), `{"role":"recruiter"}`)
	inviteeID, inviteeSub := shFreeUser(t, company)
	invitee := h.signer.validToken(t, inviteeSub)
	r := shAccept(t, h, invitee, urlToken)
	if r.status != 200 {
		t.Fatalf("accept %d %s", r.status, r.body)
	}
	member := memberGuardID(t, h.pool, inviteeID)
	want := map[string]any{"company_id": company.companyID.String(), "member_id": member.String(), "role": "recruiter"}
	shAssertBody(t, r, 200, want)
	if membersRole(t, h, member) != "recruiter" {
		t.Fatalf("membership role %s", membersRole(t, h, member))
	}
	if draftFlowCount(t, h.pool, `SELECT count(*) FROM stakeholder_invitations WHERE id=$1 AND used_at IS NOT NULL AND used_by=$2 AND member_id=$3`, id, inviteeID, member) != 1 {
		t.Fatal("invitation not marked used")
	}
	accepted := auditRowsOf(t, h.pool, company.companyID, "StakeholderInvitationAccepted")
	added := auditRowsOf(t, h.pool, company.companyID, "CompanyMemberAdded")
	if len(accepted) != 1 || len(added) != 1 {
		t.Fatalf("audit rows accepted=%d added=%d", len(accepted), len(added))
	}
	assertAuditRow(t, accepted[0], wantAuditRow{actor: inviteeID, eventType: "StakeholderInvitationAccepted", entityType: "stakeholder_invitation", entityID: id, company: company.companyID, metadata: map[string]any{"invitation_id": id.String(), "member_user_id": inviteeID.String(), "role": "recruiter"}})
	assertAuditRow(t, added[0], wantAuditRow{actor: inviteeID, eventType: "CompanyMemberAdded", entityType: "company_member", entityID: member, company: company.companyID, metadata: map[string]any{"member_user_id": inviteeID.String(), "role": "recruiter"}})

	before := shInvitationState(t, h, company.companyID)
	shAssertBody(t, shAccept(t, h, invitee, urlToken), 200, want)
	if shInvitationState(t, h, company.companyID) != before {
		t.Fatal("replay wrote")
	}
	if me := h.do(t, "GET", "/me/company", "", invitee, nil); me.status != 200 || draftFlowObject(t, me.body)["role"] != "recruiter" {
		t.Fatalf("me/company %d %s", me.status, me.body)
	}
}

// S3: the existing accept errors apply to a recruiter invitation unchanged.
func TestRecruiterInvitations_AcceptRejections(t *testing.T) {
	h := newDraftFlowHarness(t)
	company, _, ownerSub := draftFlowNewPrincipal(t, h.pool, "active")
	ownerToken := h.signer.validToken(t, ownerSub)
	companies := []uuid.UUID{company.companyID}
	_, pending, _ := shInviteWithBody(t, h, ownerToken, `{"role":"recruiter"}`)
	_, candidateSub := sessionInsertUser(t, h, "candidate")
	_, memberSub := company.addUser(t, "stakeholder")
	shRejected(t, h, companies, func() draftFlowResponse { return shAccept(t, h, h.signer.validToken(t, candidateSub), pending) }, 403, "candidate_account", "candidate accounts cannot join a company")
	shRejected(t, h, companies, func() draftFlowResponse { return shAccept(t, h, h.signer.validToken(t, memberSub), pending) }, 409, "already_company_member", "user already belongs to a company")
	shRejected(t, h, companies, func() draftFlowResponse { return shAccept(t, h, "", pending) }, 401, "unauthenticated", "unauthorized")
	revokedID, revoked, _ := shInviteWithBody(t, h, ownerToken, `{"role":"recruiter"}`)
	if d := h.do(t, "DELETE", shInvitationsPath+"/"+revokedID.String(), "", ownerToken, nil); d.status != 204 {
		t.Fatalf("revoke %d", d.status)
	}
	_, freeSub := shFreeUser(t, company)
	free := h.signer.validToken(t, freeSub)
	shRejected(t, h, companies, func() draftFlowResponse { return shAccept(t, h, free, revoked) }, 404, "invitation_invalid", "invitation is invalid or expired")
	// Used by another user.
	if a := shAccept(t, h, free, pending); a.status != 200 {
		t.Fatalf("accept %d %s", a.status, a.body)
	}
	_, otherSub := shFreeUser(t, company)
	shRejected(t, h, companies, func() draftFlowResponse { return shAccept(t, h, h.signer.validToken(t, otherSub), pending) }, 404, "invitation_invalid", "invitation is invalid or expired")
}
