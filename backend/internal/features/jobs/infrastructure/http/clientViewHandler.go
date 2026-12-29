package http

import (
	"errors"
	"net/http"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/postgres/draftstore"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// ClientViewHandler is what the agency lets the client of a vacancy see (client-portal-v1 §2, §6).
type ClientViewHandler struct {
	store *draftstore.Store
}

func NewClientViewHandler(store *draftstore.Store) *ClientViewHandler {
	return &ClientViewHandler{store: store}
}

func (h *ClientViewHandler) Get(w http.ResponseWriter, r *http.Request) {
	who, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	id, ok := draftID(w, r)
	if !ok {
		return
	}
	out, err := h.store.ReadClientView(r.Context(), who.CompanyID, who.UserID, id)
	if err != nil {
		writeDraftError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, out)
}

func (h *ClientViewHandler) Share(w http.ResponseWriter, r *http.Request) {
	who, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	id, ok := draftID(w, r)
	if !ok {
		return
	}
	contact, err := uuid.Parse(chi.URLParam(r, "contact"))
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
		return
	}
	var in struct {
		Sees *bool `json:"sees"`
	}
	if !readTemplateBody(w, r, &in) {
		return
	}
	if in.Sees == nil {
		httpjson.WriteValidationError(w, []httpjson.ValidationField{{Field: "sees", Code: "required"}})
		return
	}
	err = h.store.ShareWithContact(r.Context(), who.CompanyID, who.UserID, id, contact, *in.Sees)
	switch {
	case errors.Is(err, draftstore.ErrContactNotFound):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
	case err != nil:
		writeDraftError(w, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *ClientViewHandler) Change(w http.ResponseWriter, r *http.Request) {
	who, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	id, ok := draftID(w, r)
	if !ok {
		return
	}
	var in struct {
		Version    *int64 `json:"version"`
		Progress   *bool  `json:"progress"`
		People     *bool  `json:"people"`
		Agreements *bool  `json:"agreements"`
		Documents  *bool  `json:"documents"`
		Times      *bool  `json:"times"`
	}
	if !readTemplateBody(w, r, &in) {
		return
	}
	var wrong []httpjson.ValidationField
	for _, field := range []struct {
		name    string
		missing bool
	}{{"version", in.Version == nil}, {"progress", in.Progress == nil}, {"people", in.People == nil}, {"agreements", in.Agreements == nil}, {"documents", in.Documents == nil}, {"times", in.Times == nil}} {
		if field.missing {
			wrong = append(wrong, httpjson.ValidationField{Field: field.name, Code: "required"})
		}
	}
	if len(wrong) == 0 && *in.People && !*in.Progress {
		wrong = append(wrong, httpjson.ValidationField{Field: "people", Code: "invalid"})
	}
	if len(wrong) > 0 {
		httpjson.WriteValidationError(w, wrong)
		return
	}
	out, err := h.store.ChangeClientView(r.Context(), who.CompanyID, who.UserID, id, *in.Version,
		processtemplate.Portal{Progress: *in.Progress, People: *in.People, Agreements: *in.Agreements, Documents: *in.Documents, Times: *in.Times})
	switch {
	case errors.Is(err, processtemplate.ErrSettingsChanged):
		httpjson.WriteProcessSettingsChanged(w, out)
	case err != nil:
		writeDraftError(w, err)
	default:
		httpjson.WriteJSON(w, http.StatusOK, out)
	}
}
