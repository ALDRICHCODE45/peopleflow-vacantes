package http

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"hash/crc32"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"reflect"
	"strconv"
	"testing"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/application"
	"github.com/google/uuid"
)

// pngWithText is a w×h PNG carrying a tEXt chunk (metadata PrepareMediaKind strips).
func pngWithText(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	img.Set(0, 0, color.NRGBA{R: 200, A: 255})
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	raw := b.Bytes()
	payload := []byte("Comment\x00secret location")
	chunk := make([]byte, 8, 12+len(payload))
	binary.BigEndian.PutUint32(chunk, uint32(len(payload)))
	copy(chunk[4:], "tEXt")
	chunk = append(chunk, payload...)
	chunk = binary.BigEndian.AppendUint32(chunk, crc32.ChecksumIEEE(chunk[4:]))
	const afterIHDR = 8 + 25
	out := append(append(append([]byte{}, raw[:afterIHDR]...), chunk...), raw[afterIHDR:]...)
	return out
}

func testJPEG(t *testing.T, w, h int) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := jpeg.Encode(&b, image.NewRGBA(image.Rect(0, 0, w, h)), nil); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func (e *uploadEnv) issueKind(t *testing.T, kind, contentType string, size int) (uuid.UUID, string) {
	t.Helper()
	w := e.do("/uploads", `{"kind":"`+kind+`","content_type":"`+contentType+`","size":`+strconv.Itoa(size)+`}`, e.cc)
	if w.Code != 201 {
		t.Fatalf("issue %s %s: %d %s", kind, contentType, w.Code, w.Body)
	}
	var out struct {
		UploadID uuid.UUID         `json:"upload_id"`
		Headers  map[string]string `json:"headers"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(out.Headers, map[string]string{"Content-Type": contentType}) {
		t.Fatal(out.Headers)
	}
	return out.UploadID, e.f.uploads[out.UploadID].ObjectKey
}

func TestIssueUploadImageKinds(t *testing.T) {
	for _, kind := range []string{"cover", "gallery", "portrait", "story"} {
		for _, typ := range []string{"image/jpeg", "image/png", "image/webp"} {
			t.Run(kind+" "+typ, func(t *testing.T) {
				e := newUploadEnv(t)
				id, _ := e.issueKind(t, kind, typ, app.MaxMediaBytes)
				u := e.f.uploads[id]
				if u.Kind != kind || u.ContentType != typ || u.Size != app.MaxMediaBytes || !u.ExpiresAt.Equal(uploadNow.Add(15*time.Minute)) {
					t.Fatalf("%+v", u)
				}
				if want := []presignCall{{app.MaxMediaBytes, typ, 15 * time.Minute}}; !reflect.DeepEqual(e.f.presigns, want) {
					t.Fatalf("%+v", e.f.presigns)
				}
			})
		}
	}
	for _, typ := range []string{"image/png", "image/webp"} {
		e := newUploadEnv(t)
		if id, _ := e.issueKind(t, "logo", typ, 1); e.f.uploads[id].Kind != "logo" {
			t.Fatal(typ)
		}
	}
	const unsupported = `{"error":"unsupported media type","code":"unsupported_media_type"}`
	const tooLarge = `{"error":"payload too large","code":"payload_too_large"}`
	for _, tc := range []struct {
		name, kind, typ string
		size            int
		status          int
		want            string
	}{
		{"logo jpeg", "logo", "image/jpeg", 10, 415, unsupported},
		{"cover mp4", "cover", "video/mp4", 10, 415, unsupported},
		{"cover gif", "cover", "image/gif", 10, 415, unsupported},
		{"cover uppercase type", "cover", "IMAGE/PNG", 10, 415, unsupported},
		{"cover type with params", "cover", "image/png; q=1", 10, 415, unsupported},
		{"hero video png", "hero_video", "image/png", 10, 415, unsupported},
		{"cover above 5 MiB", "cover", "image/png", app.MaxMediaBytes + 1, 413, tooLarge},
		{"logo above 5 MiB", "logo", "image/webp", app.MaxMediaBytes + 1, 413, tooLarge},
		{"gallery zero", "gallery", "image/jpeg", 0, 400, `{"error":"validation failed","code":"validation_error","fields":[{"field":"size","code":"invalid"}]}`},
		{"unknown kind", "banner", "image/png", 10, 400, `{"error":"validation failed","code":"validation_error","fields":[{"field":"kind","code":"invalid"}]}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newUploadEnv(t)
			w := e.do("/uploads", `{"kind":"`+tc.kind+`","content_type":"`+tc.typ+`","size":`+strconv.Itoa(tc.size)+`}`, e.cc)
			if w.Code != tc.status || w.Body.String() != tc.want+"\n" {
				t.Fatalf("%d %s", w.Code, w.Body)
			}
			if len(e.f.presigns) != 0 || len(e.f.uploads) != 0 {
				t.Fatal("rejected issue wrote")
			}
		})
	}
}

// postImageJSON answers what POST /media answers for the same bytes, minus id/url.
func postImageJSON(t *testing.T, kind string, data []byte) map[string]any {
	t.Helper()
	s := &mediaStub{}
	w := uploadRequest(t, newTestHandler(&stubStore{}).WithMedia(s, s), data, kind, false)
	if w.Code != 201 {
		t.Fatalf("POST /media: %d %s", w.Code, w.Body)
	}
	var m map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &m); err != nil {
		t.Fatal(err)
	}
	delete(m, "id")
	delete(m, "url")
	return m
}

func TestCompleteUploadImage(t *testing.T) {
	for _, tc := range []struct {
		kind, typ string
		data      []byte
	}{
		{"cover", "image/png", pngWithText(t, 200, 240)},
		{"portrait", "image/jpeg", testJPEG(t, 300, 300)},
		{"logo", "image/png", pngWithText(t, 64, 64)},
	} {
		t.Run(tc.kind, func(t *testing.T) {
			e := newUploadEnv(t)
			id, key := e.issueKind(t, tc.kind, tc.typ, len(tc.data))
			e.f.objects[key] = tc.data
			w := e.complete(id, e.cc)
			if w.Code != 201 {
				t.Fatalf("%d %s", w.Code, w.Body)
			}
			var got map[string]any
			if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
				t.Fatal(err)
			}
			if got["url"] != "/v2/company-sites/media/"+got["id"].(string) {
				t.Fatal(got)
			}
			delete(got, "id")
			delete(got, "url")
			if want := postImageJSON(t, tc.kind, tc.data); !reflect.DeepEqual(got, want) {
				t.Fatalf("complete %v, POST %v", got, want)
			}
			cleaned, typ, _, _, code := app.PrepareMediaKind(tc.kind, tc.data)
			u := e.f.uploads[id]
			m := e.f.media[*u.MediaID]
			if code != "" || typ != tc.typ || !bytes.Equal(e.f.objects[m.StorageKey], cleaned) || m.ByteSize != int64(len(cleaned)) || m.ContentType != tc.typ || m.Kind != tc.kind {
				t.Fatalf("stored %d bytes (%+v), want the prepared %d", len(e.f.objects[m.StorageKey]), m, len(cleaned))
			}
			if tc.typ == "image/png" && (bytes.Equal(cleaned, tc.data) || bytes.Contains(e.f.objects[m.StorageKey], []byte("secret location"))) {
				t.Fatal("metadata not stripped")
			}
			if _, ok := e.f.objects[key]; ok || e.f.rows != 1 {
				t.Fatal("pending kept or rows", e.f.rows)
			}
			first := w.Body.String()
			if replay := e.complete(id, e.cc); replay.Code != 200 || replay.Body.String() != first || e.f.rows != 1 {
				t.Fatalf("replay %d %s", replay.Code, replay.Body)
			}
		})
	}
}

func TestCompleteUploadImageRejections(t *testing.T) {
	const unsupported = `{"error":"unsupported media type","code":"unsupported_media_type"}`
	valid := pngWithText(t, 200, 200)
	for _, tc := range []struct {
		name, kind, typ string
		data            []byte
		declared        int // 0 = len(data)
		quota           error
		status          int
		body            string
	}{
		{"declared jpeg, png bytes", "cover", "image/jpeg", valid, 0, nil, 415, unsupported},
		{"declared webp, png bytes", "logo", "image/webp", pngWithText(t, 64, 64), 0, nil, 415, unsupported},
		{"jpeg as logo bytes", "logo", "image/png", testJPEG(t, 100, 100), 0, nil, 415, unsupported},
		{"not an image", "gallery", "image/png", bytes.Repeat([]byte{1}, 512), 0, nil, 415, unsupported},
		{"too small", "cover", "image/png", pngWithText(t, 199, 400), 0, nil, 422, `{"error":"image too small","code":"image_too_small"}`},
		{"logo too small", "logo", "image/png", pngWithText(t, 63, 64), 0, nil, 422, `{"error":"image too small","code":"image_too_small"}`},
		{"too large", "story", "image/png", pngWithText(t, 6001, 200), 0, nil, 422, `{"error":"image too large","code":"image_too_large"}`},
		{"size mismatch", "cover", "image/png", valid, len(valid) + 1, nil, 415, unsupported},
		{"quota", "cover", "image/png", valid, 0, app.ErrMediaLimit, 422, `{"error":"media limit reached","code":"media_limit_reached"}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newUploadEnv(t)
			size := tc.declared
			if size == 0 {
				size = len(tc.data)
			}
			id, key := e.issueKind(t, tc.kind, tc.typ, size)
			e.f.objects[key] = tc.data
			e.f.quota = tc.quota
			w := e.complete(id, e.cc)
			if w.Code != tc.status || w.Body.String() != tc.body+"\n" {
				t.Fatalf("%d %s", w.Code, w.Body)
			}
			if e.f.rows != 0 || e.f.copies != 0 || !reflect.DeepEqual(e.f.deleted, []string{key}) || e.f.uploads[id].CompletedAt != nil {
				t.Fatalf("rows=%d stored=%d deleted=%v", e.f.rows, e.f.copies, e.f.deleted)
			}
		})
	}
}

// A re-PUT after the read never reaches the stored image: the prepared bytes of
// the validated spool are stored.
func TestCompleteUploadImageStoresValidatedBytes(t *testing.T) {
	e := newUploadEnv(t)
	data := pngWithText(t, 200, 200)
	id, key := e.issueKind(t, "gallery", "image/png", len(data))
	e.f.objects[key] = data
	swapped := pngWithText(t, 201, 200)[:len(data)] // same size, other (broken) bytes
	e.f.swap = swapped
	w := e.complete(id, e.cc)
	if w.Code != 201 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	cleaned, _, _, _, _ := app.PrepareMediaKind("gallery", data)
	m := e.f.media[*e.f.uploads[id].MediaID]
	if !bytes.Equal(e.f.objects[m.StorageKey], cleaned) {
		t.Fatal("stored bytes are not the prepared validated bytes")
	}
	for k, v := range e.f.objects {
		if bytes.Equal(v, swapped) {
			t.Fatalf("unvalidated bytes stored at %s", k)
		}
	}
}
