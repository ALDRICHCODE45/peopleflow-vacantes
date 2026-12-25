package draftstore

import (
	"context"
	"errors"
	"fmt"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/drafts"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// MovementContext reuses the live draft gates and validated configuration in the
// caller's transaction. The parent lock serializes movement with intake and
// authoring saves (including headcount changes), before any process/item locks.
func (s *Store) MovementContext(ctx context.Context, tx pgx.Tx, company, actor, id uuid.UUID) (pipelineconfig.Configuration, *int64, error) {
	if err := s.authorizePipeline(ctx, tx, company, actor, id, true); err != nil {
		return pipelineconfig.Configuration{}, nil, err
	}
	return movementConfiguration(ctx, tx, id)
}

// SystemMovementContext holds the vacancy as MovementContext does, for a write that belongs to no member of the team.
func (s *Store) SystemMovementContext(ctx context.Context, tx pgx.Tx, company, id uuid.UUID) (pipelineconfig.Configuration, *int64, error) {
	var found uuid.UUID
	err := tx.QueryRow(ctx, `SELECT id FROM job_drafts WHERE id=$1 AND company_id=$2 FOR UPDATE`, id, company).Scan(&found)
	if errors.Is(err, pgx.ErrNoRows) {
		return pipelineconfig.Configuration{}, nil, drafts.ErrNotFound
	}
	if err != nil {
		return pipelineconfig.Configuration{}, nil, fmt.Errorf("lock vacancy: %w", err)
	}
	return movementConfiguration(ctx, tx, id)
}

func movementConfiguration(ctx context.Context, tx pgx.Tx, id uuid.UUID) (pipelineconfig.Configuration, *int64, error) {
	c, _, err := readPipeline(ctx, tx, id)
	if err != nil {
		return c, nil, err
	}
	management, _, err := readManagement(ctx, tx, id)
	return c, management.HiringHeadcount, err
}
