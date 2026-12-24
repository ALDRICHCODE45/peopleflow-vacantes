package valueobjects

import (
	"errors"
	"net/url"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

var (
	// ErrCompanyURLInvalid is returned when a profile URL is not an absolute web address.
	ErrCompanyURLInvalid = errors.New("la URL de la compañía no es válida")
	// ErrCompanyURLTooLong is returned when a profile URL exceeds 2048 characters.
	ErrCompanyURLTooLong = errors.New("la URL de la compañía no puede exceder 2048 caracteres")
)

const companyURLMaxLen = 2048

// ValidateCompanyLinkURL accepts an absolute http(s) URL with a host and no
// credentials, whitespace or backslashes. http stays valid because the sign-up
// form keeps it when the person types it.
func ValidateCompanyLinkURL(raw string) error {
	return validateCompanyURL(raw, "https", "http")
}

// ValidateCompanyImageURL is the link rule restricted to https: images are
// embedded in https pages and the public catalog hides an http logo.
func ValidateCompanyImageURL(raw string) error {
	return validateCompanyURL(raw, "https")
}

func validateCompanyURL(raw string, schemes ...string) error {
	if utf8.RuneCountInString(raw) > companyURLMaxLen {
		return ErrCompanyURLTooLong
	}
	if !utf8.ValidString(raw) || strings.ContainsFunc(raw, func(r rune) bool { return r == '\\' || unicode.IsSpace(r) || unicode.IsControl(r) }) {
		return ErrCompanyURLInvalid
	}
	scheme, rest, found := strings.Cut(raw, "://")
	if !found {
		return ErrCompanyURLInvalid
	}
	// Only the authority is parsed: url.Parse refuses paths browsers accept,
	// such as a literal "%".
	authority := rest
	if end := strings.IndexAny(rest, "/?#"); end >= 0 {
		authority = rest[:end]
	}
	parsed, err := url.Parse(scheme + "://" + authority)
	if err != nil || parsed.Hostname() == "" || parsed.User != nil {
		return ErrCompanyURLInvalid
	}
	if port := parsed.Port(); port != "" {
		if _, err := strconv.ParseUint(port, 10, 16); err != nil {
			return ErrCompanyURLInvalid
		}
	}
	for _, allowed := range schemes {
		if parsed.Scheme == allowed {
			return nil
		}
	}
	return ErrCompanyURLInvalid
}
