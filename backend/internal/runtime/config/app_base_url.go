package config

import (
	"errors"
	"strings"
)

// LoadAppBaseURL reads APP_BASE_URL (the frontend origin) for the absolute
// company logo URL (odd/tasks/company-logo-upload.md S5). The rules match the
// notifications reading: an absolute origin without credentials, path, query
// or fragment, https only when APP_ENV=production; a trailing slash is trimmed.
//
// It is optional at startup: the caller logs the error and passes an empty
// origin, so only PUT /v2/me/company/logo fails closed (503). The error is a
// static message; the value is never echoed.
func LoadAppBaseURL(getenv func(string) string) (string, error) {
	production := strings.EqualFold(getenv("APP_ENV"), "production")
	base, err := parseHTTPURL(getenv(EnvAppBaseURL), production, true)
	if err != nil {
		return "", errors.New(EnvAppBaseURL + " must be an absolute " + err.Error() + " origin without credentials, path, query or fragment")
	}
	return base, nil
}
