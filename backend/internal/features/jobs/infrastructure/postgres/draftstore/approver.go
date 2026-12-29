package draftstore

import (
	"context"
	"errors"
	"fmt"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// ApproverView is what GET /job-drafts/{id}/approver answers (column-questions-v1 §2.2).
type ApproverView struct {
	Version   int64            `json:"version"`
	Approver  *ApproverPerson  `json:"approver"`
	CanAnswer bool             `json:"can_answer"`
	Suggested *ApproverPerson  `json:"suggested"`
	Options   []ApproverOption `json:"options"`
}

type ApproverPerson struct {
	ID       uuid.UUID `json:"id"`
	FullName string    `json:"full_name"`
}

type ApproverOption struct {
	ID       uuid.UUID `json:"id"`
	FullName string    `json:"full_name"`
	Role     string    `json:"role"`
}

// GetApprover is read by whoever can open the vacancy.
func (s *Store) GetApprover(ctx context.Context, company, actor, id uuid.UUID) (ApproverView, error) {
	var out ApproverView
	err := s.withinDraft(ctx, company, actor, id, false, func(tx pgx.Tx) error {
		var err error
		out, err = readApprover(ctx, tx, company, id)
		return err
	})
	return out, err
}

// PutApprover chooses somebody of the company, or nobody, without adding them to the team of the vacancy (E3).
func (s *Store) PutApprover(ctx context.Context, company, actor, id uuid.UUID, version int64, userID *uuid.UUID) (ApproverView, error) {
	var out ApproverView
	err := s.withinDraft(ctx, company, actor, id, true, func(tx pgx.Tx) error {
		if err := requireActiveProcess(ctx, tx, id); err != nil {
			return err
		}
		current, err := readApprover(ctx, tx, company, id)
		if err != nil {
			return err
		}
		if current.Version != version {
			out = current
			return ErrApproverChanged
		}
		if userID != nil {
			if !isValidApprover(current.Options, *userID) {
				return ErrApproverInvalid
			}
		}
		previousUserID := ""
		if current.Approver != nil {
			previousUserID = current.Approver.ID.String()
		}
		newUserID := ""
		if userID != nil {
			newUserID = userID.String()
		}
		if previousUserID == newUserID {
			out = current
			return nil
		}

		if _, err := tx.Exec(ctx, `INSERT INTO vacancy_approvers (draft_id,user_id,version,chosen_by) VALUES ($1,$2,1,$3)
 ON CONFLICT (draft_id) DO UPDATE SET user_id=EXCLUDED.user_id,version=vacancy_approvers.version+1,chosen_by=EXCLUDED.chosen_by,chosen_at=now()`, id, userID, actor); err != nil {
			return fmt.Errorf("write approver: %w", err)
		}

		metadata := map[string]any{}
		if userID != nil {
			metadata["user_id"] = userID.String()
		}
		if previousUserID != "" {
			metadata["previous_user_id"] = previousUserID
		}
		if err := s.audit.Append(ctx, tx, audit.AuditEvent{
			ID: uuid.Must(uuid.NewV7()), ActorType: audit.ActorTypeUser, ActorID: &actor,
			EventType: audit.EventVacancyApproverChanged, EntityType: audit.EntityJobDraft, EntityID: id,
			CompanyID: &company, VacancyID: &id, StructuredMetadata: metadata,
		}); err != nil {
			return fmt.Errorf("audit approver: %w", err)
		}

		out, err = readApprover(ctx, tx, company, id)
		return err
	})
	return out, err
}

var (
	ErrApproverChanged = errors.New("approver version changed")
	ErrApproverInvalid = errors.New("approver user invalid")
)

func readApprover(ctx context.Context, tx pgx.Tx, company, draft uuid.UUID) (ApproverView, error) {
	var out ApproverView
	var chosen *uuid.UUID
	var name *string
	err := tx.QueryRow(ctx, `SELECT a.version,a.user_id,u.full_name FROM vacancy_approvers a LEFT JOIN users u ON u.id=a.user_id WHERE a.draft_id=$1`, draft).Scan(&out.Version, &chosen, &name)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return out, fmt.Errorf("read approver: %w", err)
	}
	if out.Options, err = readApproverOptions(ctx, tx, company); err != nil {
		return out, err
	}
	if chosen == nil {
		out.Suggested, err = suggestedApprover(ctx, tx, company, draft, out.Options)
		return out, err
	}
	// Whoever left stays named, and the owners answer meanwhile.
	out.Approver, out.CanAnswer = &ApproverPerson{ID: *chosen, FullName: *name}, isValidApprover(out.Options, *chosen)
	return out, nil
}

func readApproverOptions(ctx context.Context, tx pgx.Tx, company uuid.UUID) ([]ApproverOption, error) {
	rows, err := tx.Query(ctx, `SELECT u.id, u.full_name, m.role FROM company_members m JOIN users u ON u.id=m.user_id WHERE m.company_id=$1 AND m.role IN ('owner','recruiter') AND u.deleted_at IS NULL ORDER BY u.full_name,u.id`, company)
	if err != nil {
		return nil, fmt.Errorf("read approver options: %w", err)
	}
	defer rows.Close()
	out := []ApproverOption{}
	for rows.Next() {
		var opt ApproverOption
		if err := rows.Scan(&opt.ID, &opt.FullName, &opt.Role); err != nil {
			return nil, fmt.Errorf("scan approver option: %w", err)
		}
		out = append(out, opt)
	}
	return out, rows.Err()
}

// suggestedApprover is the last one that the company chose in another vacancy, while they may still answer.
func suggestedApprover(ctx context.Context, tx pgx.Tx, company, draft uuid.UUID, options []ApproverOption) (*ApproverPerson, error) {
	able := make([]uuid.UUID, len(options))
	for i, option := range options {
		able[i] = option.ID
	}
	var out ApproverPerson
	err := tx.QueryRow(ctx, `SELECT u.id,u.full_name FROM vacancy_approvers a JOIN job_drafts d ON d.id=a.draft_id JOIN users u ON u.id=a.user_id
 WHERE d.company_id=$1 AND a.draft_id<>$2 AND a.user_id=ANY($3) ORDER BY a.chosen_at DESC,a.draft_id LIMIT 1`, company, draft, able).Scan(&out.ID, &out.FullName)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read suggested approver: %w", err)
	}
	return &out, nil
}

func isValidApprover(options []ApproverOption, userID uuid.UUID) bool {
	for _, opt := range options {
		if opt.ID == userID {
			return true
		}
	}
	return false
}
