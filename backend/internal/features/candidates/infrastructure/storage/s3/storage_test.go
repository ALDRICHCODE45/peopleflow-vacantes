package s3

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/candidates/application/cvs"
)

var hex64 = regexp.MustCompile(`^[0-9a-f]{64}$`)

// hermeticAWS keeps the SDK away from the developer's profile, metadata service and endpoint overrides.
func hermeticAWS(t *testing.T) {
	t.Helper()
	dir := t.TempDir()
	t.Setenv("AWS_ACCESS_KEY_ID", "local-test")
	t.Setenv("AWS_SECRET_ACCESS_KEY", "local-test-secret")
	t.Setenv("AWS_CONFIG_FILE", filepath.Join(dir, "config"))
	t.Setenv("AWS_SHARED_CREDENTIALS_FILE", filepath.Join(dir, "absent"))
	t.Setenv("AWS_EC2_METADATA_DISABLED", "true")
	for _, key := range []string{"AWS_ENDPOINT_URL", "AWS_ENDPOINT_URL_S3", "AWS_IGNORE_CONFIGURED_ENDPOINT_URLS", "AWS_PROFILE"} {
		t.Setenv(key, "")
		if err := os.Unsetenv(key); err != nil {
			t.Fatal(err)
		}
	}
}

func newStorage(t *testing.T, endpoint, prefix string) *Storage {
	t.Helper()
	hermeticAWS(t)
	t.Setenv("APP_ENV", "local")
	s, err := New(context.Background(), Options{Bucket: "private-bucket", Region: "us-east-1", Prefix: prefix, Endpoint: endpoint, ForcePathStyle: true})
	if err != nil {
		t.Fatal(err)
	}
	return s
}

type putRecord struct {
	path, contentType, sse, acl string
}

// fakeS3 is a path-style S3 that understands PutObject, GetObject, DeleteObject and ListObjectsV2.
type fakeS3 struct {
	t        *testing.T
	mu       sync.Mutex
	objects  map[string][]byte
	puts     []putRecord
	pageSize int
	status   int // when non-zero every request answers it with a body that must never reach callers
}

func newFakeS3(t *testing.T) (*fakeS3, *httptest.Server) {
	f := &fakeS3{t: t, objects: map[string][]byte{}, pageSize: 1000}
	server := httptest.NewServer(f)
	t.Cleanup(server.Close)
	return f, server
}

func (f *fakeS3) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.status != 0 {
		w.WriteHeader(f.status)
		_, _ = io.WriteString(w, `<Error><Code>AccessDenied</Code><Message>secret detail</Message><RequestId>secret</RequestId></Error>`)
		return
	}
	q := r.URL.Query()
	switch {
	case r.Method == "PUT":
		data, _ := io.ReadAll(r.Body)
		f.objects[r.URL.Path] = data
		f.puts = append(f.puts, putRecord{path: r.URL.Path, contentType: r.Header.Get("Content-Type"), sse: r.Header.Get("X-Amz-Server-Side-Encryption"), acl: r.Header.Get("X-Amz-Acl")})
		w.Header().Set("ETag", `"etag"`)
	case r.Method == "GET" && q.Get("list-type") == "2":
		f.list(w, r)
	case r.Method == "GET":
		data, ok := f.objects[r.URL.Path]
		if !ok {
			w.WriteHeader(404)
			_, _ = io.WriteString(w, `<Error><Code>NoSuchKey</Code><Message>secret bucket key</Message></Error>`)
			return
		}
		_, _ = w.Write(data)
	case r.Method == "DELETE":
		delete(f.objects, r.URL.Path)
		w.WriteHeader(204)
	default:
		w.WriteHeader(400)
	}
}

func (f *fakeS3) list(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	prefix := "/private-bucket/" + q.Get("prefix")
	var names []string
	for name := range f.objects {
		if strings.HasPrefix(name, prefix) {
			names = append(names, name)
		}
	}
	sort.Strings(names)
	start := 0
	if token := q.Get("continuation-token"); token != "" {
		start, _ = strconv.Atoi(token)
	}
	end := min(start+f.pageSize, len(names))
	type content struct {
		Key          string
		LastModified string
	}
	out := struct {
		XMLName               xml.Name `xml:"ListBucketResult"`
		IsTruncated           bool
		NextContinuationToken string `xml:",omitempty"`
		Contents              []content
	}{IsTruncated: end < len(names)}
	if out.IsTruncated {
		out.NextContinuationToken = strconv.Itoa(end)
	}
	for _, name := range names[start:end] {
		out.Contents = append(out.Contents, content{Key: strings.TrimPrefix(name, "/private-bucket/"), LastModified: time.Now().UTC().Format(time.RFC3339)})
	}
	_ = xml.NewEncoder(w).Encode(out)
}

func (f *fakeS3) lastPut() putRecord {
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.puts) == 0 {
		f.t.Fatal("no PutObject")
	}
	return f.puts[len(f.puts)-1]
}

func docx(t *testing.T) []byte {
	t.Helper()
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	for _, name := range []string{"[Content_Types].xml", "word/document.xml"} {
		w, err := z.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = io.WriteString(w, "<x/>")
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestPutStoresPrivateEncryptedObjectUnderRandomKey(t *testing.T) {
	for _, tc := range []struct {
		name, contentType string
		data              func(*testing.T) []byte
	}{
		{"pdf", cvs.PDF, func(*testing.T) []byte { return []byte("%PDF-1.7 cv") }},
		{"docx", cvs.DOCX, docx},
		{"unknown bytes", "application/octet-stream", func(*testing.T) []byte { return []byte("plain") }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			fake, server := newFakeS3(t)
			s := newStorage(t, server.URL, "cvs/v1/")
			data := tc.data(t)
			key, err := s.Put(context.Background(), data)
			if err != nil {
				t.Fatal(err)
			}
			if !hex64.MatchString(key) {
				t.Fatalf("key %q is not 64 hex", key)
			}
			put := fake.lastPut()
			if put.path != "/private-bucket/cvs/v1/"+key {
				t.Fatalf("object path %q", put.path)
			}
			if put.sse != "AES256" {
				t.Fatalf("server-side encryption %q", put.sse)
			}
			if put.acl != "" {
				t.Fatal("ACL must not be sent")
			}
			if put.contentType != tc.contentType {
				t.Fatalf("content type %q", put.contentType)
			}
			if !bytes.Equal(fake.objects[put.path], data) {
				t.Fatal("stored bytes changed")
			}
			other, err := s.Put(context.Background(), data)
			if err != nil || other == key {
				t.Fatalf("second key %q err=%v", other, err)
			}
		})
	}
}

func TestPutWithoutPrefixAndLimits(t *testing.T) {
	fake, server := newFakeS3(t)
	s := newStorage(t, server.URL, "")
	key, err := s.Put(context.Background(), []byte("%PDF-x"))
	if err != nil || fake.lastPut().path != "/private-bucket/"+key {
		t.Fatalf("key=%q err=%v", key, err)
	}
	if _, err := s.Put(context.Background(), make([]byte, cvs.MaxBytes+1)); !errors.Is(err, cvs.ErrTooLarge) {
		t.Fatalf("oversized: %v", err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := s.Put(ctx, []byte("x")); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled: %v", err)
	}
	if len(fake.puts) != 1 {
		t.Fatalf("puts=%d", len(fake.puts))
	}
}

func TestOpenStreamsBodyAndMapsMissing(t *testing.T) {
	_, server := newFakeS3(t)
	s := newStorage(t, server.URL, "cvs")
	ctx := context.Background()
	key, err := s.Put(ctx, []byte("%PDF-body"))
	if err != nil {
		t.Fatal(err)
	}
	body, err := s.Open(ctx, key)
	if err != nil {
		t.Fatal(err)
	}
	got, err := io.ReadAll(body)
	_ = body.Close()
	if err != nil || string(got) != "%PDF-body" {
		t.Fatalf("got %q err=%v", got, err)
	}
	if _, err := s.Open(ctx, strings.Repeat("a", 64)); !errors.Is(err, cvs.ErrNotFound) {
		t.Fatalf("missing: %v", err)
	}
}

func TestInvalidKeysNeverReachTheBucket(t *testing.T) {
	fake, server := newFakeS3(t)
	s := newStorage(t, server.URL, "cvs")
	ctx := context.Background()
	for _, key := range []string{"", "../" + strings.Repeat("a", 61), strings.Repeat("A", 64), strings.Repeat("a", 63), strings.Repeat("a", 65), "cvs/" + strings.Repeat("a", 60)} {
		if _, err := s.Open(ctx, key); !errors.Is(err, cvs.ErrInvalidRequest) {
			t.Fatalf("open %q: %v", key, err)
		}
		if err := s.Delete(ctx, key); !errors.Is(err, cvs.ErrInvalidRequest) {
			t.Fatalf("delete %q: %v", key, err)
		}
	}
	if len(fake.puts) != 0 || len(fake.objects) != 0 {
		t.Fatal("invalid key reached the bucket")
	}
}

func TestDeleteIsIdempotent(t *testing.T) {
	fake, server := newFakeS3(t)
	s := newStorage(t, server.URL, "cvs")
	ctx := context.Background()
	key, err := s.Put(ctx, []byte("x"))
	if err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := s.Delete(ctx, key); err != nil {
			t.Fatal(err)
		}
	}
	if len(fake.objects) != 0 {
		t.Fatal("object survived delete")
	}
}

func TestKeysListsOnlyDirectValidChildrenOfThePrefix(t *testing.T) {
	fake, server := newFakeS3(t)
	fake.pageSize = 2
	s := newStorage(t, server.URL, "cvs/v1")
	ctx := context.Background()
	var want []string
	for range 3 {
		key, err := s.Put(ctx, []byte("x"))
		if err != nil {
			t.Fatal(err)
		}
		want = append(want, key)
	}
	valid := strings.Repeat("b", 64)
	fake.objects["/private-bucket/cvs/v1/nested/"+valid] = nil
	fake.objects["/private-bucket/cvs/v1/not-a-key"] = nil
	fake.objects["/private-bucket/documents/v1/"+valid] = nil
	fake.objects["/private-bucket/cvs/v10/"+valid] = nil
	keys, err := s.Keys(ctx)
	if err != nil {
		t.Fatal(err)
	}
	sort.Strings(keys)
	sort.Strings(want)
	if strings.Join(keys, ",") != strings.Join(want, ",") {
		t.Fatalf("keys=%v want %v", keys, want)
	}
}

func TestReconcileUsesThePort(t *testing.T) {
	_, server := newFakeS3(t)
	s := newStorage(t, server.URL, "cvs")
	ctx := context.Background()
	live, _ := s.Put(ctx, []byte("live"))
	orphan, _ := s.Put(ctx, []byte("orphan"))
	if err := cvs.ReconcileOrphans(ctx, s, func(_ context.Context, key string) (bool, error) { return key == live, nil }); err != nil {
		t.Fatal(err)
	}
	keys, err := s.Keys(ctx)
	if err != nil || len(keys) != 1 || keys[0] != live {
		t.Fatalf("keys=%v err=%v orphan=%s", keys, err, orphan)
	}
}

func TestProviderErrorsAreStatic(t *testing.T) {
	fake, server := newFakeS3(t)
	s := newStorage(t, server.URL, "cvs")
	fake.status = 403
	ctx := context.Background()
	key := strings.Repeat("c", 64)
	_, putErr := s.Put(ctx, []byte("x"))
	_, openErr := s.Open(ctx, key)
	deleteErr := s.Delete(ctx, key)
	_, keysErr := s.Keys(ctx)
	for name, err := range map[string]error{"put": putErr, "open": openErr, "delete": deleteErr, "keys": keysErr} {
		if !errors.Is(err, ErrUnavailable) || strings.Contains(err.Error(), "secret") || strings.Contains(err.Error(), "private-bucket") {
			t.Fatalf("%s: unsafe error %v", name, err)
		}
	}
}

func TestNewEndpointPolicy(t *testing.T) {
	for _, tc := range []struct {
		name, appEnv, envKey, explicit string
		invalid                        bool
	}{
		{name: "production standard AWS", appEnv: "production"},
		{name: "production explicit endpoint", appEnv: "production", explicit: "http://secret.invalid", invalid: true},
		{name: "production global env", appEnv: "production", envKey: "AWS_ENDPOINT_URL", invalid: true},
		{name: "production service env", appEnv: "production", envKey: "AWS_ENDPOINT_URL_S3", invalid: true},
		{name: "local ignores inherited env", appEnv: "local", envKey: "AWS_ENDPOINT_URL_S3"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			hermeticAWS(t)
			t.Setenv("APP_ENV", tc.appEnv)
			if tc.envKey != "" {
				t.Setenv(tc.envKey, "http://secret.invalid")
			}
			s, err := New(context.Background(), Options{Bucket: "private-bucket", Region: "us-east-1", Endpoint: tc.explicit})
			if (err != nil) != tc.invalid {
				t.Fatalf("err=%v invalid=%v", err, tc.invalid)
			}
			if err != nil {
				if s != nil || strings.Contains(err.Error(), "secret") || errors.Unwrap(err) != nil {
					t.Fatal("unsafe endpoint configuration error")
				}
				return
			}
			if s.client.Options().BaseEndpoint != nil {
				t.Fatal("inherited endpoint survived")
			}
		})
	}
}

func TestProductionRejectsSharedProfileEndpoint(t *testing.T) {
	hermeticAWS(t)
	t.Setenv("APP_ENV", "production")
	if err := os.WriteFile(os.Getenv("AWS_CONFIG_FILE"), []byte("[default]\nendpoint_url = http://secret.invalid\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if s, err := New(context.Background(), Options{Bucket: "private-bucket", Region: "us-east-1"}); err == nil || s != nil {
		t.Fatal("profile endpoint accepted in production")
	}
}
