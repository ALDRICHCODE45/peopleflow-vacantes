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

// Adjust turns on or off one thing that the vacancy does by itself, or changes its mode (automations-v1 §3).
func (h *VacancyTemplateHandler) Adjust(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Version *int64 `json:"version"`
		Enabled *bool  `json:"enabled"`
		Mode    string `json:"mode"`
	}
	who, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	id, ok := draftID(w, r)
	if !ok {
		return
	}
	stage, err := uuid.Parse(chi.URLParam(r, "stage_id"))
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
		return
	}
	if !readTemplateBody(w, r, &in) {
		return
	}
	kind := chi.URLParam(r, "kind")
	var invalid []httpjson.ValidationField
	if in.Version == nil {
		invalid = append(invalid, httpjson.ValidationField{Field: "version", Code: "required"})
	}
	if in.Enabled == nil {
		invalid = append(invalid, httpjson.ValidationField{Field: "enabled", Code: "required"})
	}
	if !processtemplate.Modes(in.Mode) || in.Mode != "" && kind != processtemplate.KindAdvance && kind != processtemplate.KindApproval {
		invalid = append(invalid, httpjson.ValidationField{Field: "mode", Code: "invalid"})
	}
	if len(invalid) > 0 {
		httpjson.WriteValidationError(w, invalid)
		return
	}
	out, err := h.store.AdjustAutomation(r.Context(), who.CompanyID, who.UserID, id, stage, kind, *in.Version, *in.Enabled, in.Mode)
	if errors.Is(err, processtemplate.ErrSettingsChanged) {
		httpjson.WriteProcessSettingsChanged(w, out)
		return
	}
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
