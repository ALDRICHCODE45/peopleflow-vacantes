package draftstore

import (
	"context"
	"fmt"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/vacancyprocess"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// VacancyProcess is the response of GET /v2/me/company/job-drafts/{id}/process (vacancy-process-v1 §2).
type VacancyProcess struct {
	Version        string                       `json:"version"`
	CanEdit        bool                         `json:"can_edit"`
	ReadOnlyReason *string                      `json:"read_only_reason"`
	Definition     processtemplate.Definition   `json:"definition"`
	IDs            map[string]string            `json:"ids"`
	StepIDs        map[string]map[string]string `json:"step_ids"`
	People         map[string]int               `json:"people"`
	StepsInUse     map[string][]string          `json:"steps_in_use"`
	FieldsInUse    []string                     `json:"fields_in_use"`
	OptionsInUse   []string                     `json:"options_in_use"`
}

// ReadProcess reads the whole process of a vacancy (vacancy-process-v1 §2).
func (s *Store) ReadProcess(ctx context.Context, company, actor, id uuid.UUID) (VacancyProcess, error) {
	var out VacancyProcess
	err := s.withinDraft(ctx, company, actor, id, false, func(tx pgx.Tx) error {
		canEdit, reason, err := processPermission(ctx, tx, company, actor, id)
		if err != nil {
			return err
		}
		out.CanEdit = canEdit
		out.ReadOnlyReason = reason

		// Before what they are the versions of: read after, a save in between would hide behind the new tag.
		versions, err := processVersions(ctx, tx, id)
		if err != nil {
			return err
		}
		out.Version = vacancyprocess.ETag(id, versions)
		v, err := readWholeVacancy(ctx, tx, id)
		if err != nil {
			return err
		}
		out.Definition = processtemplate.From(v)
		out.IDs = processtemplate.ColumnIDs(v.Pipeline)
		if out.People, err = processPeople(ctx, tx, id, out.IDs); err != nil {
			return err
		}
		used, err := readUsedFields(ctx, tx, id)
		if err != nil {
			return err
		}
		out.FieldsInUse, out.OptionsInUse = used.of(out.Definition.Fields)
		inUse, err := activeSubstates(ctx, tx, id)
		if err != nil {
			return err
		}
		out.StepIDs, out.StepsInUse = map[string]map[string]string{}, map[string][]string{}
		for key, stage := range out.IDs {
			for _, step := range v.Substates.Of(stage) {
				if out.StepIDs[key] == nil {
					out.StepIDs[key] = map[string]string{}
				}
				out.StepIDs[key][step.Name] = step.ID
				if inUse[step.ID] {
					out.StepsInUse[key] = append(out.StepsInUse[key], step.Name)
				}
			}
		}
		return nil
	})
	return out, err
}

// MayEditProcess is who answers for how the vacancy is worked: the owner, its responsible or, in a shared team, any recruiter.
func (s *Store) MayEditProcess(ctx context.Context, tx pgx.Tx, company, actor, id uuid.UUID) (bool, error) {
	can, _, err := processPermission(ctx, tx, company, actor, id)
	return can, err
}

// processPermission determines can_edit and read_only_reason (P3, P13).
func processPermission(ctx context.Context, tx pgx.Tx, company, actor, id uuid.UUID) (bool, *string, error) {
	var mode string
	var responsible uuid.UUID
	err := tx.QueryRow(ctx, `SELECT t.mode,
 COALESCE((SELECT a.user_id FROM vacancy_assignments a JOIN vacancy_assignment_functions f ON f.assignment_id=a.id
  WHERE a.draft_id=$1 AND a.ended_at IS NULL AND f.ended_at IS NULL AND f.function='responsible'),'00000000-0000-0000-0000-000000000000'::uuid)
 FROM vacancy_teams t WHERE t.draft_id=$1`, id).Scan(&mode, &responsible)
	if err != nil {
		return false, nil, fmt.Errorf("read process permission: %w", err)
	}

	finished, err := isFinished(ctx, tx, id)
	if err != nil {
		return false, nil, err
	}
	if finished {
		reason := "finished"
		return false, &reason, nil
	}

	var isOwner, isRecruiter bool
	err = tx.QueryRow(ctx, `SELECT role='owner',role='recruiter' FROM company_members WHERE user_id=$1 AND company_id=$2`, actor, company).Scan(&isOwner, &isRecruiter)
	if err != nil {
		return false, nil, fmt.Errorf("read actor role: %w", err)
	}
	if isOwner {
		return true, nil, nil
	}
	if isRecruiter && (mode == "shared" || responsible == actor) {
		return true, nil, nil
	}
	reason := "not_responsible"
	return false, &reason, nil
}

// requireProcessEditor is P3 for every way of changing the process, also those from before it was saved at once.
func requireProcessEditor(ctx context.Context, tx pgx.Tx, company, actor, id uuid.UUID) error {
	can, _, err := processPermission(ctx, tx, company, actor, id)
	if err == nil && !can {
		return vacancyprocess.ErrForbidden
	}
	return err
}

func isFinished(ctx context.Context, tx pgx.Tx, id uuid.UUID) (bool, error) {
	view, _, err := readLifecycle(ctx, tx, id)
	if err != nil {
		return false, err
	}
	return view.Process != nil && *view.Process == "finished", nil
}

// processPeople counts who is in each column now, by its key. Whoever was discarded is in none.
func processPeople(ctx context.Context, tx pgx.Tx, id uuid.UUID, ids map[string]string) (map[string]int, error) {
	people, keys := make(map[string]int, len(ids)), make(map[string]string, len(ids))
	for key, stage := range ids {
		people[key], keys[stage] = 0, key
	}
	rows, err := tx.Query(ctx, `SELECT stage_id::text,count(*) FROM process_participations WHERE process_id=$1 AND discarded_at IS NULL GROUP BY stage_id`, id)
	if err != nil {
		return nil, fmt.Errorf("count people: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var stage string
		var count int
		if err := rows.Scan(&stage, &count); err != nil {
			return nil, fmt.Errorf("scan people: %w", err)
		}
		if key, ok := keys[stage]; ok {
			people[key] = count
		}
	}
	return people, rows.Err()
}

// processVersions reads the six version numbers for the ETag.
func processVersions(ctx context.Context, tx pgx.Tx, id uuid.UUID) (vacancyprocess.Versions, error) {
	var v vacancyprocess.Versions
	err := tx.QueryRow(ctx, `SELECT
 COALESCE((SELECT version FROM job_draft_pipeline_configs WHERE draft_id=$1),0),
 COALESCE((SELECT version FROM job_draft_substate_catalogs WHERE draft_id=$1),0),
 COALESCE((SELECT version FROM job_draft_checklists WHERE draft_id=$1),0),
 COALESCE((SELECT version FROM job_draft_psychometric_profiles WHERE draft_id=$1),0),
 COALESCE((SELECT version FROM job_draft_delivery_configs WHERE draft_id=$1),0),
 COALESCE((SELECT version FROM job_draft_process_settings WHERE draft_id=$1),0)`, id).Scan(
		&v.Pipeline, &v.Substates, &v.Checklist, &v.Psychometric, &v.Delivery, &v.Settings)
	if err != nil {
		return v, fmt.Errorf("read process versions: %w", err)
	}
	return v, nil
}
