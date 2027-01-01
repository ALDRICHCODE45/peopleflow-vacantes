// Package postgres reads the facts of the recruiter's inbox. It writes only what a person postponed.
package postgres

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/inbox/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/businessdays"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/history"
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

func (s *Store) Count(ctx context.Context, company, user uuid.UUID, now time.Time) (int, *app.Next, error) {
	world, err := s.world(ctx, company, user, now, false)
	if err != nil {
		return 0, nil, err
	}
	next, err := s.next(ctx, company, user, now)
	if err != nil {
		return 0, nil, err
	}
	return len(world.Items()[app.ViewTodo]), next, nil
}

// next is the nearest interview about to start that is theirs, or where they are expected (interviews-v1 E11). It says it
// also to somebody who cannot open the vacancy: they were invited.
func (s *Store) next(ctx context.Context, company, user uuid.UUID, now time.Time) (*app.Next, error) {
	var out app.Next
	err := s.pool.QueryRow(ctx, `SELECT i.id,i.vacancy_id,`+nameSQL+`,i.starts_at,i.mode,i.place FROM interviews i JOIN job_drafts d ON d.id=i.vacancy_id JOIN process_participations p ON p.id=i.participation_id`+personSQL+`
 CROSS JOIN LATERAL (SELECT cm.role='owner' AS owner FROM company_members cm WHERE cm.company_id=$1 AND cm.user_id=$2 AND cm.role IN ('owner','recruiter')) me
 WHERE i.company_id=$1 AND i.status='scheduled' AND i.outcome IS NULL AND i.starts_at>$3 AND i.starts_at<=$4
 AND (CASE WHEN `+fmt.Sprintf(openSQL, "i.scheduled_by")+` THEN i.scheduled_by=$2 ELSE COALESCE(`+responsibleSQL+`=$2,me.owner) END
  OR EXISTS (SELECT 1 FROM interview_guests g WHERE g.interview_id=i.id AND g.user_id=$2 AND g.removed_at IS NULL AND g.response<>'declined'))
 ORDER BY i.starts_at,i.id LIMIT 1`, company, user, now, now.Add(app.NextInterview)).Scan(&out.ID, &out.Vacancy, &out.Candidate, &out.StartsAt, &out.Mode, &out.Place)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read next interview: %w", err)
	}
	out.StartsAt = out.StartsAt.UTC()
	return &out, nil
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
	// Without its date this one would not come back: it would be gone.
	if strings.HasPrefix(item, app.KindInterviewNext+":") {
		if _, err := s.pool.Exec(ctx, `UPDATE inbox_snoozes SET until=now() WHERE company_id=$1 AND user_id=$2 AND item_id=$3 AND until>now()`, company, user, item); err != nil {
			return fmt.Errorf("bring back inbox item: %w", err)
		}
		return nil
	}
	if err := db.New(s.pool).DeleteInboxSnooze(ctx, db.DeleteInboxSnoozeParams{CompanyID: company, UserID: user, ItemID: item}); err != nil {
		return fmt.Errorf("bring back inbox item: %w", err)
	}
	return nil
}

func timestamp(at time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: at, Valid: true} }

// vacancy is one this person can open. A finished one is only here for the interviews that it left standing, and one that
// they cannot open, for the people that they are asked about.
type vacancy struct {
	app.Vacancy
	opens    bool
	finished *time.Time
	client   *app.Client
	stages   map[string]app.Stage
	limits   businessdays.Limits
}

// world reads everything in one snapshot, so that nobody is in two places at once.
func (s *Store) world(ctx context.Context, company, user uuid.UUID, now time.Time, done bool) (*app.World, error) {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, fmt.Errorf("read inbox: %w", err)
	}
	defer tx.Rollback(context.WithoutCancel(ctx))
	r := reader{tx: tx, company: company, user: user, now: now}
	out := &app.World{Now: now, Calendar: s.calendar, UserID: user, Snoozes: map[string]app.Snooze{}}
	if err := r.vacancies(ctx, s.stages); err != nil || len(r.byID) == 0 {
		return out, err
	}
	if out.Sent, err = r.sent(ctx); err != nil {
		return nil, err
	}
	if out.Idle, err = r.idle(ctx); err != nil {
		return nil, err
	}
	if out.Meetings, err = r.meetings(ctx); err != nil {
		return nil, err
	}
	if out.Proposed, err = r.proposed(ctx); err != nil {
		return nil, err
	}
	if out.Arrivals, err = r.arrivals(ctx); err != nil {
		return nil, err
	}
	if out.Decisions, err = r.decisions(ctx); err != nil {
		return nil, err
	}
	if done {
		if out.Done, err = r.done(ctx); err != nil {
			return nil, err
		}
		met, err := r.met(ctx)
		if err != nil {
			return nil, err
		}
		accepted, err := r.accepted(ctx)
		if err != nil {
			return nil, err
		}
		decided, err := r.decided(ctx)
		if err != nil {
			return nil, err
		}
		out.Done = slices.Concat(out.Done, met, accepted, decided)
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
	rows, err := r.tx.Query(ctx, `SELECT d.id,COALESCE(convert_from(d.fields,'UTF8')::jsonb->'fields'->>'title',''),rq.id,rq.kind,rq.name,pc.configuration,(SELECT s.settings->'columns' FROM job_draft_process_settings s WHERE s.draft_id=d.id),CASE WHEN vp.process_status='finished' THEN COALESCE(vp.process_finished_at,vp.closed_at,vp.published_at) END,`+fmt.Sprintf(openSQL, "$2")+`
 FROM job_drafts d JOIN vacancy_processes vp ON vp.id=d.id
 LEFT JOIN job_draft_requesters rq ON rq.id=d.requester_id AND rq.company_id=d.company_id
 LEFT JOIN job_draft_pipeline_configs pc ON pc.draft_id=d.id
 WHERE d.company_id=$1 AND (vp.process_status<>'finished' OR EXISTS (SELECT 1 FROM interviews i WHERE i.vacancy_id=d.id AND i.status='scheduled' AND i.outcome IS NULL
  AND i.starts_at+make_interval(mins=>i.duration_minutes)>$3)) AND (`+fmt.Sprintf(openSQL, "$2")+` OR EXISTS (SELECT 1 FROM vacancy_approvers a WHERE a.draft_id=d.id AND a.user_id=$2))`, r.company, r.user, r.now)
	if err != nil {
		return fmt.Errorf("read inbox vacancies: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		v := &vacancy{}
		var client *uuid.UUID
		var kind, name *string
		var config, columns []byte
		if err := rows.Scan(&v.ID, &v.Title, &client, &kind, &name, &config, &columns, &v.finished, &v.opens); err != nil {
			return fmt.Errorf("read inbox vacancies: %w", err)
		}
		if client != nil {
			v.client = &app.Client{ID: *client, Kind: *kind, Name: *name}
		}
		if v.stages, err = stagesFrom(v.ID, config); err != nil {
			return fmt.Errorf("read stages of vacancy %s: %w", v.ID, err)
		}
		if v.limits, err = businessdays.ReadLimits(columns); err != nil {
			return fmt.Errorf("read limits of vacancy %s: %w", v.ID, err)
		}
		r.byID[v.ID] = v
		if v.finished == nil && v.opens {
			r.ids = append(r.ids, v.ID)
		}
	}
	return rows.Err()
}

func (r *reader) place(p *app.Person, id uuid.UUID, stage string) {
	v := r.byID[id]
	p.Vacancy, p.Client = v.Vacancy, v.client
	p.Stage = v.stages[stage]
	p.Stage.ID, p.Stage.Limit = stage, v.limits.Of(stage)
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
 EXISTS(SELECT 1 FROM participation_stage_history h WHERE h.participation_id=p.id AND `+history.ByHand+` AND h.created_at>cs.effective_at)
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
// answered. N business days are at least N dates, that take more than N-1 whole days: whoever arrived after that is not
// read, counting with the shortest limit of these vacancies.
func (r *reader) idle(ctx context.Context) ([]app.Person, error) {
	shortest := businessdays.StalledThreshold
	for _, id := range r.ids {
		for _, days := range r.byID[id].limits {
			shortest = min(shortest, days)
		}
	}
	rows, err := r.tx.Query(ctx, `SELECT * FROM (SELECT p.id,p.process_id,`+nameSQL+`,p.stage_id,`+enteredSQL+` AS entered FROM process_participations p
 JOIN job_drafts d ON d.id=p.process_id JOIN vacancy_processes vp ON vp.id=d.id`+personSQL+`
 WHERE p.process_id=ANY($2) AND p.discarded_at IS NULL AND p.created_at<$5 AND vp.status<>'closed' AND `+followsSQL+`
 AND NOT EXISTS (SELECT 1 FROM client_submissions cs WHERE cs.participation_id=p.id AND cs.status<>'withdrawn' AND cs.outcome IS NULL)) idle WHERE entered<$5`,
		r.company, r.ids, r.user, r.owner, r.now.AddDate(0, 0, 1-shortest))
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

// guestsSQL is who comes to the interview i, the candidate first.
const guestsSQL = `(SELECT COALESCE(jsonb_agg(jsonb_build_object('name',CASE g.kind WHEN 'candidate' THEN ` + nameSQL + ` WHEN 'contact' THEN gc.full_name WHEN 'member' THEN gu.full_name ELSE COALESCE(g.name,'') END,
    'kind',g.kind,'response',g.response,'responded_at',g.responded_at,'note',g.note,'me',COALESCE(g.user_id=$3,false)) ORDER BY array_position(ARRAY['candidate','contact','member','other'],g.kind),g.created_at,g.id),'[]'::jsonb)
  FROM interview_guests g LEFT JOIN client_contacts gc ON gc.id=g.contact_id LEFT JOIN users gu ON gu.id=g.user_id WHERE g.interview_id=i.id AND g.removed_at IS NULL)`

// settledSQL is whether somebody did something with the candidate once the interview i was over: then nobody has to say how
// it went, nor to remember what follows.
const settledSQL = `(EXISTS (SELECT 1 FROM participation_stage_history h WHERE h.participation_id=i.participation_id AND h.event_kind IN ('move','discard') AND h.created_at>COALESCE(i.outcome_at,i.starts_at+make_interval(mins=>i.duration_minutes)))
  OR EXISTS (SELECT 1 FROM interviews later WHERE later.participation_id=i.participation_id AND later.status='scheduled' AND later.id<>i.id AND later.created_at>i.starts_at))`

// meetings reads the interviews that may ask for something: to come, or over and with nothing done since. One that took
// place long ago is no longer worth a reminder.
func (r *reader) meetings(ctx context.Context) ([]app.Meeting, error) {
	opened := []uuid.UUID{}
	for id, v := range r.byID {
		if v.opens {
			opened = append(opened, id)
		}
	}
	rows, err := r.tx.Query(ctx, `SELECT i.id,i.participation_id,i.vacancy_id,`+nameSQL+`,p.stage_id,`+enteredSQL+`,CASE WHEN `+fmt.Sprintf(openSQL, "i.scheduled_by")+` THEN i.scheduled_by=$3 ELSE `+followsSQL+` END,
 i.starts_at,i.duration_minutes,i.mode,i.place,i.created_at,p.discarded_at IS NOT NULL,COALESCE(i.outcome,''),i.outcome_at,`+settledSQL+`,`+guestsSQL+`
 FROM interviews i JOIN job_drafts d ON d.id=i.vacancy_id JOIN process_participations p ON p.id=i.participation_id`+personSQL+`
 WHERE i.company_id=$1 AND i.vacancy_id=ANY($2) AND i.status='scheduled' AND (i.outcome IS NULL OR i.outcome_at>$5)`,
		r.company, opened, r.user, r.owner, r.now.Add(-app.MaxSnooze))
	if err != nil {
		return nil, fmt.Errorf("read inbox interviews: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (app.Meeting, error) {
		var m app.Meeting
		var vacancy uuid.UUID
		var stage string
		if err := row.Scan(&m.ID, &m.Participation, &vacancy, &m.Name, &stage, &m.EnteredStage, &m.Mine, &m.StartsAt, &m.Minutes, &m.Mode, &m.Place, &m.Created, &m.Discarded, &m.Outcome, &m.OutcomeAt, &m.Settled, &m.Guests); err != nil {
			return m, err
		}
		r.place(&m.Person, vacancy, stage)
		m.FinishedAt = utc(r.byID[vacancy].finished)
		m.Finished = m.FinishedAt != nil
		m.StartsAt, m.Created, m.OutcomeAt = m.StartsAt.UTC(), m.Created.UTC(), utc(m.OutcomeAt)
		return m, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read inbox interviews: %w", err)
	}
	return out, nil
}

// done reads what was solved in the last days (C5): questions with an answer, answers that moved the
// candidate on their own, and the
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
  (SELECT 'to_move',cs.effective_at,NULL,NULL,cs.outcome->>'to_stage_id',cs.effective_at,NULL,'advanced' WHERE (cs.outcome->>'moved')::boolean AND cs.status='approved')
  UNION ALL
  (SELECT 'declined',cs.effective_at,NULL,cs.decision_comment,cs.outcome->>'to_stage_id',cs.effective_at,NULL,'returned' WHERE (cs.outcome->>'moved')::boolean AND cs.status='rejected')
  UNION ALL
  (SELECT CASE WHEN cs.status='rejected' THEN 'declined' ELSE 'to_move' END,cs.effective_at,NULL,cs.decision_comment,CASE WHEN h.event_kind='move' THEN h.stage_id::text END,h.created_at,au.full_name,CASE WHEN h.event_kind='discard' THEN 'discarded' ELSE 'moved' END
   FROM participation_stage_history h LEFT JOIN users au ON au.id=h.actor_id
   WHERE cs.outcome->>'reason' IN ('rejected','manual','next_is_placement') AND NOT (cs.outcome->>'moved')::boolean AND h.participation_id=p.id AND h.event_kind IN ('move','discard') AND h.created_at>cs.effective_at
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

// met reads the interviews of the last days whose question was answered: how each one went and who said it.
func (r *reader) met(ctx context.Context) ([]app.Item, error) {
	rows, err := r.tx.Query(ctx, `SELECT i.id,i.participation_id,i.vacancy_id,`+nameSQL+`,p.stage_id,i.starts_at,i.duration_minutes,i.mode,i.place,`+guestsSQL+`,i.outcome,i.outcome_at,au.full_name
 FROM interviews i JOIN job_drafts d ON d.id=i.vacancy_id JOIN process_participations p ON p.id=i.participation_id`+personSQL+` LEFT JOIN users au ON au.id=i.outcome_by
 WHERE i.company_id=$1 AND i.vacancy_id=ANY($2) AND i.status='scheduled' AND i.outcome_at>=$5 AND CASE WHEN `+fmt.Sprintf(openSQL, "i.scheduled_by")+` THEN i.scheduled_by=$3 ELSE `+followsSQL+` END
 ORDER BY i.outcome_at DESC,i.id LIMIT `+fmt.Sprint(app.MaxDone), r.company, r.ids, r.user, r.owner, r.now.AddDate(0, 0, -app.DoneDays))
	if err != nil {
		return nil, fmt.Errorf("read answered interviews: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (app.Item, error) {
		item := app.Item{Kind: app.KindInterviewHow, CandidatesTotal: 1, Contacts: []app.Contact{}, Done: &app.Done{}, Interview: &app.Interview{}}
		var person app.Person
		var vacancy uuid.UUID
		var stage string
		if err := row.Scan(&item.Interview.ID, &person.Participation, &vacancy, &person.Name, &stage, &item.Interview.StartsAt, &item.Interview.Minutes, &item.Interview.Mode, &item.Interview.Place, &item.Interview.Guests, &item.Done.Result, &item.Done.At, &item.Done.ByName); err != nil {
			return item, err
		}
		r.place(&person, vacancy, stage)
		item.ID = item.Kind + ":" + item.Interview.ID.String()
		item.Interview.StartsAt, item.Done.At = item.Interview.StartsAt.UTC(), item.Done.At.UTC()
		item.At, item.Vacancy, item.Client, item.Stage = item.Done.At, person.Vacancy, person.Client, &person.Stage
		item.Candidates = []app.Candidate{{ParticipationID: person.Participation, FullName: person.Name}}
		return item, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read answered interviews: %w", err)
	}
	return out, nil
}

// proposed reads what the rules propose, while nothing else has happened to that person and there is still somewhere to go.
func (r *reader) proposed(ctx context.Context) ([]app.Proposed, error) {
	rows, err := r.tx.Query(ctx, `SELECT a.id,a.trigger,a.acted_at,p.id,p.process_id,`+nameSQL+`,p.stage_id,`+enteredSQL+`,`+followsSQL+`
 FROM automation_runs a JOIN process_participations p ON p.id=a.participation_id AND p.discarded_at IS NULL AND p.stage_id=a.stage_id JOIN job_drafts d ON d.id=p.process_id`+personSQL+`
 WHERE a.company_id=$1 AND a.process_id=ANY($2) AND a.outcome='proposed' AND a.answered IS NULL
 AND a.history_id=(SELECT h.id FROM participation_stage_history h WHERE h.participation_id=p.id ORDER BY h.created_at DESC,h.id DESC LIMIT 1)`, r.company, r.ids, r.user, r.owner)
	if err != nil {
		return nil, fmt.Errorf("read proposals: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (app.Proposed, error) {
		var p app.Proposed
		var vacancy uuid.UUID
		var stage string
		if err := row.Scan(&p.Run, &p.Trigger, &p.At, &p.Participation, &vacancy, &p.Name, &stage, &p.EnteredStage, &p.Mine); err != nil {
			return p, err
		}
		r.place(&p.Person, vacancy, stage)
		p.At, p.Next = p.At.UTC(), r.after(vacancy, p.Stage)
		return p, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read proposals: %w", err)
	}
	return slices.DeleteFunc(out, func(p app.Proposed) bool { return p.Next.ID == "" }), nil
}

// after is the column that follows, empty when nobody but a person may take somebody there.
func (r *reader) after(vacancy uuid.UUID, stage app.Stage) app.Stage {
	if stage.Next == "" {
		return app.Stage{}
	}
	next := r.byID[vacancy].stages[stage.Next]
	next.ID = stage.Next
	return next
}

// arrivals reads who came into a column that tells whoever asks: its whole team, or who is responsible for it.
func (r *reader) arrivals(ctx context.Context) ([]app.Arrival, error) {
	rows, err := r.tx.Query(ctx, `SELECT a.text,a.created_at,p.id,p.process_id,`+nameSQL+`,p.stage_id,`+enteredSQL+`,`+followsSQL+`
 FROM automation_arrivals a JOIN process_participations p ON p.id=a.participation_id AND p.discarded_at IS NULL AND p.stage_id=a.stage_id JOIN job_drafts d ON d.id=p.process_id`+personSQL+`
 WHERE a.company_id=$1 AND a.process_id=ANY($2) AND a.done_at IS NULL AND (a.recipient='team' OR `+followsSQL+`)`, r.company, r.ids, r.user, r.owner)
	if err != nil {
		return nil, fmt.Errorf("read arrivals: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (app.Arrival, error) {
		var a app.Arrival
		var vacancy uuid.UUID
		var stage string
		if err := row.Scan(&a.Text, &a.At, &a.Participation, &vacancy, &a.Name, &stage, &a.EnteredStage, &a.Mine); err != nil {
			return a, err
		}
		r.place(&a.Person, vacancy, stage)
		a.At = a.At.UTC()
		return a, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read arrivals: %w", err)
	}
	return out, nil
}

// accepted reads the proposals that somebody accepted in the last days.
func (r *reader) accepted(ctx context.Context) ([]app.Item, error) {
	rows, err := r.tx.Query(ctx, `SELECT a.id,a.trigger,a.acted_at,a.answered_at,by.full_name,p.id,p.process_id,`+nameSQL+`,a.stage_id,COALESCE(CASE WHEN p.discarded_at IS NULL THEN p.stage_id ELSE p.previous_stage_id END,a.stage_id)
 FROM automation_runs a JOIN process_participations p ON p.id=a.participation_id JOIN job_drafts d ON d.id=p.process_id`+personSQL+` LEFT JOIN users by ON by.id=a.answered_by
 WHERE a.company_id=$1 AND a.process_id=ANY($2) AND a.answered='accepted' AND a.answered_at>=$5 AND `+followsSQL+`
 ORDER BY a.answered_at DESC,a.id LIMIT `+fmt.Sprint(app.MaxDone), r.company, r.ids, r.user, r.owner, r.now.AddDate(0, 0, -app.DoneDays))
	if err != nil {
		return nil, fmt.Errorf("read accepted proposals: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (app.Item, error) {
		item := app.Item{Kind: app.KindProposed, CandidatesTotal: 1, Contacts: []app.Contact{}, Done: &app.Done{Result: app.ResultMoved}, Proposal: &app.Proposal{}}
		var person app.Person
		var vacancy uuid.UUID
		var from, now string
		if err := row.Scan(&item.Proposal.Run, &item.Proposal.Trigger, &item.At, &item.Done.At, &item.Done.ByName, &person.Participation, &vacancy, &person.Name, &from, &now); err != nil {
			return item, err
		}
		r.place(&person, vacancy, from)
		item.Proposal.Next = r.after(vacancy, person.Stage)
		// What was done is told with the column where they are now, as the rest of the view does.
		r.place(&person, vacancy, now)
		item.ID, item.At, item.Done.At = item.Kind+":"+item.Proposal.Run.String(), item.At.UTC(), item.Done.At.UTC()
		item.Vacancy, item.Client, item.Stage = person.Vacancy, person.Client, &person.Stage
		item.Candidates = []app.Candidate{{ParticipationID: person.Participation, FullName: person.Name}}
		return item, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read accepted proposals: %w", err)
	}
	return out, nil
}
