package main

import (
	"context"
	"net/http"
	"testing"
	"time"

	auditentities "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	companiesusecases "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/application/usecases"
	roles "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/valueobjects"
	companieshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/infrastructure/http"
	"github.com/google/uuid"
)

// routeLogoWriter accepts every media id and counts the calls that reach it.
type routeLogoWriter struct{ calls int }

func (w *routeLogoWriter) SetCompanyLogo(context.Context, uuid.UUID, uuid.UUID, string, auditentities.AuditEvent) (time.Time, error) {
	w.calls++
	return time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC), nil
}

func (w *routeLogoWriter) ClearCompanyLogo(context.Context, uuid.UUID, auditentities.AuditEvent) error {
	w.calls++
	return nil
}

// PUT/DELETE /v2/me/company/logo (odd/tasks/company-logo-upload.md S5-S6): owner
// only, no-store on every answer including the gate rejections.
func TestCompanyLogoRoutes(t *testing.T) {
	media := uuid.NewString()
	body := `{"media_id":"` + media + `"}`
	for _, tt := range []struct {
		name, method, body, sub, role, base string
		status                              int
		code                                string
	}{
		{name: "put unauthenticated", method: "PUT", body: body, status: 401, code: "unauthenticated"},
		{name: "put candidate", method: "PUT", body: body, sub: "s", role: "candidate", status: 403, code: "forbidden"},
		{name: "put recruiter", method: "PUT", body: body, sub: "s", role: "recruiter", status: 403, code: "forbidden"},
		{name: "put stakeholder", method: "PUT", body: body, sub: "s", role: "stakeholder", status: 403, code: "forbidden"},
		{name: "put owner", method: "PUT", body: body, sub: "s", role: "owner", base: "https://app.example.test", status: 200},
		{name: "put owner without base url", method: "PUT", body: body, sub: "s", role: "owner", status: 503, code: "service_unavailable"},
		{name: "delete unauthenticated", method: "DELETE", status: 401, code: "unauthenticated"},
		{name: "delete recruiter", method: "DELETE", sub: "s", role: "recruiter", status: 403, code: "forbidden"},
		{name: "delete stakeholder", method: "DELETE", sub: "s", role: "stakeholder", status: 403, code: "forbidden"},
		{name: "delete owner", method: "DELETE", sub: "s", role: "owner", status: 204},
	} {
		t.Run(tt.name, func(t *testing.T) {
			writer := &routeLogoWriter{}
			handler := companieshttp.NewCompanyHandler(companiesusecases.NewCompanyService(nil).WithLogo(writer, tt.base))
			r := newRouter(routerDeps{requireAuth: routeRequireAuth, requireRecruiter: routeRoleGate(roles.RecruiterRole, "recruiter"), requireOwner: routeRoleGate(roles.OwnerRole, "owner"), companyHandler: handler})
			w := doRouteRequest(t, r, tt.method, "/v2/me/company/logo", tt.body, map[string]string{"X-Test-Sub": tt.sub, "X-Test-Role": tt.role})
			if w.Code != tt.status {
				t.Fatalf("%d %s", w.Code, w.Body)
			}
			assertDraftRouteNoStore(t, w)
			if tt.code != "" && routeCatalogCode(t, w) != tt.code {
				t.Fatal(w.Body)
			}
			wantCalls := 0
			if tt.status == http.StatusOK || tt.status == http.StatusNoContent {
				wantCalls = 1
			}
			if writer.calls != wantCalls {
				t.Fatalf("writer calls = %d, want %d", writer.calls, wantCalls)
			}
		})
	}
}
