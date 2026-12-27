package guest

import (
	"context"
	"encoding/hex"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/ratelimit"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

const (
	// headerLink carries the secret between the Next server and the API; it never travels in a URL.
	headerLink = "X-PF-Interview-Link"
	maxBytes   = 8 << 10
)

// Calendar writes the file of one guest; link is the secret of their page.
type Calendar func(v View, link string, now time.Time) (string, error)

type Handler struct {
	store          *Store
	strict         app.Strict
	calendar       Calendar
	unknown, known *ratelimit.Windows
	now            func() time.Time
}

// NewHandler limits as the client's portal does: links that are not real count against the address, real ones against
// themselves, so that an office behind one address is not punished.
func NewHandler(store *Store, strict app.Strict, calendar Calendar) *Handler {
	return &Handler{store: store, strict: strict, calendar: calendar, now: time.Now,
		unknown: ratelimit.NewWindows(30, 10*time.Minute, 100000, time.Now), known: ratelimit.NewWindows(300, 10*time.Minute, 100000, time.Now)}
}

func (h *Handler) RegisterRoutes(r chi.Router) {
	r.Route("/v2/interview", func(r chi.Router) {
		r.Use(private)
		r.Get("/", h.look)
		r.Post("/confirm", h.answer(func(body []byte) (Answer, error) { return DecodeConfirm(body, h.strict) }))
		r.Post("/decline", h.answer(func(body []byte) (Answer, error) { return DecodeDecline(body, h.strict, h.now()) }))
		r.Get("/calendar", h.file)
	})
}

// private keeps every answer, errors included, out of caches, referrers and search engines.
func private(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Robots-Tag", "noindex")
		next.ServeHTTP(w, r)
	})
}

// use runs do with the link of the request, under the limits. An address that tried too many unknown links is refused
// before the database is asked.
func (h *Handler) use(w http.ResponseWriter, r *http.Request, do func(ctx context.Context, link string) (View, error)) (View, string, bool) {
	link, address := r.Header.Get(headerLink), ratelimit.ClientKey(r)
	if wait := h.unknown.Wait(address); wait > 0 {
		httpjson.WriteRateLimited(w, wait)
		return View{}, "", false
	}
	key := ""
	if hash, ok := hashToken(link); ok {
		key = hex.EncodeToString(hash)
		if wait := h.known.Wait(key); wait > 0 {
			httpjson.WriteRateLimited(w, wait)
			return View{}, "", false
		}
	}
	view, err := do(r.Context(), link)
	if errors.Is(err, ErrUnknown) {
		h.unknown.Admit(address)
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
		return View{}, "", false
	}
	if !refuse(w, r, err) {
		// A bad minute of ours must not lock out a good link: it does not count.
		return View{}, "", false
	}
	h.known.Admit(key)
	return view, link, err == nil
}

func (h *Handler) look(w http.ResponseWriter, r *http.Request) {
	if view, _, ok := h.use(w, r, func(ctx context.Context, link string) (View, error) { return h.store.Look(ctx, link, h.now()) }); ok {
		httpjson.WriteJSON(w, http.StatusOK, view)
	}
}

func (h *Handler) answer(decode func([]byte) (Answer, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		body, ok := httpjson.ReadBody(w, r, maxBytes)
		if !ok {
			return
		}
		in, err := decode(body)
		if errors.Is(err, app.ErrInvalidRequest) {
			httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidRequest))
			return
		}
		if view, _, ok := h.use(w, r, func(ctx context.Context, link string) (View, error) {
			if err != nil {
				// Whoever has no link learns that, not what was wrong with the body.
				if _, unknown := h.store.Look(ctx, link, h.now()); unknown != nil {
					return View{}, unknown
				}
				return View{}, err
			}
			return h.store.Answer(ctx, link, in, h.now())
		}); ok {
			httpjson.WriteJSON(w, http.StatusOK, view)
		}
	}
}

func (h *Handler) file(w http.ResponseWriter, r *http.Request) {
	view, link, ok := h.use(w, r, func(ctx context.Context, link string) (View, error) {
		view, err := h.store.Look(ctx, link, h.now())
		if err == nil && view.State != stateOpen {
			return View{}, app.ErrClosed
		}
		return view, err
	})
	if !ok {
		return
	}
	content, err := h.calendar(view, link, h.now())
	if err != nil {
		slog.ErrorContext(r.Context(), "interview calendar failed", "code_class", "internal_error")
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
		return
	}
	w.Header().Set("Content-Type", "text/calendar; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="entrevista.ics"`)
	if _, err := io.WriteString(w, content); err != nil && r.Context().Err() == nil {
		slog.WarnContext(r.Context(), "interview calendar cut short")
	}
}

// refuse writes why it did not work, if it did not. It says whether the fault, if any, is of whoever asks.
func refuse(w http.ResponseWriter, r *http.Request, err error) bool {
	var invalid *app.Invalid
	var changed *app.Changed
	switch {
	case err == nil:
	case errors.Is(err, ErrUnknown):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
	case errors.As(err, &invalid):
		fields := make([]httpjson.ValidationField, 0, len(invalid.Fields))
		for _, field := range invalid.Fields {
			fields = append(fields, httpjson.ValidationField{Field: field.Field, Code: field.Code})
		}
		httpjson.WriteValidationError(w, fields)
	case errors.As(err, &changed):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInterviewChanged))
	case errors.Is(err, app.ErrClosed):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInterviewClosed))
	default:
		slog.ErrorContext(r.Context(), "interview of a guest failed", "code_class", "internal_error", "error", err)
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
		return false
	}
	return true
}

// RegisterContact adds the interviews of a client's contact to their portal, which has already checked who they are and
// how often they ask (interviews-v1 §7).
func (h *Handler) RegisterContact(r chi.Router, contact func(context.Context) uuid.UUID) {
	r.Get("/interviews", func(w http.ResponseWriter, r *http.Request) {
		items, err := h.store.OfContact(r.Context(), contact(r.Context()), h.now())
		if err != nil {
			refuse(w, r, err)
			return
		}
		httpjson.WriteJSON(w, http.StatusOK, map[string]any{"items": items})
	})
	say := func(decode func([]byte) (Answer, error)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			id, err := uuid.Parse(chi.URLParam(r, "id"))
			if err != nil {
				refuse(w, r, ErrUnknown)
				return
			}
			body, ok := httpjson.ReadBody(w, r, maxBytes)
			if !ok {
				return
			}
			in, err := decode(body)
			if errors.Is(err, app.ErrInvalidRequest) {
				httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidRequest))
				return
			}
			if err != nil {
				refuse(w, r, err)
				return
			}
			after, err := h.store.AnswerAs(r.Context(), contact(r.Context()), id, in, h.now())
			if err != nil {
				refuse(w, r, err)
				return
			}
			httpjson.WriteJSON(w, http.StatusOK, after)
		}
	}
	r.Post("/interviews/{id}/confirm", say(func(body []byte) (Answer, error) { return DecodeConfirm(body, h.strict) }))
	r.Post("/interviews/{id}/decline", say(func(body []byte) (Answer, error) { return DecodeDecline(body, h.strict, h.now()) }))
}
