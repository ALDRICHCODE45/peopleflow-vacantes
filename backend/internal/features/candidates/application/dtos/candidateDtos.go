// Package dtos defines the input shapes the candidates HTTP boundary hands
// to the application layer. Values stay as raw strings/primitives so the
// use case owns parsing and validation through the domain VOs.
package dtos

import (
	"encoding/json"
	geo "github.com/aldrichcode45/peopleflow-vacantes/internal/features/geo/application"
)

// UpsertMyProfileDto is the PUT /me/profile body. PUT has full-replacement
// semantics: every client-owned field is optional on the wire, and an
// omitted or JSON-null nullable field is persisted as SQL NULL. Skills is
// normalized (lowercase, trimmed, deduped) inside the use case. The
// reserved cv_s3_key column has no DTO field: it is not client-assertable.
type UpsertMyProfileDto struct {
	Phone             *string
	LinkedInURL       *string
	PortfolioURL      *string
	ProfessionalTitle *string
	CurrentCompany    *string
	YearsOfExperience json.RawMessage
	Seniority         json.RawMessage
	Education         json.RawMessage
	ProfileSummary    *string

	Location *geo.LocationInput

	Skills []string

	CurrentSalaryGross   *int
	CurrentSalaryNet     *int
	ExpectedSalary       *int
	SalaryCurrency       *string
	ExpectedSalaryPeriod *string // validated by valueobjects.ParseSalaryPeriod
	ExpectedSalaryBasis  *string // validated by valueobjects.ParseSalaryBasis
}

// LanguageDto is a single language entry on PUT /me/profile/languages. The
// Level is a raw string the use case validates via valueobjects.ParseCefrLevel.
type LanguageDto struct {
	Name  string
	Level string
}

// ReplaceMyLanguagesDto is the PUT /me/profile/languages body. The full
// list replaces the stored rows atomically; an empty Languages slice
// clears the user's languages.
type ReplaceMyLanguagesDto struct {
	Languages    []LanguageDto
	RawLanguages json.RawMessage
}
