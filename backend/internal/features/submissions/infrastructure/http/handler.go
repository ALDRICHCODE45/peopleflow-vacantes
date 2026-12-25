// Package http exposes the send to a client (client-approval-v1 §5.2).
package http

import (
	"errors"
	"io"
	"net/http"
	"time"

	identitysecurity "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// maxSendBytes fits 50 candidates with their longest note and checklist.
const maxSendBytes = 1 << 20

type Handler struct {
	sender app.Sender
	strict func([]byte) (any, error)
	now    func() time.Time
}

func NewHandler(sender app.Sender, strict func([]byte) (any, error)) *Handler {
	return &Handler{sender: sender, strict: strict, now: time.Now}
}

func (h *Handler) RegisterRoutes(r chi.Router, requireRecruiter func(http.Handler) http.Handler) {
	r.With(requireRecruiter).Post("/v2/me/company/job-drafts/{id}/submissions", h.send)
}

func (h *Handler) send(w http.ResponseWriter, r *http.Request) {
	principal, ok := identitysecurity.CompanyContextFromContext(r.Context())
	if !ok {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
		return
	}
	vacancy, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxSendBytes))
	if err != nil {
		code := httpjson.CodeInvalidRequest
		var large *http.MaxBytesError
		if errors.As(err, &large) {
			code = httpjson.CodePayloadTooLarge
		}
		httpjson.WriteCatalogError(w, httpjson.Resolve(code))
		return
	}
	batch, err := app.DecodeBatch(body, h.strict, h.now())
	if err != nil {
		writeError(w, err)
		return
	}
	result, err := h.sender.Send(r.Context(), principal.CompanyID, principal.UserID, vacancy, batch)
	if err != nil {
		writeError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusCreated, result)
}

func writeError(w http.ResponseWriter, err error) {
	var invalid *app.Invalid
	var rejected *app.Rejected
	var finished *app.ProcessFinished
	switch {
	case errors.As(err, &invalid):
		fields := make([]httpjson.ValidationField, 0, len(invalid.Fields))
		for _, field := range invalid.Fields {
			fields = append(fields, httpjson.ValidationField{Field: field.Field, Code: field.Code})
		}
		httpjson.WriteValidationError(w, fields)
	case errors.As(err, &rejected):
		httpjson.WriteSendRejected(w, map[string]any{"items": rejected.Items})
	case errors.As(err, &finished):
		httpjson.WriteLifecycleError(w, httpjson.Resolve(httpjson.CodeProcessFinished), finished)
	default:
		httpjson.WriteCatalogError(w, httpjson.Resolve(code(err)))
	}
}

func code(err error) httpjson.Code {
	for _, pair := range []struct {
		err  error
		code httpjson.Code
	}{
		{app.ErrDisabled, httpjson.CodeSubmissionsDisabled}, {app.ErrInvalidRequest, httpjson.CodeInvalidRequest},
		{app.ErrNotFound, httpjson.CodeNotFound}, {app.ErrBatchExists, httpjson.CodeBatchExists},
		{app.ErrUnauthenticated, httpjson.CodeUnauthenticated}, {app.ErrForbidden, httpjson.CodeForbidden},
		{app.ErrTeamAccessEnded, httpjson.CodeTeamAccessEnded}, {app.ErrCompanyInactive, httpjson.CodeCompanyInactive},
		{app.ErrCompanyNotActive, httpjson.CodeCompanyNotActive}, {app.ErrNotPublished, httpjson.CodeVacancyNotPublished},
	} {
		if errors.Is(err, pair.err) {
			return pair.code
		}
	}
	return httpjson.CodeInternalError
}
