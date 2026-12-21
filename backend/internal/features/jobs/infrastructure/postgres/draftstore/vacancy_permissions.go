package draftstore

import (
	"context"
	"fmt"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/vacancypermissions"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var _ vacancypermissions.Reader = (*Store)(nil)

// VacancyPermissions answers GET /v2/me/company/vacancy-permissions
// (docs/contracts/vacancy-permissions-v1.md). One statement selects, among ids,
// the schema-2 drafts of the session company the actor may manage: the shared
// visibleV2Drafts scope, i.e. authorized() (owner, or an active tramo). Ids of
// another company, unknown ids, legacy jobs ids (never a job_drafts row) and
// schema-1 drafts simply do not match. Each match's allowed_actions comes from
// readLifecycle, the very view GET V/lifecycle renders, so the two cannot
// drift. Everything runs in one REPEATABLE READ snapshot after the live gates;
// items come back in the order of ids.
func (s *Store) VacancyPermissions(ctx context.Context, companyID, actorID uuid.UUID, ids []uuid.UUID) ([]vacancypermissions.Item, error) {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead})
	if err != nil {
		return nil, fmt.Errorf("begin vacancy permissions tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	auth, err := s.lockGates(ctx, tx, companyID, actorID)
	if err != nil {
		return nil, err
	}
	rows, err := tx.Query(ctx, `SELECT d.id FROM job_drafts d WHERE `+visibleV2Drafts+` AND d.id = ANY($4::uuid[])`,
		companyID, auth.role == roleOwner, actorID, ids)
	if err != nil {
		return nil, fmt.Errorf("select vacancy permissions: %w", err)
	}
	visible := make(map[uuid.UUID]bool, len(ids))
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, fmt.Errorf("scan vacancy permission: %w", err)
		}
		visible[id] = true
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate vacancy permissions: %w", err)
	}

	items := make([]vacancypermissions.Item, 0, len(visible))
	for _, id := range ids {
		if !visible[id] {
			continue
		}
		view, _, err := readLifecycle(ctx, tx, id)
		if err != nil {
			return nil, err
		}
		items = append(items, vacancypermissions.Item{ID: id, AllowedActions: view.AllowedActions})
	}
	return items, nil
}
