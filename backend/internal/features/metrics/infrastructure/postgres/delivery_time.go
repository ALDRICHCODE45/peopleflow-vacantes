package postgres

import (
	"context"
	"fmt"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/metrics/application"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// LoadDeliveryTimes reads, in one snapshot, every published vacancy of the company with its delivery, its kind, the times it
// was stopped and who it belonged to (delivery-time-v1). It carries no candidate: only when they arrived.
func (s *Store) LoadDeliveryTimes(ctx context.Context, company uuid.UUID) (*app.DeliveryTimeData, error) {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	data := &app.DeliveryTimeData{Vacancies: []*app.DeliveryVacancy{}, People: map[uuid.UUID]app.Person{}}
	ids, err := collectIDs(ctx, tx, `SELECT id FROM vacancy_processes WHERE company_id=$1`, company)
	if err != nil {
		return nil, fmt.Errorf("delivery time scope: %w", err)
	}
	if len(ids) == 0 {
		return data, tx.Commit(ctx)
	}
	facts, configs, err := loadVacancies(ctx, tx, company, ids)
	if err != nil {
		return nil, err
	}
	people := map[uuid.UUID]bool{}
	if err := loadTramos(ctx, tx, company, ids, facts, people); err != nil {
		return nil, err
	}
	if err := loadFunctions(ctx, tx, ids, facts); err != nil {
		return nil, err
	}
	// Who was delivered matters only while there is somebody left to deliver.
	for id, v := range facts {
		if v.Delivery.TargetReachedAt != nil {
			delete(configs, id)
		}
	}
	entries, err := s.loadEntries(ctx, tx, configs)
	if err != nil {
		return nil, err
	}
	byID := make(map[uuid.UUID]*app.DeliveryVacancy, len(ids))
	for _, id := range ids {
		facts[id].Entries = entries[id]
		byID[id] = &app.DeliveryVacancy{Vacancy: facts[id]}
		data.Vacancies = append(data.Vacancies, byID[id])
	}
	if err := loadDeliveryKinds(ctx, tx, ids, byID); err != nil {
		return nil, err
	}
	if err := loadStops(ctx, tx, ids, byID); err != nil {
		return nil, err
	}
	if data.People, err = loadPeople(ctx, tx, company, people); err != nil {
		return nil, err
	}
	return data, tx.Commit(ctx)
}

func loadDeliveryKinds(ctx context.Context, q querier, ids []uuid.UUID, byID map[uuid.UUID]*app.DeliveryVacancy) error {
	rows, err := q.Query(ctx, `SELECT d.id, vp.status<>'closed' AND vp.process_status<>'finished', ps.template_id, COALESCE(ps.template_name,''),
 COALESCE(x.fields->>'professional_area',''), COALESCE(x.fields->>'seniority',''), (f.candidates->0->>'reached_at')::timestamptz
 FROM job_drafts d JOIN vacancy_processes vp ON vp.id=d.id
 CROSS JOIN LATERAL (SELECT convert_from(d.fields,'UTF8')::jsonb->'fields' AS fields) x
 LEFT JOIN job_draft_process_settings ps ON ps.draft_id=d.id
 LEFT JOIN process_delivery_fulfillments f ON f.process_id=d.id
 WHERE d.id=ANY($1)`, ids)
	if err != nil {
		return fmt.Errorf("delivery time kinds: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id uuid.UUID
		v := app.DeliveryVacancy{}
		if err := rows.Scan(&id, &v.Open, &v.TemplateID, &v.TemplateName, &v.Area, &v.Level, &v.First); err != nil {
			return err
		}
		v.Vacancy = byID[id].Vacancy
		*byID[id] = v
	}
	return rows.Err()
}

// loadStops joins each pause or close with what ended it. Pausing and then closing is one stop.
func loadStops(ctx context.Context, q querier, ids []uuid.UUID, byID map[uuid.UUID]*app.DeliveryVacancy) error {
	rows, err := q.Query(ctx, `SELECT process_id, action IN ('pause','close'), created_at FROM vacancy_lifecycle_events
 WHERE process_id=ANY($1) AND action IN ('pause','close','resume','reopen') ORDER BY process_id, lifecycle_version`, ids)
	if err != nil {
		return fmt.Errorf("delivery time stops: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id uuid.UUID
		var stops bool
		var at time.Time
		if err := rows.Scan(&id, &stops, &at); err != nil {
			return err
		}
		v := byID[id]
		running := len(v.Stops) == 0 || v.Stops[len(v.Stops)-1].To != nil
		switch {
		case stops && running:
			v.Stops = append(v.Stops, app.Stop{From: at})
		case !stops && !running:
			v.Stops[len(v.Stops)-1].To = &at
		}
	}
	return rows.Err()
}
