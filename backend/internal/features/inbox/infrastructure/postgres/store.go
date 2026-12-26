// Package postgres reads the facts of the recruiter's inbox. It writes only what a person postponed.
package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/inbox/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/businessdays"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

// StagesFrom reads the stages of a vacancy, retired ones included. The composition root supplies it from the rules of the
// pipeline.
type StagesFrom func(vacancy uuid.UUID, config []byte) (map[string]app.Stage, error)

type Store struct {
	pool     *pgxpool.Pool
	calendar businessdays.Calendar
	stages   StagesFrom
}

func NewStore(pool *pgxpool.Pool, calendar businessdays.Calendar, stages StagesFrom) *Store {
	return &Store{pool: pool, calendar: calendar, stages: stages}
}

func (s *Store) Page(ctx context.Context, company, user uuid.UUID, now time.Time, q app.Query) (app.Page, error) {
	world, err := s.world(ctx, company, user, now, q.View == app.ViewDone)
	if err != nil {
		return app.Page{}, err
	}
	return world.Page(q), nil
}

func (s *Store) Count(ctx context.Context, company, user uuid.UUID, now time.Time) (int, error) {
	world, err := s.world(ctx, company, user, now, false)
	if err != nil {
		return 0, err
	}
	return len(world.Items()[app.ViewTodo]), nil
}

func (s *Store) Snooze(ctx context.Context, company, user uuid.UUID, item string, now, until time.Time) error {
	world, err := s.world(ctx, company, user, now, false)
	if err != nil {
		return err
	}
	found, err := world.Find(item)
	if err != nil {
		return err
	}
	if err := db.New(s.pool).PutInboxSnooze(ctx, db.PutInboxSnoozeParams{CompanyID: company, UserID: user, ItemID: item, FactAt: timestamp(found.At), Until: timestamp(until)}); err != nil {
		return fmt.Errorf("postpone inbox item: %w", err)
	}
	return nil
}

func (s *Store) BringBack(ctx context.Context, company, user uuid.UUID, item string) error {
	if err := db.New(s.pool).DeleteInboxSnooze(ctx, db.DeleteInboxSnoozeParams{CompanyID: company, UserID: user, ItemID: item}); err != nil {
		return fmt.Errorf("bring back inbox item: %w", err)
	}
	return nil
}

func timestamp(at time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: at, Valid: true} }

// vacancy is one this person can open, with an unfinished process.
type vacancy struct {
	app.Vacancy
	client *app.Client
	stages map[string]app.Stage
}

// world reads everything in one snapshot, so that nobody is in two places at once.
func (s *Store) world(ctx context.Context, company, user uuid.UUID, now time.Time, done bool) (*app.World, error) {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, fmt.Errorf("read inbox: %w", err)
	}
	defer tx.Rollback(context.WithoutCancel(ctx))
	r := reader{tx: tx, company: company, user: user, now: now}
	out := &app.World{Now: now, Calendar: s.calendar, Snoozes: map[string]app.Snooze{}}
	if err := r.vacancies(ctx, s.stages); err != nil || len(r.ids) == 0 {
		return out, err
	}
	if out.Sent, err = r.sent(ctx); err != nil {
		return nil, err
	}
	if out.Idle, err = r.idle(ctx); err != nil {
		return nil, err
	}
	if done {
		if out.Done, err = r.done(ctx); err != nil {
			return nil, err
		}
	}
	snoozes, err := db.New(tx).ListInboxSnoozes(ctx, db.ListInboxSnoozesParams{CompanyID: company, UserID: user, Until: timestamp(now)})
	if err != nil {
		return nil, fmt.Errorf("read postponed inbox items: %w", err)
	}
	for _, row := range snoozes {
		out.Snoozes[row.ItemID] = app.Snooze{FactAt: row.FactAt.Time, Until: row.Until.Time.UTC()}
	}
	return out, nil
}

type reader struct {
	tx            pgx.Tx
	company, user uuid.UUID
	now           time.Time
	owner         bool
	ids           []uuid.UUID
	byID          map[uuid.UUID]*vacancy
}

// openSQL is true when a member can open the vacancy d: an owner, or a recruiter with an open assignment.
const openSQL = `EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id=d.company_id AND cm.user_id=%[1]s AND (cm.role='owner'
  OR cm.role='recruiter' AND EXISTS (SELECT 1 FROM vacancy_assignments va WHERE va.draft_id=d.id AND va.user_id=cm.user_id AND va.ended_at IS NULL)))`

// responsibleSQL is the active responsible of the vacancy d.
const responsibleSQL = `(SELECT a.user_id FROM vacancy_assignment_functions f JOIN vacancy_assignments a ON a.id=f.assignment_id
  WHERE f.draft_id=d.id AND f.function='responsible' AND f.ended_at IS NULL)`

// Whose it is (C1), the rule of the notices: $3 is the person who asks, and $4 whether they own the company.
var (
	followsSQL = `COALESCE(` + responsibleSQL + `=$3,$4)`
	senderSQL  = `CASE WHEN ` + fmt.Sprintf(openSQL, "b.sent_by") + ` THEN b.sent_by=$3 ELSE ` + followsSQL + ` END`
)

// enteredSQL is when the participation p came into its stage, as the metrics count it (StageEntry).
const enteredSQL = `COALESCE((SELECT max(h.created_at) FROM participation_stage_history h WHERE h.participation_id=p.id AND h.stage_id=p.stage_id AND h.event_kind IN ('intake','move','recovery')),p.created_at)`

// nameSQL is the name the company knows the candidate by, corrections included.
const (
	nameSQL   = `COALESCE(cc.full_name,CASE WHEN o.corrections ? 'full_name' THEN o.corrections->>'full_name' ELSE u.full_name END,'')`
	personSQL = ` LEFT JOIN users u ON u.id=p.candidate_id
 LEFT JOIN company_candidates cc ON cc.id=p.company_candidate_id AND cc.company_id=$1
 LEFT JOIN company_candidate_corrections o ON o.company_id=$1 AND o.user_id=p.candidate_id`
)

func (r *reader) vacancies(ctx context.Context, stagesFrom StagesFrom) error {
	r.byID = map[uuid.UUID]*vacancy{}
	err := r.tx.QueryRow(ctx, `SELECT role='owner' FROM company_members WHERE company_id=$1 AND user_id=$2 AND role IN ('owner','recruiter')`, r.company, r.user).Scan(&r.owner)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read inbox role: %w", err)
	}
	rows, err := r.tx.Query(ctx, `SELECT d.id,COALESCE(convert_from(d.fields,'UTF8')::jsonb->'fields'->>'title',''),rq.id,rq.kind,rq.name,pc.configuration
 FROM job_drafts d JOIN vacancy_processes vp ON vp.id=d.id
 LEFT JOIN job_draft_requesters rq ON rq.id=d.requester_id AND rq.company_id=d.company_id
 LEFT JOIN job_draft_pipeline_configs pc ON pc.draft_id=d.id
 WHERE d.company_id=$1 AND vp.process_status<>'finished' AND `+fmt.Sprintf(openSQL, "$2"), r.company, r.user)
	if err != nil {
		return fmt.Errorf("read inbox vacancies: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		v := &vacancy{}
		var client *uuid.UUID
		var kind, name *string
		var config []byte
		if err := rows.Scan(&v.ID, &v.Title, &client, &kind, &name, &config); err != nil {
			return fmt.Errorf("read inbox vacancies: %w", err)
		}
		if client != nil {
			v.client = &app.Client{ID: *client, Kind: *kind, Name: *name}
		}
		if v.stages, err = stagesFrom(v.ID, config); err != nil {
			return fmt.Errorf("read stages of vacancy %s: %w", v.ID, err)
		}
		r.byID[v.ID] = v
		r.ids = append(r.ids, v.ID)
	}
	return rows.Err()
}

func (r *reader) place(p *app.Person, id uuid.UUID, stage string) {
	v := r.byID[id]
	p.Vacancy, p.Client = v.Vacancy, v.client
	p.Stage = v.stages[stage]
	p.Stage.ID = stage
	p.EnteredStage = p.EnteredStage.UTC()
}

const contactsSQL = `(SELECT COALESCE(jsonb_agg(jsonb_build_object('contact_id',c.id,'full_name',c.full_name,'opened_at',r.first_viewed_at,'undelivered',r.first_viewed_at IS NULL AND (
    EXISTS(SELECT 1 FROM client_email_deliveries e WHERE e.batch_id=r.batch_id AND e.contact_id=r.contact_id AND e.kind='invitation' AND (e.status='failed' OR e.skip_reason='suppressed'))
    OR EXISTS(SELECT 1 FROM email_suppressions x WHERE x.address=c.email_normalized))) ORDER BY c.full_name,c.id),'[]'::jsonb)
  FROM client_batch_recipients r JOIN client_contacts c ON c.id=r.contact_id WHERE r.batch_id=b.id)`

// sent reads the latest submission of every active candidate. The last message is the client's when nobody answered it.
func (r *reader) sent(ctx context.Context) ([]app.Sent, error) {
	rows, err := r.tx.Query(ctx, `SELECT cs.id,cs.batch_id,cs.participation_id,cs.vacancy_id,`+nameSQL+`,p.stage_id,`+enteredSQL+`,`+senderSQL+`,
 cs.status,b.sent_at,b.due_at,(SELECT COALESCE(max(r.reminders_sent),0) FROM client_batch_recipients r WHERE r.batch_id=b.id),`+contactsSQL+`,
 last.created_at,last.author,last.body,decider.full_name,cs.decision_reason_code,cs.decision_comment,
 CASE WHEN cs.outcome IS NOT NULL THEN cs.effective_at END,COALESCE(cs.outcome->>'reason',''),
 EXISTS(SELECT 1 FROM participation_stage_history h WHERE h.participation_id=p.id AND h.event_kind<>'not_applicable' AND h.created_at>cs.effective_at)
 FROM (SELECT DISTINCT ON (participation_id) * FROM client_submissions WHERE company_id=$1 AND vacancy_id=ANY($2) AND status<>'withdrawn'
  ORDER BY participation_id,created_at DESC,id DESC) cs
 JOIN client_batches b ON b.id=cs.batch_id JOIN job_drafts d ON d.id=cs.vacancy_id
 JOIN process_participations p ON p.id=cs.participation_id AND p.discarded_at IS NULL`+personSQL+`
 LEFT JOIN client_contacts decider ON decider.id=cs.decided_by_contact
 LEFT JOIN LATERAL (SELECT m.author_kind,m.created_at,m.body,c.full_name AS author FROM client_submission_messages m LEFT JOIN client_contacts c ON c.id=m.author_id
  WHERE m.submission_id=cs.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1) last ON last.author_kind='client_contact'`, r.company, r.ids, r.user, r.owner)
	if err != nil {
		return nil, fmt.Errorf("read inbox submissions: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (app.Sent, error) {
		var s app.Sent
		var vacancy uuid.UUID
		var stage string
		var asked *time.Time
		var author, body *string
		if err := row.Scan(&s.Submission, &s.Batch, &s.Participation, &vacancy, &s.Name, &stage, &s.EnteredStage, &s.Mine, &s.Status, &s.SentAt, &s.DueAt, &s.Reminders, &s.Contacts,
			&asked, &author, &body, &s.DecidedBy, &s.ReasonCode, &s.Comment, &s.Effective, &s.Outcome, &s.Acted); err != nil {
			return s, err
		}
		r.place(&s.Person, vacancy, stage)
		s.SentAt, s.DueAt, s.Effective = s.SentAt.UTC(), utc(s.DueAt), utc(s.Effective)
		if asked != nil {
			s.Question = &app.Message{At: asked.UTC(), Author: *author, Body: *body}
		}
		return s, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read inbox submissions: %w", err)
	}
	return out, nil
}

// idle reads the active candidates of the open vacancies this person follows, except who a client has or has just
// answered. Seven business days never fit in a week.
func (r *reader) idle(ctx context.Context) ([]app.Person, error) {
	rows, err := r.tx.Query(ctx, `SELECT * FROM (SELECT p.id,p.process_id,`+nameSQL+`,p.stage_id,`+enteredSQL+` AS entered FROM process_participations p
 JOIN job_drafts d ON d.id=p.process_id JOIN vacancy_processes vp ON vp.id=d.id`+personSQL+`
 WHERE p.process_id=ANY($2) AND p.discarded_at IS NULL AND p.created_at<$5 AND vp.status<>'closed' AND `+followsSQL+`
 AND NOT EXISTS (SELECT 1 FROM client_submissions cs WHERE cs.participation_id=p.id AND cs.status<>'withdrawn' AND cs.outcome IS NULL)) idle WHERE entered<$5`,
		r.company, r.ids, r.user, r.owner, r.now.AddDate(0, 0, -7))
	if err != nil {
		return nil, fmt.Errorf("read inbox candidates: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (app.Person, error) {
		p := app.Person{Mine: true}
		var vacancy uuid.UUID
		var stage string
		if err := row.Scan(&p.Participation, &vacancy, &p.Name, &stage, &p.EnteredStage); err != nil {
			return p, err
		}
		r.place(&p, vacancy, stage)
		return p, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read inbox candidates: %w", err)
	}
	return out, nil
}

// done reads what was solved in the last days (C5): questions with an answer, approvals that advanced on their own, and the
// first thing somebody did after any other answer of the client.
func (r *reader) done(ctx context.Context) ([]app.Item, error) {
	rows, err := r.tx.Query(ctx, `SELECT solved.kind||':'||cs.id,solved.kind,solved.fact_at,cs.id,cs.participation_id,cs.vacancy_id,`+nameSQL+`,COALESCE(solved.stage_id,p.stage_id::text),
 b.sent_at,b.due_at,`+contactsSQL+`,COALESCE(solved.contact,decider.full_name),solved.text,CASE WHEN solved.kind='declined' THEN cs.decision_reason_code END,solved.at,solved.by_name,solved.result
 FROM client_submissions cs JOIN client_batches b ON b.id=cs.batch_id JOIN job_drafts d ON d.id=cs.vacancy_id
 JOIN process_participations p ON p.id=cs.participation_id`+personSQL+`
 LEFT JOIN client_contacts decider ON decider.id=cs.decided_by_contact
 CROSS JOIN LATERAL (
  (SELECT 'question' AS kind,q.created_at AS fact_at,q.full_name AS contact,q.body AS text,NULL::text AS stage_id,m.created_at AS at,au.full_name AS by_name,'answered' AS result
   FROM client_submission_messages m JOIN users au ON au.id=m.author_id
   JOIN LATERAL (SELECT q.created_at,q.body,c.full_name FROM client_submission_messages q JOIN client_contacts c ON c.id=q.author_id
    WHERE q.submission_id=cs.id AND q.author_kind='client_contact' AND q.created_at<=m.created_at ORDER BY q.created_at DESC,q.id DESC LIMIT 1) q ON true
   WHERE m.submission_id=cs.id AND m.author_kind='recruiter' ORDER BY m.created_at DESC,m.id DESC LIMIT 1)
  UNION ALL
  (SELECT 'to_move',cs.effective_at,NULL,NULL,cs.outcome->>'to_stage_id',cs.effective_at,NULL,'advanced' WHERE (cs.outcome->>'moved')::boolean)
  UNION ALL
  (SELECT CASE WHEN cs.status='rejected' THEN 'declined' ELSE 'to_move' END,cs.effective_at,NULL,cs.decision_comment,CASE WHEN h.event_kind='move' THEN h.stage_id::text END,h.created_at,au.full_name,CASE WHEN h.event_kind='discard' THEN 'discarded' ELSE 'moved' END
   FROM participation_stage_history h LEFT JOIN users au ON au.id=h.actor_id
   WHERE cs.outcome->>'reason' IN ('rejected','manual','next_is_placement') AND h.participation_id=p.id AND h.event_kind IN ('move','discard') AND h.created_at>cs.effective_at
   ORDER BY h.created_at,h.id LIMIT 1)) solved
 WHERE cs.company_id=$1 AND cs.vacancy_id=ANY($2) AND cs.status<>'withdrawn' AND solved.at>=$5 AND `+senderSQL+`
 ORDER BY solved.at DESC,cs.id LIMIT `+fmt.Sprint(app.MaxDone), r.company, r.ids, r.user, r.owner, r.now.AddDate(0, 0, -app.DoneDays))
	if err != nil {
		return nil, fmt.Errorf("read solved inbox items: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (app.Item, error) {
		item := app.Item{CandidatesTotal: 1, Done: &app.Done{}}
		var person app.Person
		var submission, vacancy uuid.UUID
		var stage string
		if err := row.Scan(&item.ID, &item.Kind, &item.At, &submission, &person.Participation, &vacancy, &person.Name, &stage, &item.SentAt, &item.DueAt, &item.Contacts, &item.ContactName, &item.Text, &item.ReasonCode, &item.Done.At, &item.Done.ByName, &item.Done.Result); err != nil {
			return item, err
		}
		r.place(&person, vacancy, stage)
		item.At, item.SentAt, item.DueAt, item.Done.At = item.At.UTC(), utc(item.SentAt), utc(item.DueAt), item.Done.At.UTC()
		item.Vacancy, item.Client, item.Stage = person.Vacancy, person.Client, &person.Stage
		item.Candidates = []app.Candidate{{ParticipationID: person.Participation, FullName: person.Name, SubmissionID: &submission}}
		return item, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read solved inbox items: %w", err)
	}
	return out, nil
}

func utc(at *time.Time) *time.Time {
	if at == nil {
		return nil
	}
	value := at.UTC()
	return &value
}
