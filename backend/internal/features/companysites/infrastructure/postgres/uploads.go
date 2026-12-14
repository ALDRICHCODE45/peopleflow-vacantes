package postgres

import (
	"context"
	"errors"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/application"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var _ app.UploadStore = (*Store)(nil)

// CreateUpload persists one issued upload and purges the company's uploads
// whose URL expired more than a day ago (completed or not): rows are only
// needed to complete or replay, so they never outlive a day.
func (s *Store) CreateUpload(ctx context.Context, u app.Upload) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, `DELETE FROM company_site_media_uploads WHERE company_id=$1 AND expires_at < now() - interval '1 day'`, u.CompanyID); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `INSERT INTO company_site_media_uploads(id,company_id,created_by,kind,object_key,size,content_type,created_at,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, u.ID, u.CompanyID, u.CreatedBy, u.Kind, u.ObjectKey, u.Size, u.ContentType, u.CreatedAt, u.ExpiresAt); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// FindUpload reads one upload of the company; another company's id is not found.
func (s *Store) FindUpload(ctx context.Context, company, id uuid.UUID) (app.Upload, error) {
	var u app.Upload
	err := s.pool.QueryRow(ctx, `SELECT id,company_id,created_by,kind,object_key,size,content_type,created_at,expires_at,completed_at,media_id FROM company_site_media_uploads WHERE id=$1 AND company_id=$2`, id, company).Scan(&u.ID, &u.CompanyID, &u.CreatedBy, &u.Kind, &u.ObjectKey, &u.Size, &u.ContentType, &u.CreatedAt, &u.ExpiresAt, &u.CompletedAt, &u.MediaID)
	if errors.Is(err, pgx.ErrNoRows) {
		err = app.ErrUploadNotFound
	}
	return u, err
}

// CompleteUpload mirrors InsertMediaStream: a completion check (replay wins
// over the quota), a quota pre-check, the upload of the validated spool (put)
// before the transaction, then the row under the company lock and quota, and
// the upload marked completed in the same transaction. A concurrent completion
// that committed first turns this one into *UploadCompleted (its stored object
// is deleted with the rollback).
func (s *Store) CompleteUpload(ctx context.Context, company, user, upload uuid.UUID, m app.StoredMedia, size int64, put func(context.Context) (string, error), storage app.Storage) (app.StoredMedia, error) {
	// Completion first: a request that lost the race replays the winner even
	// when the winner's row filled the quota.
	var winner *uuid.UUID
	err := s.pool.QueryRow(ctx, `SELECT media_id FROM company_site_media_uploads WHERE id=$1 AND company_id=$2`, upload, company).Scan(&winner)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return m, app.ErrUploadNotFound
	case err != nil:
		return m, err
	case winner != nil:
		return m, &app.UploadCompleted{MediaID: *winner}
	}
	var count int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM company_site_media WHERE company_id=$1`, company).Scan(&count); err != nil {
		return m, err
	}
	if count >= maxMediaPerCompany {
		return m, app.ErrMediaLimit
	}
	key, err := put(ctx)
	if err != nil {
		return m, err
	}
	return s.insertMedia(ctx, company, user, m, size, storage, key, nil, func(ctx context.Context, tx pgx.Tx, media uuid.UUID) error {
		tag, err := tx.Exec(ctx, `UPDATE company_site_media_uploads SET completed_at=now(), media_id=$3 WHERE id=$1 AND company_id=$2 AND completed_at IS NULL`, upload, company, media)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 1 {
			return nil
		}
		var winner *uuid.UUID
		err = tx.QueryRow(ctx, `SELECT media_id FROM company_site_media_uploads WHERE id=$1 AND company_id=$2`, upload, company).Scan(&winner)
		switch {
		case errors.Is(err, pgx.ErrNoRows) || err == nil && winner == nil:
			return app.ErrUploadNotFound
		case err != nil:
			return err
		}
		return &app.UploadCompleted{MediaID: *winner}
	})
}
