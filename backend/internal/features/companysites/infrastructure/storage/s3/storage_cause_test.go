package s3

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/application"
	awshttp "github.com/aws/aws-sdk-go-v2/aws/transport/http"
	"github.com/aws/smithy-go"
)

// assertCause: the error is still ErrStorageUnavailable for callers, keeps the
// provider cause (AWS code, HTTP status) and its message names the operation,
// code and status but no URL query, key or credential.
func assertCause(t *testing.T, err error, op, code string, status int) {
	t.Helper()
	if !errors.Is(err, app.ErrStorageUnavailable) {
		t.Fatalf("%s: not ErrStorageUnavailable: %v", op, err)
	}
	var api smithy.APIError
	if !errors.As(err, &api) || api.ErrorCode() != code {
		t.Fatalf("%s: api error lost: %v", op, err)
	}
	var resp *awshttp.ResponseError
	if !errors.As(err, &resp) || resp.HTTPStatusCode() != status {
		t.Fatalf("%s: response error lost: %v", op, err)
	}
	msg := err.Error()
	for _, want := range []string{op, code, "403"} {
		if !strings.Contains(msg, want) {
			t.Fatalf("%s: message %q lacks %q", op, msg, want)
		}
	}
	assertSafeMessage(t, msg)
}

func assertSafeMessage(t *testing.T, msg string) {
	t.Helper()
	for _, leak := range []string{"?", "x-id", "local-test-secret", "X-Amz-"} {
		if strings.Contains(msg, leak) {
			t.Fatalf("message leaks %q: %s", leak, msg)
		}
	}
}

func TestUploadErrorsKeepCause(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		w.Header().Set("x-amz-request-id", "REQ123")
		w.WriteHeader(403)
		if r.Method != "HEAD" {
			_, _ = io.WriteString(w, `<Error><Code>AccessDenied</Code><Message>Access Denied</Message><RequestId>REQ123</RequestId></Error>`)
		}
	}))
	defer server.Close()
	s := testStorage(t, server.URL, "sites/media")
	ctx := context.Background()

	_, err := s.PendingSize(ctx, "pending/ab")
	assertCause(t, err, "HeadObject", "Forbidden", 403)
	_, err = s.OpenPending(ctx, "pending/ab")
	assertCause(t, err, "GetObject", "AccessDenied", 403)
	_, err = s.PutStream(ctx, bytes.NewReader([]byte("video")), 5)
	assertCause(t, err, "PutObject", "AccessDenied", 403)
	err = s.Delete(ctx, "pending/ab")
	assertCause(t, err, "DeleteObject", "AccessDenied", 403)
}

// A transport failure keeps its cause too, without the request URL's query.
func TestUploadTransportErrorKeepsCause(t *testing.T) {
	server := httptest.NewServer(http.NotFoundHandler())
	endpoint := server.URL
	server.Close()
	s := testStorage(t, endpoint, "")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_, err := s.OpenPending(ctx, "pending/ab")
	if !errors.Is(err, app.ErrStorageUnavailable) {
		t.Fatalf("%v", err)
	}
	if !strings.Contains(err.Error(), "GetObject") || !strings.Contains(err.Error(), "connect") {
		t.Fatalf("cause lost: %v", err)
	}
	assertSafeMessage(t, err.Error())
}

// The pending-key guard and the size bounds stay plain sentinels (no provider call).
func TestUploadGuardsStaySentinels(t *testing.T) {
	s := testStorage(t, "http://127.0.0.1:1", "")
	if _, err := s.PendingSize(context.Background(), "media/ab"); err != app.ErrStorageUnavailable {
		t.Fatal(err)
	}
	if _, err := s.PutStream(context.Background(), bytes.NewReader(nil), 0); err != app.ErrStorageUnavailable {
		t.Fatal(err)
	}
}
