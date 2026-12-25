// Package http exposes the send to a client (client-approval-v1 §5.2).
package http

import (
	"errors"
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
	desk   app.Desk
	strict func([]byte) (any, error)
	now    func() time.Time
}

func NewHandler(sender app.Sender, desk app.Desk, strict func([]byte) (any, error)) *Handler {
	return &Handler{sender: sender, desk: desk, strict: strict, now: time.Now}
}

func (h *Handler) RegisterRoutes(r chi.Router, requireRecruiter func(http.Handler) http.Handler) {
	const base = "/v2/me/company/job-drafts/{id}/submissions"
	r.Group(func(r chi.Router) {
		r.Use(requireRecruiter)
		r.Post(base, h.send)
		r.Get(base, h.list)
		r.Get(base+"/preview", h.preview)
		r.Get(base+"/{sid}", h.detail)
		r.Post(base+"/{sid}/withdraw", h.withdraw)
		r.Post(base+"/{sid}/undo-advance", h.undoAdvance)
		r.Get(base+"/{sid}/messages", h.messages)
		r.Post(base+"/{sid}/messages", h.sendMessage)
	})
}

// scope is who asks and about what. submission is Nil on the routes of the whole vacancy.
type scope struct{ company, actor, vacancy, submission uuid.UUID }

func scopeOf(w http.ResponseWriter, r *http.Request) (scope, bool) {
	principal, ok := identitysecurity.CompanyContextFromContext(r.Context())
	if !ok {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
		return scope{}, false
	}
	out := scope{company: principal.CompanyID, actor: principal.UserID}
	vacancy, err := uuid.Parse(chi.URLParam(r, "id"))
	if err == nil {
		out.vacancy = vacancy
		if sid := chi.URLParam(r, "sid"); sid != "" {
			out.submission, err = uuid.Parse(sid)
		}
	}
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
		return scope{}, false
	}
	return out, true
}

func answer(w http.ResponseWriter, status int, value any, err error) {
	if err != nil {
		writeError(w, err)
		return
	}
	httpjson.WriteJSON(w, status, value)
}

func (h *Handler) send(w http.ResponseWriter, r *http.Request) {
	in, ok := scopeOf(w, r)
	if !ok {
		return
	}
	body, ok := httpjson.ReadBody(w, r, maxSendBytes)
	if !ok {
		return
	}
	batch, err := app.DecodeBatch(body, h.strict, h.now())
	if err != nil {
		writeError(w, err)
		return
	}
	result, err := h.sender.Send(r.Context(), in.company, in.actor, in.vacancy, batch)
	answer(w, http.StatusCreated, result, err)
}

// preview takes the candidates in the query, as many times as `participation_id` as needed.
func (h *Handler) preview(w http.ResponseWriter, r *http.Request) {
	in, ok := scopeOf(w, r)
	if !ok {
		return
	}
	values := r.URL.Query()["participation_id"]
	ids := make([]uuid.UUID, 0, len(values))
	for _, value := range values {
		id, err := uuid.Parse(value)
		if err != nil {
			writeError(w, app.ErrInvalidRequest)
			return
		}
		ids = append(ids, id)
	}
	if len(ids) == 0 || len(ids) > app.MaxCandidates {
		writeError(w, app.ErrInvalidRequest)
		return
	}
	items, err := h.sender.Preview(r.Context(), in.company, in.actor, in.vacancy, ids)
	answer(w, http.StatusOK, map[string]any{"items": items}, err)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	if in, ok := scopeOf(w, r); ok {
		overview, err := h.desk.List(r.Context(), in.company, in.actor, in.vacancy)
		answer(w, http.StatusOK, overview, err)
	}
}

func (h *Handler) detail(w http.ResponseWriter, r *http.Request) {
	if in, ok := scopeOf(w, r); ok {
		detail, err := h.desk.Detail(r.Context(), in.company, in.actor, in.vacancy, in.submission)
		answer(w, http.StatusOK, detail, err)
	}
}

func (h *Handler) withdraw(w http.ResponseWriter, r *http.Request) {
	if in, ok := scopeOf(w, r); ok {
		detail, err := h.desk.Withdraw(r.Context(), in.company, in.actor, in.vacancy, in.submission)
		answer(w, http.StatusOK, detail, err)
	}
}

func (h *Handler) undoAdvance(w http.ResponseWriter, r *http.Request) {
	if in, ok := scopeOf(w, r); ok {
		detail, err := h.desk.UndoAdvance(r.Context(), in.company, in.actor, in.vacancy, in.submission)
		answer(w, http.StatusOK, detail, err)
	}
}

func (h *Handler) messages(w http.ResponseWriter, r *http.Request) {
	if in, ok := scopeOf(w, r); ok {
		items, err := h.desk.Messages(r.Context(), in.company, in.actor, in.vacancy, in.submission)
		answer(w, http.StatusOK, map[string]any{"items": items}, err)
	}
}

func (h *Handler) sendMessage(w http.ResponseWriter, r *http.Request) {
	in, ok := scopeOf(w, r)
	if !ok {
		return
	}
	body, ok := httpjson.ReadBody(w, r, maxSendBytes)
	if !ok {
		return
	}
	text, err := app.DecodeMessage(body, h.strict)
	if err != nil {
		writeError(w, err)
		return
	}
	message, err := h.desk.SendMessage(r.Context(), in.company, in.actor, in.vacancy, in.submission, text)
	answer(w, http.StatusCreated, message, err)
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
		{app.ErrWithdrawNotAllowed, httpjson.CodeWithdrawNotAllowed}, {app.ErrSubmissionWithdrawn, httpjson.CodeSubmissionWithdrawn},
		{app.ErrUndoNotPossible, httpjson.CodeUndoNotPossible},
	} {
		if errors.Is(err, pair.err) {
			return pair.code
		}
	}
	return httpjson.CodeInternalError
}
