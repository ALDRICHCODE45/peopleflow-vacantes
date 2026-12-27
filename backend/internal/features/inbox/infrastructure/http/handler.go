// Package http exposes the recruiter's inbox (recruiter-inbox-v1).
package http

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"time"

	identitysecurity "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/inbox/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

const maxBody = 1 << 10

type Store interface {
	Page(ctx context.Context, company, user uuid.UUID, now time.Time, q app.Query) (app.Page, error)
	Count(ctx context.Context, company, user uuid.UUID, now time.Time) (int, *app.Next, error)
	Snooze(ctx context.Context, company, user uuid.UUID, item string, now, until time.Time) error
	BringBack(ctx context.Context, company, user uuid.UUID, item string) error
}

type Handler struct {
	store  Store
	strict func([]byte) (any, error)
	now    func() time.Time
}

func NewHandler(store Store, strict func([]byte) (any, error)) *Handler {
	return &Handler{store: store, strict: strict, now: time.Now}
}

func (h *Handler) RegisterRoutes(r chi.Router, requireRecruiter func(http.Handler) http.Handler) {
	const base = "/v2/me/company/inbox"
	r.Group(func(r chi.Router) {
		r.Use(requireRecruiter)
		r.Get(base, h.with(h.page))
		r.Get(base+"/count", h.with(h.count))
		r.Put(base+"/{item}/snooze", h.with(h.snooze))
		r.Delete(base+"/{item}/snooze", h.with(h.bringBack))
	})
}

type action func(w http.ResponseWriter, r *http.Request, company, user uuid.UUID) error

func (h *Handler) with(do action) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		principal, ok := identitysecurity.CompanyContextFromContext(r.Context())
		if !ok {
			httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
			return
		}
		if err := do(w, r, principal.CompanyID, principal.UserID); err != nil {
			code := httpjson.CodeInternalError
			switch {
			case errors.Is(err, app.ErrInvalidRequest):
				code = httpjson.CodeInvalidRequest
			case errors.Is(err, app.ErrNotFound):
				code = httpjson.CodeNotFound
			}
			httpjson.WriteCatalogError(w, httpjson.Resolve(code))
		}
	}
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request, company, user uuid.UUID) error {
	values := r.URL.Query()
	limit := app.DefaultLimit
	if raw := values.Get("limit"); raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil {
			return app.ErrInvalidRequest
		}
		limit = value
	}
	var client *uuid.UUID
	if raw := values.Get("client_id"); raw != "" {
		id, err := uuid.Parse(raw)
		if err != nil {
			return app.ErrInvalidRequest
		}
		client = &id
	}
	q, err := app.NewQuery(app.Asked{View: values.Get("view"), Type: values.Get("type"), Search: values.Get("q"), Cursor: values.Get("cursor"), Client: client, Limit: limit})
	if err != nil {
		return err
	}
	page, err := h.store.Page(r.Context(), company, user, h.now(), q)
	if err != nil {
		return err
	}
	httpjson.WriteJSON(w, http.StatusOK, page)
	return nil
}

func (h *Handler) count(w http.ResponseWriter, r *http.Request, company, user uuid.UUID) error {
	todo, next, err := h.store.Count(r.Context(), company, user, h.now())
	if err != nil {
		return err
	}
	httpjson.WriteJSON(w, http.StatusOK, map[string]any{"todo": todo, "next_interview": next})
	return nil
}

func (h *Handler) snooze(w http.ResponseWriter, r *http.Request, company, user uuid.UUID) error {
	body, ok := httpjson.ReadBody(w, r, maxBody)
	if !ok {
		return nil
	}
	now := h.now()
	until, err := h.until(body)
	if err != nil {
		return err
	}
	if until == nil || !until.After(now) || until.After(now.Add(app.MaxSnooze)) {
		code := "invalid"
		if until == nil {
			code = "required"
		}
		httpjson.WriteValidationError(w, []httpjson.ValidationField{{Field: "until", Code: code}})
		return nil
	}
	if err := h.store.Snooze(r.Context(), company, user, chi.URLParam(r, "item"), now, *until); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// until reads the only key of the body. The strict decoder refuses repeated keys, and this one any other key.
func (h *Handler) until(body []byte) (*time.Time, error) {
	parsed, err := h.strict(body)
	if err != nil {
		return nil, app.ErrInvalidRequest
	}
	values, ok := parsed.(map[string]any)
	if _, known := values["until"]; !ok || len(values) > 1 || len(values) == 1 && !known {
		return nil, app.ErrInvalidRequest
	}
	var raw struct {
		Until *time.Time `json:"until"`
	}
	if json.Unmarshal(body, &raw) != nil {
		return nil, app.ErrInvalidRequest
	}
	return raw.Until, nil
}

func (h *Handler) bringBack(w http.ResponseWriter, r *http.Request, company, user uuid.UUID) error {
	if err := h.store.BringBack(r.Context(), company, user, chi.URLParam(r, "item")); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}
