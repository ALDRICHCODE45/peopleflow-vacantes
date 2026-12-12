package s3

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"io"
	"strings"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/application"
	"github.com/aws/aws-sdk-go-v2/aws"
	sdk "github.com/aws/aws-sdk-go-v2/service/s3"
)

var _ app.DirectUploads = (*Storage)(nil)

// pendingKey reports whether key is one PresignPut could have issued:
// PendingPrefix followed by 1..64 lowercase letters or digits (no slash, dot
// or other segment), so served media is never sized or read here.
func pendingKey(key string) bool {
	rest, ok := strings.CutPrefix(key, app.PendingPrefix)
	if !ok || rest == "" || len(rest) > 64 {
		return false
	}
	for _, c := range rest {
		if !(c >= '0' && c <= '9' || c >= 'a' && c <= 'z') {
			return false
		}
	}
	return true
}

// PresignPut signs a SigV4 PUT of exactly size bytes of contentType to a new
// random key under pending/ (at the bucket root, outside the media prefix, so
// the bucket's pending/ lifecycle rule applies). Content-Type and
// Content-Length are signed headers, so S3 refuses any other type or length.
// No checksum or ACL is part of the signature: a browser PUT sends neither.
func (s *Storage) PresignPut(ctx context.Context, size int64, contentType string, ttl time.Duration) (app.PresignedUpload, error) {
	if size < 1 || size > app.MaxVideoBytes || ttl <= 0 {
		return app.PresignedUpload{}, app.ErrStorageUnavailable
	}
	var entropy [32]byte
	if _, err := rand.Read(entropy[:]); err != nil {
		return app.PresignedUpload{}, app.ErrStorageUnavailable
	}
	key := app.PendingPrefix + hex.EncodeToString(entropy[:])
	presigner := sdk.NewPresignClient(s.client, func(o *sdk.PresignOptions) {
		o.Expires = ttl
		o.ClientOptions = append(o.ClientOptions, func(c *sdk.Options) {
			c.RequestChecksumCalculation = aws.RequestChecksumCalculationWhenRequired
		})
	})
	req, err := presigner.PresignPutObject(ctx, &sdk.PutObjectInput{Bucket: aws.String(s.bucket), Key: aws.String(key), ContentType: aws.String(contentType), ContentLength: aws.Int64(size)})
	if err != nil {
		return app.PresignedUpload{}, unavailable("PresignPutObject", err)
	}
	return app.PresignedUpload{Key: key, URL: req.URL, Headers: map[string]string{"Content-Type": contentType}}, nil
}

// PendingSize is the size reported by HeadObject. Provider failures (here and
// in PresignPut, OpenPending) keep their cause: see providerError.
func (s *Storage) PendingSize(ctx context.Context, key string) (int64, error) {
	if !pendingKey(key) {
		return 0, app.ErrStorageUnavailable
	}
	out, err := s.client.HeadObject(ctx, &sdk.HeadObjectInput{Bucket: aws.String(s.bucket), Key: aws.String(key)})
	if err != nil {
		return 0, pendingError("HeadObject", err)
	}
	if out.ContentLength == nil {
		return 0, fmt.Errorf("%w: HeadObject: no Content-Length", app.ErrStorageUnavailable)
	}
	return *out.ContentLength, nil
}

// OpenPending streams the object through the transfer client (no
// whole-request timeout; bounded by the request context).
func (s *Storage) OpenPending(ctx context.Context, key string) (io.ReadCloser, error) {
	if !pendingKey(key) {
		return nil, app.ErrStorageUnavailable
	}
	out, err := s.client.GetObject(ctx, &sdk.GetObjectInput{Bucket: aws.String(s.bucket), Key: aws.String(key)}, s.streaming)
	if err != nil {
		return nil, pendingError("GetObject", err)
	}
	return out.Body, nil
}
