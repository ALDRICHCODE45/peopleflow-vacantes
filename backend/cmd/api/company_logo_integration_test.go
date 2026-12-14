//go:build integration

package main

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/google/uuid"
)

// companyLogoTestBaseURL is the APP_BASE_URL of the draft flow harness; https so
// the public jobs projection keeps the logo.
const companyLogoTestBaseURL = "https://app.example.test"

// insertLogoTestMedia stores a site media row directly; the upload path is
// covered by the direct upload tests and the logo routes never read bytes.
func insertLogoTestMedia(t *testing.T, h *draftFlowHarness, company, actor uuid.UUID, kind, contentType string) uuid.UUID {
	t.Helper()
	id := uuid.New()
	if _, err := h.pool.Exec(context.Background(), `INSERT INTO company_site_media(id,company_id,kind,storage_key,content_type,width,height,byte_size,created_by) VALUES($1,$2,$3,$4,$5,200,200,1,$6)`,
		id, company, kind, strings.ReplaceAll(uuid.NewString(), "-", "")+strings.ReplaceAll(uuid.NewString(), "-", ""), contentType, actor); err != nil {
		t.Fatal(err)
	}
	return id
}

// companyLogoState is every row a logo request could touch.
func companyLogoState(t *testing.T, h *draftFlowHarness, company uuid.UUID) string {
	t.Helper()
	var raw string
	if err := h.pool.QueryRow(context.Background(), `SELECT jsonb_build_object(
 'company',(SELECT to_jsonb(c) FROM companies c WHERE id=$1),
 'media',(SELECT jsonb_agg(to_jsonb(m) ORDER BY id) FROM company_site_media m WHERE company_id=$1),
 'audit',(SELECT count(*) FROM audit_events WHERE company_id=$1))::text`, company).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	return raw
}

// companyLogoIssues answers the publish check's issue codes for a site that is
// not otherwise publishable (the default draft), so publish never succeeds.
func companyLogoIssues(t *testing.T, h *draftFlowHarness, token string) map[string]bool {
	t.Helper()
	r := h.do(t, "POST", "/v2/me/company/site/publish", "", token, map[string]string{"If-Match": `"1"`})
	draftFlowAssertError(t, r, 422, "publish_blocked")
	out := map[string]bool{}
	for _, raw := range draftFlowObject(t, r.body)["issues"].([]any) {
		out[raw.(map[string]any)["code"].(string)] = true
	}
	return out
}

func TestCompanyLogoFlow(t *testing.T) {
	h := newDraftFlowHarness(t)
	ctx := context.Background()
	company, ownerID, ownerSub := draftFlowNewPrincipal(t, h.pool, "active")
	other, otherOwner, _ := draftFlowNewPrincipal(t, h.pool, "active")
	siteFlowCleanup(t, h, company.companyID)
	siteFlowCleanup(t, h, other.companyID)
	owner := h.actor(t, ownerID, ownerSub)
	recruiterID, recruiterSub := company.addUser(t, "recruiter")
	stakeholderID, stakeholderSub := company.addUser(t, "stakeholder")
	recruiter, stakeholder := h.actor(t, recruiterID, recruiterSub), h.actor(t, stakeholderID, stakeholderSub)
	shReadableCompany(t, h, company.companyID)

	logo := insertLogoTestMedia(t, h, company.companyID, ownerID, "logo", "image/png")
	cover := insertLogoTestMedia(t, h, company.companyID, ownerID, "cover", "image/png")
	foreign := insertLogoTestMedia(t, h, other.companyID, otherOwner, "logo", "image/png")
	jsonHeader := map[string]string{"Content-Type": "application/json"}
	put := func(token, body string) draftFlowResponse {
		return h.do(t, "PUT", "/v2/me/company/logo", body, token, jsonHeader)
	}
	del := func(token string) draftFlowResponse { return h.do(t, "DELETE", "/v2/me/company/logo", "", token, nil) }
	mediaBody := func(id uuid.UUID) string { return `{"media_id":"` + id.String() + `"}` }

	// The site row exists (GET creates it) and the publish check flags the missing logo.
	siteFlowDraft(t, h.do(t, "GET", "/v2/me/company/site", "", owner.token, nil))
	if !companyLogoIssues(t, h, owner.token)["company_logo_missing"] {
		t.Fatal("company_logo_missing absent before the logo is set")
	}

	// Rejections write nothing: roles, foreign/non-logo/unknown media, malformed bodies.
	before := companyLogoState(t, h, company.companyID)
	for _, actor := range []draftFlowActor{recruiter, stakeholder} {
		draftFlowAssertError(t, put(actor.token, mediaBody(logo)), 403, "forbidden")
		draftFlowAssertError(t, del(actor.token), 403, "forbidden")
	}
	for _, id := range []uuid.UUID{foreign, cover, uuid.New()} {
		r := put(owner.token, mediaBody(id))
		draftFlowAssertNoStore(t, r)
		if r.status != 400 || string(r.body) != `{"error":"validation failed","code":"validation_error","fields":[{"field":"media_id","code":"invalid"}]}`+"\n" {
			t.Fatalf("%s: %d %s", id, r.status, r.body)
		}
	}
	for _, body := range []string{`{"media_id":"` + logo.String() + `","x":1}`, `{`, `{}`} {
		draftFlowAssertError(t, put(owner.token, body), 400, "invalid_request")
	}
	if after := companyLogoState(t, h, company.companyID); after != before {
		t.Fatalf("rejected requests changed state:\n%s\n%s", before, after)
	}

	// The owner sets the logo: one UPDATE, one CompanyUpdated row without profile values.
	wantURL := companyLogoTestBaseURL + "/media/sitios/" + logo.String()
	set := put(owner.token, mediaBody(logo))
	draftFlowAssertNoStore(t, set)
	if set.status != 200 {
		t.Fatalf("%d %s", set.status, set.body)
	}
	var updatedAt time.Time
	var rowURL string
	var rowMedia *uuid.UUID
	if err := h.pool.QueryRow(ctx, `SELECT logo_url, logo_media_id, updated_at FROM companies WHERE id=$1`, company.companyID).Scan(&rowURL, &rowMedia, &updatedAt); err != nil {
		t.Fatal(err)
	}
	if rowURL != wantURL || rowMedia == nil || *rowMedia != logo {
		t.Fatalf("row: %q %v", rowURL, rowMedia)
	}
	wantBody := `{"logo_url":"` + wantURL + `","logo_media_id":"` + logo.String() + `","updated_at":"` + updatedAt.UTC().Format(time.RFC3339Nano) + `"}` + "\n"
	if string(set.body) != wantBody {
		t.Fatalf("body %s, want %s", set.body, wantBody)
	}
	updates := auditRowsOf(t, h.pool, company.companyID, audit.EventCompanyUpdated)
	if len(updates) != 1 {
		t.Fatalf("CompanyUpdated rows = %d", len(updates))
	}
	assertAuditRow(t, updates[0], wantAuditRow{actor: ownerID, eventType: audit.EventCompanyUpdated, entityType: audit.EntityCompany, entityID: company.companyID, company: company.companyID, metadata: map[string]any{}})

	// Re-setting the same media is idempotent: same body, no write, no audit row.
	again := put(owner.token, mediaBody(logo))
	if again.status != 200 || string(again.body) != wantBody || len(auditRowsOf(t, h.pool, company.companyID, audit.EventCompanyUpdated)) != 1 {
		t.Fatalf("repeat: %d %s", again.status, again.body)
	}

	// Every reader sees the new logo_url (S3): publish check, public company, public jobs.
	if companyLogoIssues(t, h, owner.token)["company_logo_missing"] {
		t.Fatal("company_logo_missing still reported after the logo is set")
	}
	profile := h.do(t, "GET", "/companies/"+company.companyID.String(), "", "", nil)
	if profile.status != 200 || draftFlowObject(t, profile.body)["logo_url"] != wantURL {
		t.Fatalf("public company: %d %s", profile.status, profile.body)
	}
	// The settings page reloads the company from GET /me/company: the logo must be there.
	mine := h.do(t, "GET", "/me/company", "", owner.token, nil)
	if mine.status != 200 || draftFlowObject(t, mine.body)["company"].(map[string]any)["logo_url"] != wantURL {
		t.Fatalf("GET /me/company after PUT: %d %s", mine.status, mine.body)
	}
	marker := "companylogo" + strings.ReplaceAll(uuid.NewString(), "-", "")
	publicFlowLegacy(t, h, company.companyID, marker, "Logo job", "", time.Now().UTC(), nil)
	items := publicFlowGet(t, h, "/v2/jobs?q="+marker, 200)["items"].([]any)
	if len(items) != 1 || items[0].(map[string]any)["company"].(map[string]any)["logo_url"] != wantURL {
		t.Fatalf("public jobs: %v", items)
	}

	// DELETE clears both columns (204, audited); a repeat is a no-op 204.
	cleared := del(owner.token)
	draftFlowAssertNoStore(t, cleared)
	if cleared.status != http.StatusNoContent || len(cleared.body) != 0 {
		t.Fatalf("%d %s", cleared.status, cleared.body)
	}
	var clearedURL *string
	if err := h.pool.QueryRow(ctx, `SELECT logo_url, logo_media_id FROM companies WHERE id=$1`, company.companyID).Scan(&clearedURL, &rowMedia); err != nil || clearedURL != nil || rowMedia != nil {
		t.Fatalf("after DELETE: %v %v %v", clearedURL, rowMedia, err)
	}
	if mine := h.do(t, "GET", "/me/company", "", owner.token, nil); mine.status != 200 || draftFlowObject(t, mine.body)["company"].(map[string]any)["logo_url"] != nil {
		t.Fatalf("GET /me/company after DELETE: %d %s", mine.status, mine.body)
	}
	if again := del(owner.token); again.status != http.StatusNoContent {
		t.Fatalf("repeat DELETE: %d %s", again.status, again.body)
	}
	updates = auditRowsOf(t, h.pool, company.companyID, audit.EventCompanyUpdated)
	if len(updates) != 2 {
		t.Fatalf("CompanyUpdated rows after DELETE = %d", len(updates))
	}
	assertAuditRow(t, updates[1], wantAuditRow{actor: ownerID, eventType: audit.EventCompanyUpdated, entityType: audit.EntityCompany, entityID: company.companyID, company: company.companyID, metadata: map[string]any{}})
	if !companyLogoIssues(t, h, owner.token)["company_logo_missing"] {
		t.Fatal("company_logo_missing absent after DELETE")
	}

	// DELETE also clears a logo_url written before this endpoint (PATCH /me/company).
	if _, err := h.pool.Exec(ctx, `UPDATE companies SET logo_url='https://legacy.example.test/logo.png' WHERE id=$1`, company.companyID); err != nil {
		t.Fatal(err)
	}
	if r := del(owner.token); r.status != http.StatusNoContent {
		t.Fatalf("legacy DELETE: %d %s", r.status, r.body)
	}
	if n := draftFlowCount(t, h.pool, `SELECT count(*) FROM companies WHERE id=$1 AND logo_url IS NULL`, company.companyID); n != 1 {
		t.Fatal("legacy logo_url not cleared")
	}
}
