//go:build integration

package s3

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"testing"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/application"
)

// TestMinIODirectUpload: the presigned PUT enforces the signed type and
// length; the pending object is sized, read and deleted (completion stores the
// validated spool with PutStream, covered by the other MinIO tests).
func TestMinIODirectUpload(t *testing.T) {
	s := minioStorage(t)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	data := bytes.Repeat([]byte{0x42}, 4096)
	signed, err := s.PresignPut(ctx, int64(len(data)), "video/mp4", time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Delete(context.Background(), signed.Key) })
	put := func(contentType string, body []byte) int {
		req, err := http.NewRequestWithContext(ctx, http.MethodPut, signed.URL, bytes.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", contentType)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		_ = res.Body.Close()
		return res.StatusCode
	}
	if status := put("video/quicktime", data); status != 403 {
		t.Fatal("other type accepted", status)
	}
	if status := put("video/mp4", data[:len(data)-1]); status != 403 {
		t.Fatal("other length accepted", status)
	}
	if status := put("video/mp4", data); status != 200 {
		t.Fatal(status)
	}
	if n, err := s.PendingSize(ctx, signed.Key); err != nil || n != int64(len(data)) {
		t.Fatal(n, err)
	}
	body, err := s.OpenPending(ctx, signed.Key)
	if err != nil {
		t.Fatal(err)
	}
	got, err := io.ReadAll(body)
	_ = body.Close()
	if err != nil || !bytes.Equal(got, data) {
		t.Fatal(len(got), err)
	}
	if err := s.Delete(ctx, signed.Key); err != nil {
		t.Fatal(err)
	}
	if _, err := s.PendingSize(ctx, signed.Key); err != app.ErrMediaNotFound {
		t.Fatal(err)
	}
}
