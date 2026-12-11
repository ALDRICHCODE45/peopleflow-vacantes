package http

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// maxIssueBodyBytes bounds the issue request's JSON body.
const maxIssueBodyBytes = 4 * 1024

// cleanupTimeout bounds deleting a rejected pending object after the client left.
const cleanupTimeout = 5 * time.Second

func (h *Handler) WithUploads(store app.UploadStore) *Handler {
	h.uploads = store
	return h
}

// direct returns the direct-upload capability, answering 503
// cv_storage_unavailable (like every media route without storage) when the
// storage cannot presign (disk mode) or no upload store is wired.
func (h *Handler) direct(w http.ResponseWriter) (app.DirectUploads, bool) {
	if !h.mediaReady(w) {
		return nil, false
	}
	d, ok := h.storage.(app.DirectUploads)
	if !ok || h.uploads == nil {
		mediaError(w, httpjson.CodeCVStorageUnavailable)
		return nil, false
	}
	return d, true
}

type issueRequest struct {
	Kind        *string          `json:"kind"`
	ContentType *string          `json:"content_type"`
	Size        *json.RawMessage `json:"size"`
}

type issueResponse struct {
	UploadID  uuid.UUID         `json:"upload_id"`
	Method    string            `json:"method"`
	URL       string            `json:"url"`
	Headers   map[string]string `json:"headers"`
	ExpiresAt time.Time         `json:"expires_at"`
}

// IssueUpload (POST /v2/me/company/site/media/uploads) validates the strict
// body {"kind":K,"content_type":T,"size":N} against the kind's accepted types
// and size limit (app.UploadAccepts, app.UploadMaxBytes), presigns one PUT
// under pending/ and persists the upload.
func (h *Handler) IssueUpload(w http.ResponseWriter, r *http.Request) {
	direct, ok := h.direct(w)
	if !ok {
		return
	}
	cc, ok := company(w, r)
	if !ok {
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxIssueBodyBytes))
	if err != nil {
		uploadReadError(w, err)
		return
	}
	var in issueRequest
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil || dec.More() || in.Kind == nil || in.ContentType == nil || in.Size == nil {
		mediaError(w, httpjson.CodeInvalidRequest)
		return
	}
	if _, err := dec.Token(); err != io.EOF {
		mediaError(w, httpjson.CodeInvalidRequest)
		return
	}
	var size int64
	if err := json.Unmarshal(*in.Size, &size); err != nil {
		mediaError(w, httpjson.CodeInvalidRequest)
		return
	}
	kind, contentType := *in.Kind, *in.ContentType
	switch {
	case !app.IsMediaKind(kind):
		validation(w, []app.Field{{Field: "kind", Code: "invalid"}})
		return
	case !app.UploadAccepts(kind, contentType):
		mediaError(w, httpjson.CodeUnsupportedMediaType)
		return
	case size > app.UploadMaxBytes(kind):
		mediaError(w, httpjson.CodePayloadTooLarge)
		return
	case size < 1:
		validation(w, []app.Field{{Field: "size", Code: "invalid"}})
		return
	}
	now := h.now().UTC().Truncate(time.Second)
	signed, err := direct.PresignPut(r.Context(), size, contentType, app.UploadTTL)
	if err != nil {
		mediaError(w, httpjson.CodeInternalError)
		return
	}
	u := app.Upload{ID: uuid.New(), CompanyID: cc.CompanyID, CreatedBy: cc.UserID, Kind: kind, ObjectKey: signed.Key, Size: size, ContentType: contentType, CreatedAt: now, ExpiresAt: now.Add(app.UploadTTL)}
	if err := h.uploads.CreateUpload(r.Context(), u); err != nil {
		mediaError(w, httpjson.CodeInternalError)
		return
	}
	httpjson.WriteJSON(w, http.StatusCreated, issueResponse{UploadID: u.ID, Method: http.MethodPut, URL: signed.URL, Headers: signed.Headers, ExpiresAt: u.ExpiresAt})
}

// CompleteUpload (POST /v2/me/company/site/media/uploads/{id}/complete)
// validates the uploaded object exactly like the multipart route (InspectVideo
// for hero videos, PrepareMediaKind for images, whose detected type must equal
// the declared one), then stores the validated bytes (the spool, or the
// stripped image) with Storage.PutStream and writes the media row (201, the
// media JSON of POST .../site/media). A replay of a completed upload answers 200 with the
// same media. Validation failures delete the pending object; storage failures
// keep it so the client can retry.
func (h *Handler) CompleteUpload(w http.ResponseWriter, r *http.Request) {
	direct, ok := h.direct(w)
	if !ok {
		return
	}
	cc, ok := company(w, r)
	if !ok {
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		mediaError(w, httpjson.CodeNotFound)
		return
	}
	u, err := h.uploads.FindUpload(r.Context(), cc.CompanyID, id)
	switch {
	case errors.Is(err, app.ErrUploadNotFound):
		mediaError(w, httpjson.CodeNotFound)
		return
	case err != nil:
		mediaError(w, httpjson.CodeInternalError)
		return
	case u.CompletedAt != nil && u.MediaID != nil:
		h.replayUpload(w, r, *u.MediaID)
		return
	case !u.Completable(h.now()) || !app.IsMediaKind(u.Kind):
		mediaError(w, httpjson.CodeNotFound)
		return
	}
	reject := func(code httpjson.Code) {
		h.deletePending(r.Context(), u.ObjectKey)
		mediaError(w, code)
	}
	// A length other than the declared one is the kind's invalid-content code.
	mismatch := httpjson.CodeUnsupportedMediaType
	if u.Kind == app.HeroVideoKind {
		mismatch = httpjson.CodeVideoInvalid
	}
	size, err := direct.PendingSize(r.Context(), u.ObjectKey)
	if err != nil {
		openError(w, err)
		return
	}
	if size != u.Size {
		reject(mismatch)
		return
	}
	// Lift the write deadline: reading 20 MiB back from the bucket may be slow.
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(transferTimeout))
	spool, err := spoolPending(r.Context(), direct, u.ObjectKey, size)
	if spool != nil {
		defer func() { _ = spool.Close(); _ = os.Remove(spool.Name()) }()
	}
	switch {
	case errors.Is(err, errSizeMismatch):
		reject(mismatch)
		return
	case err != nil:
		openError(w, err)
		return
	}
	if u.Kind != app.HeroVideoKind {
		h.completeImage(w, r, cc, u, spool, reject)
		return
	}
	info, code := app.InspectVideo(spool, size)
	switch code {
	case "":
	case "video_too_long":
		h.deletePending(r.Context(), u.ObjectKey)
		httpjson.WriteSiteVideoTooLong(w, app.MaxVideoDurationMS, info.DurationMS)
		return
	default:
		reject(httpjson.Code(code))
		return
	}
	duration := info.DurationMS
	m := app.StoredMedia{Media: app.Media{Kind: app.HeroVideoKind, Width: info.Width, Height: info.Height, DurationMS: &duration}, ContentType: app.VideoContentType}
	h.storeUpload(w, r, cc, u, m, spool, size, reject)
}

// completeImage applies the multipart image rules (PrepareMediaKind: magic
// bytes, metadata strip, per-kind formats and dimensions) to the spooled
// image; the detected type must be the declared (signed) one.
func (h *Handler) completeImage(w http.ResponseWriter, r *http.Request, cc security.CompanyContext, u app.Upload, spool *os.File, reject func(httpjson.Code)) {
	if _, err := spool.Seek(0, io.SeekStart); err != nil {
		mediaError(w, httpjson.CodeInternalError)
		return
	}
	data, err := io.ReadAll(io.LimitReader(spool, app.MaxMediaBytes+1))
	if err != nil {
		mediaError(w, httpjson.CodeInternalError)
		return
	}
	cleaned, typ, width, height, code := app.PrepareMediaKind(u.Kind, data)
	switch {
	case code != "":
		reject(httpjson.Code(code))
		return
	case typ != u.ContentType:
		reject(httpjson.CodeUnsupportedMediaType)
		return
	}
	m := app.StoredMedia{Media: app.Media{Kind: u.Kind, Width: app.Size(width), Height: app.Size(height)}, ContentType: typ}
	h.storeUpload(w, r, cc, u, m, bytes.NewReader(cleaned), int64(len(cleaned)), reject)
}

// storeUpload stores exactly the validated bytes (body), never the pending
// key's current bytes: the presigned PUT stays valid and could have replaced
// them meanwhile. Then the row is written and the upload marked completed.
func (h *Handler) storeUpload(w http.ResponseWriter, r *http.Request, cc security.CompanyContext, u app.Upload, m app.StoredMedia, body io.ReadSeeker, size int64, reject func(httpjson.Code)) {
	put := func(ctx context.Context) (string, error) {
		if _, err := body.Seek(0, io.SeekStart); err != nil {
			return "", err
		}
		return h.storage.PutStream(ctx, body, size)
	}
	m, err := h.uploads.CompleteUpload(r.Context(), cc.CompanyID, cc.UserID, u.ID, m, size, put, h.storage)
	var done *app.UploadCompleted
	switch {
	case errors.As(err, &done):
		h.replayUpload(w, r, done.MediaID)
	case errors.Is(err, app.ErrMediaLimit):
		reject(httpjson.CodeMediaLimitReached)
	case errors.Is(err, app.ErrUploadNotFound):
		mediaError(w, httpjson.CodeNotFound)
	case err != nil:
		mediaError(w, httpjson.CodeInternalError)
	default:
		h.deletePending(r.Context(), u.ObjectKey)
		httpjson.WriteJSON(w, http.StatusCreated, m)
	}
}

func (h *Handler) replayUpload(w http.ResponseWriter, r *http.Request, mediaID uuid.UUID) {
	m, err := h.mediaStore.FindMedia(r.Context(), mediaID)
	switch {
	case errors.Is(err, app.ErrMediaNotFound):
		mediaError(w, httpjson.CodeNotFound)
	case err != nil:
		mediaError(w, httpjson.CodeInternalError)
	default:
		m.URL = "/v2/company-sites/media/" + m.ID.String()
		httpjson.WriteJSON(w, http.StatusOK, m)
	}
}

// deletePending removes a pending object even if the client went away; a
// failure is left to the bucket's pending/ lifecycle rule.
func (h *Handler) deletePending(ctx context.Context, key string) {
	cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), cleanupTimeout)
	defer cancel()
	_ = h.storage.Delete(cleanup, key)
}

var errSizeMismatch = errors.New("pending object size mismatch")

// spoolPending copies the pending object to a temporary file (InspectVideo
// needs random access; size is at most the kind's limit, checked at issue) of exactly size bytes; a different length is
// errSizeMismatch, a broken read or spool the storage/internal error.
func spoolPending(ctx context.Context, direct app.DirectUploads, key string, size int64) (*os.File, error) {
	body, err := direct.OpenPending(ctx, key)
	if err != nil {
		return nil, err
	}
	defer body.Close()
	f, err := os.CreateTemp("", "site-media-upload-*")
	if err != nil {
		return nil, err
	}
	tracked := &trackedWriter{w: f}
	n, err := io.Copy(tracked, io.LimitReader(body, size+1))
	switch {
	case tracked.err != nil:
		return f, tracked.err
	case err != nil:
		return f, app.ErrStorageUnavailable
	case n != size:
		return f, errSizeMismatch
	}
	return f, nil
}
