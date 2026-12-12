package s3

import (
	"errors"
	"regexp"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/application"
	"github.com/aws/smithy-go"
)

// providerError is a direct-upload storage failure: errors.Is matches
// app.ErrStorageUnavailable (callers still answer 500), while the provider
// cause stays reachable with errors.As (smithy.APIError, the SDK's
// *awshttp.ResponseError) for the server log. Its message names the S3
// operation and carries the cause's text (operation, HTTP status, request id,
// AWS error code and message) with every URL cut to scheme://host and every
// ARN cut to partition and service, so no query string, presigned signature,
// credential, account, role or object key is printed.
type providerError struct {
	op    string
	cause error
}

func (e *providerError) Error() string {
	return app.ErrStorageUnavailable.Error() + ": " + e.op + ": " + redactURLs(e.cause.Error())
}

func (e *providerError) Unwrap() []error { return []error{app.ErrStorageUnavailable, e.cause} }

// unavailable wraps a provider error of op as ErrStorageUnavailable, keeping it.
func unavailable(op string, err error) error { return &providerError{op: op, cause: err} }

// pendingError maps a HeadObject/GetObject/DeleteObject failure: a missing
// object is app.ErrMediaNotFound, anything else unavailable(op, err).
func pendingError(op string, err error) error {
	var api smithy.APIError
	if errors.As(err, &api) && (api.ErrorCode() == "NoSuchKey" || api.ErrorCode() == "NotFound") {
		return app.ErrMediaNotFound
	}
	return unavailable(op, err)
}

var urlPattern = regexp.MustCompile(`(?i)\b(https?)://(?:[^/\s"'?#@]*@)?([^/\s"'?#]+)[^\s"']*`)

// redactURLs replaces every http(s) URL in s by its scheme and host: user
// info, paths, query strings (presigned signatures, credentials, tokens) are dropped.
func redactURLs(s string) string {
	return arnPattern.ReplaceAllString(urlPattern.ReplaceAllString(s, "$1://$2"), "arn:$1:$2:[redacted]")
}

// arnPattern cuts AWS ARNs (object, bucket, account, role) to partition and service.
var arnPattern = regexp.MustCompile(`\barn:(aws[\w-]*):([\w-]+):[^\s"']*`)
