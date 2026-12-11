//go:build integration

package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"io"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	auditpostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres"
	sitesapp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/application"
	sitespostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/testsupport/mp4fixture"
	geopostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/geo/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftjson"
	"github.com/google/uuid"
)

// memDirectStorage is an in-memory bucket with the direct-upload capability
// (S3 behaviour without S3); served keys are "media/<hex>".
type memDirectStorage struct {
	mu       sync.Mutex
	objects  map[string][]byte
	presigns []string
	// swap, when set, replaces the pending object once it has been read (a
	// re-PUT through the still-valid presigned URL during completion).
	swap []byte
}

// swapOnEOF runs done once when the wrapped reader reaches EOF.
type swapOnEOF struct {
	io.Reader
	done func()
}

func (r *swapOnEOF) Read(p []byte) (int, error) {
	n, err := r.Reader.Read(p)
	if err == io.EOF && r.done != nil {
		r.done()
		r.done = nil
	}
	return n, err
}

var _ sitesapp.DirectUploads = (*memDirectStorage)(nil)

func newMemDirectStorage() *memDirectStorage {
	return &memDirectStorage{objects: map[string][]byte{}}
}

func memKey(prefix string) string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return prefix + hex.EncodeToString(b)
}

func (m *memDirectStorage) get(key string) ([]byte, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	data, ok := m.objects[key]
	return data, ok
}
func (m *memDirectStorage) set(key string, data []byte) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.objects[key] = data
}
func (m *memDirectStorage) Put(_ context.Context, data []byte) (string, error) {
	key := memKey("media/")
	m.set(key, append([]byte(nil), data...))
	return key, nil
}
func (m *memDirectStorage) PutStream(_ context.Context, body io.ReadSeeker, size int64) (string, error) {
	data, err := io.ReadAll(body)
	if err != nil || int64(len(data)) != size {
		return "", sitesapp.ErrStorageUnavailable
	}
	key := memKey("media/")
	m.set(key, data)
	return key, nil
}

type memObject struct{ *bytes.Reader }

func (memObject) Close() error { return nil }

func (m *memDirectStorage) Open(_ context.Context, key string) (io.ReadSeekCloser, error) {
	data, ok := m.get(key)
	if !ok {
		return nil, sitesapp.ErrMediaNotFound
	}
	return memObject{bytes.NewReader(data)}, nil
}
func (m *memDirectStorage) OpenRange(ctx context.Context, key string, _ int64) (io.ReadSeekCloser, error) {
	return m.Open(ctx, key)
}
func (m *memDirectStorage) Delete(_ context.Context, key string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.objects, key)
	return nil
}
func (m *memDirectStorage) PresignPut(_ context.Context, size int64, contentType string, ttl time.Duration) (sitesapp.PresignedUpload, error) {
	key := memKey(sitesapp.PendingPrefix)
	m.mu.Lock()
	m.presigns = append(m.presigns, strconv.FormatInt(size, 10)+" "+contentType+" "+ttl.String())
	m.mu.Unlock()
	return sitesapp.PresignedUpload{Key: key, URL: "https://bucket.test/" + key + "?X-Amz-Signature=sig", Headers: map[string]string{"Content-Type": contentType}}, nil
}
func (m *memDirectStorage) PendingSize(_ context.Context, key string) (int64, error) {
	data, ok := m.get(key)
	if !ok {
		return 0, sitesapp.ErrMediaNotFound
	}
	return int64(len(data)), nil
}
func (m *memDirectStorage) OpenPending(_ context.Context, key string) (io.ReadCloser, error) {
	data, ok := m.get(key)
	if !ok {
		return nil, sitesapp.ErrMediaNotFound
	}
	m.mu.Lock()
	swap := m.swap
	m.mu.Unlock()
	if swap == nil {
		return io.NopCloser(bytes.NewReader(data)), nil
	}
	return io.NopCloser(&swapOnEOF{Reader: bytes.NewReader(data), done: func() { m.set(key, swap) }}), nil
}

// issueSiteUpload issues one hero video upload and returns (id, pending key).
func issueSiteUpload(t *testing.T, h *draftFlowHarness, token string, size int) (string, string) {
	t.Helper()
	r := h.do(t, "POST", "/v2/me/company/site/media/uploads", `{"kind":"hero_video","content_type":"video/mp4","size":`+strconv.Itoa(size)+`}`, token, map[string]string{"Content-Type": "application/json"})
	if r.status != 201 {
		t.Fatalf("issue: %d %s", r.status, r.body)
	}
	id := draftFlowObject(t, r.body)["upload_id"].(string)
	var key string
	if err := h.pool.QueryRow(context.Background(), `SELECT object_key FROM company_site_media_uploads WHERE id=$1`, id).Scan(&key); err != nil {
		t.Fatal(err)
	}
	return id, key
}

func completeSiteUpload(t *testing.T, h *draftFlowHarness, token, id string) draftFlowResponse {
	t.Helper()
	return h.do(t, "POST", "/v2/me/company/site/media/uploads/"+id+"/complete", "", token, nil)
}

// Direct hero video uploads through the production router and Postgres store
// with an in-memory bucket: issue (shape, persistence, rejections), complete
// (validation, quota, the validated bytes stored, row, replay), company scoping,
// expiry, purge, and the multipart route and public GET unchanged.
func TestCompanySiteDirectUploadFlow(t *testing.T) {
	files := newMemDirectStorage()
	h, _ := newCompanySiteFlowStorageHarness(t, files)
	company, user, sub := draftFlowNewPrincipal(t, h.pool, "active")
	siteFlowCleanup(t, h, company.companyID)
	owner := h.actor(t, user, sub)
	other, otherUser, otherSub := draftFlowNewPrincipal(t, h.pool, "active")
	siteFlowCleanup(t, h, other.companyID)
	otherActor := h.actor(t, otherUser, otherSub)
	ctx := context.Background()
	t.Cleanup(func() {
		_, _ = h.pool.Exec(context.Background(), `DELETE FROM company_site_media_uploads WHERE company_id = ANY($1)`, []uuid.UUID{company.companyID, other.companyID})
	})
	uploads := func(c uuid.UUID) int {
		return draftFlowCount(t, h.pool, `SELECT count(*) FROM company_site_media_uploads WHERE company_id=$1`, c)
	}
	mediaRows := func(c uuid.UUID) int {
		return draftFlowCount(t, h.pool, `SELECT count(*) FROM company_site_media WHERE company_id=$1`, c)
	}
	const issuePath = "/v2/me/company/site/media/uploads"
	jsonHeader := map[string]string{"Content-Type": "application/json"}

	// Issue rejections write nothing.
	for _, tc := range []struct {
		name, body string
		status     int
		code       string
	}{
		{"too large", `{"kind":"hero_video","content_type":"video/mp4","size":20971521}`, 413, "payload_too_large"},
		{"quicktime", `{"kind":"hero_video","content_type":"video/quicktime","size":10}`, 415, "unsupported_media_type"},
		{"unknown kind", `{"kind":"banner","content_type":"video/mp4","size":10}`, 400, "validation_error"},
		{"cover as video", `{"kind":"cover","content_type":"video/mp4","size":10}`, 415, "unsupported_media_type"},
		{"zero size", `{"kind":"hero_video","content_type":"video/mp4","size":0}`, 400, "validation_error"},
		{"unknown field", `{"kind":"hero_video","content_type":"video/mp4","size":10,"x":1}`, 400, "invalid_request"},
		{"malformed", `{`, 400, "invalid_request"},
	} {
		r := h.do(t, "POST", issuePath, tc.body, owner.token, jsonHeader)
		draftFlowAssertError(t, r, tc.status, tc.code)
	}
	if uploads(company.companyID) != 0 || len(files.presigns) != 0 {
		t.Fatal("rejected issue wrote")
	}

	// Issue: shape and persisted row; a day-old upload of the company is purged.
	stale := uuid.New()
	if _, err := h.pool.Exec(ctx, `INSERT INTO company_site_media_uploads(id,company_id,created_by,kind,object_key,size,content_type,created_at,expires_at) VALUES($1,$2,$3,'hero_video','pending/old',10,'video/mp4',now()-interval '3 days',now()-interval '2 days')`, stale, company.companyID, user); err != nil {
		t.Fatal(err)
	}
	data := mp4fixture.Build(mp4fixture.Options{MoovLast: true, Width: 1920, Height: 1080, Duration: 12460, MdatBytes: sitesapp.MaxMediaBytes + 4096})
	r := h.do(t, "POST", issuePath, `{"kind":"hero_video","content_type":"video/mp4","size":`+strconv.Itoa(len(data))+`}`, owner.token, jsonHeader)
	if r.status != 201 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	draftFlowAssertNoStore(t, r)
	issued := draftFlowObject(t, r.body)
	id := issued["upload_id"].(string)
	expires, err := time.Parse(time.RFC3339Nano, issued["expires_at"].(string))
	if err != nil || len(issued) != 5 || issued["method"] != "PUT" || issued["headers"].(map[string]any)["Content-Type"] != "video/mp4" || !strings.HasPrefix(issued["url"].(string), "https://bucket.test/pending/") {
		t.Fatal(issued)
	}
	var rowCompany, rowUser uuid.UUID
	var kind, key, contentType string
	var size int64
	var rowExpires time.Time
	var ttl time.Duration
	if err := h.pool.QueryRow(ctx, `SELECT company_id,created_by,kind,object_key,size,content_type,expires_at,extract(epoch FROM expires_at-created_at)::bigint * 1000000000 FROM company_site_media_uploads WHERE id=$1 AND completed_at IS NULL AND media_id IS NULL`, id).Scan(&rowCompany, &rowUser, &kind, &key, &size, &contentType, &rowExpires, &ttl); err != nil {
		t.Fatal(err)
	}
	if rowCompany != company.companyID || rowUser != user || kind != "hero_video" || contentType != "video/mp4" || size != int64(len(data)) || !rowExpires.Equal(expires) || ttl != 15*time.Minute || "https://bucket.test/"+key+"?X-Amz-Signature=sig" != issued["url"] {
		t.Fatal(rowCompany, rowUser, kind, key, size, contentType, rowExpires, expires, ttl)
	}
	if want := strconv.Itoa(len(data)) + " video/mp4 15m0s"; len(files.presigns) != 1 || files.presigns[0] != want {
		t.Fatal(files.presigns)
	}
	if draftFlowCount(t, h.pool, `SELECT count(*) FROM company_site_media_uploads WHERE id=$1`, stale) != 0 {
		t.Fatal("stale upload not purged")
	}

	// Other company: not found, nothing touched.
	files.set(key, data)
	draftFlowAssertError(t, completeSiteUpload(t, h, otherActor.token, id), 404, "not_found")
	if _, ok := files.get(key); !ok || mediaRows(other.companyID) != 0 {
		t.Fatal("foreign complete touched the upload")
	}

	// Complete: validated, the spool stored under a media key, row written, same JSON as POST /media.
	done := completeSiteUpload(t, h, owner.token, id)
	if done.status != 201 {
		t.Fatalf("%d %s", done.status, done.body)
	}
	draftFlowAssertNoStore(t, done)
	m := draftFlowObject(t, done.body)
	mediaID := m["id"].(string)
	if len(m) != 7 || m["kind"] != "hero_video" || m["content_type"] != "video/mp4" || m["width"] != float64(1920) || m["height"] != float64(1080) || m["duration_ms"] != float64(12460) || m["url"] != "/v2/company-sites/media/"+mediaID {
		t.Fatal(m)
	}
	var storageKey string
	var byteSize int64
	if err := h.pool.QueryRow(ctx, `SELECT storage_key,byte_size FROM company_site_media WHERE id=$1 AND company_id=$2 AND created_by=$3`, mediaID, company.companyID, user).Scan(&storageKey, &byteSize); err != nil || byteSize != int64(len(data)) || !strings.HasPrefix(storageKey, "media/") {
		t.Fatal(storageKey, byteSize, err)
	}
	if stored, ok := files.get(storageKey); !ok || !bytes.Equal(stored, data) {
		t.Fatal("stored object missing")
	}
	if _, ok := files.get(key); ok {
		t.Fatal("pending object kept")
	}
	if draftFlowCount(t, h.pool, `SELECT count(*) FROM company_site_media_uploads WHERE id=$1 AND completed_at IS NOT NULL AND media_id=$2`, id, mediaID) != 1 {
		t.Fatal("upload not marked completed")
	}
	// Served through the API capability URL, never a presigned URL.
	served := h.do(t, "GET", "/v2/company-sites/media/"+mediaID, "", "", nil)
	if served.status != 200 || !bytes.Equal(served.body, data) || served.header.Get("Content-Type") != "video/mp4" {
		t.Fatal(served.status, len(served.body))
	}

	// Replay: same media, no write.
	replay := completeSiteUpload(t, h, owner.token, id)
	if replay.status != 200 || string(replay.body) != string(done.body) || mediaRows(company.companyID) != 1 {
		t.Fatalf("replay %d %s", replay.status, replay.body)
	}

	// Concurrent completions: one 201, the other replays the same media; one row.
	cid, ckey := issueSiteUpload(t, h, owner.token, len(data))
	files.set(ckey, data)
	results := make(chan draftFlowResponse, 2)
	for range 2 {
		go func() {
			r, err := h.roundTrip("POST", "/v2/me/company/site/media/uploads/"+cid+"/complete", "", owner.token, nil)
			if err != nil {
				r.status = -1
			}
			results <- r
		}()
	}
	a, b := <-results, <-results
	if a.status != 201 {
		a, b = b, a
	}
	// The loser either replays (200) or, if the winner already removed the pending object, answers 404.
	if a.status != 201 || (b.status != 200 && b.status != 404) || (b.status == 200 && draftFlowObject(t, a.body)["id"] != draftFlowObject(t, b.body)["id"]) || mediaRows(company.companyID) != 2 {
		t.Fatalf("concurrent: %d %s / %d %s", a.status, a.body, b.status, b.body)
	}
	if replay := completeSiteUpload(t, h, owner.token, cid); replay.status != 200 || draftFlowObject(t, replay.body)["id"] != draftFlowObject(t, a.body)["id"] {
		t.Fatalf("%d %s", replay.status, replay.body)
	}

	// Validation failures delete the pending object and insert nothing.
	valid := mp4fixture.Build(mp4fixture.Options{})
	for _, tc := range []struct {
		name     string
		declared int
		object   []byte
		status   int
		code     string
	}{
		{"size mismatch", len(valid), append(append([]byte(nil), valid...), 0), 422, "video_invalid"},
		{"too long", 0, mp4fixture.Build(mp4fixture.Options{Version1: true, Timescale: 90000, Duration: 90000 * 31}), 422, "video_too_long"},
		{"no moov", 0, append(mp4fixture.Ftyp("isom"), mp4fixture.Box("mdat", make([]byte, 64))...), 422, "video_invalid"},
		{"quicktime", 0, mp4fixture.Build(mp4fixture.Options{Brand: "qt  "}), 415, "unsupported_media_type"},
	} {
		declared := tc.declared
		if declared == 0 {
			declared = len(tc.object)
		}
		uid, ukey := issueSiteUpload(t, h, owner.token, declared)
		files.set(ukey, tc.object)
		draftFlowAssertError(t, completeSiteUpload(t, h, owner.token, uid), tc.status, tc.code)
		if _, ok := files.get(ukey); ok || mediaRows(company.companyID) != 2 {
			t.Fatal(tc.name, "rejection kept the object or wrote a row")
		}
		if draftFlowCount(t, h.pool, `SELECT count(*) FROM company_site_media_uploads WHERE id=$1 AND completed_at IS NULL`, uid) != 1 {
			t.Fatal(tc.name, "rejected upload completed")
		}
	}

	// Expired (past expires_at + grace) and object missing: not found.
	uid, ukey := issueSiteUpload(t, h, owner.token, len(valid))
	files.set(ukey, valid)
	if _, err := h.pool.Exec(ctx, `UPDATE company_site_media_uploads SET created_at=now()-interval '80 minutes', expires_at=now()-interval '61 minutes' WHERE id=$1`, uid); err != nil {
		t.Fatal(err)
	}
	draftFlowAssertError(t, completeSiteUpload(t, h, owner.token, uid), 404, "not_found")
	uid, _ = issueSiteUpload(t, h, owner.token, len(valid))
	draftFlowAssertError(t, completeSiteUpload(t, h, owner.token, uid), 404, "not_found")
	draftFlowAssertError(t, completeSiteUpload(t, h, owner.token, uuid.NewString()), 404, "not_found")
	if mediaRows(company.companyID) != 2 {
		t.Fatal("not-found wrote")
	}

	// Quota: 300 media already → 422 media_limit_reached, pending deleted, no row.
	siteFlowDraft(t, h.do(t, "GET", "/v2/me/company/site", "", otherActor.token, nil)) // creates the site row
	if _, err := h.pool.Exec(ctx, `INSERT INTO company_site_media(company_id,kind,storage_key,content_type,width,height,byte_size,created_by) SELECT $1,'cover','media/q'||g,'image/png',200,200,1,$2 FROM generate_series(1,300) g`, other.companyID, otherUser); err != nil {
		t.Fatal(err)
	}
	qid, qkey := issueSiteUpload(t, h, otherActor.token, len(valid))
	files.set(qkey, valid)
	draftFlowAssertError(t, completeSiteUpload(t, h, otherActor.token, qid), 422, "media_limit_reached")
	if _, ok := files.get(qkey); ok || mediaRows(other.companyID) != 300 {
		t.Fatal("quota rejection kept the object or wrote a row")
	}

	// A completed upload replays even at the quota boundary (the store checks
	// completion before the quota): a concurrent loser never gets media_limit_reached.
	var someMedia uuid.UUID
	if err := h.pool.QueryRow(ctx, `SELECT id FROM company_site_media WHERE company_id=$1 LIMIT 1`, other.companyID).Scan(&someMedia); err != nil {
		t.Fatal(err)
	}
	doneID := uuid.New()
	if _, err := h.pool.Exec(ctx, `INSERT INTO company_site_media_uploads(id,company_id,created_by,kind,object_key,size,content_type,expires_at,completed_at,media_id) VALUES($1,$2,$3,'hero_video',$4,10,'video/mp4',now()+interval '15 minutes',now(),$5)`, doneID, other.companyID, otherUser, memKey(sitesapp.PendingPrefix), someMedia); err != nil {
		t.Fatal(err)
	}
	store := sitespostgres.New(h.pool, draftjson.Decode, companySiteValidator(), geopostgres.NewReader(db.New(h.pool)), auditpostgres.NewAuditEventRepository())
	stored := false
	_, err = store.CompleteUpload(ctx, other.companyID, otherUser, doneID, sitesapp.StoredMedia{Media: sitesapp.Media{Kind: "hero_video"}, ContentType: "video/mp4"}, 10, func(context.Context) (string, error) { stored = true; return "media/x", nil }, files)
	var completed *sitesapp.UploadCompleted
	if !errors.As(err, &completed) || completed.MediaID != someMedia || stored {
		t.Fatalf("completed upload at quota: %v stored=%v", err, stored)
	}

	// Only the validated bytes are stored: a re-PUT of other bytes (same size and
	// type) to the pending key after it was read never reaches the media.
	sid, skey := issueSiteUpload(t, h, owner.token, len(data))
	files.set(skey, data)
	swapped := bytes.Repeat([]byte{0xee}, len(data))
	files.mu.Lock()
	files.swap = swapped
	files.mu.Unlock()
	swappedDone := completeSiteUpload(t, h, owner.token, sid)
	files.mu.Lock()
	files.swap = nil
	files.mu.Unlock()
	if swappedDone.status != 201 {
		t.Fatalf("%d %s", swappedDone.status, swappedDone.body)
	}
	swappedServed := h.do(t, "GET", "/v2/company-sites/media/"+draftFlowObject(t, swappedDone.body)["id"].(string), "", "", nil)
	if swappedServed.status != 200 || !bytes.Equal(swappedServed.body, data) {
		t.Fatal("served bytes are not the validated bytes")
	}
	files.mu.Lock()
	for k, v := range files.objects {
		if bytes.Equal(v, swapped) {
			files.mu.Unlock()
			t.Fatalf("unvalidated bytes stored at %s", k)
		}
	}
	files.mu.Unlock()

	// S7: the multipart route and public GET are unchanged on the same storage.
	cover := siteV2Upload(t, h, owner.token, "cover", siteV2PNG(t, 200, 200))
	if got := h.do(t, "GET", "/v2/company-sites/media/"+cover["media_id"].(string), "", "", nil); got.status != 200 || got.header.Get("Content-Type") != "image/png" {
		t.Fatal(got.status)
	}
	small := siteVideoUpload(t, h, owner.token, "clip.mp4", "video/mp4", valid)
	if small.status != 201 {
		t.Fatalf("%d %s", small.status, small.body)
	}
}
