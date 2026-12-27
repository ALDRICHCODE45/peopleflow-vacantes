// Package http exposes the interviews to the recruiters (interviews-v1 §2).
package http

import (
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	identitysecurity "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// maxBytes fits ten guests and the longest message.
const maxBytes = 1 << 15

type Handler struct {
	desk   app.Desk
	strict app.Strict
	now    func() time.Time
}

func NewHandler(desk app.Desk, strict app.Strict) *Handler {
	return &Handler{desk: desk, strict: strict, now: time.Now}
}

func (h *Handler) RegisterRoutes(r chi.Router, requireRecruiter func(http.Handler) http.Handler) {
	const base = "/v2/me/company/job-drafts/{id}/interviews"
	r.Group(func(r chi.Router) {
		r.Use(requireRecruiter)
		r.Get("/v2/me/company/interviews", h.calendar)
		r.Get("/v2/me/company/interviews/candidates", h.people)
		r.Post(base, h.schedule)
		r.Get(base, h.of)
		r.Patch(base+"/{iid}", h.change)
		r.Delete(base+"/{iid}", h.takeBack)
		r.Post(base+"/{iid}/cancel", h.cancel)
		r.Put(base+"/{iid}/outcome", h.outcome)
		r.Post(base+"/{iid}/nudge", h.nudge)
	})
}

// scope is who asks and about what. vacancy and interview are Nil on the routes that name none.
type scope struct{ company, actor, vacancy, interview uuid.UUID }

func scopeOf(w http.ResponseWriter, r *http.Request) (scope, bool) {
	principal, ok := identitysecurity.CompanyContextFromContext(r.Context())
	if !ok {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
		return scope{}, false
	}
	out := scope{company: principal.CompanyID, actor: principal.UserID}
	for name, into := range map[string]*uuid.UUID{"id": &out.vacancy, "iid": &out.interview} {
		value := chi.URLParam(r, name)
		if value == "" {
			continue
		}
		id, err := uuid.Parse(value)
		if err != nil {
			httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
			return scope{}, false
		}
		*into = id
	}
	return out, true
}

// handle reads the body of a write and answers with the interview as it is now.
func handle[T any](h *Handler, w http.ResponseWriter, r *http.Request, status int, decode func([]byte) (T, error), do func(scope, T, time.Time) (app.Interview, error)) {
	in, ok := scopeOf(w, r)
	if !ok {
		return
	}
	body, ok := httpjson.ReadBody(w, r, maxBytes)
	if !ok {
		return
	}
	request, err := decode(body)
	if err != nil {
		writeError(w, err)
		return
	}
	out, err := do(in, request, h.now())
	if err != nil {
		writeError(w, err)
		return
	}
	httpjson.WriteJSON(w, status, out)
}

func (h *Handler) schedule(w http.ResponseWriter, r *http.Request) {
	handle(h, w, r, http.StatusCreated, func(body []byte) (app.New, error) { return app.DecodeNew(body, h.strict, h.now()) },
		func(in scope, request app.New, now time.Time) (app.Interview, error) {
			return h.desk.Schedule(r.Context(), in.company, in.actor, in.vacancy, request, now)
		})
}

func (h *Handler) change(w http.ResponseWriter, r *http.Request) {
	handle(h, w, r, http.StatusOK, func(body []byte) (app.Change, error) { return app.DecodeChange(body, h.strict, h.now()) },
		func(in scope, request app.Change, now time.Time) (app.Interview, error) {
			return h.desk.Change(r.Context(), in.company, in.actor, in.vacancy, in.interview, request, now)
		})
}

func (h *Handler) cancel(w http.ResponseWriter, r *http.Request) {
	handle(h, w, r, http.StatusOK, func(body []byte) (app.Cancel, error) { return app.DecodeCancel(body, h.strict) },
		func(in scope, request app.Cancel, now time.Time) (app.Interview, error) {
			return h.desk.Cancel(r.Context(), in.company, in.actor, in.vacancy, in.interview, request, now)
		})
}

func (h *Handler) outcome(w http.ResponseWriter, r *http.Request) {
	handle(h, w, r, http.StatusOK, func(body []byte) (app.Outcome, error) { return app.DecodeOutcome(body, h.strict) },
		func(in scope, request app.Outcome, now time.Time) (app.Interview, error) {
			return h.desk.Record(r.Context(), in.company, in.actor, in.vacancy, in.interview, request, now)
		})
}

func (h *Handler) takeBack(w http.ResponseWriter, r *http.Request) {
	in, ok := scopeOf(w, r)
	if !ok {
		return
	}
	if err := h.desk.TakeBack(r.Context(), in.company, in.actor, in.vacancy, in.interview, h.now()); err != nil {
		writeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) of(w http.ResponseWriter, r *http.Request) {
	in, ok := scopeOf(w, r)
	if !ok {
		return
	}
	// Without a candidate, those of the whole vacancy that still ask for something.
	var participation uuid.UUID
	if text := r.URL.Query().Get("participation_id"); text != "" {
		var err error
		if participation, err = uuid.Parse(text); err != nil {
			writeError(w, app.ErrInvalidRequest)
			return
		}
	}
	items, err := h.desk.Of(r.Context(), in.company, in.actor, in.vacancy, participation, h.now())
	if err != nil {
		writeError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (h *Handler) calendar(w http.ResponseWriter, r *http.Request) {
	in, ok := scopeOf(w, r)
	if !ok {
		return
	}
	from, badFrom := time.Parse(time.RFC3339, r.URL.Query().Get("from"))
	to, badTo := time.Parse(time.RFC3339, r.URL.Query().Get("to"))
	if badFrom != nil || badTo != nil || !to.After(from) || to.Sub(from) > app.MaxRange {
		writeError(w, app.ErrInvalidRequest)
		return
	}
	page, err := h.desk.Calendar(r.Context(), in.company, in.actor, from, to, h.now())
	if err != nil {
		writeError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) people(w http.ResponseWriter, r *http.Request) {
	in, ok := scopeOf(w, r)
	if !ok {
		return
	}
	search := strings.TrimSpace(r.URL.Query().Get("q"))
	if utf8.RuneCountInString(search) > app.MaxSearch || !utf8.ValidString(search) || strings.ContainsRune(search, 0) {
		writeError(w, app.ErrInvalidRequest)
		return
	}
	found, err := h.desk.People(r.Context(), in.company, in.actor, search)
	if err != nil {
		writeError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, map[string]any{"items": found})
}

func (h *Handler) nudge(w http.ResponseWriter, r *http.Request) {
	in, ok := scopeOf(w, r)
	if !ok {
		return
	}
	body, ok := httpjson.ReadBody(w, r, maxBytes)
	if !ok {
		return
	}
	guestID, err := app.DecodeNudge(body, h.strict)
	if err != nil {
		writeError(w, err)
		return
	}
	if err := h.desk.Nudge(r.Context(), in.company, in.actor, in.vacancy, in.interview, guestID, h.now()); err != nil {
		writeError(w, err)
		return
	}
	w.WriteHeader(http.StatusAccepted)
}

func writeError(w http.ResponseWriter, err error) {
	var invalid *app.Invalid
	var finished *app.ProcessFinished
	var without *app.WithoutEmail
	var changed *app.Changed
	switch {
	case errors.As(err, &invalid):
		fields := make([]httpjson.ValidationField, 0, len(invalid.Fields))
		for _, field := range invalid.Fields {
			fields = append(fields, httpjson.ValidationField{Field: field.Field, Code: field.Code})
		}
		httpjson.WriteValidationError(w, fields)
	case errors.As(err, &finished):
		httpjson.WriteLifecycleError(w, httpjson.Resolve(httpjson.CodeProcessFinished), finished)
	case errors.As(err, &without):
		httpjson.WriteInterviewConflict(w, httpjson.CodeGuestWithoutEmail, without)
	case errors.As(err, &changed):
		httpjson.WriteInterviewConflict(w, httpjson.CodeInterviewChanged, changed)
	default:
		httpjson.WriteCatalogError(w, httpjson.Resolve(code(err)))
	}
}

func code(err error) httpjson.Code {
	for _, pair := range []struct {
		err  error
		code httpjson.Code
	}{
		{app.ErrInvalidRequest, httpjson.CodeInvalidRequest}, {app.ErrNotFound, httpjson.CodeNotFound},
		{app.ErrUnauthenticated, httpjson.CodeUnauthenticated}, {app.ErrForbidden, httpjson.CodeForbidden},
		{app.ErrTeamAccessEnded, httpjson.CodeTeamAccessEnded}, {app.ErrCompanyInactive, httpjson.CodeCompanyInactive},
		{app.ErrCompanyNotActive, httpjson.CodeCompanyNotActive}, {app.ErrNotPublished, httpjson.CodeVacancyNotPublished},
		{app.ErrExists, httpjson.CodeInterviewExists}, {app.ErrDiscarded, httpjson.CodeCandidateDiscarded},
		{app.ErrClosed, httpjson.CodeInterviewClosed}, {app.ErrNotStarted, httpjson.CodeInterviewNotStarted},
		{app.ErrAlreadyTold, httpjson.CodeInterviewAlreadyTold}, {app.ErrAlreadyReminded, httpjson.CodeAlreadyReminded},
	} {
		if errors.Is(err, pair.err) {
			return pair.code
		}
	}
	return httpjson.CodeInternalError
}
