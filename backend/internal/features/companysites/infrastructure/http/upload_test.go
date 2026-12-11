package http

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/testsupport/mp4fixture"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

type presignCall struct {
	size        int64
	contentType string
	ttl         time.Duration
}

// uploadFake is the storage (with the direct-upload capability), the upload
// store and the media store behind the direct upload routes.
type uploadFake struct {
	objects  map[string][]byte
	uploads  map[uuid.UUID]app.Upload
	media    map[uuid.UUID]app.StoredMedia
	presigns []presignCall
	deleted  []string
	copies   int // objects stored through PutStream
	rows     int
	quota    error
	sizeErr  error
	n        int
	// swap, when set, replaces the pending object (same size) once it has been
	// read: a re-PUT through the still-valid presigned URL during completion.
	swap []byte
}

// swapReader replaces the pending object when the read reaches EOF.
type swapReader struct {
	io.Reader
	done func()
}

func (r *swapReader) Read(p []byte) (int, error) {
	n, err := r.Reader.Read(p)
	if err == io.EOF && r.done != nil {
		r.done()
		r.done = nil
	}
	return n, err
}

func newUploadFake() *uploadFake {
	return &uploadFake{objects: map[string][]byte{}, uploads: map[uuid.UUID]app.Upload{}, media: map[uuid.UUID]app.StoredMedia{}}
}

var _ app.DirectUploads = (*uploadFake)(nil)

func (f *uploadFake) key(prefix string) string { f.n++; return prefix + strconv.Itoa(f.n) }
func (f *uploadFake) PresignPut(_ context.Context, size int64, contentType string, ttl time.Duration) (app.PresignedUpload, error) {
	f.presigns = append(f.presigns, presignCall{size, contentType, ttl})
	key := f.key(app.PendingPrefix)
	return app.PresignedUpload{Key: key, URL: "https://bucket.test/" + key + "?X-Amz-Signature=sig", Headers: map[string]string{"Content-Type": contentType}}, nil
}
func (f *uploadFake) PendingSize(_ context.Context, key string) (int64, error) {
	if f.sizeErr != nil {
		return 0, f.sizeErr
	}
	data, ok := f.objects[key]
	if !ok {
		return 0, app.ErrMediaNotFound
	}
	return int64(len(data)), nil
}
func (f *uploadFake) OpenPending(_ context.Context, key string) (io.ReadCloser, error) {
	data, ok := f.objects[key]
	if !ok {
		return nil, app.ErrMediaNotFound
	}
	if f.swap == nil {
		return io.NopCloser(bytes.NewReader(data)), nil
	}
	return io.NopCloser(&swapReader{Reader: bytes.NewReader(data), done: func() { f.objects[key] = f.swap }}), nil
}
func (f *uploadFake) Put(context.Context, []byte) (string, error) { return "", errors.New("unused") }
func (f *uploadFake) PutStream(_ context.Context, body io.ReadSeeker, size int64) (string, error) {
	data, err := io.ReadAll(body)
	if err != nil || int64(len(data)) != size {
		return "", errors.New("size mismatch")
	}
	f.copies++
	key := f.key("final/")
	f.objects[key] = data
	return key, nil
}
func (f *uploadFake) Open(context.Context, string) (io.ReadSeekCloser, error) {
	return nil, errors.New("unused")
}
func (f *uploadFake) OpenRange(context.Context, string, int64) (io.ReadSeekCloser, error) {
	return nil, errors.New("unused")
}
func (f *uploadFake) Delete(_ context.Context, key string) error {
	f.deleted = append(f.deleted, key)
	delete(f.objects, key)
	return nil
}
func (f *uploadFake) CreateUpload(_ context.Context, u app.Upload) error {
	f.uploads[u.ID] = u
	return nil
}
func (f *uploadFake) FindUpload(_ context.Context, company, id uuid.UUID) (app.Upload, error) {
	u, ok := f.uploads[id]
	if !ok || u.CompanyID != company {
		return app.Upload{}, app.ErrUploadNotFound
	}
	return u, nil
}
func (f *uploadFake) CompleteUpload(ctx context.Context, company, user, id uuid.UUID, m app.StoredMedia, size int64, put func(context.Context) (string, error), files app.Storage) (app.StoredMedia, error) {
	if f.quota != nil {
		return m, f.quota
	}
	u := f.uploads[id]
	if u.CompletedAt != nil {
		return m, &app.UploadCompleted{MediaID: *u.MediaID}
	}
	key, err := put(ctx)
	if err != nil {
		return m, err
	}
	f.rows++
	m.ID = uuid.New()
	m.URL = "/v2/company-sites/media/" + m.ID.String()
	m.StorageKey, m.ByteSize = key, size
	f.media[m.ID] = m
	now := time.Now()
	u.CompletedAt, u.MediaID = &now, &m.ID
	f.uploads[id] = u
	return m, nil
}
func (f *uploadFake) InsertMedia(context.Context, uuid.UUID, uuid.UUID, app.StoredMedia, []byte, app.Storage) (app.StoredMedia, error) {
	return app.StoredMedia{}, errors.New("unused")
}
func (f *uploadFake) InsertMediaStream(context.Context, uuid.UUID, uuid.UUID, app.StoredMedia, io.ReadSeeker, int64, app.Storage) (app.StoredMedia, error) {
	return app.StoredMedia{}, errors.New("unused")
}
func (f *uploadFake) FindMedia(_ context.Context, id uuid.UUID) (app.StoredMedia, error) {
	m, ok := f.media[id]
	if !ok {
		return m, app.ErrMediaNotFound
	}
	return m, nil
}

var uploadNow = time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)

type uploadEnv struct {
	f      *uploadFake
	h      *Handler
	router http.Handler
	cc     security.CompanyContext
}

func newUploadEnv(t *testing.T) *uploadEnv {
	t.Helper()
	spoolDir(t)
	f := newUploadFake()
	h := newTestHandler(&stubStore{}).WithMedia(f, f).WithUploads(f)
	h.now = func() time.Time { return uploadNow }
	return newUploadEnvWith(f, h)
}

func newUploadEnvWith(f *uploadFake, h *Handler) *uploadEnv {
	e := &uploadEnv{f: f, h: h, cc: security.CompanyContext{CompanyID: uuid.New(), UserID: uuid.New()}}
	r := chi.NewRouter()
	r.Post("/uploads", h.IssueUpload)
	r.Post("/uploads/{id}/complete", h.CompleteUpload)
	e.router = r
	return e
}

func (e *uploadEnv) do(path, body string, cc security.CompanyContext) *httptest.ResponseRecorder {
	r := httptest.NewRequest("POST", path, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	r = r.WithContext(security.ContextWithCompanyContext(r.Context(), cc))
	w := httptest.NewRecorder()
	e.router.ServeHTTP(w, r)
	return w
}

func (e *uploadEnv) issue(t *testing.T, size int) (uuid.UUID, string) {
	t.Helper()
	w := e.do("/uploads", `{"kind":"hero_video","content_type":"video/mp4","size":`+strconv.Itoa(size)+`}`, e.cc)
	if w.Code != 201 {
		t.Fatalf("issue: %d %s", w.Code, w.Body)
	}
	var out struct {
		UploadID uuid.UUID `json:"upload_id"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out.UploadID, e.f.uploads[out.UploadID].ObjectKey
}

func (e *uploadEnv) complete(id uuid.UUID, cc security.CompanyContext) *httptest.ResponseRecorder {
	return e.do("/uploads/"+id.String()+"/complete", "", cc)
}

func TestIssueUpload(t *testing.T) {
	e := newUploadEnv(t)
	w := e.do("/uploads", `{"kind":"hero_video","content_type":"video/mp4","size":14766410}`, e.cc)
	if w.Code != 201 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	var body map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	id, err := uuid.Parse(body["upload_id"].(string))
	if err != nil || len(body) != 5 || body["method"] != "PUT" || !reflect.DeepEqual(body["headers"], map[string]any{"Content-Type": "video/mp4"}) || body["expires_at"] != "2026-12-10T12:15:00Z" {
		t.Fatal(body)
	}
	if want := []presignCall{{14766410, "video/mp4", 15 * time.Minute}}; !reflect.DeepEqual(e.f.presigns, want) {
		t.Fatalf("presign %+v", e.f.presigns)
	}
	u := e.f.uploads[id]
	if body["url"] != "https://bucket.test/"+u.ObjectKey+"?X-Amz-Signature=sig" || !strings.HasPrefix(u.ObjectKey, "pending/") {
		t.Fatal(body["url"], u.ObjectKey)
	}
	if u.CompanyID != e.cc.CompanyID || u.CreatedBy != e.cc.UserID || u.Kind != "hero_video" || u.ContentType != "video/mp4" || u.Size != 14766410 || !u.ExpiresAt.Equal(uploadNow.Add(15*time.Minute)) || u.CompletedAt != nil || u.MediaID != nil {
		t.Fatalf("%+v", u)
	}
	if w.Header().Get("Content-Type") != "application/json" {
		t.Fatal(w.Header())
	}
	// The maximum size is accepted.
	if w := e.do("/uploads", `{"kind":"hero_video","content_type":"video/mp4","size":20971520}`, e.cc); w.Code != 201 {
		t.Fatalf("max: %d %s", w.Code, w.Body)
	}
}

func TestIssueUploadErrors(t *testing.T) {
	const invalid = `{"error":"invalid request","code":"invalid_request"}`
	for _, tc := range []struct {
		name, body string
		status     int
		want       string
	}{
		{"too large", `{"kind":"hero_video","content_type":"video/mp4","size":20971521}`, 413, `{"error":"payload too large","code":"payload_too_large"}`},
		{"zero size", `{"kind":"hero_video","content_type":"video/mp4","size":0}`, 400, `{"error":"validation failed","code":"validation_error","fields":[{"field":"size","code":"invalid"}]}`},
		{"negative size", `{"kind":"hero_video","content_type":"video/mp4","size":-1}`, 400, `{"error":"validation failed","code":"validation_error","fields":[{"field":"size","code":"invalid"}]}`},
		{"quicktime", `{"kind":"hero_video","content_type":"video/quicktime","size":10}`, 415, `{"error":"unsupported media type","code":"unsupported_media_type"}`},
		{"type with params", `{"kind":"hero_video","content_type":"video/mp4; codecs=avc1","size":10}`, 415, `{"error":"unsupported media type","code":"unsupported_media_type"}`},
		{"unknown kind", `{"kind":"banner","content_type":"video/mp4","size":10}`, 400, `{"error":"validation failed","code":"validation_error","fields":[{"field":"kind","code":"invalid"}]}`},
		{"empty kind", `{"kind":"","content_type":"image/png","size":10}`, 400, `{"error":"validation failed","code":"validation_error","fields":[{"field":"kind","code":"invalid"}]}`},
		{"malformed", `{"kind":`, 400, invalid},
		{"empty", ``, 400, invalid},
		{"unknown field", `{"kind":"hero_video","content_type":"video/mp4","size":10,"name":"x.mp4"}`, 400, invalid},
		{"missing size", `{"kind":"hero_video","content_type":"video/mp4"}`, 400, invalid},
		{"missing kind", `{"content_type":"video/mp4","size":10}`, 400, invalid},
		{"null size", `{"kind":"hero_video","content_type":"video/mp4","size":null}`, 400, invalid},
		{"string size", `{"kind":"hero_video","content_type":"video/mp4","size":"10"}`, 400, invalid},
		{"fractional size", `{"kind":"hero_video","content_type":"video/mp4","size":1.5}`, 400, invalid},
		{"trailing value", `{"kind":"hero_video","content_type":"video/mp4","size":10}{}`, 400, invalid},
		{"array", `[]`, 400, invalid},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newUploadEnv(t)
			w := e.do("/uploads", tc.body, e.cc)
			if w.Code != tc.status || w.Body.String() != tc.want+"\n" {
				t.Fatalf("%d %s", w.Code, w.Body)
			}
			if len(e.f.presigns) != 0 || len(e.f.uploads) != 0 {
				t.Fatal("rejected issue wrote")
			}
		})
	}
}

// Disk storage has no presigned uploads: both routes answer 503.
func TestUploadRoutesWithoutDirectStorage(t *testing.T) {
	s := &mediaStub{}
	f := newUploadFake()
	h := newTestHandler(&stubStore{}).WithMedia(s, s).WithUploads(f)
	e := newUploadEnvWith(f, h)
	for _, path := range []string{"/uploads", "/uploads/" + uuid.NewString() + "/complete"} {
		w := e.do(path, `{"kind":"hero_video","content_type":"video/mp4","size":10}`, e.cc)
		if w.Code != 503 || !strings.Contains(w.Body.String(), `"code":"cv_storage_unavailable"`) {
			t.Fatalf("%s: %d %s", path, w.Code, w.Body)
		}
	}
	if len(f.uploads) != 0 {
		t.Fatal("wrote an upload")
	}
}

func TestCompleteUpload(t *testing.T) {
	e := newUploadEnv(t)
	data := mp4fixture.Build(mp4fixture.Options{MoovLast: true, Width: 1920, Height: 1080, Duration: 12460, MdatBytes: app.MaxMediaBytes + 1024})
	id, key := e.issue(t, len(data))
	e.f.objects[key] = data
	w := e.complete(id, e.cc)
	if w.Code != 201 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	var got map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	// Same answer as the multipart route for the same bytes, but for the new id.
	s := &mediaStub{}
	posted, _, _ := postVideo(t, newTestHandler(&stubStore{}).WithMedia(s, s), "hero_video", videoPart{filename: "clip.mp4", contentType: "video/mp4", data: data})
	var want map[string]any
	if err := json.Unmarshal(posted.Body.Bytes(), &want); err != nil || posted.Code != 201 {
		t.Fatal(posted.Code, err)
	}
	for _, m := range []map[string]any{got, want} {
		if m["url"] != "/v2/company-sites/media/"+m["id"].(string) {
			t.Fatal(m)
		}
		delete(m, "id")
		delete(m, "url")
	}
	if !reflect.DeepEqual(got, want) || got["duration_ms"] != float64(12460) || got["width"] != float64(1920) {
		t.Fatalf("complete %v, POST %v", got, want)
	}
	u := e.f.uploads[id]
	if e.f.rows != 1 || e.f.copies != 1 || u.CompletedAt == nil || u.MediaID == nil {
		t.Fatalf("rows=%d copies=%d %+v", e.f.rows, e.f.copies, u)
	}
	m := e.f.media[*u.MediaID]
	if !bytes.Equal(e.f.objects[m.StorageKey], data) || m.ByteSize != int64(len(data)) || m.ContentType != "video/mp4" || m.Kind != "hero_video" {
		t.Fatalf("%+v", m)
	}
	if _, ok := e.f.objects[key]; ok || !reflect.DeepEqual(e.f.deleted, []string{key}) {
		t.Fatal("pending object kept", e.f.deleted)
	}

	// A replay answers the same media without writing.
	first := w.Body.String()
	replay := e.complete(id, e.cc)
	if replay.Code != 200 || replay.Body.String() != first {
		t.Fatalf("replay %d %s, first %s", replay.Code, replay.Body, first)
	}
	if e.f.rows != 1 || e.f.copies != 1 || len(e.f.deleted) != 1 {
		t.Fatal("replay wrote")
	}
}

// The bytes stored are exactly the validated ones: a re-PUT to the pending key
// (same size and type, other bytes) after the object was read is never stored.
func TestCompleteUploadStoresValidatedBytes(t *testing.T) {
	e := newUploadEnv(t)
	data := mp4fixture.Build(mp4fixture.Options{MoovLast: true, MdatBytes: app.MaxMediaBytes + 1024})
	id, key := e.issue(t, len(data))
	e.f.objects[key] = data
	swapped := bytes.Repeat([]byte{0xee}, len(data)) // not an MP4
	e.f.swap = swapped
	w := e.complete(id, e.cc)
	if w.Code != 201 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	u := e.f.uploads[id]
	m := e.f.media[*u.MediaID]
	if !bytes.Equal(e.f.objects[m.StorageKey], data) {
		t.Fatal("stored bytes are not the validated bytes")
	}
	for k, v := range e.f.objects {
		if bytes.Equal(v, swapped) {
			t.Fatalf("unvalidated bytes stored at %s", k)
		}
	}
}

// A request that lost the race against a concurrent completion replays the winner.
func TestCompleteUploadConcurrentWinner(t *testing.T) {
	e := newUploadEnv(t)
	data := mp4fixture.Build(mp4fixture.Options{})
	id, key := e.issue(t, len(data))
	e.f.objects[key] = data
	winner := app.StoredMedia{Media: app.Media{ID: uuid.New(), Kind: "hero_video", URL: "/v2/company-sites/media/x", Width: app.Size(1280), Height: app.Size(720)}, ContentType: "video/mp4"}
	e.f.media[winner.ID] = winner
	e.f.quota = &app.UploadCompleted{MediaID: winner.ID}
	w := e.complete(id, e.cc)
	if w.Code != 200 || !strings.Contains(w.Body.String(), winner.ID.String()) {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if e.f.rows != 0 {
		t.Fatal("wrote")
	}
}

func TestCompleteUploadRejections(t *testing.T) {
	valid := mp4fixture.Build(mp4fixture.Options{})
	for _, tc := range []struct {
		name   string
		data   []byte
		size   int // declared; 0 = len(data)
		quota  error
		status int
		body   string
	}{
		{"size mismatch", valid, len(valid) + 1, nil, 422, `{"error":"video invalid","code":"video_invalid"}`},
		{"too long", mp4fixture.Build(mp4fixture.Options{Duration: 30001}), 0, nil, 422, `{"error":"video too long","code":"video_too_long","data":{"max_ms":30000,"duration_ms":30001}}`},
		{"truncated", valid[:len(valid)-1], 0, nil, 422, `{"error":"video invalid","code":"video_invalid"}`},
		{"quicktime brand", mp4fixture.Build(mp4fixture.Options{Brand: "qt  "}), 0, nil, 415, `{"error":"unsupported media type","code":"unsupported_media_type"}`},
		{"png bytes", testPNG(t, 200, 200), 0, nil, 415, `{"error":"unsupported media type","code":"unsupported_media_type"}`},
		{"quota", valid, 0, app.ErrMediaLimit, 422, `{"error":"media limit reached","code":"media_limit_reached"}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newUploadEnv(t)
			size := tc.size
			if size == 0 {
				size = len(tc.data)
			}
			id, key := e.issue(t, size)
			e.f.objects[key] = tc.data
			e.f.quota = tc.quota
			w := e.complete(id, e.cc)
			if w.Code != tc.status || w.Body.String() != tc.body+"\n" {
				t.Fatalf("%d %s", w.Code, w.Body)
			}
			if e.f.rows != 0 || e.f.copies != 0 || !reflect.DeepEqual(e.f.deleted, []string{key}) || e.f.uploads[id].CompletedAt != nil {
				t.Fatalf("rows=%d copies=%d deleted=%v", e.f.rows, e.f.copies, e.f.deleted)
			}
		})
	}
}

func TestCompleteUploadNotFound(t *testing.T) {
	valid := mp4fixture.Build(mp4fixture.Options{})
	const notFound = `{"error":"not found","code":"not_found"}`
	for _, tc := range []struct {
		name  string
		setup func(e *uploadEnv, id uuid.UUID, key string) (string, security.CompanyContext)
	}{
		{"other company", func(e *uploadEnv, id uuid.UUID, _ string) (string, security.CompanyContext) {
			return id.String(), security.CompanyContext{CompanyID: uuid.New(), UserID: e.cc.UserID}
		}},
		{"unknown id", func(e *uploadEnv, _ uuid.UUID, _ string) (string, security.CompanyContext) {
			return uuid.NewString(), e.cc
		}},
		{"malformed id", func(e *uploadEnv, _ uuid.UUID, _ string) (string, security.CompanyContext) { return "nope", e.cc }},
		{"expired", func(e *uploadEnv, id uuid.UUID, _ string) (string, security.CompanyContext) {
			e.h.now = func() time.Time { return uploadNow.Add(app.UploadTTL + app.UploadCompleteGrace) }
			return id.String(), e.cc
		}},
		{"object missing", func(e *uploadEnv, id uuid.UUID, key string) (string, security.CompanyContext) {
			delete(e.f.objects, key)
			return id.String(), e.cc
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newUploadEnv(t)
			id, key := e.issue(t, len(valid))
			e.f.objects[key] = valid
			path, cc := tc.setup(e, id, key)
			w := e.do("/uploads/"+path+"/complete", "", cc)
			if w.Code != 404 || w.Body.String() != notFound+"\n" {
				t.Fatalf("%d %s", w.Code, w.Body)
			}
			if e.f.rows != 0 || e.f.copies != 0 || len(e.f.deleted) != 0 {
				t.Fatal("not-found wrote")
			}
		})
	}
	// Within the grace period an upload is still completable.
	e := newUploadEnv(t)
	id, key := e.issue(t, len(valid))
	e.f.objects[key] = valid
	e.h.now = func() time.Time { return uploadNow.Add(app.UploadTTL + app.UploadCompleteGrace - time.Second) }
	if w := e.complete(id, e.cc); w.Code != 201 {
		t.Fatalf("grace: %d %s", w.Code, w.Body)
	}
}

// A storage failure is a 500 that keeps the pending object, so the client can retry.
func TestCompleteUploadStorageFailure(t *testing.T) {
	e := newUploadEnv(t)
	valid := mp4fixture.Build(mp4fixture.Options{})
	id, key := e.issue(t, len(valid))
	e.f.objects[key] = valid
	e.f.sizeErr = app.ErrStorageUnavailable
	w := e.complete(id, e.cc)
	if w.Code != 500 || w.Body.String() != `{"error":"an internal error occurred","code":"internal_error"}`+"\n" {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if len(e.f.deleted) != 0 || e.f.rows != 0 {
		t.Fatal("storage failure deleted or wrote")
	}
	e.f.sizeErr = nil
	if w := e.complete(id, e.cc); w.Code != 201 {
		t.Fatalf("retry: %d %s", w.Code, w.Body)
	}
}
