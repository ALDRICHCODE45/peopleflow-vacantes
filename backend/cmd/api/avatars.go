package main

import (
	avatarshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/avatars/infrastructure/http"
	avatarspostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/avatars/infrastructure/postgres"
	"github.com/jackc/pgx/v5/pgxpool"
)

// newAvatarsHandler composes the faces of the members (avatars-v1).
func newAvatarsHandler(pool *pgxpool.Pool) *avatarshttp.Handler {
	return avatarshttp.NewHandler(avatarspostgres.NewStore(pool))
}
