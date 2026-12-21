// Unit tests for PUT/DELETE /v2/me/company/logo (odd/tasks/company-logo-upload.md
// S5-S6): the handler drives the real CompanyService against an in-memory logo
// writer that mimics the Postgres adapter (ownership + kind check, idempotent
// writes, one audit event per change).
package http

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	auditentities "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/application/usecases"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/repositories"
	identitysecurity "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

type logoMedia struct {
	company uuid.UUID
	kind    string
}

// memLogoStore is the in-memory stand-in for the companies row + company_site_media.
type memLogoStore struct {
	media     map[uuid.UUID]logoMedia
	mediaID   *uuid.UUID
	url       *string
	updatedAt time.Time
	events    []auditentities.AuditEvent
	writes    int
	tick      time.Time
}

func newMemLogoStore() *memLogoStore {
	start := time.Date(2026, 12, 12, 10, 0, 0, 123456000, time.UTC)
	return &memLogoStore{media: map[uuid.UUID]logoMedia{}, updatedAt: start, tick: start}
}

func (m *memLogoStore) SetCompanyLogo(_ context.Context, company, media uuid.UUID, url string, event auditentities.AuditEvent) (time.Time, error) {
	row, ok := m.media[media]
	if !ok || row.company != company || row.kind != "logo" {
		return time.Time{}, entities.ErrCompanyLogoMediaInvalid
	}
	if m.mediaID != nil && *m.mediaID == media && m.url != nil && *m.url == url {
		return m.updatedAt, nil
	}
	m.mediaID, m.url = &media, &url
	m.tick = m.tick.Add(time.Second)
	m.updatedAt = m.tick
	m.writes++
	m.events = append(m.events, event)
	return m.updatedAt, nil
}

func (m *memLogoStore) ClearCompanyLogo(_ context.Context, _ uuid.UUID, event auditentities.AuditEvent) error {
	if m.mediaID == nil && m.url == nil {
		return nil
	}
	m.mediaID, m.url = nil, nil
	m.tick = m.tick.Add(time.Second)
	m.updatedAt = m.tick
	m.writes++
	m.events = append(m.events, event)
	return nil
}

var _ repositories.CompanyLogoWriter = (*memLogoStore)(nil)

var (
	logoTestCompany = uuid.MustParse("0191a7d0-0000-7000-8000-000000000001")
	logoTestUser    = uuid.MustParse("0191a7d0-0000-7000-8000-000000000002")
	logoTestOther   = uuid.MustParse("0191a7d0-0000-7000-8000-000000000003")
	logoTestMedia   = uuid.MustParse("0191a7d0-0000-7000-8000-0000000000a1")
	logoTestCover   = uuid.MustParse("0191a7d0-0000-7000-8000-0000000000a2")
	logoTestForeign = uuid.MustParse("0191a7d0-0000-7000-8000-0000000000a3")
)

func newLogoRouter(store *memLogoStore, base string) http.Handler {
	store.media[logoTestMedia] = logoMedia{logoTestCompany, "logo"}
	store.media[logoTestCover] = logoMedia{logoTestCompany, "cover"}
	store.media[logoTestForeign] = logoMedia{logoTestOther, "logo"}
	h := NewCompanyHandler(usecases.NewCompanyService(nil).WithLogo(store, base)).CompanyHandlers()
	r := chi.NewRouter()
	r.Put("/v2/me/company/logo", h.PutLogo)
	r.Delete("/v2/me/company/logo", h.DeleteLogo)
	return r
}

func doLogo(router http.Handler, method, body string, withContext bool) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, "/v2/me/company/logo", strings.NewReader(body))
	if withContext {
		cc := identitysecurity.CompanyContext{CompanyID: logoTestCompany, UserID: logoTestUser}
		req = req.WithContext(identitysecurity.ContextWithCompanyContext(req.Context(), cc))
	}
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)
	return w
}

const logoValidationBody = `{"error":"validation failed","code":"validation_error","fields":[{"field":"media_id","code":"invalid"}]}` + "\n"

func assertLogoResponse(t *testing.T, w *httptest.ResponseRecorder, status int, body string) {
	t.Helper()
	if w.Code != status || w.Body.String() != body {
		t.Fatalf("got %d %q, want %d %q", w.Code, w.Body.String(), status, body)
	}
}

func TestPutCompanyLogo_SetsLogoAndIsIdempotent(t *testing.T) {
	store := newMemLogoStore()
	router := newLogoRouter(store, "https://app.example.test")
	want := `{"logo_url":"https://app.example.test/media/sitios/` + logoTestMedia.String() + `","logo_media_id":"` + logoTestMedia.String() + `","updated_at":"2026-12-12T10:00:01.123456Z"}` + "\n"

	w := doLogo(router, http.MethodPut, `{"media_id":"`+logoTestMedia.String()+`"}`, true)
	assertLogoResponse(t, w, http.StatusOK, want)
	if ct := w.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Fatalf("content type %q", ct)
	}
	if store.writes != 1 || len(store.events) != 1 || store.events[0].EventType != auditentities.EventCompanyUpdated || len(store.events[0].Metadata) != 0 {
		t.Fatalf("writes=%d events=%+v", store.writes, store.events)
	}

	// Re-setting the same media answers the same body and writes nothing.
	w = doLogo(router, http.MethodPut, `{"media_id":"`+strings.ToUpper(logoTestMedia.String())+`"}`, true)
	assertLogoResponse(t, w, http.StatusOK, want)
	if store.writes != 1 || len(store.events) != 1 {
		t.Fatalf("repeat wrote: writes=%d events=%d", store.writes, len(store.events))
	}
}

func TestPutCompanyLogo_RejectsUnusableMediaWithoutWriting(t *testing.T) {
	for name, id := range map[string]string{
		"other company's logo": logoTestForeign.String(),
		"cover kind":           logoTestCover.String(),
		"unknown id":           uuid.NewString(),
		"nil uuid":             uuid.Nil.String(),
		"not a uuid":           "logo.png",
		"uuid without dashes":  strings.ReplaceAll(logoTestMedia.String(), "-", ""),
		"urn uuid":             "urn:uuid:" + logoTestMedia.String(),
		"braced uuid":          "{" + logoTestMedia.String() + "}",
		"empty":                "",
	} {
		t.Run(name, func(t *testing.T) {
			store := newMemLogoStore()
			w := doLogo(newLogoRouter(store, "https://app.example.test"), http.MethodPut, `{"media_id":"`+id+`"}`, true)
			assertLogoResponse(t, w, http.StatusBadRequest, logoValidationBody)
			if store.writes != 0 || store.mediaID != nil || len(store.events) != 0 {
				t.Fatal("rejected request wrote")
			}
		})
	}
}

func TestPutCompanyLogo_MalformedBodyIsInvalidRequest(t *testing.T) {
	for name, body := range map[string]string{
		"empty":         ``,
		"truncated":     `{"media_id":`,
		"array":         `[]`,
		"missing field": `{}`,
		"null":          `{"media_id":null}`,
		"number":        `{"media_id":1}`,
		"unknown field": `{"media_id":"` + logoTestMedia.String() + `","logo_url":"https://evil.test/x.png"}`,
		"trailing":      `{"media_id":"` + logoTestMedia.String() + `"}{}`,
		"duplicate":     `{"media_id":"` + logoTestCover.String() + `","media_id":"` + logoTestMedia.String() + `"}`,
	} {
		t.Run(name, func(t *testing.T) {
			store := newMemLogoStore()
			w := doLogo(newLogoRouter(store, "https://app.example.test"), http.MethodPut, body, true)
			assertLogoResponse(t, w, http.StatusBadRequest, `{"error":"invalid JSON body","code":"invalid_request"}`+"\n")
			if store.writes != 0 {
				t.Fatal("malformed body wrote")
			}
		})
	}
}

func TestPutCompanyLogo_OversizedBodyIs413(t *testing.T) {
	store := newMemLogoStore()
	body := `{"media_id":"` + logoTestMedia.String() + `"}` + strings.Repeat(" ", 4096)
	w := doLogo(newLogoRouter(store, "https://app.example.test"), http.MethodPut, body, true)
	assertLogoResponse(t, w, http.StatusRequestEntityTooLarge, `{"error":"payload too large","code":"payload_too_large"}`+"\n")
	if store.writes != 0 {
		t.Fatal("413 wrote")
	}
}

func TestPutCompanyLogo_BaseURLUnsetIs503(t *testing.T) {
	store := newMemLogoStore()
	w := doLogo(newLogoRouter(store, ""), http.MethodPut, `{"media_id":"`+logoTestMedia.String()+`"}`, true)
	assertLogoResponse(t, w, http.StatusServiceUnavailable, `{"error":"service unavailable","code":"service_unavailable"}`+"\n")
	if store.writes != 0 {
		t.Fatal("503 wrote")
	}
}

func TestDeleteCompanyLogo_ClearsAndIsIdempotent(t *testing.T) {
	store := newMemLogoStore()
	// DELETE works without APP_BASE_URL: clearing builds no URL.
	router := newLogoRouter(store, "")
	media, url := logoTestMedia, "https://app.example.test/media/sitios/"+logoTestMedia.String()
	store.mediaID, store.url = &media, &url
	for i := 0; i < 2; i++ {
		w := doLogo(router, http.MethodDelete, "", true)
		assertLogoResponse(t, w, http.StatusNoContent, "")
	}
	if store.mediaID != nil || store.url != nil || store.writes != 1 || len(store.events) != 1 {
		t.Fatalf("mediaID=%v url=%v writes=%d events=%d", store.mediaID, store.url, store.writes, len(store.events))
	}
	if e := store.events[0]; e.EventType != auditentities.EventCompanyUpdated || e.ActorID == nil || *e.ActorID != logoTestUser || len(e.Metadata) != 0 {
		t.Fatalf("event %+v", e)
	}
}

func TestCompanyLogo_MissingCompanyContextIs500(t *testing.T) {
	store := newMemLogoStore()
	router := newLogoRouter(store, "https://app.example.test")
	for _, method := range []string{http.MethodPut, http.MethodDelete} {
		w := doLogo(router, method, `{"media_id":"`+logoTestMedia.String()+`"}`, false)
		assertLogoResponse(t, w, http.StatusInternalServerError, `{"error":"an internal error occurred","code":"internal_error"}`+"\n")
	}
	if store.writes != 0 {
		t.Fatal("wrote without context")
	}
}
