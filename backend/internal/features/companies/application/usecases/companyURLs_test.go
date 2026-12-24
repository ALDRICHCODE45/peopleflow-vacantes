package usecases

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/application/dtos"
	sharedvalueobjects "github.com/aldrichcode45/peopleflow-vacantes/internal/shared/valueobjects"
	"github.com/google/uuid"
)

func setURL(value string) sharedvalueobjects.Optional[string] {
	return sharedvalueobjects.Optional[string]{Set: true, Valid: true, Value: value}
}

func TestUpdateCompany_RejectsInvalidProfileURLs(t *testing.T) {
	const bad = "javascript:alert(1)"
	long := "https://acme.com/" + strings.Repeat("a", 2048)
	invalid := func(fields ...string) []CompanyURLIssue {
		var out []CompanyURLIssue
		for _, field := range fields {
			out = append(out, CompanyURLIssue{Field: field, Code: "invalid"})
		}
		return out
	}
	tests := []struct {
		name string
		in   dtos.UpdateCompanyDto
		want []CompanyURLIssue
	}{
		{"website", dtos.UpdateCompanyDto{Website: setURL(bad)}, invalid("website")},
		{"logo", dtos.UpdateCompanyDto{LogoURL: setURL(bad)}, invalid("logo_url")},
		{"http logo", dtos.UpdateCompanyDto{LogoURL: setURL("http://acme.com/l.png")}, invalid("logo_url")},
		{"linkedin", dtos.UpdateCompanyDto{LinkedInURL: setURL(bad)}, invalid("linkedin_url")},
		{"instagram", dtos.UpdateCompanyDto{InstagramURL: setURL(bad)}, invalid("instagram_url")},
		{"facebook", dtos.UpdateCompanyDto{FacebookURL: setURL(bad)}, invalid("facebook_url")},
		{"twitter", dtos.UpdateCompanyDto{TwitterURL: setURL(bad)}, invalid("twitter_url")},
		{"cover", dtos.UpdateCompanyDto{CoverImageURL: setURL(bad)}, invalid("cover_image_url")},
		{"http cover", dtos.UpdateCompanyDto{CoverImageURL: setURL("http://acme.com/c.png")}, invalid("cover_image_url")},
		{"empty string is not a clear", dtos.UpdateCompanyDto{Website: setURL("")}, invalid("website")},
		{"too long", dtos.UpdateCompanyDto{Website: setURL(long)}, []CompanyURLIssue{{Field: "website", Code: "too_long"}}},
		{"every issue, in order", dtos.UpdateCompanyDto{CoverImageURL: setURL(bad), Website: setURL(bad), TwitterURL: setURL("https://x.com/acme")}, invalid("website", "cover_image_url")},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			id, at := uuid.New(), time.Date(2026, 2, 1, 10, 0, 0, 0, time.UTC)
			repo := &stubUpdateRepo{getForUpdateOut: makeStoredCompany(t, id, at)}
			_, err := NewCompanyService(repo).UpdateCompany(context.Background(), id, uuid.New(), tc.in, at)
			var got *CompanyURLsError
			if !errors.As(err, &got) {
				t.Fatalf("want CompanyURLsError, got %v", err)
			}
			if !reflect.DeepEqual(got.Issues, tc.want) {
				t.Errorf("issues = %+v, want %+v", got.Issues, tc.want)
			}
			if repo.updateCalls != 0 {
				t.Errorf("rejected URLs reached the repository %d times", repo.updateCalls)
			}
		})
	}
}

func TestUpdateCompany_KeepsValidAndClearedProfileURLs(t *testing.T) {
	id, at := uuid.New(), time.Date(2026, 2, 1, 10, 0, 0, 0, time.UTC)
	row := makeStoredCompany(t, id, at)
	repo := &sequentialSuccessRepo{preUpdate: row, postUpdate: row}
	in := dtos.UpdateCompanyDto{
		Website:      setURL("http://acme.com"),
		LogoURL:      setURL("https://acme.com/logo.png"),
		LinkedInURL:  setURL("https://linkedin.com/company/acme"),
		InstagramURL: sharedvalueobjects.Optional[string]{Set: true},
	}
	if _, err := NewCompanyService(repo).UpdateCompany(context.Background(), id, uuid.New(), in, at); err != nil {
		t.Fatalf("UpdateCompany: %v", err)
	}
	patch := repo.capturedPatchFn()
	if patch.Website != in.Website || patch.LogoURL != in.LogoURL || patch.LinkedInURL != in.LinkedInURL || patch.InstagramURL != in.InstagramURL {
		t.Errorf("URLs changed on the way to the repository: %+v", patch)
	}
	if patch.FacebookURL.Set || patch.TwitterURL.Set || patch.CoverImageURL.Set {
		t.Errorf("absent URLs were set: %+v", patch)
	}
}

func TestCreateCompany_RejectsInvalidProfileURLs(t *testing.T) {
	bad, httpImage, ok := "javascript:alert(1)", "http://acme.com/x.png", "http://acme.com"
	base := dtos.CreateCompanyDto{Name: "Acme SA de CV", Rfc: "AAA010101AAA", IndustryID: "tech"}

	in := base
	in.Website, in.LogoURL, in.LinkedInURL, in.InstagramURL = &bad, &httpImage, &bad, &bad
	in.FacebookURL, in.TwitterURL, in.CoverImageURL = &bad, &bad, &httpImage
	repo := &stubCompanyRepository{}
	_, err := NewCompanyService(repo).CreateCompany(context.Background(), in)
	var got *CompanyURLsError
	if !errors.As(err, &got) {
		t.Fatalf("want CompanyURLsError, got %v", err)
	}
	var fields []string
	for _, issue := range got.Issues {
		fields = append(fields, issue.Field+":"+issue.Code)
	}
	want := "website:invalid logo_url:invalid linkedin_url:invalid instagram_url:invalid facebook_url:invalid twitter_url:invalid cover_image_url:invalid"
	if strings.Join(fields, " ") != want {
		t.Errorf("issues = %v, want %s", fields, want)
	}
	if repo.saved != nil {
		t.Error("a company with invalid URLs was saved")
	}

	// The sign-up form sends http:// when the person types it.
	in = base
	in.Website = &ok
	if _, err := NewCompanyService(repo).CreateCompany(context.Background(), in); err != nil || repo.saved == nil {
		t.Fatalf("http website: err=%v saved=%v", err, repo.saved)
	}
}
