package http

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/clients/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/clients/domain"
	identitysecurity "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

type stubStore struct {
	clients         []domain.Client
	contacts        []domain.Contact
	createErr       error
	updateErr       error
	disableErr      error
	createdContact  domain.Contact
	updatedContact  domain.Contact
	lastUpdateInput *domain.UpdateContactInput
	lastClientID    uuid.UUID
	lastContactID   uuid.UUID
}

func (s *stubStore) ListClients(_ context.Context, _ uuid.UUID, _ application.ListClientsRequest) (application.ClientPage, error) {
	return application.ClientPage{Items: s.clients}, nil
}

func (s *stubStore) GetClient(_ context.Context, _, _ uuid.UUID) (domain.Client, error) {
	if len(s.clients) == 0 {
		return domain.Client{}, domain.ErrNotFound
	}
	return s.clients[0], nil
}

func (s *stubStore) ListContacts(_ context.Context, _, _ uuid.UUID) ([]domain.Contact, error) {
	return s.contacts, nil
}

func (s *stubStore) CreateContact(_ context.Context, _, _, _ uuid.UUID, _ domain.CreateContactInput) (domain.Contact, error) {
	if s.createErr != nil {
		return domain.Contact{}, s.createErr
	}
	return s.createdContact, nil
}

func (s *stubStore) UpdateContact(_ context.Context, _, clientID, contactID, _ uuid.UUID, input domain.UpdateContactInput) (domain.Contact, error) {
	s.lastClientID = clientID
	s.lastContactID = contactID
	s.lastUpdateInput = &input
	if s.updateErr != nil {
		return domain.Contact{}, s.updateErr
	}
	return s.updatedContact, nil
}

func (s *stubStore) DisableContact(_ context.Context, _, clientID, contactID, _ uuid.UUID) error {
	s.lastClientID = clientID
	s.lastContactID = contactID
	return s.disableErr
}

func fakeDecodeCursor(token string) (*string, *uuid.UUID, error) {
	return nil, nil, nil
}

func withCompanyContext(r *http.Request, companyID, userID uuid.UUID) *http.Request {
	ctx := identitysecurity.ContextWithCompanyContext(r.Context(), identitysecurity.CompanyContext{
		CompanyID: companyID,
		UserID:    userID,
	})
	return r.WithContext(ctx)
}

func withChi(r *http.Request, params map[string]string) *http.Request {
	rctx := chi.NewRouteContext()
	for k, v := range params {
		rctx.URLParams.Add(k, v)
	}
	return r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))
}

func newTestHandler(store *stubStore) *Handler {
	return NewHandler(store, fakeDecodeCursor)
}

func TestListClients_OK(t *testing.T) {
	store := &stubStore{
		clients: []domain.Client{
			{ID: uuid.New(), Kind: "client", Name: "ACME", ActiveContacts: 2},
		},
	}
	h := newTestHandler(store)
	rec := httptest.NewRecorder()
	req := httptest.NewRequest("GET", "/v2/me/company/clients", nil)
	req = withCompanyContext(req, uuid.New(), uuid.New())
	h.listClients(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("want 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var page clientPageResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &page); err != nil {
		t.Fatal(err)
	}
	if len(page.Items) != 1 || page.Items[0].Name != "ACME" {
		t.Fatalf("unexpected items: %+v", page.Items)
	}
}

func TestCreateContact_EmailDuplicate(t *testing.T) {
	store := &stubStore{createErr: domain.ErrEmailDuplicate}
	h := newTestHandler(store)

	body := `{"full_name":"Ana","email":"ana@example.com"}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest("POST", "/", bytes.NewBufferString(body))
	req = withCompanyContext(req, uuid.New(), uuid.New())
	req = withChi(req, map[string]string{"id": uuid.New().String()})
	h.createContact(rec, req)

	if rec.Code != http.StatusConflict {
		t.Fatalf("want 409, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestCreateContact_ValidationError(t *testing.T) {
	store := &stubStore{
		createErr: &domain.ValidationError{Fields: []domain.FieldError{
			{Field: "email", Code: "required"},
		}},
	}
	h := newTestHandler(store)
	body := `{"full_name":"Ana"}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest("POST", "/", bytes.NewBufferString(body))
	req = withCompanyContext(req, uuid.New(), uuid.New())
	req = withChi(req, map[string]string{"id": uuid.New().String()})
	h.createContact(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("want 400, got %d: %s", rec.Code, rec.Body.String())
	}
	var resp map[string]any
	json.Unmarshal(rec.Body.Bytes(), &resp)
	if resp["code"] != "validation_error" {
		t.Fatalf("want validation_error, got %v", resp["code"])
	}
	fields, ok := resp["fields"].([]any)
	if !ok || len(fields) == 0 {
		t.Fatal("expected fields in validation error")
	}
}

func TestCreateContact_StrictDecoding(t *testing.T) {
	h := newTestHandler(&stubStore{})
	tests := []struct {
		name string
		body string
	}{
		{"unknown key", `{"full_name":"A","email":"a@b.c","extra":1}`},
		{"trailing data", `{"full_name":"A","email":"a@b.c"}[]`},
		{"not object", `[]`},
		{"duplicate key", `{"full_name":"A","full_name":"B","email":"a@b.c"}`},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			req := httptest.NewRequest("POST", "/", bytes.NewBufferString(tc.body))
			req = withCompanyContext(req, uuid.New(), uuid.New())
			req = withChi(req, map[string]string{"id": uuid.New().String()})
			h.createContact(rec, req)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("want 400, got %d: %s", rec.Code, rec.Body.String())
			}
		})
	}
}

func TestUpdateContact_CanDecideRequired(t *testing.T) {
	h := newTestHandler(&stubStore{})
	body := `{"full_name":"Ana"}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest("PUT", "/", bytes.NewBufferString(body))
	req = withCompanyContext(req, uuid.New(), uuid.New())
	req = withChi(req, map[string]string{"id": uuid.New().String(), "cid": uuid.New().String()})
	h.updateContact(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("want 400, got %d: %s", rec.Code, rec.Body.String())
	}
	var resp map[string]any
	json.Unmarshal(rec.Body.Bytes(), &resp)
	if resp["code"] != "validation_error" {
		t.Fatalf("want validation_error, got %v", resp["code"])
	}
}

func TestUpdateContact_RejectsEmailInBody(t *testing.T) {
	h := newTestHandler(&stubStore{})
	body := `{"full_name":"Ana","can_decide":true,"email":"a@b.c"}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest("PUT", "/", bytes.NewBufferString(body))
	req = withCompanyContext(req, uuid.New(), uuid.New())
	req = withChi(req, map[string]string{"id": uuid.New().String(), "cid": uuid.New().String()})
	h.updateContact(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("want 400 for unknown 'email' key in PUT, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestUpdateContact_PassesClientAndContactIDs(t *testing.T) {
	now := time.Now()
	cID := uuid.New()
	xID := uuid.New()
	store := &stubStore{updatedContact: domain.Contact{
		ID: xID, ClientID: cID, FullName: "Ana", Email: "a@b.c", CanDecide: true, CreatedAt: now,
	}}
	h := newTestHandler(store)
	body := `{"full_name":"Ana","can_decide":true}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest("PUT", "/", bytes.NewBufferString(body))
	req = withCompanyContext(req, uuid.New(), uuid.New())
	req = withChi(req, map[string]string{"id": cID.String(), "cid": xID.String()})
	h.updateContact(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("want 200, got %d: %s", rec.Code, rec.Body.String())
	}
	if store.lastClientID != cID {
		t.Errorf("clientID = %s, want %s", store.lastClientID, cID)
	}
	if store.lastContactID != xID {
		t.Errorf("contactID = %s, want %s", store.lastContactID, xID)
	}
}

func TestDisableContact_Idempotent(t *testing.T) {
	h := newTestHandler(&stubStore{})
	rec := httptest.NewRecorder()
	req := httptest.NewRequest("DELETE", "/", nil)
	req = withCompanyContext(req, uuid.New(), uuid.New())
	req = withChi(req, map[string]string{"id": uuid.New().String(), "cid": uuid.New().String()})
	h.disableContact(rec, req)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("want 204, got %d", rec.Code)
	}
}

func TestDisableContact_NotFound(t *testing.T) {
	h := newTestHandler(&stubStore{disableErr: domain.ErrNotFound})
	rec := httptest.NewRecorder()
	req := httptest.NewRequest("DELETE", "/", nil)
	req = withCompanyContext(req, uuid.New(), uuid.New())
	req = withChi(req, map[string]string{"id": uuid.New().String(), "cid": uuid.New().String()})
	h.disableContact(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("want 404, got %d", rec.Code)
	}
}

func TestContactItem_ExplicitNulls(t *testing.T) {
	c := domain.Contact{
		ID: uuid.New(), ClientID: uuid.New(), FullName: "X", Email: "x@y.z",
		CanDecide: true, CreatedAt: time.Now(),
	}
	item := toContactItem(c)
	b, _ := json.Marshal(item)
	var raw map[string]any
	json.Unmarshal(b, &raw)
	if _, ok := raw["phone"]; !ok {
		t.Error("phone must be present (explicit null)")
	}
	if _, ok := raw["disabled_at"]; !ok {
		t.Error("disabled_at must be present (explicit null)")
	}
	if raw["phone"] != nil {
		t.Error("phone should be null, not omitted")
	}
	if raw["disabled_at"] != nil {
		t.Error("disabled_at should be null, not omitted")
	}
}
