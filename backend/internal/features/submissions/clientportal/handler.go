package clientportal

import (
	"context"
	"encoding/hex"
	"errors"
	"net/http"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/ratelimit"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/go-chi/chi/v5"
)

// Tokens travel only in these headers, between the Next server and the API.
const (
	headerLink    = "X-PF-Portal-Link"
	headerSession = "X-PF-Portal-Session"
)

// Limiter bounds guessing without punishing an office that shares one address: a token that is not real counts against
// the client address, and a real one only against itself.
type Limiter struct{ unknown, known, renewals *ratelimit.Windows }

// NewLimiter is contract §6.4: 30 unknown tokens per address, 300 requests per token and 10 new links asked per address,
// every 10 minutes, per instance.
func NewLimiter() *Limiter {
	return &Limiter{
		unknown:  ratelimit.NewWindows(30, 10*time.Minute, 100000, time.Now),
		known:    ratelimit.NewWindows(300, 10*time.Minute, 100000, time.Now),
		renewals: ratelimit.NewWindows(10, 10*time.Minute, 100000, time.Now),
	}
}

type Handler struct {
	store  *Store
	limit  *Limiter
	strict func([]byte) (any, error)
}

// NewHandler takes the strict JSON decoder of the other write routes, which refuses duplicate keys.
func NewHandler(store *Store, limit *Limiter, strict func([]byte) (any, error)) *Handler {
	return &Handler{store: store, limit: limit, strict: strict}
}

// RegisterRoutes takes the routes that other features add behind the session of the portal.
func (h *Handler) RegisterRoutes(r chi.Router, more ...func(chi.Router)) {
	r.Route("/v2/portal", func(r chi.Router) {
		r.Use(private)
		r.NotFound(func(w http.ResponseWriter, _ *http.Request) {
			httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
		})
		r.Get("/entry", h.entry)
		r.Post("/entry", h.enter)
		r.Post("/logout", h.logout)
		r.Post("/renew", h.renew)
		r.Post("/reminders/stop", h.stopReminders)
		r.Group(func(r chi.Router) {
			r.Use(h.RequireSession)
			r.Get("/me", h.me)
			h.registerReview(r)
			for _, routes := range more {
				routes(r)
			}
		})
	})
}

// private keeps every portal answer, errors included, out of caches, referrers and search engines.
func private(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Robots-Tag", "noindex")
		next.ServeHTTP(w, r)
	})
}

// use runs a lookup of one token under the limits. An address that already tried too many unknown tokens is refused
// before the database is asked. unknown is the answer for a token that is not real.
func use[T any](h *Handler, w http.ResponseWriter, r *http.Request, token string, unknown httpjson.Code, lookup func(context.Context, string) (T, error)) (T, bool) {
	var none T
	address := ratelimit.ClientKey(r)
	if wait := h.limit.unknown.Wait(address); wait > 0 {
		httpjson.WriteRateLimited(w, wait)
		return none, false
	}
	if hash, ok := hashToken(token); ok {
		if wait := h.limit.known.Wait(hex.EncodeToString(hash)); wait > 0 {
			httpjson.WriteRateLimited(w, wait)
			return none, false
		}
	}
	value, err := lookup(r.Context(), token)
	switch {
	case errors.Is(err, ErrUnknown):
		h.limit.unknown.Admit(address)
		httpjson.WriteCatalogError(w, httpjson.Resolve(unknown))
		return none, false
	case errors.Is(err, ErrLinkUnavailable):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeLinkUnavailable))
	case err != nil:
		// Never 401 here: the Next server would throw away a good session because the database hiccuped.
		// Nor does it count: a bad minute of ours must not lock out a good token for ten.
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
		return none, false
	}
	// A link that is real but no longer usable counts too.
	if hash, ok := hashToken(token); ok {
		h.limit.known.Admit(hex.EncodeToString(hash))
	}
	return value, err == nil
}

func (h *Handler) entry(w http.ResponseWriter, r *http.Request) {
	if entry, ok := use(h, w, r, r.Header.Get(headerLink), httpjson.CodeNotFound, h.store.Entry); ok {
		httpjson.WriteJSON(w, http.StatusOK, entry)
	}
}

func (h *Handler) enter(w http.ResponseWriter, r *http.Request) {
	if session, ok := use(h, w, r, r.Header.Get(headerLink), httpjson.CodeNotFound, h.store.Enter); ok {
		httpjson.WriteJSON(w, http.StatusCreated, session)
	}
}

func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	session := FromContext(r.Context())
	httpjson.WriteJSON(w, http.StatusOK, map[string]any{"contact_name": session.ContactName, "agency_name": session.AgencyName, "can_decide": session.CanDecide})
}

// logout answers the same whether or not there was a session to end.
func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	address := ratelimit.ClientKey(r)
	if wait := h.limit.unknown.Wait(address); wait > 0 {
		httpjson.WriteRateLimited(w, wait)
		return
	}
	switch err := h.store.Leave(r.Context(), r.Header.Get(headerSession)); {
	case errors.Is(err, ErrUnknown):
		h.limit.unknown.Admit(address)
	case err != nil:
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type sessionKey struct{}

// RequireSession lets a request through with its session, or answers 401.
func (h *Handler) RequireSession(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if session, ok := use(h, w, r, r.Header.Get(headerSession), httpjson.CodeUnauthenticated, h.store.Session); ok {
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), sessionKey{}, session)))
		}
	})
}

// FromContext is the session of a route behind RequireSession.
func FromContext(ctx context.Context) Session {
	session, _ := ctx.Value(sessionKey{}).(Session)
	return session
}
