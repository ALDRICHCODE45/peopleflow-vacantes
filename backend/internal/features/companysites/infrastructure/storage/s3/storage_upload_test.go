package s3

import (
	"context"
	"encoding/hex"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"strings"
	"testing"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/application"
)

var _ app.DirectUploads = (*Storage)(nil)

func TestPresignPut(t *testing.T) {
	s := testStorage(t, "http://127.0.0.1:9", "sites/media")
	signed, err := s.PresignPut(context.Background(), 14766410, "video/mp4", 15*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	random, ok := strings.CutPrefix(signed.Key, "pending/")
	if decoded, err := hex.DecodeString(random); !ok || err != nil || len(decoded) != 32 {
		t.Fatal(signed.Key)
	}
	if !reflect.DeepEqual(signed.Headers, map[string]string{"Content-Type": "video/mp4"}) {
		t.Fatal(signed.Headers)
	}
	u, err := url.Parse(signed.URL)
	if err != nil || u.Path != "/private-bucket/"+signed.Key {
		t.Fatal(signed.URL)
	}
	q := u.Query()
	signedHeaders := strings.Split(q.Get("X-Amz-SignedHeaders"), ";")
	for _, h := range []string{"content-length", "content-type", "host"} {
		if !contains(signedHeaders, h) {
			t.Fatalf("%s not signed: %v", h, signedHeaders)
		}
	}
	if q.Get("X-Amz-Expires") != "900" || q.Get("X-Amz-Algorithm") != "AWS4-HMAC-SHA256" || q.Get("X-Amz-Signature") == "" {
		t.Fatal(q)
	}
	// A browser PUT cannot send SDK checksum headers or an ACL.
	for key := range q {
		if l := strings.ToLower(key); strings.Contains(l, "checksum") || strings.Contains(l, "acl") {
			t.Fatal("unexpected query", key)
		}
	}
	for _, h := range signedHeaders {
		if strings.Contains(h, "checksum") || strings.HasPrefix(h, "x-amz-sdk") || h == "x-amz-acl" {
			t.Fatal("unexpected signed header", h)
		}
	}
	other, err := s.PresignPut(context.Background(), 10, "video/mp4", time.Minute)
	if err != nil || other.Key == signed.Key {
		t.Fatal("keys must be random")
	}
	for _, size := range []int64{0, app.MaxVideoBytes + 1} {
		if _, err := s.PresignPut(context.Background(), size, "video/mp4", time.Minute); err != app.ErrStorageUnavailable {
			t.Fatal(size, err)
		}
	}
}

func contains(list []string, v string) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}

func TestPendingObjects(t *testing.T) {
	const pending = "pending/" + "ab"
	type seen struct{ method, path string }
	var requests []seen
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests = append(requests, seen{r.Method, r.URL.Path})
		switch {
		case r.URL.Path == "/private-bucket/pending/missing":
			w.WriteHeader(404)
			if r.Method != "HEAD" {
				_, _ = io.WriteString(w, `<Error><Code>NoSuchKey</Code><Message>secret</Message></Error>`)
			}
		case r.URL.Path == "/private-bucket/pending/broken":
			w.WriteHeader(403)
		case r.Method == "HEAD":
			w.Header().Set("Content-Length", "14766410")
		case r.Method == "GET":
			_, _ = io.WriteString(w, "video bytes")
		default:
			t.Errorf("unexpected %s %s", r.Method, r.URL.Path)
		}
	}))
	defer server.Close()
	s := testStorage(t, server.URL, "sites/media")
	ctx := context.Background()

	if n, err := s.PendingSize(ctx, pending); err != nil || n != 14766410 {
		t.Fatal(n, err)
	}
	if _, err := s.PendingSize(ctx, "pending/missing"); err != app.ErrMediaNotFound {
		t.Fatal(err)
	}
	if _, err := s.PendingSize(ctx, "pending/broken"); !errors.Is(err, app.ErrStorageUnavailable) || err == app.ErrStorageUnavailable {
		t.Fatal(err)
	}
	body, err := s.OpenPending(ctx, pending)
	if err != nil {
		t.Fatal(err)
	}
	got, _ := io.ReadAll(body)
	_ = body.Close()
	if string(got) != "video bytes" {
		t.Fatal(string(got))
	}
	if _, err := s.OpenPending(ctx, "pending/missing"); err != app.ErrMediaNotFound {
		t.Fatal(err)
	}
	// Only pending keys are accepted: served media is never read or sized through these.
	requests = nil
	for _, key := range []string{"sites/media/ab", "pending/", "pending/../x", "/pending/ab", "pending/a/b"} {
		if _, err := s.PendingSize(ctx, key); err != app.ErrStorageUnavailable {
			t.Fatal(key, err)
		}
		if _, err := s.OpenPending(ctx, key); err != app.ErrStorageUnavailable {
			t.Fatal(key, err)
		}
	}
	if len(requests) != 0 {
		t.Fatal("invalid key reached S3", requests)
	}
}
