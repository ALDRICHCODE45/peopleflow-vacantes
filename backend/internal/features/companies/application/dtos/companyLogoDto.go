package dtos

import "time"

// CompanyLogoDto is the 200 body of PUT /v2/me/company/logo
// (odd/tasks/company-logo-upload.md S5): the absolute logo URL every reader
// renders, the chosen site media id and the company's new updated_at (the
// PATCH /me/company CAS token; unchanged when the request was a no-op).
type CompanyLogoDto struct {
	LogoURL     string    `json:"logo_url"`
	LogoMediaID string    `json:"logo_media_id"`
	UpdatedAt   time.Time `json:"updated_at"`
}
