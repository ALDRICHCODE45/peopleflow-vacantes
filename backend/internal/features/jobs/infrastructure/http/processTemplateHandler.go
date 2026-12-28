package http

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/valueobjects"
	identitysecurity "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/postgres/draftstore"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// ProcessTemplateHandler serves process-templates-v1 §3. The routes decide the roles.
type ProcessTemplateHandler struct {
	store *draftstore.ProcessTemplateStore
}

func NewProcessTemplateHandler(store *draftstore.ProcessTemplateStore) *ProcessTemplateHandler {
	return &ProcessTemplateHandler{store: store}
}

func (h *ProcessTemplateHandler) List(w http.ResponseWriter, r *http.Request) {
	who, ok := templatePrincipal(w, r)
	if !ok {
		return
	}
	found, err := h.store.List(r.Context(), who.CompanyID, who.UserID)
	if err != nil {
		writeTemplateError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, struct {
		draftstore.ProcessTemplates
		CanEdit bool `json:"can_edit"`
	}{found, who.Role == valueobjects.OwnerRole})
}

func (h *ProcessTemplateHandler) Create(w http.ResponseWriter, r *http.Request) {
	var in struct {
		ID         uuid.UUID       `json:"id"`
		Name       string          `json:"name"`
		Definition json.RawMessage `json:"definition"`
	}
	who, ok := templatePrincipal(w, r)
	if !ok || !readTemplateBody(w, r, &in) {
		return
	}
	if in.ID == uuid.Nil {
		httpjson.WriteValidationError(w, []httpjson.ValidationField{{Field: "id", Code: "required"}})
		return
	}
	name, err := processtemplate.Name(in.Name)
	if err != nil {
		writeTemplateError(w, err)
		return
	}
	out, created, err := h.store.Create(r.Context(), who.CompanyID, who.UserID, in.ID, name, in.Definition)
	if err != nil {
		writeTemplateError(w, err)
		return
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	httpjson.WriteJSON(w, status, out)
}

func (h *ProcessTemplateHandler) Change(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Version    int64           `json:"version"`
		Name       string          `json:"name"`
		Definition json.RawMessage `json:"definition"`
	}
	who, ok := templatePrincipal(w, r)
	if !ok {
		return
	}
	id, ok := templateID(w, r)
	if !ok || !readTemplateBody(w, r, &in) {
		return
	}
	name, err := processtemplate.Name(in.Name)
	if err != nil {
		writeTemplateError(w, err)
		return
	}
	out, err := h.store.Change(r.Context(), who.CompanyID, who.UserID, id, in.Version, name, in.Definition)
	if err != nil {
		writeTemplateError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, out)
}

func (h *ProcessTemplateHandler) Archive(w http.ResponseWriter, r *http.Request) {
	who, ok := templatePrincipal(w, r)
	if !ok {
		return
	}
	id, ok := templateID(w, r)
	if !ok {
		return
	}
	if err := h.store.Archive(r.Context(), who.CompanyID, who.UserID, id); err != nil {
		writeTemplateError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *ProcessTemplateHandler) Assign(w http.ResponseWriter, r *http.Request) {
	// Null and absent are not the same: without a client it is about the whole company, so it has to be said.
	var in struct {
		Client   json.RawMessage `json:"client_id"`
		Template json.RawMessage `json:"template_id"`
	}
	who, ok := templatePrincipal(w, r)
	if !ok || !readTemplateBody(w, r, &in) {
		return
	}
	var client, template *uuid.UUID
	var wrong []httpjson.ValidationField
	for _, field := range []struct {
		name string
		raw  json.RawMessage
		to   **uuid.UUID
	}{{"client_id", in.Client, &client}, {"template_id", in.Template, &template}} {
		if field.raw == nil {
			wrong = append(wrong, httpjson.ValidationField{Field: field.name, Code: "required"})
		} else if err := json.Unmarshal(field.raw, field.to); err != nil {
			wrong = append(wrong, httpjson.ValidationField{Field: field.name, Code: "invalid"})
		}
	}
	if len(wrong) > 0 {
		httpjson.WriteValidationError(w, wrong)
		return
	}
	if err := h.store.Assign(r.Context(), who.CompanyID, who.UserID, client, template); err != nil {
		writeTemplateError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func templatePrincipal(w http.ResponseWriter, r *http.Request) (identitysecurity.CompanyContext, bool) {
	who, ok := identitysecurity.CompanyContextFromContext(r.Context())
	if !ok {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
	}
	return who, ok
}

func templateID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
	}
	return id, err == nil
}

// readTemplateBody takes exactly one object with the keys it knows.
func readTemplateBody(w http.ResponseWriter, r *http.Request, into any) bool {
	body, ok := httpjson.ReadBody(w, r, processtemplate.MaxBodyBytes)
	if !ok {
		return false
	}
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(into); err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidRequest))
		return false
	}
	if _, err := decoder.Token(); !errors.Is(err, io.EOF) {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidRequest))
		return false
	}
	return true
}

func writeTemplateError(w http.ResponseWriter, err error) {
	var invalid *processtemplate.Invalid
	var changed *draftstore.TemplateChanged
	switch {
	case errors.As(err, &invalid):
		httpjson.WriteValidationError(w, invalid.Fields)
	case errors.As(err, &changed):
		httpjson.WriteProcessTemplateChanged(w, changed.Current)
	case errors.Is(err, draftstore.ErrTemplateNotFound):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
	case errors.Is(err, draftstore.ErrTemplateNameTaken):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeProcessTemplateNameTaken))
	case errors.Is(err, draftstore.ErrTemplateExists):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeProcessTemplateExists))
	case errors.Is(err, draftstore.ErrTemplateLimit):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeProcessTemplateLimit))
	default:
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
	}
}
