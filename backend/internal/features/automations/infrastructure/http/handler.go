// Package http is what a person answers to a rule (automations-v1 §4).
package http

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/automations/application"
	identitysecurity "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/stageneeds"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

type Desk interface {
	// Accept takes why they move without what their column needs, or nothing.
	Accept(ctx context.Context, company, actor, vacancy, id uuid.UUID, skip string) error
	Dismiss(ctx context.Context, company, actor, vacancy, id uuid.UUID) error
	Undo(ctx context.Context, company, actor, vacancy, id uuid.UUID) error
	// Finish says that what a column asked about these people is done.
	Finish(ctx context.Context, company, actor, vacancy uuid.UUID, participations []uuid.UUID) error
}

const (
	maxPeople = 200
	maxBytes  = 1 << 14
)

type Handler struct{ desk Desk }

func NewHandler(desk Desk) *Handler { return &Handler{desk: desk} }

func (h *Handler) RegisterRoutes(r chi.Router, requireRecruiter func(http.Handler) http.Handler) {
	r.Group(func(r chi.Router) {
		r.Use(requireRecruiter)
		const base = "/v2/me/company/job-drafts/{id}/automation-runs/{run_id}"
		r.Post(base+"/accept", h.accept)
		r.Post(base+"/dismiss", answer(h.desk.Dismiss))
		r.Post(base+"/undo", answer(h.desk.Undo))
		r.Post("/v2/me/company/job-drafts/{id}/arrivals/done", h.finish)
	})
}

// accept may say why somebody moves without what their column needs (process-locks-v1 K4). Without a body it is as before.
func (h *Handler) accept(w http.ResponseWriter, r *http.Request) {
	body, ok := httpjson.ReadBody(w, r, maxBytes)
	if !ok {
		return
	}
	skip := ""
	if len(bytes.TrimSpace(body)) > 0 {
		var in struct {
			SkipReason *string `json:"skip_reason"`
		}
		decoder := json.NewDecoder(bytes.NewReader(body))
		decoder.DisallowUnknownFields()
		err := decoder.Decode(&in)
		if err == nil && in.SkipReason != nil {
			skip, ok = stageneeds.Reason(*in.SkipReason)
		}
		if err != nil || !ok || decoder.More() {
			httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidRequest))
			return
		}
	}
	answer(func(ctx context.Context, company, actor, vacancy, id uuid.UUID) error {
		return h.desk.Accept(ctx, company, actor, vacancy, id, skip)
	})(w, r)
}

// answer has no body: the same request twice answers the same.
func answer(do func(ctx context.Context, company, actor, vacancy, id uuid.UUID) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		who, ok := identitysecurity.CompanyContextFromContext(r.Context())
		if !ok {
			httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
			return
		}
		vacancy, badVacancy := uuid.Parse(chi.URLParam(r, "id"))
		id, badRun := uuid.Parse(chi.URLParam(r, "run_id"))
		if badVacancy != nil || badRun != nil {
			httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
			return
		}
		if err := do(r.Context(), who.CompanyID, who.UserID, vacancy, id); err != nil {
			writeError(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) finish(w http.ResponseWriter, r *http.Request) {
	who, ok := identitysecurity.CompanyContextFromContext(r.Context())
	if !ok {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
		return
	}
	vacancy, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
		return
	}
	body, ok := httpjson.ReadBody(w, r, maxBytes)
	if !ok {
		return
	}
	var in struct {
		People []uuid.UUID `json:"participation_ids"`
	}
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&in); err != nil || decoder.More() {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidRequest))
		return
	}
	if len(in.People) == 0 || len(in.People) > maxPeople {
		httpjson.WriteValidationError(w, []httpjson.ValidationField{{Field: "participation_ids", Code: "invalid"}})
		return
	}
	if err := h.desk.Finish(r.Context(), who.CompanyID, who.UserID, vacancy, in.People); err != nil {
		writeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func writeError(w http.ResponseWriter, err error) {
	var finished *app.ProcessFinished
	if errors.As(err, &finished) {
		httpjson.WriteLifecycleError(w, httpjson.Resolve(httpjson.CodeProcessFinished), finished)
		return
	}
	var pending *stageneeds.Pending
	if errors.As(err, &pending) {
		httpjson.WriteStageNeedsPending(w, pending)
		return
	}
	code := httpjson.CodeInternalError
	for _, pair := range []struct {
		err  error
		code httpjson.Code
	}{
		{app.ErrNeedsForbidden, httpjson.CodeStageNeedsForbidden}, {app.ErrNotFound, httpjson.CodeNotFound}, {app.ErrUnauthenticated, httpjson.CodeUnauthenticated}, {app.ErrForbidden, httpjson.CodeForbidden},
		{app.ErrTeamAccessEnded, httpjson.CodeTeamAccessEnded}, {app.ErrCompanyInactive, httpjson.CodeCompanyInactive}, {app.ErrCompanyNotActive, httpjson.CodeCompanyNotActive},
		{app.ErrNotPublished, httpjson.CodeVacancyNotPublished}, {app.ErrAlreadySolved, httpjson.CodeAutomationAlreadySolved}, {app.ErrCannotUndo, httpjson.CodeAutomationCannotUndo},
	} {
		if errors.Is(err, pair.err) {
			code = pair.code
			break
		}
	}
	httpjson.WriteCatalogError(w, httpjson.Resolve(code))
}
