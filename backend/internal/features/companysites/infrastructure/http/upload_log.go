package http

import (
	"errors"
	"log/slog"
	"net/http"
	"regexp"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"
)

// Steps of the direct-upload routes named by their failure logs.
const (
	stepCompanyContext = "company_context"
	stepIssuePresign   = "issue_presign"
	stepIssueStore     = "issue_store"
	stepFindUpload     = "find_upload"
	stepReplayFind     = "replay_find"
	stepPendingSize    = "pending_size"
	stepOpenPending    = "open_pending"
	stepReadPending    = "read_pending"
	stepSpool          = "spool"
	stepImageRead      = "image_read"
	stepPutStream      = "put_stream"
	stepCompleteTx     = "complete_tx"
	stepDeletePending  = "delete_pending"
)

// uploadFailed answers 500 internal_error (body unchanged) after logging the
// failure once at ERROR (logUploadFailure).
func uploadFailed(w http.ResponseWriter, r *http.Request, step string, cc security.CompanyContext, upload uuid.UUID, err error) {
	logUploadFailure(r, step, cc, upload, err)
	mediaError(w, httpjson.CodeInternalError)
}

// logUploadFailure writes the one ERROR record of a direct-upload 500. The
// keys are fixed literals (always present, empty when unknown) so the
// task-63 logging-security census inspects them; `error` is its one
// documented exception (odd/tasks/site-upload-complete-500.md L4) and is
// always URL-redacted (uploadFields).
func logUploadFailure(r *http.Request, step string, cc security.CompanyContext, upload uuid.UUID, err error) {
	f := uploadFields(r, cc, upload, err)
	slog.ErrorContext(r.Context(), "site upload failed",
		"code_class", string(httpjson.CodeInternalError), "step", step,
		"company_id", f.company, "upload_id", f.upload, "request_id", f.requestID,
		"error", f.err, "aws_code", f.awsCode, "http_status", f.httpStatus,
		"aws_request_id", f.awsRequestID, "sql_state", f.sqlState)
}

// logUploadCleanup writes the WARN record of a pending object that could not
// be deleted (the answer is unchanged); same fields as logUploadFailure.
func logUploadCleanup(r *http.Request, step string, cc security.CompanyContext, upload uuid.UUID, err error) {
	f := uploadFields(r, cc, upload, err)
	slog.WarnContext(r.Context(), "site upload cleanup failed",
		"step", step,
		"company_id", f.company, "upload_id", f.upload, "request_id", f.requestID,
		"error", f.err, "aws_code", f.awsCode, "http_status", f.httpStatus,
		"aws_request_id", f.awsRequestID, "sql_state", f.sqlState)
}

// uploadLogFields are the values of an upload failure record.
type uploadLogFields struct {
	company, upload, requestID string
	err, awsCode, awsRequestID string
	sqlState                   string
	httpStatus                 int
}

// uploadFields describes a direct-upload failure: the company and upload ids
// (empty when unknown), the chi request id (shared with the request completion
// record), the error text with every URL cut to scheme://host (no query
// string, presigned signature or credential) and, when present, the AWS error
// code, HTTP status and S3 request id (smithy.APIError /
// awshttp.ResponseError) or the PostgreSQL SQLSTATE (*pgconn.PgError), read
// through interfaces so this package depends on neither the AWS SDK nor pgx.
// Object bytes are never part of an error.
func uploadFields(r *http.Request, cc security.CompanyContext, upload uuid.UUID, err error) uploadLogFields {
	var f uploadLogFields
	if cc.CompanyID != uuid.Nil {
		f.company = cc.CompanyID.String()
	}
	if upload != uuid.Nil {
		f.upload = upload.String()
	}
	f.requestID = chimw.GetReqID(r.Context())
	if err == nil {
		return f
	}
	f.err = redactURLs(err.Error())
	var api interface{ ErrorCode() string }
	if errors.As(err, &api) {
		f.awsCode = api.ErrorCode()
	}
	var status interface{ HTTPStatusCode() int }
	if errors.As(err, &status) {
		f.httpStatus = status.HTTPStatusCode()
	}
	var request interface{ ServiceRequestID() string }
	if errors.As(err, &request) {
		f.awsRequestID = request.ServiceRequestID()
	}
	var pg interface{ SQLState() string }
	if errors.As(err, &pg) {
		f.sqlState = pg.SQLState()
	}
	return f
}

var urlPattern = regexp.MustCompile(`(?i)\b(https?)://(?:[^/\s"'?#@]*@)?([^/\s"'?#]+)[^\s"']*`)

// redactURLs replaces every http(s) URL in s by its scheme and host: user
// info, paths and query strings (presigned signatures, credentials, tokens)
// are dropped.
func redactURLs(s string) string {
	return arnPattern.ReplaceAllString(urlPattern.ReplaceAllString(s, "$1://$2"), "arn:$1:$2:[redacted]")
}

// arnPattern matches an AWS ARN (S3 AccessDenied names the object as
// arn:aws:s3:::bucket/key and the caller as arn:aws:sts::account:...): only
// the partition and service survive, never the bucket, key, account or role.
var arnPattern = regexp.MustCompile(`\barn:(aws[\w-]*):([\w-]+):[^\s"']*`)
