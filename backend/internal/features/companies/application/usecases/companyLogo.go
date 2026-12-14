// Package usecases (companies): the company logo use cases behind
// PUT/DELETE /v2/me/company/logo (odd/tasks/company-logo-upload.md S5-S6).
package usecases

import (
	"context"
	"errors"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/application/dtos"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/repositories"
	"github.com/google/uuid"
)

// ErrCompanyLogoUnavailable means APP_BASE_URL is unset or not an absolute
// http(s) origin, so no absolute logo URL can be built. PUT fails closed with
// 503 before any read or write; DELETE does not need it.
var ErrCompanyLogoUnavailable = errors.New("company logo unavailable")

// logoMediaPath is the frontend route that proxies the public site media
// (GET /v2/company-sites/media/{id}); APP_BASE_URL is the frontend origin.
const logoMediaPath = "/media/sitios/"

var errLogoWriterMissing = errors.New("company logo writer not configured")

// WithLogo wires the logo writer and the validated APP_BASE_URL origin
// (runtime/config.LoadAppBaseURL; empty when unset or invalid).
func (s *CompanyService) WithLogo(writer repositories.CompanyLogoWriter, baseURL string) *CompanyService {
	s.logoWriter = writer
	s.logoBaseURL = baseURL
	return s
}

// SetCompanyLogo makes a logo site media of the caller's company its logo:
// logo_url = APP_BASE_URL + "/media/sitios/" + media id. Order: zero actor →
// ErrMissingActorIdentity; no base URL → ErrCompanyLogoUnavailable; nil media
// → ErrCompanyLogoMediaInvalid; then the writer checks ownership + kind and
// writes. The CompanyUpdated event carries no profile values (empty metadata).
func (s *CompanyService) SetCompanyLogo(ctx context.Context, companyID, userID, mediaID uuid.UUID) (*dtos.CompanyLogoDto, error) {
	if userID == uuid.Nil {
		return nil, ErrMissingActorIdentity
	}
	if s.logoWriter == nil {
		return nil, errLogoWriterMissing
	}
	if s.logoBaseURL == "" {
		return nil, ErrCompanyLogoUnavailable
	}
	if mediaID == uuid.Nil {
		return nil, entities.ErrCompanyLogoMediaInvalid
	}
	url := s.logoBaseURL + logoMediaPath + mediaID.String()
	eventID, _ := uuid.NewV7()
	updatedAt, err := s.logoWriter.SetCompanyLogo(ctx, companyID, mediaID, url, newCompanyUpdatedEvent(eventID, companyID, userID))
	if err != nil {
		return nil, err
	}
	return &dtos.CompanyLogoDto{LogoURL: url, LogoMediaID: mediaID.String(), UpdatedAt: updatedAt.UTC()}, nil
}

// ClearCompanyLogo clears logo_media_id and logo_url (also a logo_url written
// through PATCH /me/company). Idempotent; audited like SetCompanyLogo.
func (s *CompanyService) ClearCompanyLogo(ctx context.Context, companyID, userID uuid.UUID) error {
	if userID == uuid.Nil {
		return ErrMissingActorIdentity
	}
	if s.logoWriter == nil {
		return errLogoWriterMissing
	}
	eventID, _ := uuid.NewV7()
	return s.logoWriter.ClearCompanyLogo(ctx, companyID, newCompanyUpdatedEvent(eventID, companyID, userID))
}
