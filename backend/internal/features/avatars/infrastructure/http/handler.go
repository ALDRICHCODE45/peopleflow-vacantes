// Package http serves the faces of the members of a company (docs/contracts/avatars-v1.md).
package http

import (
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/avatars/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/valueobjects"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// Handler sits behind the owner / recruiter / stakeholder gate. Whoever chooses is always the person of the session.
type Handler struct{ store application.Store }

func NewHandler(store application.Store) *Handler { return &Handler{store: store} }

func caller(w http.ResponseWriter, r *http.Request) (security.CompanyContext, bool) {
	cc, ok := security.CompanyContextFromContext(r.Context())
	if !ok || cc.CompanyID == uuid.Nil || cc.UserID == uuid.Nil {
		fail(w, httpjson.CodeUnauthenticated)
		return security.CompanyContext{}, false
	}
	return cc, true
}

func fail(w http.ResponseWriter, code httpjson.Code) {
	httpjson.WriteCatalogError(w, httpjson.Resolve(code))
}

func broken(w http.ResponseWriter, what string) {
	slog.Error("avatar "+what+" failed", "code_class", httpjson.CodeInternalError)
	fail(w, httpjson.CodeInternalError)
}

// List serves GET /v2/me/company/avatars: one's own and those of the company. A stakeholder does not read who works
// there, so they only get their own.
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	cc, ok := caller(w, r)
	if !ok {
		return
	}
	mine, err := h.store.Mine(r.Context(), cc.UserID)
	if err != nil {
		broken(w, "read")
		return
	}
	out := application.Faces{Mine: mine, People: []application.Person{}}
	if cc.Role != valueobjects.StakeholderRole {
		if out.People, err = h.store.People(r.Context(), cc.CompanyID); err != nil {
			broken(w, "read")
			return
		}
	}
	httpjson.WriteJSON(w, http.StatusOK, out)
}

// Picture serves GET /v2/me/company/avatars/{user}/picture.
func (h *Handler) Picture(w http.ResponseWriter, r *http.Request) {
	cc, ok := caller(w, r)
	if !ok {
		return
	}
	user, err := uuid.Parse(chi.URLParam(r, "user"))
	if err != nil || cc.Role == valueobjects.StakeholderRole && user != cc.UserID {
		fail(w, httpjson.CodeNotFound)
		return
	}
	data, version, err := h.store.Picture(r.Context(), cc.CompanyID, user)
	if errors.Is(err, application.ErrNotFound) {
		fail(w, httpjson.CodeNotFound)
		return
	}
	if err != nil {
		broken(w, "picture read")
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("ETag", `"`+version+`"`)
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	_, _ = w.Write(data)
}

// Put serves PUT /v2/me/company/avatar and answers one's own as it was kept.
func (h *Handler) Put(w http.ResponseWriter, r *http.Request) {
	cc, ok := caller(w, r)
	if !ok {
		return
	}
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, application.MaxBodyBytes))
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			fail(w, httpjson.CodePayloadTooLarge)
		} else {
			fail(w, httpjson.CodeInvalidRequest)
		}
		return
	}
	avatar, err := application.Parse(raw)
	var invalid *application.Invalid
	switch {
	case errors.As(err, &invalid):
		httpjson.WriteValidationError(w, []httpjson.ValidationField{{Field: invalid.Field, Code: invalid.Code}})
		return
	case err != nil:
		fail(w, httpjson.CodeInvalidRequest)
		return
	}
	if err := h.store.Put(r.Context(), cc.UserID, avatar); err != nil {
		broken(w, "write")
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, application.Mine{Look: application.Look{Background: avatar.Background, Face: avatar.Face, Version: avatar.Version}, Recipe: avatar.Recipe})
}

// Delete serves DELETE /v2/me/company/avatar: back to the initials, 204 also when there was none.
func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	cc, ok := caller(w, r)
	if !ok {
		return
	}
	if err := h.store.Delete(r.Context(), cc.UserID); err != nil {
		broken(w, "delete")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
