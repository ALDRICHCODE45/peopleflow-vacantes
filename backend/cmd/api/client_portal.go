package main

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"time"

	boardstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/postgres/board"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/checklist"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/clientportal"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// newPortalVacancies are the pages of the client about their vacancies (client-portal-v1 §5). It joins what the vacancies,
// the board and the portal know, that do not import each other.
func newPortalVacancies(pool *pgxpool.Pool, people bool) *clientportal.Vacancies {
	return clientportal.NewVacancies(pool, clientportal.Sources{Facts: portalFacts, Profiles: portalProfiles, People: people}, time.Now)
}

func portalFacts(ctx context.Context, tx pgx.Tx, company uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]clientportal.VacancyFact, error) {
	rows, err := tx.Query(ctx, `SELECT d.id,COALESCE(convert_from(d.fields,'UTF8')::jsonb->'fields'->>'title',''),COALESCE(m.hiring_headcount,1),to_char(m.target_close_date,'YYYY-MM-DD'),
 vp.published_at,CASE WHEN vp.process_status='finished' THEN COALESCE(vp.closed_at,vp.process_finished_at) END,pc.configuration,COALESCE(ps.settings,'{}'),
 (SELECT jsonb_build_object('name',u.full_name,'email',u.email) FROM vacancy_assignment_functions f JOIN vacancy_assignments a ON a.id=f.assignment_id JOIN users u ON u.id=a.user_id
  WHERE f.draft_id=d.id AND f.function='responsible' AND f.ended_at IS NULL)
 FROM job_drafts d
 JOIN vacancy_processes vp ON vp.id=d.id
 LEFT JOIN job_draft_management_configs m ON m.draft_id=d.id
 LEFT JOIN job_draft_pipeline_configs pc ON pc.draft_id=d.id
 LEFT JOIN job_draft_process_settings ps ON ps.draft_id=d.id
 WHERE d.company_id=$1 AND d.id=ANY($2)`, company, ids)
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]clientportal.VacancyFact, len(ids))
	var id uuid.UUID
	var fact clientportal.VacancyFact
	var pipeline, written []byte
	_, err = pgx.ForEachRow(rows, []any{&id, &fact.Title, &fact.Openings, &fact.TargetDate, &fact.PublishedAt, &fact.EndedAt, &pipeline, &written, &fact.Contact}, func() error {
		columns, err := metricsPipeline(id, pipeline)
		if err != nil {
			return fmt.Errorf("decode columns of %s: %w", id, err)
		}
		var settings processtemplate.Settings
		if err := json.Unmarshal(written, &settings); err != nil {
			return fmt.Errorf("decode settings of %s: %w", id, err)
		}
		fact.View = clientportal.View{}
		if portal := settings.Client.Portal; portal != nil {
			fact.View = clientportal.View{Progress: portal.Progress, People: portal.Progress && portal.People, Times: portal.Times}
		}
		fact.Stops = make(map[uuid.UUID]clientportal.Stop, len(columns.Stages))
		for _, column := range columns.Stages {
			stage, err := uuid.Parse(column.ID)
			if err != nil {
				return fmt.Errorf("column of %s: %w", id, err)
			}
			own := settings.Columns[column.ID]
			// An interview with the client is already going forward; one of the recruiter is still a review.
			theirs := own.Interview != nil && own.Interview.With != "recruiter" || own.Interview == nil && own.Purpose != nil && *own.Purpose == "client_interview"
			switch {
			case column.Kind == "placement":
				fact.Stops[stage] = clientportal.Hired
			case column.Kind == "in_process" || theirs:
				fact.Stops[stage] = clientportal.Advancing
			case column.Kind == "new":
				fact.Stops[stage] = clientportal.Searching
			default:
				fact.Stops[stage] = clientportal.Reviewing
			}
		}
		out[id] = fact
		return nil
	})
	return out, err
}

// portalProfiles leaves out every skill that the vacancy does not ask for: a rare one gives somebody away (P5).
func portalProfiles(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID, people []uuid.UUID) (map[uuid.UUID]clientportal.Profile, error) {
	var form, review []byte
	if err := tx.QueryRow(ctx, `SELECT COALESCE(convert_from(d.fields,'UTF8')::jsonb->'fields'->'skills','[]'),COALESCE(c.checklist,'{}') FROM job_drafts d LEFT JOIN job_draft_checklists c ON c.draft_id=d.id WHERE d.id=$1`, vacancy).Scan(&form, &review); err != nil {
		return nil, fmt.Errorf("read skills of the vacancy: %w", err)
	}
	var asked []string
	if err := json.Unmarshal(form, &asked); err != nil {
		return nil, fmt.Errorf("decode skills of the vacancy: %w", err)
	}
	var list checklist.Checklist
	if err := json.Unmarshal(review, &list); err != nil {
		return nil, fmt.Errorf("decode checklist of the vacancy: %w", err)
	}
	for _, criterion := range list.Criteria {
		if criterion.Kind != "skill" {
			continue
		}
		var skill struct {
			Name string `json:"name"`
		}
		if err := json.Unmarshal(criterion.Params, &skill); err != nil {
			return nil, fmt.Errorf("decode skill of the checklist: %w", err)
		}
		asked = append(asked, skill.Name)
	}
	profiles, err := boardstore.Profiles(ctx, tx, vacancy, people)
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]clientportal.Profile, len(profiles))
	for id, profile := range profiles {
		has := map[string]bool{}
		for _, skill := range profile.Skills {
			has[checklist.SkillKey(skill)] = true
		}
		shown := clientportal.Profile{Title: profile.ProfessionalTitle, Years: profile.YearsOfExperience}
		// With the words of the vacancy, and never those of the person.
		for _, skill := range asked {
			if key := checklist.SkillKey(skill); has[key] && !slices.Contains(shown.Skills, skill) {
				shown.Skills = append(shown.Skills, skill)
				delete(has, key)
			}
		}
		out[id] = shown
	}
	return out, nil
}
