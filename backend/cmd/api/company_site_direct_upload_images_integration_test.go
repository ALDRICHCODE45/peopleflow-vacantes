//go:build integration

package main

import (
	"bytes"
	"context"
	"encoding/binary"
	"hash/crc32"
	"image"
	"image/jpeg"
	"reflect"
	"strconv"
	"testing"

	sitesapp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/application"
)

// sitePNGWithText adds a tEXt chunk (metadata the server strips) after IHDR.
func sitePNGWithText(t *testing.T, w, h int) []byte {
	t.Helper()
	raw := siteV2PNG(t, w, h)
	payload := []byte("Comment\x00secret location")
	chunk := binary.BigEndian.AppendUint32(nil, uint32(len(payload)))
	chunk = append(append(chunk, "tEXt"...), payload...)
	chunk = binary.BigEndian.AppendUint32(chunk, crc32.ChecksumIEEE(chunk[4:]))
	const afterIHDR = 8 + 25
	return append(append(append([]byte{}, raw[:afterIHDR]...), chunk...), raw[afterIHDR:]...)
}

func issueSiteImageUpload(t *testing.T, h *draftFlowHarness, token, kind, contentType string, size int) draftFlowResponse {
	t.Helper()
	return h.do(t, "POST", "/v2/me/company/site/media/uploads", `{"kind":"`+kind+`","content_type":"`+contentType+`","size":`+strconv.Itoa(size)+`}`, token, map[string]string{"Content-Type": "application/json"})
}

// Image kinds on the direct upload routes (S8) through the production router,
// Postgres (migration 00073) and an in-memory bucket.
func TestCompanySiteDirectUploadImages(t *testing.T) {
	files := newMemDirectStorage()
	h, _ := newCompanySiteFlowStorageHarness(t, files)
	company, user, sub := draftFlowNewPrincipal(t, h.pool, "active")
	siteFlowCleanup(t, h, company.companyID)
	owner := h.actor(t, user, sub)
	ctx := context.Background()
	t.Cleanup(func() {
		_, _ = h.pool.Exec(context.Background(), `DELETE FROM company_site_media_uploads WHERE company_id=$1`, company.companyID)
	})
	mediaRows := func() int {
		return draftFlowCount(t, h.pool, `SELECT count(*) FROM company_site_media WHERE company_id=$1`, company.companyID)
	}
	issue := func(kind, typ string, data []byte) (string, string) {
		t.Helper()
		r := issueSiteImageUpload(t, h, owner.token, kind, typ, len(data))
		if r.status != 201 {
			t.Fatalf("issue %s %s: %d %s", kind, typ, r.status, r.body)
		}
		id := draftFlowObject(t, r.body)["upload_id"].(string)
		var key, rowKind, rowType string
		if err := h.pool.QueryRow(ctx, `SELECT object_key,kind,content_type FROM company_site_media_uploads WHERE id=$1`, id).Scan(&key, &rowKind, &rowType); err != nil || rowKind != kind || rowType != typ {
			t.Fatal(rowKind, rowType, err)
		}
		files.set(key, data)
		return id, key
	}

	// Issue rejections write nothing.
	for _, tc := range []struct {
		kind, typ string
		size      int
		status    int
		code      string
	}{
		{"logo", "image/jpeg", 10, 415, "unsupported_media_type"},
		{"cover", "video/mp4", 10, 415, "unsupported_media_type"},
		{"cover", "image/png", sitesapp.MaxMediaBytes + 1, 413, "payload_too_large"},
		{"banner", "image/png", 10, 400, "validation_error"},
	} {
		draftFlowAssertError(t, issueSiteImageUpload(t, h, owner.token, tc.kind, tc.typ, tc.size), tc.status, tc.code)
	}
	if n := draftFlowCount(t, h.pool, `SELECT count(*) FROM company_site_media_uploads WHERE company_id=$1`, company.companyID); n != 0 {
		t.Fatal("rejected issue wrote", n)
	}

	// Happy paths: the stored and served bytes are PrepareMediaKind's output, and
	// the answer is POST /media's for the same bytes.
	var jpg bytes.Buffer
	if err := jpeg.Encode(&jpg, image.NewRGBA(image.Rect(0, 0, 300, 200)), nil); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		kind, typ string
		data      []byte
	}{
		{"cover", "image/png", sitePNGWithText(t, 200, 240)},
		{"gallery", "image/jpeg", jpg.Bytes()},
		{"logo", "image/png", sitePNGWithText(t, 64, 64)},
	} {
		id, key := issue(tc.kind, tc.typ, tc.data)
		done := completeSiteUpload(t, h, owner.token, id)
		if done.status != 201 {
			t.Fatalf("%s: %d %s", tc.kind, done.status, done.body)
		}
		got := draftFlowObject(t, done.body)
		mediaID := got["id"].(string)
		posted := siteUpload(t, h, owner.token, tc.kind, tc.data)
		want := draftFlowObject(t, posted.body)
		for _, m := range []map[string]any{got, want} {
			delete(m, "id")
			delete(m, "url")
		}
		if posted.status != 201 || !reflect.DeepEqual(got, want) {
			t.Fatalf("%s: complete %v, POST %v", tc.kind, got, want)
		}
		cleaned, _, _, _, _ := sitesapp.PrepareMediaKind(tc.kind, tc.data)
		served := h.do(t, "GET", "/v2/company-sites/media/"+mediaID, "", "", nil)
		if served.status != 200 || !bytes.Equal(served.body, cleaned) || served.header.Get("Content-Type") != tc.typ || bytes.Contains(served.body, []byte("secret location")) {
			t.Fatalf("%s: served %d (%d bytes)", tc.kind, served.status, len(served.body))
		}
		if _, ok := files.get(key); ok {
			t.Fatal(tc.kind, "pending kept")
		}
		if replay := completeSiteUpload(t, h, owner.token, id); replay.status != 200 || string(replay.body) != string(done.body) {
			t.Fatalf("%s replay: %d %s", tc.kind, replay.status, replay.body)
		}
	}
	rows := mediaRows()

	// Validation failures delete the pending object and insert nothing.
	for _, tc := range []struct {
		name, kind, typ string
		data            []byte
		status          int
		code            string
	}{
		{"declared jpeg, png bytes", "cover", "image/jpeg", sitePNGWithText(t, 200, 200), 415, "unsupported_media_type"},
		{"too small", "portrait", "image/png", sitePNGWithText(t, 120, 300), 422, "image_too_small"},
		{"too large", "story", "image/png", sitePNGWithText(t, 6001, 200), 422, "image_too_large"},
		{"logo too small", "logo", "image/png", sitePNGWithText(t, 63, 63), 422, "image_too_small"},
	} {
		id, key := issue(tc.kind, tc.typ, tc.data)
		draftFlowAssertError(t, completeSiteUpload(t, h, owner.token, id), tc.status, tc.code)
		if _, ok := files.get(key); ok || mediaRows() != rows {
			t.Fatal(tc.name, "rejection kept the object or wrote a row")
		}
	}

	// A re-PUT after the read never reaches the stored image.
	data := sitePNGWithText(t, 200, 200)
	id, _ := issue("gallery", "image/png", data)
	swapped := bytes.Repeat([]byte{0xee}, len(data))
	files.mu.Lock()
	files.swap = swapped
	files.mu.Unlock()
	done := completeSiteUpload(t, h, owner.token, id)
	files.mu.Lock()
	files.swap = nil
	files.mu.Unlock()
	if done.status != 201 {
		t.Fatalf("%d %s", done.status, done.body)
	}
	cleaned, _, _, _, _ := sitesapp.PrepareMediaKind("gallery", data)
	if served := h.do(t, "GET", "/v2/company-sites/media/"+draftFlowObject(t, done.body)["id"].(string), "", "", nil); !bytes.Equal(served.body, cleaned) {
		t.Fatal("served bytes are not the prepared validated bytes")
	}
	files.mu.Lock()
	defer files.mu.Unlock()
	for k, v := range files.objects {
		if bytes.Equal(v, swapped) {
			t.Fatalf("unvalidated bytes stored at %s", k)
		}
	}
}
