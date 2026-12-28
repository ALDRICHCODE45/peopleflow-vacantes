// Package http is what a person answers to a rule (automations-v1 §4).
package http

import (
	"context"
	"errors"
	"net/http"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/automations/application"
	identitysecurity "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

type Desk interface {
	Accept(ctx context.Context, company, actor, vacancy, id uuid.UUID) error
	Dismiss(ctx context.Context, company, actor, vacancy, id uuid.UUID) error
	Undo(ctx context.Context, company, actor, vacancy, id uuid.UUID) error
}

type Handler struct{ desk Desk }

func NewHandler(desk Desk) *Handler { return &Handler{desk: desk} }

func (h *Handler) RegisterRoutes(r chi.Router, requireRecruiter func(http.Handler) http.Handler) {
	r.Group(func(r chi.Router) {
		r.Use(requireRecruiter)
		const base = "/v2/me/company/job-drafts/{id}/automation-runs/{run_id}"
		r.Post(base+"/accept", answer(h.desk.Accept))
		r.Post(base+"/dismiss", answer(h.desk.Dismiss))
		r.Post(base+"/undo", answer(h.desk.Undo))
	})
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

func writeError(w http.ResponseWriter, err error) {
	var finished *app.ProcessFinished
	if errors.As(err, &finished) {
		httpjson.WriteLifecycleError(w, httpjson.Resolve(httpjson.CodeProcessFinished), finished)
		return
	}
	code := httpjson.CodeInternalError
	for _, pair := range []struct {
		err  error
		code httpjson.Code
	}{
		{app.ErrNotFound, httpjson.CodeNotFound}, {app.ErrUnauthenticated, httpjson.CodeUnauthenticated}, {app.ErrForbidden, httpjson.CodeForbidden},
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
