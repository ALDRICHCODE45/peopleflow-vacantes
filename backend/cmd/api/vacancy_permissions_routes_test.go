package main

import (
	"context"
	"reflect"
	"testing"

	companiesvalueobjects "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/valueobjects"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/vacancypermissions"
	jobshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/http"
	"github.com/google/uuid"
)

// GET /v2/me/company/vacancy-permissions on the production route table (vacancy-permissions-v1): it sits in the
// NoStore + requireAuth + requireRecruiter group, so NoStore runs before both gates and a rejected caller never reaches the
// store. The gates and the store are fakes; the real ones are vacancy_permissions_integration_test.go.

const vacancyPermissionsURL = "/v2/me/company/vacancy-permissions"

type routePermissionsReader struct {
	calls          int
	company, actor uuid.UUID
	ids            []uuid.UUID
}

func (f *routePermissionsReader) VacancyPermissions(_ context.Context, company, actor uuid.UUID, ids []uuid.UUID) ([]vacancypermissions.Item, error) {
	f.calls++
	f.company, f.actor, f.ids = company, actor, ids
	return []vacancypermissions.Item{{ID: ids[0], AllowedActions: []string{"pause", "close"}}}, nil
}

func TestVacancyPermissionsRouteGatesAndNoStore(t *testing.T) {
	reader := &routePermissionsReader{}
	router := newRouter(routerDeps{
		requireAuth:               routeRequireAuth,
		requireRecruiter:          routeRoleGate(companiesvalueobjects.RecruiterRole, routeTestRecruiterHeader),
		requireOwner:              routeRoleGate(companiesvalueobjects.OwnerRole, routeTestOwnerHeader),
		vacancyPermissionsHandler: jobshttp.NewVacancyPermissionsHandler(reader),
	})
	id := routeTestDraftID.String()
	url := vacancyPermissionsURL + "?ids=" + id + "," + id
	for _, tc := range []struct {
		name    string
		headers map[string]string
		status  int
		code    string
	}{
		{"anonymous", nil, 401, "unauthenticated"},
		{"not a recruiter", map[string]string{"X-Test-Sub": "sub", "X-Test-Role": "stakeholder"}, 403, "forbidden"},
	} {
		rec := doRouteRequest(t, router, "GET", url, "", tc.headers)
		assertDraftRouteNoStore(t, rec)
		if rec.Code != tc.status || routeCatalogCode(t, rec) != tc.code {
			t.Fatalf("%s: %d %s", tc.name, rec.Code, rec.Body)
		}
	}
	if reader.calls != 0 {
		t.Fatalf("a rejected caller reached the store %d times", reader.calls)
	}
	rec := doRouteRequest(t, router, "GET", url, "", map[string]string{"X-Test-Sub": "sub", "X-Test-Role": routeTestRecruiterHeader})
	assertDraftRouteNoStore(t, rec)
	if want := `{"items":[{"id":"` + id + `","allowed_actions":["pause","close"]}]}` + "\n"; rec.Code != 200 || rec.Body.String() != want {
		t.Fatalf("recruiter: %d %s", rec.Code, rec.Body)
	}
	if reader.calls != 1 || reader.company != routeTestCompanyID || reader.actor != routeTestActorID || !reflect.DeepEqual(reader.ids, []uuid.UUID{routeTestDraftID}) {
		t.Fatalf("the store got %+v", reader)
	}
	rec = doRouteRequest(t, router, "GET", vacancyPermissionsURL, "", map[string]string{"X-Test-Sub": "sub", "X-Test-Role": routeTestRecruiterHeader})
	assertDraftRouteNoStore(t, rec)
	if rec.Code != 400 || routeCatalogCode(t, rec) != "invalid_request" || reader.calls != 1 {
		t.Fatalf("missing ids: %d %s calls=%d", rec.Code, rec.Body, reader.calls)
	}
}
