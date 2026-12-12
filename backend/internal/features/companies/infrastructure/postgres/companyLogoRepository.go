package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	auditentities "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/repositories"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
)

var _ repositories.CompanyLogoWriter = (*CompanyRepository)(nil)

// SetCompanyLogo (odd/tasks/company-logo-upload.md S5): in one transaction it
// locks the live company row, checks the media is a `logo` of this company
// (SQL on company_site_media — the companysites feature is not imported), and
// unless the stored pair already matches writes logo_media_id + logo_url in one
// UPDATE and appends the event before commit.
func (r *CompanyRepository) SetCompanyLogo(ctx context.Context, companyID, mediaID uuid.UUID, logoURL string, event auditentities.AuditEvent) (time.Time, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return time.Time{}, err
	}
	defer tx.Rollback(ctx)
	q := db.New(tx)
	current, err := lockCompanyLogo(ctx, q, companyID)
	if err != nil {
		return time.Time{}, err
	}
	isLogo, err := q.IsCompanyLogoMedia(ctx, db.IsCompanyLogoMediaParams{MediaID: mediaID, CompanyID: companyID})
	if err != nil {
		return time.Time{}, err
	}
	if !isLogo {
		return time.Time{}, entities.ErrCompanyLogoMediaInvalid
	}
	if current.LogoMediaID.Valid && uuid.UUID(current.LogoMediaID.Bytes) == mediaID && current.LogoUrl.Valid && current.LogoUrl.String == logoURL {
		return current.UpdatedAt.Time, nil
	}
	updatedAt, err := r.writeCompanyLogo(ctx, tx, companyID, pgtype.UUID{Bytes: mediaID, Valid: true}, pgtype.Text{String: logoURL, Valid: true}, event)
	if err != nil {
		return time.Time{}, err
	}
	return updatedAt, nil
}

// ClearCompanyLogo (S6) sets both columns to NULL; already clear is a no-op.
func (r *CompanyRepository) ClearCompanyLogo(ctx context.Context, companyID uuid.UUID, event auditentities.AuditEvent) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	current, err := lockCompanyLogo(ctx, db.New(tx), companyID)
	if err != nil {
		return err
	}
	if !current.LogoMediaID.Valid && !current.LogoUrl.Valid {
		return nil
	}
	_, err = r.writeCompanyLogo(ctx, tx, companyID, pgtype.UUID{}, pgtype.Text{}, event)
	return err
}

func lockCompanyLogo(ctx context.Context, q *db.Queries, companyID uuid.UUID) (db.LockCompanyLogoRow, error) {
	row, err := q.LockCompanyLogo(ctx, companyID)
	if errors.Is(err, pgx.ErrNoRows) {
		return row, entities.ErrCompanyNotFound
	}
	return row, err
}

// writeCompanyLogo runs the single UPDATE, appends the audit event in the same
// transaction (fail closed) and commits.
func (r *CompanyRepository) writeCompanyLogo(ctx context.Context, tx pgx.Tx, companyID uuid.UUID, mediaID pgtype.UUID, logoURL pgtype.Text, event auditentities.AuditEvent) (time.Time, error) {
	updatedAt, err := db.New(tx).SetCompanyLogo(ctx, db.SetCompanyLogoParams{LogoMediaID: mediaID, LogoUrl: logoURL, CompanyID: companyID})
	if err != nil {
		var pgErr *pgconn.PgError
		// The media row vanished after the check (no delete path today).
		if errors.As(err, &pgErr) && pgErr.Code == "23503" && pgErr.ConstraintName == "companies_logo_media_id_fkey" {
			return time.Time{}, entities.ErrCompanyLogoMediaInvalid
		}
		return time.Time{}, err
	}
	// The audit row belongs to the company this write changed (audit-log-v1 §1).
	event.CompanyID = &companyID
	if err := r.audit.Append(ctx, tx, event); err != nil {
		return time.Time{}, fmt.Errorf("co-write audit: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return time.Time{}, err
	}
	return updatedAt.Time, nil
}
