package http

import (
	"net/http"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/postgres/draftstore"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/google/uuid"
)

// VacancyTemplateHandler is what a vacancy has of a template (process-templates-v1 §3, §4).
type VacancyTemplateHandler struct{ store *draftstore.Store }

func NewVacancyTemplateHandler(store *draftstore.Store) *VacancyTemplateHandler {
	return &VacancyTemplateHandler{store: store}
}

func (h *VacancyTemplateHandler) Get(w http.ResponseWriter, r *http.Request) {
	who, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	id, ok := draftID(w, r)
	if !ok {
		return
	}
	out, err := h.store.VacancyTemplate(r.Context(), who.CompanyID, who.UserID, id)
	if err != nil {
		writeDraftError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, out)
}

func (h *VacancyTemplateHandler) Put(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Template *uuid.UUID `json:"template_id"`
	}
	who, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	id, ok := draftID(w, r)
	if !ok || !readTemplateBody(w, r, &in) {
		return
	}
	if in.Template == nil {
		httpjson.WriteValidationError(w, []httpjson.ValidationField{{Field: "template_id", Code: "required"}})
		return
	}
	out, err := h.store.ChangeVacancyTemplate(r.Context(), who.CompanyID, who.UserID, id, *in.Template)
	if err != nil {
		writeDraftError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, out)
}

func (h *VacancyTemplateHandler) AsTemplate(w http.ResponseWriter, r *http.Request) {
	who, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	id, ok := draftID(w, r)
	if !ok {
		return
	}
	definition, err := h.store.AsTemplate(r.Context(), who.CompanyID, who.UserID, id)
	if err != nil {
		writeDraftError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, map[string]any{"definition": definition})
}
