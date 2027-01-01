package postgres

import (
	"context"
	"encoding/json"
	"fmt"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/metrics/application"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// LoadProcess reads the vacancies of the process report (process-report-v1) in one snapshot: every published vacancy with
// its process and the template it came from, and the whole history of who arrived in any column in the period or is in one
// today. Somebody carried to a replacement is another participation, so they are counted where they are.
func (s *Store) LoadProcess(ctx context.Context, company uuid.UUID, period app.Period) (*app.ProcessData, error) {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	data := &app.ProcessData{Vacancies: []*app.ProcessVacancy{}, People: map[uuid.UUID]app.Person{}}
	byID, ids, err := s.loadProcessVacancies(ctx, tx, company)
	if err != nil {
		return nil, err
	}
	if len(ids) == 0 {
		return data, tx.Commit(ctx)
	}
	facts, _, err := loadVacancies(ctx, tx, company, ids)
	if err != nil {
		return nil, err
	}
	people := map[uuid.UUID]bool{}
	if err := loadTramos(ctx, tx, company, ids, facts, people); err != nil {
		return nil, err
	}
	for _, id := range ids {
		byID[id].Vacancy = facts[id]
		data.Vacancies = append(data.Vacancies, byID[id])
	}
	if err := loadJourneys(ctx, tx, company, ids, period, byID); err != nil {
		return nil, err
	}
	if err := loadFacts(ctx, tx, ids, period, byID); err != nil {
		return nil, err
	}
	if data.People, err = loadPeople(ctx, tx, company, people); err != nil {
		return nil, err
	}
	return data, tx.Commit(ctx)
}

func (s *Store) loadProcessVacancies(ctx context.Context, q querier, company uuid.UUID) (map[uuid.UUID]*app.ProcessVacancy, []uuid.UUID, error) {
	rows, err := q.Query(ctx, `SELECT vp.id, d.created_at, vp.status<>'closed' AND vp.process_status<>'finished', pc.configuration, ps.settings->'columns', ps.template_id, COALESCE(ps.template_name,''),
 COALESCE((SELECT c.checklist->'reminder_stage_ids' FROM job_draft_checklists c WHERE c.draft_id=vp.id),'[]'::jsonb),
 COALESCE((SELECT t.profile->'auto_send_stage_ids' FROM job_draft_psychometric_profiles t WHERE t.draft_id=vp.id AND (t.profile->>'enabled')::boolean),'[]'::jsonb)
 FROM vacancy_processes vp JOIN job_drafts d ON d.id=vp.id AND d.company_id=vp.company_id
 LEFT JOIN job_draft_pipeline_configs pc ON pc.draft_id=vp.id
 LEFT JOIN job_draft_process_settings ps ON ps.draft_id=vp.id
 WHERE vp.company_id=$1 ORDER BY vp.id`, company)
	if err != nil {
		return nil, nil, fmt.Errorf("process report vacancies: %w", err)
	}
	defer rows.Close()
	out, ids := map[uuid.UUID]*app.ProcessVacancy{}, []uuid.UUID{}
	for rows.Next() {
		var id uuid.UUID
		v := &app.ProcessVacancy{}
		var config, columns []byte
		var requirements, tests []uuid.UUID
		if err := rows.Scan(&id, &v.CreatedAt, &v.Open, &config, &columns, &v.TemplateID, &v.TemplateName, &requirements, &tests); err != nil {
			return nil, nil, err
		}
		if v.Pieces, err = piecesOf(columns, requirements, tests); err != nil {
			return nil, nil, fmt.Errorf("process report pieces of %s: %w", id, err)
		}
		if v.Pipeline, err = s.pipelineWithLimits(id, config, columns); err != nil {
			return nil, nil, fmt.Errorf("process report pipeline of %s: %w", id, err)
		}
		out[id] = v
		ids = append(ids, id)
	}
	return out, ids, rows.Err()
}

// loadJourneys reads the history of the people by participation (participation_history_order_idx). Who is in a column today
// is read whatever the period says: «están hoy» does not depend on it (PR7).
func loadJourneys(ctx context.Context, q querier, company uuid.UUID, ids []uuid.UUID, period app.Period, byID map[uuid.UUID]*app.ProcessVacancy) error {
	rows, err := q.Query(ctx, `SELECT p.process_id, p.id, COALESCE(cc.id, u.id), `+candidateName+`, p.created_at, p.stage_id, p.discarded_at, p.reason_group, p.reason_code,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('kind',h.event_kind,'stage_id',h.stage_id,'at',h.created_at,'step',h.to_substate_name,'reason_group',h.reason_group,'reason_code',h.reason_code) ORDER BY h.created_at, h.event_kind='substate', h.id)
  FROM participation_stage_history h WHERE h.participation_id=p.id AND h.event_kind IN ('intake','move','recovery','discard','substate')),'[]'::jsonb)
 FROM process_participations p`+candidateJoins+`
 WHERE p.process_id=ANY($1) AND (p.discarded_at IS NULL OR p.created_at >= $3 OR EXISTS (SELECT 1 FROM participation_stage_history h
  WHERE h.participation_id=p.id AND h.event_kind IN ('intake','move','recovery') AND h.created_at >= $3 AND h.created_at < $4))
 ORDER BY p.process_id, p.created_at, p.id`, ids, company, period.Start, period.End)
	if err != nil {
		return fmt.Errorf("process report journeys: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id uuid.UUID
		var j app.ProcessJourney
		if err := rows.Scan(&id, &j.ID, &j.Candidate.ID, &j.Candidate.FullName, &j.CreatedAt, &j.StageID, &j.DiscardedAt, &j.ReasonGroup, &j.ReasonCode, &j.Moves); err != nil {
			return err
		}
		byID[id].Journeys = append(byID[id].Journeys, j)
	}
	return rows.Err()
}

// piecesOf reads what each column of a vacancy has on: its settings, and the columns where the requirements are asked for and
// the test is sent.
func piecesOf(columns []byte, requirements, tests []uuid.UUID) (map[uuid.UUID]app.ColumnPieces, error) {
	out := map[uuid.UUID]app.ColumnPieces{}
	if len(columns) > 0 {
		var stored map[uuid.UUID]struct {
			Purpose *string `json:"purpose"`
			Advance *struct {
				When string `json:"when"`
				Off  bool   `json:"off"`
			} `json:"advance"`
			Notice    *struct{} `json:"notice"`
			Approval  *struct{} `json:"approval"`
			Interview *struct {
				With string `json:"with"`
			} `json:"interview"`
		}
		if err := json.Unmarshal(columns, &stored); err != nil {
			return nil, err
		}
		for id, c := range stored {
			p := app.ColumnPieces{Notice: c.Notice != nil, Team: c.Approval != nil, Client: c.Purpose != nil && *c.Purpose == "client_approval"}
			if c.Advance != nil && !c.Advance.Off {
				p.Advance = c.Advance.When
			}
			if c.Interview != nil {
				p.Interview = c.Interview.With
			}
			out[id] = p
		}
	}
	for _, id := range requirements {
		p := out[id]
		p.Requirements = true
		out[id] = p
	}
	for _, id := range tests {
		p := out[id]
		p.Test = true
		out[id] = p
	}
	return out, nil
}

// loadFacts reads what the pieces of the process left about the people already loaded. Nothing of a stay that began in the
// period can be older than the period; a day of margin covers what is written just before somebody arrives.
func loadFacts(ctx context.Context, q querier, ids []uuid.UUID, period app.Period, byID map[uuid.UUID]*app.ProcessVacancy) error {
	who := map[uuid.UUID]*app.ProcessJourney{}
	for _, v := range byID {
		for i := range v.Journeys {
			who[v.Journeys[i].ID] = &v.Journeys[i]
		}
	}
	rows, err := q.Query(ctx, `WITH people AS (SELECT id FROM process_participations WHERE process_id=ANY($1))
 SELECT participation_id, 'interview', NULL::uuid, created_at, starts_at, CASE WHEN status='cancelled' THEN 'cancelled' ELSE COALESCE(outcome,'') END, '', FALSE FROM interviews WHERE participation_id IN (SELECT id FROM people) AND created_at >= $2
 UNION ALL SELECT participation_id, 'client', awaiting_stage_id, created_at, decided_at, status, '', COALESCE((outcome->>'moved')::boolean,FALSE) FROM client_submissions WHERE vacancy_id=ANY($1) AND created_at >= $2
 UNION ALL SELECT participation_id, 'team', stage_id, asked_at, answered_at, status, '', outcome IS NOT DISTINCT FROM 'moved' FROM team_approvals WHERE process_id=ANY($1) AND asked_at >= $2
 UNION ALL SELECT participation_id, 'run', stage_id, created_at, acted_at, COALESCE(answered,outcome), trigger, FALSE FROM automation_runs WHERE participation_id IN (SELECT id FROM people) AND created_at >= $2 AND outcome IN ('moved','proposed')
 UNION ALL SELECT participation_id, 'test', trigger_stage_id, created_at, finished_at, CASE WHEN finished_at IS NOT NULL THEN 'finished' WHEN revoked_at IS NOT NULL THEN 'revoked' ELSE '' END, '', FALSE FROM psychometric_invitations WHERE participation_id IN (SELECT id FROM people) AND created_at >= $2 AND superseded_at IS NULL
 UNION ALL SELECT participation_id, 'mark', NULL, marked_at, NULL, verdict, '', FALSE FROM participation_checklist_marks WHERE participation_id IN (SELECT id FROM people) AND marked_at >= $2
 UNION ALL SELECT participation_id, 'notice', stage_id, created_at, done_at, CASE WHEN done_by IS NOT NULL THEN 'done' ELSE '' END, '', FALSE FROM automation_arrivals WHERE process_id=ANY($1) AND created_at >= $2
 ORDER BY 1, 4`, ids, period.Start.AddDate(0, 0, -1))
	if err != nil {
		return fmt.Errorf("process report facts: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var person uuid.UUID
		var stage *uuid.UUID
		var f app.ProcessFact
		if err := rows.Scan(&person, &f.Kind, &stage, &f.At, &f.Until, &f.Result, &f.Name, &f.Alone); err != nil {
			return err
		}
		if stage != nil {
			f.StageID = *stage
		}
		if j := who[person]; j != nil {
			j.Facts = append(j.Facts, f)
		}
	}
	return rows.Err()
}
