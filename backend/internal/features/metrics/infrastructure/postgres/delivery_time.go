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
// was stopped, who it belonged to (delivery-time-v1), how it ended and what its client answered (clients-report-v1). It
// carries no candidate: only when they arrived, were sent or were hired.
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
	if err := loadCloses(ctx, tx, ids, facts); err != nil {
		return nil, err
	}
	if err := loadHired(ctx, tx, company, ids, facts); err != nil {
		return nil, err
	}
	if err := loadSendings(ctx, tx, company, ids, byID); err != nil {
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

// loadHired reads the placements without naming the candidate.
func loadHired(ctx context.Context, q querier, company uuid.UUID, ids []uuid.UUID, byID map[uuid.UUID]*app.Vacancy) error {
	rows, err := q.Query(ctx, `SELECT pc.process_id, pc.id, pc.hired_at, pc.status, ARRAY(SELECT r.user_id FROM placement_credit_recipients r WHERE r.credit_id=pc.id)
 FROM placement_credits pc WHERE pc.process_id=ANY($1) AND pc.company_id=$2 AND pc.status IN ('active','did_not_hold') ORDER BY pc.hired_at, pc.id`, ids, company)
	if err != nil {
		return fmt.Errorf("delivery time placements: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var c app.Credit
		var draft uuid.UUID
		var users []uuid.UUID
		if err := rows.Scan(&draft, &c.ID, &c.HiredAt, &c.Status, &users); err != nil {
			return err
		}
		for _, id := range users {
			c.Recipients = append(c.Recipients, app.Recipient{UserID: id})
		}
		byID[draft].Credits = append(byID[draft].Credits, c)
	}
	return rows.Err()
}

// loadSendings reads what was sent to clients and what they answered. One is awaited while its vacancy is open and its candidate is still in it.
func loadSendings(ctx context.Context, q querier, company uuid.UUID, ids []uuid.UUID, byID map[uuid.UUID]*app.DeliveryVacancy) error {
	rows, err := q.Query(ctx, `SELECT cs.vacancy_id, cs.client_id, rq.kind, rq.name, b.sent_at, cs.decided_at, cs.status='approved', COALESCE(cs.decision_reason_code,''), cs.status='sent' AND p.discarded_at IS NULL
 FROM client_submissions cs JOIN client_batches b ON b.id=cs.batch_id JOIN process_participations p ON p.id=cs.participation_id
 JOIN job_draft_requesters rq ON rq.id=cs.client_id AND rq.company_id=cs.company_id
 WHERE cs.vacancy_id=ANY($1) AND cs.company_id=$2 AND cs.status<>'withdrawn' ORDER BY b.sent_at, cs.id`, ids, company)
	if err != nil {
		return fmt.Errorf("clients report sendings: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var draft, client uuid.UUID
		var kind, name string
		s := app.Sending{}
		if err := rows.Scan(&draft, &client, &kind, &name, &s.SentAt, &s.AnsweredAt, &s.Yes, &s.Reason, &s.Waiting); err != nil {
			return err
		}
		s.Client = &app.Requester{Kind: kind, ID: &client, Name: &name}
		s.Waiting = s.Waiting && byID[draft].Open
		byID[draft].Sendings = append(byID[draft].Sendings, s)
	}
	return rows.Err()
}
