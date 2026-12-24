package usecases

import (
	"errors"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/valueobjects"
)

// CompanyURLIssue names one rejected profile URL by its wire field.
// Code is "invalid" or "too_long".
type CompanyURLIssue struct {
	Field string
	Code  string
}

// CompanyURLsError lists every rejected profile URL of one write, in wire order.
type CompanyURLsError struct {
	Issues []CompanyURLIssue
}

func (e *CompanyURLsError) Error() string { return "invalid company profile URLs" }

// companyURLs holds the URLs one write sets; nil means absent or cleared.
type companyURLs struct {
	website, logo, linkedIn, instagram, facebook, twitter, cover *string
}

// validateCompanyURLs is the single rule for create and update.
func validateCompanyURLs(urls companyURLs) error {
	link, image := valueobjects.ValidateCompanyLinkURL, valueobjects.ValidateCompanyImageURL
	var issues []CompanyURLIssue
	for _, item := range []struct {
		field    string
		value    *string
		validate func(string) error
	}{
		{"website", urls.website, link},
		{"logo_url", urls.logo, image},
		{"linkedin_url", urls.linkedIn, link},
		{"instagram_url", urls.instagram, link},
		{"facebook_url", urls.facebook, link},
		{"twitter_url", urls.twitter, link},
		{"cover_image_url", urls.cover, image},
	} {
		if item.value == nil {
			continue
		}
		if err := item.validate(*item.value); err != nil {
			code := "invalid"
			if errors.Is(err, valueobjects.ErrCompanyURLTooLong) {
				code = "too_long"
			}
			issues = append(issues, CompanyURLIssue{Field: item.field, Code: code})
		}
	}
	if issues == nil {
		return nil
	}
	return &CompanyURLsError{Issues: issues}
}
