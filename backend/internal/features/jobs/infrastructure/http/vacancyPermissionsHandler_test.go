package http

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	companiesvalueobjects "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/valueobjects"
	identitysecurity "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/drafts"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/vacancypermissions"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

const vacancyPermissionsPath = "/v2/me/company/vacancy-permissions"

type fakePermissionsReader struct {
	calls          int
	company, actor uuid.UUID
	ids            []uuid.UUID
	items          []vacancypermissions.Item
	err            error
}

func (f *fakePermissionsReader) VacancyPermissions(_ context.Context, company, actor uuid.UUID, ids []uuid.UUID) ([]vacancypermissions.Item, error) {
	f.calls++
	f.company, f.actor, f.ids = company, actor, ids
	return f.items, f.err
}

func vacancyPermissionsRouter(reader vacancypermissions.Reader) http.Handler {
	r := chi.NewRouter()
	r.Use(NoStore, func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			ctx := identitysecurity.ContextWithCompanyContext(req.Context(), identitysecurity.CompanyContext{
				CompanyID: reqCompanyID, UserID: reqUserID, Role: companiesvalueobjects.RecruiterRole,
			})
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	})
	r.Get(vacancyPermissionsPath, NewVacancyPermissionsHandler(reader).Get)
	return r
}

func getVacancyPermissions(t *testing.T, reader vacancypermissions.Reader, query string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	vacancyPermissionsRouter(reader).ServeHTTP(rec, httptest.NewRequest("GET", vacancyPermissionsPath+query, nil))
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("Cache-Control = %q", rec.Header().Get("Cache-Control"))
	}
	return rec
}

func TestVacancyPermissions_ExactWireInReaderOrder(t *testing.T) {
	a, b := uuid.MustParse("0192a000-0000-7000-8000-00000000000a"), uuid.MustParse("0192a000-0000-7000-8000-00000000000b")
	reader := &fakePermissionsReader{items: []vacancypermissions.Item{
		{ID: b, AllowedActions: []string{"pause", "close"}},
		{ID: a, AllowedActions: nil},
	}}
	rec := getVacancyPermissions(t, reader, "?ids="+b.String()+","+a.String()+","+b.String())
	want := `{"items":[{"id":"` + b.String() + `","allowed_actions":["pause","close"]},{"id":"` + a.String() + `","allowed_actions":[]}]}` + "\n"
	if rec.Code != 200 || rec.Body.String() != want || !strings.HasPrefix(rec.Header().Get("Content-Type"), "application/json") {
		t.Fatalf("got %d %q %v", rec.Code, rec.Body, rec.Header())
	}
	if reader.calls != 1 || reader.company != reqCompanyID || reader.actor != reqUserID || !reflect.DeepEqual(reader.ids, []uuid.UUID{b, a}) {
		t.Fatalf("reader got %+v", reader)
	}
}

func TestVacancyPermissions_EmptyResultIsAnEmptyArray(t *testing.T) {
	rec := getVacancyPermissions(t, &fakePermissionsReader{}, "?ids="+uuid.NewString())
	if rec.Code != 200 || rec.Body.String() != `{"items":[]}`+"\n" {
		t.Fatalf("got %d %q", rec.Code, rec.Body)
	}
}

func TestVacancyPermissions_BadQueryNeverReachesTheStore(t *testing.T) {
	over := make([]string, vacancypermissions.MaxIDs+1)
	for i := range over {
		over[i] = uuid.NewString()
	}
	const invalid = `{"error":"invalid request","code":"invalid_request"}` + "\n"
	const tooMany = `{"error":"validation failed","code":"validation_error","fields":[{"field":"ids","code":"too_many"}]}` + "\n"
	for name, tc := range map[string]struct{ query, body string }{
		"missing":   {"", invalid},
		"empty":     {"?ids=", invalid},
		"malformed": {"?ids=nope", invalid},
		"uppercase": {"?ids=" + strings.ToUpper(uuid.NewString()), invalid},
		"extra key": {"?ids=" + uuid.NewString() + "&x=1", invalid},
		"over cap":  {"?ids=" + strings.Join(over, ","), tooMany},
	} {
		reader := &fakePermissionsReader{}
		rec := getVacancyPermissions(t, reader, tc.query)
		if rec.Code != 400 || rec.Body.String() != tc.body || reader.calls != 0 {
			t.Errorf("%s: got %d %q calls=%d", name, rec.Code, rec.Body, reader.calls)
		}
	}
}

func TestVacancyPermissions_StoreGateErrorsUseTheDraftCatalog(t *testing.T) {
	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{drafts.ErrUnauthenticated, 401, "unauthenticated"},
		{drafts.ErrForbidden, 403, "forbidden"},
		{drafts.ErrCompanyInactive, 403, "company_inactive"},
		{errors.New("boom"), 500, "internal_error"},
	} {
		rec := getVacancyPermissions(t, &fakePermissionsReader{err: tc.err}, "?ids="+uuid.NewString())
		if rec.Code != tc.status || !strings.Contains(rec.Body.String(), `"code":"`+tc.code+`"`) {
			t.Errorf("%v: got %d %q", tc.err, rec.Code, rec.Body)
		}
	}
}
