package valueobjects

import (
	"errors"
	"strings"
	"testing"
)

func TestValidateCompanyLinkURL(t *testing.T) {
	atLimit := "https://acme.com/" + strings.Repeat("a", 2048-len("https://acme.com/"))
	tests := []struct {
		name string
		raw  string
		want error
	}{
		{"https", "https://acme.com", nil},
		{"http, which the sign-up form keeps when typed", "http://acme.com", nil},
		{"uppercase scheme", "HTTPS://acme.com", nil},
		{"IPv6 host with port", "https://[::1]:8443/x", nil},
		{"path, query and fragment", "https://www.acme.com.mx:8443/a%20b?q=1#x", nil},
		{"international host", "https://peñafiel.mx/niñez", nil},
		{"literal percent, which browsers accept", "https://acme.com/100%", nil},
		{"2048 characters", atLimit, nil},
		{"2049 characters", atLimit + "a", ErrCompanyURLTooLong},
		{"empty", "", ErrCompanyURLInvalid},
		{"no scheme", "acme.com", ErrCompanyURLInvalid},
		{"scheme-relative", "//acme.com", ErrCompanyURLInvalid},
		{"javascript", "javascript:alert(1)", ErrCompanyURLInvalid},
		{"javascript with an authority", "javascript://acme.com/%0aalert(1)", ErrCompanyURLInvalid},
		{"data", "data:text/html,x", ErrCompanyURLInvalid},
		{"no host", "https://", ErrCompanyURLInvalid},
		{"port without host", "https://:443/x", ErrCompanyURLInvalid},
		{"opaque", "https:acme.com", ErrCompanyURLInvalid},
		{"credentials", "https://user:pass@acme.com", ErrCompanyURLInvalid},
		{"empty credentials", "https://@acme.com", ErrCompanyURLInvalid},
		{"port out of range", "https://acme.com:65536", ErrCompanyURLInvalid},
		{"surrounding space", " https://acme.com ", ErrCompanyURLInvalid},
		{"inner space", "https://acme.com/a b", ErrCompanyURLInvalid},
		{"line break", "https://acme.com/\nx", ErrCompanyURLInvalid},
		{"backslash before the path", `https://acme.com\@evil.test`, ErrCompanyURLInvalid},
		{"shell-escaped query, as once stored for a real logo", `https://img.acme.com/logo.jpg\?semt\=ais`, ErrCompanyURLInvalid},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if err := ValidateCompanyLinkURL(tc.raw); !errors.Is(err, tc.want) {
				t.Fatalf("ValidateCompanyLinkURL(%q) = %v, want %v", tc.raw, err, tc.want)
			}
		})
	}
}

// Images are embedded in https pages and the public catalog already hides an
// http logo, so an http image is refused instead of being stored unseen.
func TestValidateCompanyImageURL(t *testing.T) {
	if err := ValidateCompanyImageURL("https://acme.com/logo.png"); err != nil {
		t.Fatalf("https image: %v", err)
	}
	for _, raw := range []string{"http://acme.com/logo.png", "javascript:alert(1)", ""} {
		if err := ValidateCompanyImageURL(raw); !errors.Is(err, ErrCompanyURLInvalid) {
			t.Errorf("ValidateCompanyImageURL(%q) = %v, want ErrCompanyURLInvalid", raw, err)
		}
	}
}
