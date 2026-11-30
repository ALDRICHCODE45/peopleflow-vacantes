//go:build integration

package s3

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/candidates/application/cvs"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/infrastructure/storage/s3/testsupport"
	"github.com/aws/aws-sdk-go-v2/aws"
	sdk "github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"
	"github.com/aws/smithy-go"
	"github.com/google/uuid"
)

// minioStorage bootstraps only an explicitly opted-in loopback endpoint (CV_S3_TEST_ENDPOINT). No policy or ACL is
// installed; CreateBucket's default is private. The test credentials come from the SDK chain (AWS_ACCESS_KEY_ID and
// AWS_SECRET_ACCESS_KEY of the throwaway MinIO), never from the repository. The adapter requests SSE-S3, so the MinIO
// needs a KMS key (MINIO_KMS_SECRET_KEY), see backend/docs/candidate-cvs.md.
func minioStorage(t *testing.T) *Storage {
	t.Helper()
	endpoint := os.Getenv("CV_S3_TEST_ENDPOINT")
	if err := testsupport.ValidateEndpoint(os.Getenv("APP_ENV"), endpoint); err != nil {
		t.Fatal(err)
	}
	if endpoint == "" {
		t.Skip("CV_S3_TEST_ENDPOINT is not set")
	}
	s, err := New(context.Background(), Options{Bucket: "candidate-cvs", Region: "us-east-1", Prefix: "integration/" + uuid.NewString(), Endpoint: endpoint, ForcePathStyle: true})
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	_, err = s.client.CreateBucket(ctx, &sdk.CreateBucketInput{Bucket: aws.String(s.bucket)})
	var api smithy.APIError
	if err != nil && !(errors.As(err, &api) && api.ErrorCode() == "BucketAlreadyOwnedByYou") {
		t.Fatal("private test bucket bootstrap failed")
	}
	return s
}

// TestMinIOBootstrap is also the aws-cli-free local bucket helper.
func TestMinIOBootstrap(t *testing.T) { minioStorage(t) }

func TestMinIORoundTrip(t *testing.T) {
	s := minioStorage(t)
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	for name, data := range map[string][]byte{"small pdf": []byte("%PDF-1.7 integration"), "at the limit": append([]byte("%PDF-"), bytes.Repeat([]byte{0x41}, cvs.MaxBytes-5)...)} {
		t.Run(name, func(t *testing.T) {
			key, err := s.Put(ctx, data)
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = s.Delete(context.Background(), key) })
			head, err := s.client.HeadObject(ctx, &sdk.HeadObjectInput{Bucket: aws.String(s.bucket), Key: aws.String(s.objectKey(key))})
			if err != nil {
				t.Fatal(err)
			}
			if aws.ToInt64(head.ContentLength) != int64(len(data)) || aws.ToString(head.ContentType) != cvs.PDF || head.ServerSideEncryption != types.ServerSideEncryptionAes256 {
				t.Fatalf("head length=%d type=%q sse=%q", aws.ToInt64(head.ContentLength), aws.ToString(head.ContentType), head.ServerSideEncryption)
			}
			body, err := s.Open(ctx, key)
			if err != nil {
				t.Fatal(err)
			}
			got, err := io.ReadAll(body)
			_ = body.Close()
			if err != nil || !bytes.Equal(got, data) {
				t.Fatalf("bytes changed: %d err=%v", len(got), err)
			}
			// The bucket is private: no anonymous read.
			response, err := http.Get(os.Getenv("CV_S3_TEST_ENDPOINT") + "/" + s.bucket + "/" + s.objectKey(key))
			if err != nil {
				t.Fatal(err)
			}
			response.Body.Close()
			if response.StatusCode != http.StatusForbidden {
				t.Fatalf("anonymous object access: %d", response.StatusCode)
			}
			keys, err := s.Keys(ctx)
			if err != nil || len(keys) != 1 || keys[0] != key {
				t.Fatalf("keys=%v err=%v", keys, err)
			}
			if err := s.Delete(ctx, key); err != nil {
				t.Fatal(err)
			}
			if _, err := s.Open(ctx, key); !errors.Is(err, cvs.ErrNotFound) {
				t.Fatalf("open after delete: %v", err)
			}
			if err := s.Delete(ctx, key); err != nil {
				t.Fatalf("second delete: %v", err)
			}
		})
	}
}

func TestMinIOReconcile(t *testing.T) {
	s := minioStorage(t)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	live, err := s.Put(ctx, []byte("%PDF-live"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Delete(context.Background(), live) })
	if _, err := s.Put(ctx, []byte("%PDF-orphan")); err != nil {
		t.Fatal(err)
	}
	if err := cvs.ReconcileOrphans(ctx, s, func(_ context.Context, key string) (bool, error) { return key == live, nil }); err != nil {
		t.Fatal(err)
	}
	keys, err := s.Keys(ctx)
	if err != nil || len(keys) != 1 || keys[0] != live {
		t.Fatalf("keys=%v err=%v", keys, err)
	}
}
