// Package postgres keeps the faces of the members (user_avatars).
package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/avatars/application"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Store implements application.Store.
type Store struct{ q *db.Queries }

func NewStore(pool *pgxpool.Pool) *Store { return &Store{q: db.New(pool)} }

// Mine is one's own face, or nil.
func (s *Store) Mine(ctx context.Context, user uuid.UUID) (*application.Mine, error) {
	row, err := s.q.GetUserAvatar(ctx, user)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get avatar: %w", err)
	}
	return &application.Mine{Look: application.Look{Background: row.Background, Face: word(row.Face), Version: word(row.Version)}, Recipe: row.Recipe}, nil
}

// People are the faces of the company.
func (s *Store) People(ctx context.Context, company uuid.UUID) ([]application.Person, error) {
	rows, err := s.q.ListCompanyAvatars(ctx, company)
	if err != nil {
		return nil, fmt.Errorf("list avatars: %w", err)
	}
	out := make([]application.Person, len(rows))
	for i, r := range rows {
		var name *string
		if !r.Namesake {
			name = &r.FullName
		}
		out[i] = application.Person{UserID: r.UserID, Name: name, Look: application.Look{Background: r.Background, Face: word(r.Face), Version: word(r.Version)}}
	}
	return out, nil
}

// Picture is the one somebody of the company made.
func (s *Store) Picture(ctx context.Context, company, user uuid.UUID) ([]byte, string, error) {
	row, err := s.q.GetCompanyAvatarPicture(ctx, db.GetCompanyAvatarPictureParams{CompanyID: company, UserID: user})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, "", application.ErrNotFound
	}
	if err != nil {
		return nil, "", fmt.Errorf("get avatar picture: %w", err)
	}
	return row.Picture, row.Version.String, nil
}

// Put keeps a face in place of the one before.
func (s *Store) Put(ctx context.Context, user uuid.UUID, a application.Avatar) error {
	if err := s.q.UpsertUserAvatar(ctx, db.UpsertUserAvatarParams{UserID: user, Background: a.Background, Face: text(a.Face), Recipe: a.Recipe, Picture: a.Picture, Version: text(a.Version)}); err != nil {
		return fmt.Errorf("put avatar: %w", err)
	}
	return nil
}

// Delete goes back to the initials.
func (s *Store) Delete(ctx context.Context, user uuid.UUID) error {
	if err := s.q.DeleteUserAvatar(ctx, user); err != nil {
		return fmt.Errorf("delete avatar: %w", err)
	}
	return nil
}

func word(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	return &t.String
}

func text(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}
