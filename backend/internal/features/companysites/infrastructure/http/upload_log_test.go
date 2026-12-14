package http

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/testsupport/mp4fixture"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"
)

const internalBody = `{"error":"an internal error occurred","code":"internal_error"}` + "\n"

// secretURL is what a provider or transport error may embed: a presigned URL
// with its signature and credential in the query string.
const secretURL = "https://bucket.s3.us-east-1.amazonaws.com/pending/ab?X-Amz-Credential=AKIASECRETKEY%2F20261212&X-Amz-Signature=deadbeefsignature&X-Amz-Security-Token=SESSIONTOKEN"

// awsLikeError mimics an SDK operation error: smithy.APIError (ErrorCode,
// ErrorMessage), awshttp.ResponseError (HTTPStatusCode, ServiceRequestID).
type awsLikeError struct {
	code   string
	status int
}

func (e awsLikeError) Error() string {
	return "operation error S3: GetObject, https response error StatusCode: 403, RequestID: REQ123, HostID: HOST, api error " + e.code + ": Access Denied (" + secretURL + ")"
}
func (e awsLikeError) ErrorCode() string        { return e.code }
func (e awsLikeError) ErrorMessage() string     { return "Access Denied" }
func (e awsLikeError) HTTPStatusCode() int      { return e.status }
func (e awsLikeError) ServiceRequestID() string { return "REQ123" }

// pgLikeError mimics *pgconn.PgError.
type pgLikeError struct{ state string }

func (e pgLikeError) Error() string {
	return "ERROR: new row violates check constraint (SQLSTATE " + e.state + ")"
}
func (e pgLikeError) SQLState() string { return e.state }

var errAWS = awsLikeError{code: "AccessDenied", status: 403}

// failingUploads injects one failure into the direct-upload fake.
type failingUploads struct {
	*uploadFake
	presignErr, createErr, findErr, openErr, readErr, putErr, completeErr, findMediaErr, deleteErr error
}

func (f *failingUploads) Delete(ctx context.Context, key string) error {
	if f.deleteErr != nil {
		return f.deleteErr
	}
	return f.uploadFake.Delete(ctx, key)
}

func (f *failingUploads) PresignPut(ctx context.Context, size int64, contentType string, ttl time.Duration) (app.PresignedUpload, error) {
	if f.presignErr != nil {
		return app.PresignedUpload{}, f.presignErr
	}
	return f.uploadFake.PresignPut(ctx, size, contentType, ttl)
}
func (f *failingUploads) CreateUpload(ctx context.Context, u app.Upload) error {
	if f.createErr != nil {
		return f.createErr
	}
	return f.uploadFake.CreateUpload(ctx, u)
}
func (f *failingUploads) FindUpload(ctx context.Context, company, id uuid.UUID) (app.Upload, error) {
	if f.findErr != nil {
		return app.Upload{}, f.findErr
	}
	return f.uploadFake.FindUpload(ctx, company, id)
}
func (f *failingUploads) OpenPending(ctx context.Context, key string) (io.ReadCloser, error) {
	if f.openErr != nil {
		return nil, f.openErr
	}
	if f.readErr != nil {
		return io.NopCloser(io.MultiReader(strings.NewReader("abc"), &errReader{f.readErr})), nil
	}
	return f.uploadFake.OpenPending(ctx, key)
}
func (f *failingUploads) PutStream(ctx context.Context, body io.ReadSeeker, size int64) (string, error) {
	if f.putErr != nil {
		return "", f.putErr
	}
	return f.uploadFake.PutStream(ctx, body, size)
}
func (f *failingUploads) CompleteUpload(ctx context.Context, company, user, id uuid.UUID, m app.StoredMedia, size int64, put func(context.Context) (string, error), files app.Storage) (app.StoredMedia, error) {
	if f.completeErr != nil {
		if _, err := put(ctx); err != nil {
			return m, err
		}
		return m, f.completeErr
	}
	return f.uploadFake.CompleteUpload(ctx, company, user, id, m, size, put, files)
}
func (f *failingUploads) FindMedia(ctx context.Context, id uuid.UUID) (app.StoredMedia, error) {
	if f.findMediaErr != nil {
		return app.StoredMedia{}, f.findMediaErr
	}
	return f.uploadFake.FindMedia(ctx, id)
}

type errReader struct{ err error }

func (r *errReader) Read([]byte) (int, error) { return 0, r.err }

// captureLogs routes slog.Default to a JSON buffer for the test.
func captureLogs(t *testing.T) *bytes.Buffer {
	t.Helper()
	var buf bytes.Buffer
	prev := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() { slog.SetDefault(prev) })
	return &buf
}

func logRecords(t *testing.T, buf *bytes.Buffer) []map[string]any {
	t.Helper()
	var out []map[string]any
	for _, line := range strings.Split(strings.TrimSpace(buf.String()), "\n") {
		if line == "" {
			continue
		}
		var rec map[string]any
		if err := json.Unmarshal([]byte(line), &rec); err != nil {
			t.Fatalf("log line %q: %v", line, err)
		}
		out = append(out, rec)
	}
	return out
}

// assertNoSecrets fails if the log carries a URL query, credential, token or signature.
func assertNoSecrets(t *testing.T, logs string) {
	t.Helper()
	for _, s := range []string{"X-Amz-", "AKIASECRETKEY", "deadbeefsignature", "SESSIONTOKEN", "?"} {
		if strings.Contains(logs, s) {
			t.Fatalf("log leaks %q: %s", s, logs)
		}
	}
}

func TestUploadFailuresAreLogged(t *testing.T) {
	video := mp4fixture.Build(mp4fixture.Options{})
	for _, tc := range []struct {
		name    string
		issue   bool // the failing call is the issue route
		setup   func(t *testing.T, f *failingUploads)
		step    string
		errText string
		attrs   map[string]any
		upload  bool // upload_id is logged
	}{
		{name: "presign", issue: true, setup: func(_ *testing.T, f *failingUploads) { f.presignErr = errAWS }, step: "issue_presign", errText: "AccessDenied", attrs: map[string]any{"aws_code": "AccessDenied", "http_status": float64(403), "aws_request_id": "REQ123"}},
		{name: "create", issue: true, setup: func(_ *testing.T, f *failingUploads) { f.createErr = pgLikeError{"57P01"} }, step: "issue_store", errText: "SQLSTATE 57P01", attrs: map[string]any{"sql_state": "57P01"}, upload: true},
		{name: "find", setup: func(_ *testing.T, f *failingUploads) { f.findErr = pgLikeError{"08006"} }, step: "find_upload", errText: "SQLSTATE 08006", attrs: map[string]any{"sql_state": "08006"}, upload: true},
		{name: "pending size", setup: func(_ *testing.T, f *failingUploads) { f.sizeErr = errors.Join(app.ErrStorageUnavailable, errAWS) }, step: "pending_size", errText: "AccessDenied", attrs: map[string]any{"aws_code": "AccessDenied", "http_status": float64(403)}, upload: true},
		{name: "open pending", setup: func(_ *testing.T, f *failingUploads) { f.openErr = errors.Join(app.ErrStorageUnavailable, errAWS) }, step: "open_pending", errText: "AccessDenied", attrs: map[string]any{"aws_code": "AccessDenied"}, upload: true},
		{name: "read pending", setup: func(_ *testing.T, f *failingUploads) {
			f.readErr = errors.New("checksum did not match: algorithm CRC32")
		}, step: "read_pending", errText: "checksum did not match", upload: true},
		{name: "spool", setup: func(t *testing.T, _ *failingUploads) {
			file := filepath.Join(t.TempDir(), "not-a-dir")
			if err := os.WriteFile(file, nil, 0o600); err != nil {
				t.Fatal(err)
			}
			t.Setenv("TMPDIR", file)
		}, step: "spool", errText: "not-a-dir", upload: true},
		{name: "put stream", setup: func(_ *testing.T, f *failingUploads) { f.putErr = errors.Join(app.ErrStorageUnavailable, errAWS) }, step: "put_stream", errText: "AccessDenied", attrs: map[string]any{"aws_code": "AccessDenied", "http_status": float64(403)}, upload: true},
		{name: "complete tx", setup: func(_ *testing.T, f *failingUploads) { f.completeErr = pgLikeError{"23514"} }, step: "complete_tx", errText: "SQLSTATE 23514", attrs: map[string]any{"sql_state": "23514"}, upload: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f := newFailingEnv(t)
			var id uuid.UUID
			if !tc.issue {
				var key string
				id, key = e.issue(t, len(video))
				f.objects[key] = video
			}
			tc.setup(t, f)
			logs := captureLogs(t)
			var w *httptest.ResponseRecorder
			if tc.issue {
				w = e.do("/uploads", `{"kind":"hero_video","content_type":"video/mp4","size":10}`, e.cc)
			} else {
				w = e.complete(id, e.cc)
			}
			if w.Code != 500 || w.Body.String() != internalBody {
				t.Fatalf("%d %s", w.Code, w.Body)
			}
			recs := logRecords(t, logs)
			if len(recs) != 1 {
				t.Fatalf("want one record, got %s", logs)
			}
			rec := recs[0]
			if rec["level"] != "ERROR" || rec["msg"] != "site upload failed" || rec["step"] != tc.step || rec["code_class"] != "internal_error" {
				t.Fatalf("record %v", rec)
			}
			if rec["company_id"] != e.cc.CompanyID.String() || rec["request_id"] == nil || rec["request_id"] == "" {
				t.Fatalf("correlation %v", rec)
			}
			if tc.upload {
				if tc.issue {
					if _, err := uuid.Parse(rec["upload_id"].(string)); err != nil {
						t.Fatalf("upload_id %v", rec)
					}
				} else if rec["upload_id"] != id.String() {
					t.Fatalf("upload_id %v want %s", rec["upload_id"], id)
				}
			} else if rec["upload_id"] != "" {
				t.Fatalf("unexpected upload_id %v", rec)
			}
			// Fixed shape: every key is present, empty when unknown.
			for _, k := range []string{"aws_code", "http_status", "aws_request_id", "sql_state"} {
				if _, ok := rec[k]; !ok {
					t.Fatalf("missing key %s: %v", k, rec)
				}
			}
			if msg, _ := rec["error"].(string); !strings.Contains(msg, tc.errText) {
				t.Fatalf("error %q lacks %q", msg, tc.errText)
			}
			for k, v := range tc.attrs {
				if rec[k] != v {
					t.Fatalf("%s = %v, want %v (%v)", k, rec[k], v, rec)
				}
			}
			assertNoSecrets(t, logs.String())
		})
	}
}

func TestUploadReplayFailureIsLogged(t *testing.T) {
	e, f := newFailingEnv(t)
	video := mp4fixture.Build(mp4fixture.Options{})
	id, key := e.issue(t, len(video))
	f.objects[key] = video
	if w := e.complete(id, e.cc); w.Code != 201 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	f.findMediaErr = pgLikeError{"08006"}
	logs := captureLogs(t)
	if w := e.complete(id, e.cc); w.Code != 500 || w.Body.String() != internalBody {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	recs := logRecords(t, logs)
	if len(recs) != 1 || recs[0]["step"] != "replay_find" || recs[0]["upload_id"] != id.String() || recs[0]["sql_state"] != "08006" {
		t.Fatalf("%s", logs)
	}
}

func TestUploadMissingCompanyContextIsLogged(t *testing.T) {
	e, _ := newFailingEnv(t)
	logs := captureLogs(t)
	if w := e.do("/uploads/"+uuid.NewString()+"/complete", "", security.CompanyContext{}); w.Code != 500 || w.Body.String() != internalBody {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	recs := logRecords(t, logs)
	if len(recs) != 1 || recs[0]["step"] != "company_context" || recs[0]["msg"] != "site upload failed" || recs[0]["company_id"] != "" || recs[0]["upload_id"] != "" {
		t.Fatalf("%s", logs)
	}
}

// Non-500 answers (validation, not found, replay) log nothing at ERROR.
func TestUploadClientErrorsAreNotLogged(t *testing.T) {
	e, f := newFailingEnv(t)
	logs := captureLogs(t)
	if w := e.complete(uuid.New(), e.cc); w.Code != 404 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	video := mp4fixture.Build(mp4fixture.Options{})
	id, key := e.issue(t, len(video)+1)
	f.objects[key] = video
	if w := e.complete(id, e.cc); w.Code != 422 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if strings.Contains(logs.String(), `"level":"ERROR"`) {
		t.Fatalf("client error logged: %s", logs)
	}
}

// A pending object that cannot be deleted after a rejection is a WARN, not an error answer.
func TestUploadCleanupFailureIsWarned(t *testing.T) {
	e, f := newFailingEnv(t)
	video := mp4fixture.Build(mp4fixture.Options{})
	id, key := e.issue(t, len(video)+1)
	f.objects[key] = video
	f.deleteErr = errors.Join(app.ErrStorageUnavailable, errAWS)
	logs := captureLogs(t)
	if w := e.complete(id, e.cc); w.Code != 422 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	recs := logRecords(t, logs)
	if len(recs) != 1 || recs[0]["level"] != "WARN" || recs[0]["msg"] != "site upload cleanup failed" || recs[0]["step"] != "delete_pending" || recs[0]["upload_id"] != id.String() || recs[0]["aws_code"] != "AccessDenied" {
		t.Fatalf("%s", logs)
	}
	assertNoSecrets(t, logs.String())
}

func newFailingEnv(t *testing.T) (*uploadEnv, *failingUploads) {
	t.Helper()
	spoolDir(t)
	f := &failingUploads{uploadFake: newUploadFake()}
	h := newTestHandler(&stubStore{}).WithMedia(f, f).WithUploads(f)
	h.now = func() time.Time { return uploadNow }
	e := &uploadEnv{f: f.uploadFake, h: h, cc: security.CompanyContext{CompanyID: uuid.New(), UserID: uuid.New()}}
	r := chi.NewRouter()
	r.Use(chimw.RequestID)
	r.Post("/uploads", h.IssueUpload)
	r.Post("/uploads/{id}/complete", h.CompleteUpload)
	e.router = r
	return e, f
}

func TestRedactURLs(t *testing.T) {
	for in, want := range map[string]string{
		`Get "` + secretURL + `": dial tcp: connect: connection refused`:     `Get "https://bucket.s3.us-east-1.amazonaws.com": dial tcp: connect: connection refused`,
		"PUT http://user:pass@minio:9000/b/pending/ab?x-id=PutObject failed": "PUT http://minio:9000 failed",
		"no url here": "no url here",
		// S3 AccessDenied names the object and the caller by ARN: bucket, key and account are cut.
		`api error AccessDenied: User: arn:aws:sts::123456789012:assumed-role/api-task/abc is not authorized to perform: s3:PutObject on resource: "arn:aws:s3:::site-media/pending/ab12" because no identity-based policy allows it`: `api error AccessDenied: User: arn:aws:sts:[redacted] is not authorized to perform: s3:PutObject on resource: "arn:aws:s3:[redacted]" because no identity-based policy allows it`,
	} {
		if got := redactURLs(in); got != want {
			t.Errorf("redactURLs(%q) = %q, want %q", in, got, want)
		}
	}
}
