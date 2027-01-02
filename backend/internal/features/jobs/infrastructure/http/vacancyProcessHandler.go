package http

import (
	"errors"
	"net/http"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/fulfillment"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/substatecatalog"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/vacancyprocess"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/postgres/draftstore"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/google/uuid"
)

// VacancyProcessHandler serves vacancy-process-v1.
type VacancyProcessHandler struct{ store *draftstore.Store }

func NewVacancyProcessHandler(store *draftstore.Store) *VacancyProcessHandler {
	return &VacancyProcessHandler{store: store}
}

func (h *VacancyProcessHandler) Get(w http.ResponseWriter, r *http.Request) {
	who, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	id, ok := draftID(w, r)
	if !ok {
		return
	}
	out, err := h.store.ReadProcess(r.Context(), who.CompanyID, who.UserID, id)
	if err != nil {
		writeDraftError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, out)
}

// Preview says whom a change would touch, without writing (§3).
func (h *VacancyProcessHandler) Preview(w http.ResponseWriter, r *http.Request) {
	h.change(w, r, func(company, actor, id uuid.UUID, body []byte) (any, error) {
		return h.store.PreviewProcess(r.Context(), company, actor, id, body)
	})
}

// Put saves the whole process (§4).
func (h *VacancyProcessHandler) Put(w http.ResponseWriter, r *http.Request) {
	h.change(w, r, func(company, actor, id uuid.UUID, body []byte) (any, error) {
		return h.store.SaveProcess(r.Context(), company, actor, id, body)
	})
}

func (h *VacancyProcessHandler) change(w http.ResponseWriter, r *http.Request, do func(company, actor, id uuid.UUID, body []byte) (any, error)) {
	who, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	id, ok := draftID(w, r)
	if !ok {
		return
	}
	body, ok := readDraftBody(w, r)
	if !ok {
		return
	}
	out, err := do(who.CompanyID, who.UserID, id, body)
	if err != nil {
		if !vacancyProcessKnown(err) {
			logPipelineFailure(r, err)
		}
		writeVacancyProcessError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, out)
}

// vacancyProcessKnown is what this resource answers by itself; the rest may be a failure, and its cause is written down.
func vacancyProcessKnown(err error) bool {
	var invalid *processtemplate.Invalid
	var used *substatecatalog.InUseError
	var field *vacancyprocess.FieldInUse
	return errors.As(err, &invalid) || errors.As(err, &used) || errors.As(err, &field) || errors.Is(err, fulfillment.ErrFulfilled) || errors.Is(err, fulfillment.ErrConfirmationRequired) ||
		errors.Is(err, vacancyprocess.ErrForbidden) || errors.Is(err, vacancyprocess.ErrChanged) || errors.Is(err, vacancyprocess.ErrInvalidMove)
}

func writeVacancyProcessError(w http.ResponseWriter, err error) {
	var invalid *processtemplate.Invalid
	var used *substatecatalog.InUseError
	var occupied *pipelineconfig.Occupied
	var field *vacancyprocess.FieldInUse
	switch {
	case errors.As(err, &field):
		httpjson.WriteFieldInUse(w, field)
	case errors.As(err, &invalid):
		httpjson.WriteValidationError(w, invalid.Fields)
	case errors.As(err, &used):
		writeSubstatesInUse(w, used)
	case errors.As(err, &occupied), errors.Is(err, pipelineconfig.ErrImpactConfirmation):
		writePipelineError(w, err)
	case errors.Is(err, fulfillment.ErrFulfilled), errors.Is(err, fulfillment.ErrConfirmationRequired):
		writeDeliveryError(w, err)
	case errors.Is(err, vacancyprocess.ErrForbidden):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeProcessEditForbidden))
	case errors.Is(err, vacancyprocess.ErrChanged):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeVacancyProcessChanged))
	case errors.Is(err, vacancyprocess.ErrInvalidMove):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidMove))
	default:
		writeDraftError(w, err)
	}
}
