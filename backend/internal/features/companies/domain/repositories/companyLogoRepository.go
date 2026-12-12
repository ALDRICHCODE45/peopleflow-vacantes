package repositories

import (
	"context"
	"time"

	auditentities "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/google/uuid"
)

// CompanyLogoWriter persists the company logo chosen among the company's site
// media (odd/tasks/company-logo-upload.md S5-S7). It is a separate port so the
// broad CompanyRepository and its test doubles stay unchanged.
//
// Both methods lock the live company row, write nothing when the request does
// not change the stored pair (idempotent: no UPDATE, no audit row), and
// otherwise write logo_media_id and logo_url in one UPDATE and append the
// supplied CompanyUpdated event in the same transaction (fail closed).
//
//   - SetCompanyLogo returns ErrCompanyLogoMediaInvalid unless mediaID is a
//     site media of kind `logo` owned by companyID, and the row's updated_at
//     (unchanged on a no-op) on success.
//   - ClearCompanyLogo sets both columns to NULL; a company with neither set is
//     a no-op.
//
// A tombstoned or unknown company returns entities.ErrCompanyNotFound.
type CompanyLogoWriter interface {
	SetCompanyLogo(ctx context.Context, companyID, mediaID uuid.UUID, logoURL string, event auditentities.AuditEvent) (time.Time, error)
	ClearCompanyLogo(ctx context.Context, companyID uuid.UUID, event auditentities.AuditEvent) error
}
