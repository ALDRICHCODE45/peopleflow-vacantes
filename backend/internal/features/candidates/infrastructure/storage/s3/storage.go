// Package s3 stores candidate CVs in a private bucket under their own key prefix. It implements the same cvs.Storage
// port as the disk adapter: keys are 64 random hex characters generated here (never derived from a filename), objects
// are written without an ACL and with SSE-S3, and downloads hand the GetObject body to the caller without buffering.
package s3

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/candidates/application/cvs"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/config"
	sdk "github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"
	"github.com/aws/smithy-go"
	"github.com/aws/smithy-go/logging"
)

// ErrUnavailable replaces every provider error so a bucket, key or request id never reaches a response or a log line.
var ErrUnavailable = errors.New("CV storage unavailable")

// Options contains routing metadata only, never credentials.
type Options struct {
	Bucket, Region, Prefix, Endpoint string
	ForcePathStyle                   bool
}

// Storage keeps objects at <prefix>/<64 hex>. The port's key is only the 64 hex characters: the prefix is the
// adapter's private business, so the database never stores one and the same keys work with any prefix.
type Storage struct {
	client         *sdk.Client
	bucket, prefix string
}

var _ cvs.Storage = (*Storage)(nil)

// New uses the SDK default credential chain (including IAM task roles); it never reads a static key. SDK logging is
// disabled so request URLs, identifiers and credential errors cannot leak. Endpoint overrides, explicit or inherited
// from the environment or a shared profile, are forbidden in production (same policy as the documents adapter).
func New(ctx context.Context, o Options) (*Storage, error) {
	cfg, err := config.LoadDefaultConfig(ctx, config.WithRegion(o.Region), config.WithLogger(logging.Nop{}), config.WithClientLogMode(0), config.WithHTTPClient(&http.Client{Timeout: 60 * time.Second}), config.WithRetryMaxAttempts(2))
	if err != nil {
		return nil, ErrUnavailable
	}
	production := strings.EqualFold(os.Getenv("APP_ENV"), "production")
	_, globalEndpointSet := os.LookupEnv("AWS_ENDPOINT_URL")
	_, serviceEndpointSet := os.LookupEnv("AWS_ENDPOINT_URL_S3")
	configuredEndpoint := cfg.BaseEndpoint != nil || globalEndpointSet || serviceEndpointSet
	// Inspect the loaded profile too, even if AWS_IGNORE_CONFIGURED_ENDPOINT_URLS disables resolution. Never include its
	// value in the returned error.
	for _, source := range cfg.ConfigSources {
		if shared, ok := source.(config.SharedConfig); ok {
			configuredEndpoint = configuredEndpoint || shared.BaseEndpoint != ""
			for _, service := range shared.Services.ServiceValues {
				_, set := service["endpoint_url"]
				configuredEndpoint = configuredEndpoint || set
			}
		}
	}
	client := sdk.NewFromConfig(cfg, func(c *sdk.Options) {
		// NewFromConfig resolves service-specific shared/env endpoints before this callback. Observe them, then remove
		// every inherited endpoint override.
		configuredEndpoint = configuredEndpoint || c.BaseEndpoint != nil
		c.BaseEndpoint = nil
		c.EndpointResolver = nil
		c.EndpointResolverV2 = sdk.NewDefaultEndpointResolverV2()
		c.UsePathStyle = o.ForcePathStyle
		if !production && o.Endpoint != "" {
			c.BaseEndpoint = aws.String(o.Endpoint)
		}
	})
	if production && (configuredEndpoint || o.Endpoint != "") {
		return nil, errors.New("cvs: configured S3 endpoints are forbidden in production")
	}
	return &Storage{client: client, bucket: o.Bucket, prefix: strings.TrimSuffix(o.Prefix, "/")}, nil
}

func validKey(key string) bool {
	if len(key) != 64 {
		return false
	}
	for _, c := range key {
		if !(c >= '0' && c <= '9' || c >= 'a' && c <= 'f') {
			return false
		}
	}
	return true
}

func (s *Storage) objectKey(key string) string {
	if s.prefix == "" {
		return key
	}
	return s.prefix + "/" + key
}

// contentType is derived from the bytes with the same inspection the upload path uses, never from a client header or
// filename. The HTTP layer serves the MIME stored in the database; this is object metadata only.
func contentType(data []byte) string {
	for _, probe := range []string{"cv.pdf", "cv.docx"} {
		if mime, err := cvs.Inspect(probe, data); err == nil {
			return mime
		}
	}
	return "application/octet-stream"
}

// Put writes data (already bounded by cvs.MaxBytes and held in memory by the port) under a new random key in a single
// PutObject. No ACL is sent, so the object stays private; SSE-S3 is requested explicitly.
func (s *Storage) Put(ctx context.Context, data []byte) (string, error) {
	if err := ctx.Err(); err != nil {
		return "", err
	}
	if len(data) > cvs.MaxBytes {
		return "", cvs.ErrTooLarge
	}
	var entropy [32]byte
	if _, err := rand.Read(entropy[:]); err != nil {
		return "", ErrUnavailable
	}
	key := hex.EncodeToString(entropy[:])
	_, err := s.client.PutObject(ctx, &sdk.PutObjectInput{
		Bucket:               aws.String(s.bucket),
		Key:                  aws.String(s.objectKey(key)),
		Body:                 bytes.NewReader(data),
		ContentLength:        aws.Int64(int64(len(data))),
		ContentType:          aws.String(contentType(data)),
		ServerSideEncryption: types.ServerSideEncryptionAes256,
	})
	if err != nil {
		if ctxErr := ctx.Err(); ctxErr != nil {
			return "", ctxErr
		}
		return "", ErrUnavailable
	}
	return key, nil
}

// Open returns the GetObject body as is: the caller streams it and must close it.
func (s *Storage) Open(ctx context.Context, key string) (io.ReadCloser, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if !validKey(key) {
		return nil, cvs.ErrInvalidRequest
	}
	result, err := s.client.GetObject(ctx, &sdk.GetObjectInput{Bucket: aws.String(s.bucket), Key: aws.String(s.objectKey(key))})
	if err != nil {
		return nil, storageError(err)
	}
	return result.Body, nil
}

// Delete is idempotent: S3 answers success for a missing key.
func (s *Storage) Delete(ctx context.Context, key string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if !validKey(key) {
		return cvs.ErrInvalidRequest
	}
	_, err := s.client.DeleteObject(ctx, &sdk.DeleteObjectInput{Bucket: aws.String(s.bucket), Key: aws.String(s.objectKey(key))})
	if err != nil {
		if errors.Is(storageError(err), cvs.ErrNotFound) {
			return nil
		}
		return ErrUnavailable
	}
	return nil
}

// Keys pages through ListObjectsV2 under the prefix. Only direct children named by a valid key are reported, so
// reconciliation can never delete an object of another namespace.
func (s *Storage) Keys(ctx context.Context) ([]string, error) {
	input := &sdk.ListObjectsV2Input{Bucket: aws.String(s.bucket)}
	if s.prefix != "" {
		input.Prefix = aws.String(s.prefix + "/")
	}
	out := []string{}
	pages := sdk.NewListObjectsV2Paginator(s.client, input)
	for pages.HasMorePages() {
		page, err := pages.NextPage(ctx)
		if err != nil {
			if ctxErr := ctx.Err(); ctxErr != nil {
				return nil, ctxErr
			}
			return nil, ErrUnavailable
		}
		for _, obj := range page.Contents {
			name := aws.ToString(obj.Key)
			if s.prefix != "" {
				name = strings.TrimPrefix(name, s.prefix+"/")
			}
			if validKey(name) {
				out = append(out, name)
			}
		}
	}
	return out, nil
}

func storageError(err error) error {
	var api smithy.APIError
	if errors.As(err, &api) && (api.ErrorCode() == "NoSuchKey" || api.ErrorCode() == "NotFound") {
		return cvs.ErrNotFound
	}
	return ErrUnavailable
}
