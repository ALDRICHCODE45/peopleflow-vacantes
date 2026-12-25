package clientportal

import (
	"errors"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"strconv"
	"time"

	submissions "github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

const (
	maxBodyBytes = 16 << 10
	pdf          = "application/pdf"
)

// calendar is where "today" is decided, as in every calendar rule of the product.
var calendar = func() *time.Location {
	zone, err := time.LoadLocation("America/Mexico_City")
	if err != nil {
		return time.FixedZone("America/Mexico_City", -6*60*60)
	}
	return zone
}()

func (h *Handler) registerReview(r chi.Router) {
	r.Get("/batches", h.batches)
	r.Get("/batches/{id}/submissions", h.open)
	r.Put("/batches/{id}/closing", h.closing)
	r.Get("/submissions/{id}", h.submission)
	r.Put("/submissions/{id}/answer", h.answer)
	r.Post("/submissions/{id}/messages", h.ask)
	r.Get("/submissions/{id}/cv", h.cv)
}

// target is the id in the path; one that is not an id was never received.
func target(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeReviewError(w, ErrNotFound)
	}
	return id, err == nil
}

func reply(w http.ResponseWriter, status int, value any, err error) {
	if err != nil {
		writeReviewError(w, err)
		return
	}
	httpjson.WriteJSON(w, status, value)
}

func writeReviewError(w http.ResponseWriter, err error) {
	var invalid *submissions.Invalid
	if errors.As(err, &invalid) {
		fields := make([]httpjson.ValidationField, 0, len(invalid.Fields))
		for _, field := range invalid.Fields {
			fields = append(fields, httpjson.ValidationField{Field: field.Field, Code: field.Code})
		}
		httpjson.WriteValidationError(w, fields)
		return
	}
	code := httpjson.CodeInternalError
	for _, known := range []struct {
		err  error
		code httpjson.Code
	}{
		{submissions.ErrInvalidRequest, httpjson.CodeInvalidRequest}, {ErrNotFound, httpjson.CodeNotFound},
		{ErrCannotDecide, httpjson.CodeForbidden}, {ErrAlreadyDecided, httpjson.CodeAlreadyDecided},
		{ErrAnswerFinal, httpjson.CodeAnswerFinal}, {ErrWithdrawn, httpjson.CodeSubmissionWithdrawn},
		{ErrNothingApproved, httpjson.CodeNothingApproved}, {ErrStorage, httpjson.CodeCVStorageUnavailable},
	} {
		if errors.Is(err, known.err) {
			code = known.code
			break
		}
	}
	if code == httpjson.CodeInternalError || code == httpjson.CodeCVStorageUnavailable {
		slog.Error("client portal request failed", "error", err)
	}
	httpjson.WriteCatalogError(w, httpjson.Resolve(code))
}

func (h *Handler) batches(w http.ResponseWriter, r *http.Request) {
	items, err := h.store.Batches(r.Context(), FromContext(r.Context()))
	reply(w, http.StatusOK, map[string]any{"items": items}, err)
}

func (h *Handler) open(w http.ResponseWriter, r *http.Request) {
	if id, ok := target(w, r); ok {
		batch, items, err := h.store.Open(r.Context(), FromContext(r.Context()), id)
		reply(w, http.StatusOK, map[string]any{"batch": batch, "items": items}, err)
	}
}

func (h *Handler) submission(w http.ResponseWriter, r *http.Request) {
	if id, ok := target(w, r); ok {
		item, err := h.store.Submission(r.Context(), FromContext(r.Context()), id)
		reply(w, http.StatusOK, item, err)
	}
}

func (h *Handler) answer(w http.ResponseWriter, r *http.Request) {
	id, ok := target(w, r)
	if !ok {
		return
	}
	body, ok := httpjson.ReadBody(w, r, maxBodyBytes)
	if !ok {
		return
	}
	answer, err := submissions.DecodeAnswer(body, h.strict)
	if err != nil {
		writeReviewError(w, err)
		return
	}
	item, err := h.store.Answer(r.Context(), FromContext(r.Context()), id, answer)
	reply(w, http.StatusOK, item, err)
}

func (h *Handler) ask(w http.ResponseWriter, r *http.Request) {
	id, ok := target(w, r)
	if !ok {
		return
	}
	body, ok := httpjson.ReadBody(w, r, maxBodyBytes)
	if !ok {
		return
	}
	text, err := submissions.DecodeMessage(body, h.strict)
	if err != nil {
		writeReviewError(w, err)
		return
	}
	item, err := h.store.Ask(r.Context(), FromContext(r.Context()), id, text)
	reply(w, http.StatusCreated, item, err)
}

func (h *Handler) closing(w http.ResponseWriter, r *http.Request) {
	id, ok := target(w, r)
	if !ok {
		return
	}
	body, ok := httpjson.ReadBody(w, r, maxBodyBytes)
	if !ok {
		return
	}
	closing, err := submissions.DecodeClosing(body, h.strict, time.Now().In(calendar))
	if err != nil {
		writeReviewError(w, err)
		return
	}
	batch, err := h.store.Close(r.Context(), FromContext(r.Context()), id, closing)
	reply(w, http.StatusOK, batch, err)
}

// cv streams the file. A PDF is shown in the page; a Word document can only be downloaded. The file gets the
// candidate's name: its own name may say things nobody decided to share.
func (h *Handler) cv(w http.ResponseWriter, r *http.Request) {
	id, ok := target(w, r)
	if !ok {
		return
	}
	cv, err := h.store.CV(r.Context(), FromContext(r.Context()), id)
	if err != nil {
		writeReviewError(w, err)
		return
	}
	defer cv.Reader.Close()
	how, extension := "inline", ".pdf"
	if cv.ContentType != pdf {
		how, extension = "attachment", ".docx"
	}
	w.Header().Set("Content-Type", cv.ContentType)
	w.Header().Set("Content-Disposition", mime.FormatMediaType(how, map[string]string{"filename": "CV " + cv.Candidate + extension}))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Length", strconv.FormatInt(cv.Size, 10))
	w.WriteHeader(http.StatusOK)
	if _, err := io.Copy(w, cv.Reader); err != nil && r.Context().Err() == nil {
		// Too late for another status: the browser sees that it is shorter than announced.
		slog.Error("client portal CV interrupted", "error", err)
	}
}
