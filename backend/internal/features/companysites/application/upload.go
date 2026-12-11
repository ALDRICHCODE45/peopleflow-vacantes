package application

import (
	"context"
	"errors"
	"io"
	"slices"
	"time"

	"github.com/google/uuid"
)

// Direct hero video uploads (browser → bucket with a presigned PUT): the API
// issues one pending upload, the browser PUTs the bytes under PendingPrefix and
// the API completes it with the same validation as the multipart route.
const (
	// UploadTTL is the validity of the presigned PUT (and of expires_at).
	UploadTTL = 15 * time.Minute
	// UploadCompleteGrace lets a PUT that started before expires_at finish and be
	// completed; past expires_at + grace an uncompleted upload is not found.
	UploadCompleteGrace = time.Hour
	// PendingPrefix holds the uploaded, not yet validated objects. It is a bucket
	// root prefix (never under SITE_MEDIA_S3_PREFIX) so one lifecycle rule
	// expires abandoned objects after a day.
	PendingPrefix = "pending/"
)

var ErrUploadNotFound = errors.New("site media upload not found")

// uploadTypes are the declared content types direct uploads accept per kind
// (the formats PrepareMediaKind / InspectVideo accept for that kind).
var uploadTypes = map[string][]string{
	"cover":       {"image/jpeg", "image/png", "image/webp"},
	"gallery":     {"image/jpeg", "image/png", "image/webp"},
	"portrait":    {"image/jpeg", "image/png", "image/webp"},
	"story":       {"image/jpeg", "image/png", "image/webp"},
	"logo":        {"image/png", "image/webp"},
	HeroVideoKind: {VideoContentType},
}

// UploadAccepts reports whether a direct upload of kind may declare contentType
// (exact match, no parameters: it is a signed header). kind must be a media kind.
func UploadAccepts(kind, contentType string) bool {
	return slices.Contains(uploadTypes[kind], contentType)
}

// UploadMaxBytes is the declared size limit of a direct upload of kind: the
// same limit as the multipart route.
func UploadMaxBytes(kind string) int64 {
	if kind == HeroVideoKind {
		return MaxVideoBytes
	}
	return MaxMediaBytes
}

// UploadCompleted is returned by CompleteUpload when another request already
// completed the upload; MediaID is the media it produced.
type UploadCompleted struct{ MediaID uuid.UUID }

func (e *UploadCompleted) Error() string { return "site media upload already completed" }

// PresignedUpload is a presigned PUT for one new pending key.
type PresignedUpload struct {
	Key     string
	URL     string
	Headers map[string]string
}

// DirectUploads is the optional Storage capability behind direct uploads (S3
// only; disk storage does not implement it). Provider errors never cross it:
// a missing object is ErrMediaNotFound, anything else ErrStorageUnavailable.
type DirectUploads interface {
	// PresignPut signs a PUT of exactly size bytes of contentType (both are
	// signed headers) to a new random key under PendingPrefix, valid for ttl.
	PresignPut(ctx context.Context, size int64, contentType string, ttl time.Duration) (PresignedUpload, error)
	// PendingSize is the stored size of a pending object (HeadObject).
	PendingSize(ctx context.Context, key string) (int64, error)
	// OpenPending streams a pending object. Completion spools and validates
	// these bytes and stores exactly the spool (Storage.PutStream): the pending
	// object is never copied, since the presigned PUT can still replace it.
	OpenPending(ctx context.Context, key string) (io.ReadCloser, error)
}

// Upload is one issued direct upload, always scoped to its company.
type Upload struct {
	ID          uuid.UUID
	CompanyID   uuid.UUID
	CreatedBy   uuid.UUID
	Kind        string
	ObjectKey   string
	Size        int64
	ContentType string
	CreatedAt   time.Time
	ExpiresAt   time.Time
	CompletedAt *time.Time
	MediaID     *uuid.UUID
}

// Completable reports whether an uncompleted upload may still be completed.
func (u Upload) Completable(now time.Time) bool {
	return u.CompletedAt == nil && now.Before(u.ExpiresAt.Add(UploadCompleteGrace))
}

type UploadStore interface {
	// CreateUpload persists u (and purges the company's day-old uploads).
	CreateUpload(ctx context.Context, u Upload) error
	// FindUpload returns the company's upload or ErrUploadNotFound.
	FindUpload(ctx context.Context, company, id uuid.UUID) (Upload, error)
	// CompleteUpload checks completion (*UploadCompleted when a concurrent
	// request already won, before any quota check), then the quota
	// (ErrMediaLimit), stores the validated bytes (put), writes the media row and
	// marks the upload completed in one transaction under the company lock; the
	// stored key is deleted unless the row commits.
	CompleteUpload(ctx context.Context, company, user, upload uuid.UUID, m StoredMedia, size int64, put func(context.Context) (string, error), files Storage) (StoredMedia, error)
}
