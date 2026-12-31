// Package http is where the approval of the team is asked, answered and undone (column-questions-v1 §2.3).
package http

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strconv"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/approvals/application"
	identitysecurity "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

type Desk interface {
	Ask(ctx context.Context, company, actor, vacancy, participation uuid.UUID, note *string) (id uuid.UUID, isNew bool, err error)
	Answer(ctx context.Context, company, actor, id uuid.UUID, answer app.Answer) error
	Undo(ctx context.Context, company, actor, id uuid.UUID) (*uuid.UUID, error)
	Read(ctx context.Context, company, actor, id uuid.UUID) (app.Reading, error)
	File(ctx context.Context, company, actor, id uuid.UUID) (app.File, error)
	SendMessage(ctx context.Context, company, actor, approvalID, messageID uuid.UUID, side, body string) error
	Latest(ctx context.Context, company, vacancy, participation uuid.UUID) (uuid.UUID, error)
}

const maxBytes = 1 << 14

type Handler struct{ desk Desk }

func NewHandler(desk Desk) *Handler { return &Handler{desk: desk} }

func (h *Handler) RegisterRoutes(r chi.Router, requireRecruiter func(http.Handler) http.Handler) {
	r.Group(func(r chi.Router) {
		r.Use(requireRecruiter)
		r.Post("/v2/me/company/job-drafts/{id}/participations/{pid}/approval", h.ask)
		r.Post("/v2/me/company/job-drafts/{id}/participations/{pid}/approval/messages", h.recruiterMessage)
		r.Get("/v2/me/company/approvals/{approval_id}", h.read)
		r.Get("/v2/me/company/approvals/{approval_id}/cv", h.file)
		r.Put("/v2/me/company/approvals/{approval_id}/answer", h.answer)
		r.Post("/v2/me/company/approvals/{approval_id}/undo", h.undo)
		r.Post("/v2/me/company/approvals/{approval_id}/messages", h.approverMessage)
	})
}

// opened is who asks and about what: every id of the path has to be one.
func opened(w http.ResponseWriter, r *http.Request, names ...string) (who identitysecurity.CompanyContext, ids []uuid.UUID, ok bool) {
	if who, ok = identitysecurity.CompanyContextFromContext(r.Context()); !ok {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
		return who, nil, false
	}
	for _, name := range names {
		id, err := uuid.Parse(chi.URLParam(r, name))
		if err != nil {
			httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
			return who, nil, false
		}
		ids = append(ids, id)
	}
	return who, ids, true
}

func read(w http.ResponseWriter, r *http.Request, into any) bool {
	body, ok := httpjson.ReadBody(w, r, maxBytes)
	if !ok {
		return false
	}
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(into); err != nil || decoder.More() {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidRequest))
		return false
	}
	return true
}

func (h *Handler) ask(w http.ResponseWriter, r *http.Request) {
	who, ids, ok := opened(w, r, "id", "pid")
	var in struct {
		Note *string `json:"note"`
	}
	if !ok || !read(w, r, &in) {
		return
	}
	note, ok := app.Text(in.Note)
	if !ok {
		httpjson.WriteValidationError(w, []httpjson.ValidationField{{Field: "note", Code: "invalid"}})
		return
	}
	id, isNew, err := h.desk.Ask(r.Context(), who.CompanyID, who.UserID, ids[0], ids[1], note)
	if err != nil {
		writeError(w, err)
		return
	}
	status := http.StatusOK
	if isNew {
		status = http.StatusCreated
	}
	httpjson.WriteJSON(w, status, map[string]uuid.UUID{"id": id})
}

func (h *Handler) answer(w http.ResponseWriter, r *http.Request) {
	who, ids, ok := opened(w, r, "approval_id")
	var in app.Answer
	if !ok || !read(w, r, &in) {
		return
	}
	if field := in.Check(); field != "" {
		httpjson.WriteValidationError(w, []httpjson.ValidationField{{Field: field, Code: "invalid"}})
		return
	}
	done(w, h.desk.Answer(r.Context(), who.CompanyID, who.UserID, ids[0], in))
}

// undo has no body: the same request twice answers the same.
func (h *Handler) undo(w http.ResponseWriter, r *http.Request) {
	who, ids, ok := opened(w, r, "approval_id")
	if !ok {
		return
	}
	asked, err := h.desk.Undo(r.Context(), who.CompanyID, who.UserID, ids[0])
	if err != nil {
		writeError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, struct {
		Asked *uuid.UUID `json:"asked_id"`
	}{asked})
}

func (h *Handler) read(w http.ResponseWriter, r *http.Request) {
	who, ids, ok := opened(w, r, "approval_id")
	if !ok {
		return
	}
	out, err := h.desk.Read(r.Context(), who.CompanyID, who.UserID, ids[0])
	if err != nil {
		writeError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) file(w http.ResponseWriter, r *http.Request) {
	who, ids, ok := opened(w, r, "approval_id")
	if !ok {
		return
	}
	out, err := h.desk.File(r.Context(), who.CompanyID, who.UserID, ids[0])
	if err != nil {
		writeError(w, err)
		return
	}
	defer out.Reader.Close()
	extension := ".pdf"
	if out.ContentType == "application/vnd.openxmlformats-officedocument.wordprocessingml.document" {
		extension = ".docx"
	}
	w.Header().Set("Content-Type", out.ContentType)
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": httpjson.AttachmentFilename(out.Name, extension)}))
	w.Header().Set("Content-Length", strconv.FormatInt(out.Size, 10))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	_, _ = io.Copy(w, out.Reader)
}

// approverMessage is a question of whoever answers; recruiterMessage, a reply of whoever follows the vacancy.
func (h *Handler) approverMessage(w http.ResponseWriter, r *http.Request) {
	if who, ids, ok := opened(w, r, "approval_id"); ok {
		h.message(w, r, who.CompanyID, who.UserID, app.SideApprover, func() (uuid.UUID, error) { return ids[0], nil })
	}
}

func (h *Handler) recruiterMessage(w http.ResponseWriter, r *http.Request) {
	if who, ids, ok := opened(w, r, "id", "pid"); ok {
		h.message(w, r, who.CompanyID, who.UserID, app.SideRecruiter, func() (uuid.UUID, error) { return h.desk.Latest(r.Context(), who.CompanyID, ids[0], ids[1]) })
	}
}

func (h *Handler) message(w http.ResponseWriter, r *http.Request, company, actor uuid.UUID, side string, find func() (uuid.UUID, error)) {
	var in struct {
		ID   string `json:"id"`
		Body string `json:"body"`
	}
	if !read(w, r, &in) {
		return
	}
	message, body, field := parseMessage(in.ID, in.Body)
	if field != "" {
		httpjson.WriteValidationError(w, []httpjson.ValidationField{{Field: field, Code: "invalid"}})
		return
	}
	id, err := find()
	if err == nil {
		err = h.desk.SendMessage(r.Context(), company, actor, id, message, side, body)
	}
	if err != nil {
		writeError(w, err)
		return
	}
	w.WriteHeader(http.StatusCreated)
}

func parseMessage(rawID, rawBody string) (uuid.UUID, string, string) {
	id, err := uuid.Parse(rawID)
	if err != nil {
		return uuid.Nil, "", "id"
	}
	body, ok := app.Body(rawBody)
	if !ok {
		return uuid.Nil, "", "body"
	}
	return id, body, ""
}

func done(w http.ResponseWriter, err error) {
	if err != nil {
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
	var answered *app.Answered
	if errors.As(err, &answered) {
		httpjson.WriteApprovalAnswered(w, answered.By, answered.Decision)
		return
	}
	code := httpjson.CodeInternalError
	for _, pair := range []struct {
		err  error
		code httpjson.Code
	}{
		{app.ErrNotFound, httpjson.CodeNotFound}, {app.ErrUnauthenticated, httpjson.CodeUnauthenticated}, {app.ErrForbidden, httpjson.CodeForbidden},
		{app.ErrTeamAccessEnded, httpjson.CodeTeamAccessEnded}, {app.ErrCompanyInactive, httpjson.CodeCompanyInactive}, {app.ErrCompanyNotActive, httpjson.CodeCompanyNotActive},
		{app.ErrNotPublished, httpjson.CodeVacancyNotPublished}, {app.ErrStorageUnavailable, httpjson.CodeCVStorageUnavailable}, {app.ErrNotAsked, httpjson.CodeApprovalNotAsked}, {app.ErrClosed, httpjson.CodeApprovalClosed}, {app.ErrCannotUndo, httpjson.CodeApprovalCannotUndo},
		{app.ErrMessageConflict, httpjson.CodeIdempotencyConflict},
	} {
		if errors.Is(err, pair.err) {
			code = pair.code
			break
		}
	}
	httpjson.WriteCatalogError(w, httpjson.Resolve(code))
}
