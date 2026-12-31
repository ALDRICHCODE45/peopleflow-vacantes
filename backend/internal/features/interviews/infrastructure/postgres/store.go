// Package postgres stores interviews inside the board's transaction (interviews-v1 §1, §2).
package postgres

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"time"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/application"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Store struct {
	pool  *pgxpool.Pool
	board app.Board
	audit auditport.AuditEventRepository
	// tookPlace is told, in the same transaction, that somebody was interviewed. Optional.
	tookPlace func(ctx context.Context, tx pgx.Tx, participation uuid.UUID) error
	names     StageNames
}

// StageNames are the columns of a vacancy by id, from what it has saved, if anything.
type StageNames func(vacancy uuid.UUID, saved []byte) map[string]string

var _ app.Desk = (*Store)(nil)

func NewStore(pool *pgxpool.Pool, board app.Board, events auditport.AuditEventRepository) *Store {
	return &Store{pool: pool, board: board, audit: events}
}

// WhenTookPlace lets another feature know that an interview took place.
func (s *Store) WhenTookPlace(tell func(ctx context.Context, tx pgx.Tx, participation uuid.UUID) error) *Store {
	s.tookPlace = tell
	return s
}

// WithStageNames lets the calendar say which column asks for an interview.
func (s *Store) WithStageNames(names StageNames) *Store { s.names = names; return s }

// Schedule writes the interview and its guests, or nothing. The same request again gives the same answer.
func (s *Store) Schedule(ctx context.Context, company, actor, vacancy uuid.UUID, in app.New, now time.Time) (app.Interview, error) {
	hash, err := in.Hash()
	if err != nil {
		return app.Interview{}, err
	}
	var out app.Interview
	err = s.board.Mutate(ctx, company, actor, vacancy, func(ctx context.Context, tx pgx.Tx) error {
		var stored []byte
		var mine bool
		err := tx.QueryRow(ctx, `SELECT content_hash,company_id=$2 AND vacancy_id=$3 FROM interviews WHERE id=$1`, in.ID, company, vacancy).Scan(&stored, &mine)
		if err == nil {
			if !mine || !bytes.Equal(stored, hash) {
				return app.ErrExists
			}
			out, err = one(ctx, tx, company, actor, vacancy, in.ID, now)
			return err
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("read interview: %w", err)
		}
		if err := inProcess(ctx, tx, company, vacancy, in.Participation, in.WithoutEmail); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO interviews (id,company_id,vacancy_id,participation_id,scheduled_by,starts_at,duration_minutes,mode,place,message,content_hash)
 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, in.ID, company, vacancy, in.Participation, actor, in.StartsAt, in.Minutes, in.Mode, in.Place, in.Message, hash); err != nil {
			var taken *pgconn.PgError
			// Two vacancies at once with the same id: only one holds this lock.
			if errors.As(err, &taken) && taken.Code == "23505" {
				return app.ErrExists
			}
			return fmt.Errorf("insert interview: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO interview_guests (id,interview_id,kind) VALUES ($1,$2,'candidate')`, uuid.New(), in.ID); err != nil {
			return fmt.Errorf("invite candidate: %w", err)
		}
		if err := invite(ctx, tx, company, vacancy, in.ID, in.Guests, now); err != nil {
			return err
		}
		if err := s.record(ctx, tx, audit.EventInterviewScheduled, company, actor, vacancy, in.ID, in.Participation, nil); err != nil {
			return err
		}
		if err := announce(ctx, tx, in.ID, now); err != nil {
			return err
		}
		out, err = one(ctx, tx, company, actor, vacancy, in.ID, now)
		return err
	})
	return out, err
}

// Change replaces when, how and with whom. Whoever stays is asked again only when it matters to them (E8).
func (s *Store) Change(ctx context.Context, company, actor, vacancy, id uuid.UUID, in app.Change, now time.Time) (app.Interview, error) {
	return s.write(ctx, s.board.Mutate, company, actor, vacancy, id, in.Version, now, func(ctx context.Context, tx pgx.Tx, before app.Interview) error {
		if before.Status != app.StatusScheduled || before.Outcome != nil || !now.Before(before.StartsAt) {
			return app.ErrClosed
		}
		if err := inProcess(ctx, tx, company, vacancy, before.Candidate.ParticipationID, in.WithoutEmail); err != nil {
			return err
		}
		told := app.Compare(before, in.Plan)
		if _, err := tx.Exec(ctx, `UPDATE interviews SET starts_at=$2,duration_minutes=$3,mode=$4,place=$5,message=$6,sequence=sequence+$7 WHERE id=$1`,
			id, in.StartsAt, in.Minutes, in.Mode, in.Place, in.Message, count(told.News)); err != nil {
			return fmt.Errorf("change interview: %w", err)
		}
		if _, err := tx.Exec(ctx, `UPDATE interview_guests SET removed_at=$2 WHERE interview_id=$1 AND removed_at IS NULL AND CASE kind
 WHEN 'contact' THEN contact_id<>ALL($3) WHEN 'member' THEN user_id<>ALL($4) WHEN 'other' THEN email<>ALL($5) ELSE false END`,
			id, now, in.Guests.ContactIDs, in.Guests.UserIDs, emails(in.Guests.Others)); err != nil {
			return fmt.Errorf("remove guests: %w", err)
		}
		if told.Ask {
			if _, err := tx.Exec(ctx, `UPDATE interview_guests SET response='pending',responded_at=NULL,note=NULL,can_days=NULL,can_part=NULL,leaves_process=false WHERE interview_id=$1 AND removed_at IS NULL`, id); err != nil {
				return fmt.Errorf("ask guests again: %w", err)
			}
		}
		if err := invite(ctx, tx, company, vacancy, id, in.Guests, now); err != nil {
			return err
		}
		if err := s.record(ctx, tx, audit.EventInterviewChanged, company, actor, vacancy, id, before.Candidate.ParticipationID, nil); err != nil {
			return err
		}
		if told.News {
			if err := outdate(ctx, tx, id); err != nil {
				return err
			}
		}
		if err := dismiss(ctx, tx, id, now); err != nil {
			return err
		}
		return announce(ctx, tx, id, now)
	})
}

// Cancel works for somebody who is already out of the process: their interview is what has to go.
func (s *Store) Cancel(ctx context.Context, company, actor, vacancy, id uuid.UUID, in app.Cancel, now time.Time) (app.Interview, error) {
	return s.write(ctx, s.board.Settle, company, actor, vacancy, id, in.Version, now, func(ctx context.Context, tx pgx.Tx, before app.Interview) error {
		if before.Status != app.StatusScheduled || before.Outcome != nil || !now.Before(before.EndsAt()) {
			return app.ErrClosed
		}
		if _, err := tx.Exec(ctx, `UPDATE interviews SET status='cancelled',cancelled_at=$2,cancelled_by=$3,cancel_message=$4,sequence=sequence+1 WHERE id=$1`, id, now, actor, in.Message); err != nil {
			return fmt.Errorf("cancel interview: %w", err)
		}
		if err := s.record(ctx, tx, audit.EventInterviewCancelled, company, actor, vacancy, id, before.Candidate.ParticipationID, nil); err != nil {
			return err
		}
		return dismiss(ctx, tx, id, now)
	})
}

// Record keeps how it went. It moves nobody (S8), so a finished process accepts it.
func (s *Store) Record(ctx context.Context, company, actor, vacancy, id uuid.UUID, in app.Outcome, now time.Time) (app.Interview, error) {
	return s.write(ctx, s.board.Settle, company, actor, vacancy, id, in.Version, now, func(ctx context.Context, tx pgx.Tx, before app.Interview) error {
		if before.Status != app.StatusScheduled {
			return app.ErrClosed
		}
		if now.Before(before.StartsAt) {
			return app.ErrNotStarted
		}
		if _, err := tx.Exec(ctx, `UPDATE interviews SET outcome=$2::text,outcome_at=CASE WHEN $2::text IS NOT NULL THEN $3::timestamptz END,outcome_by=CASE WHEN $2::text IS NOT NULL THEN $4::uuid END WHERE id=$1`,
			id, in.Outcome, now, actor); err != nil {
			return fmt.Errorf("record how the interview went: %w", err)
		}
		outcome := "none"
		if in.Outcome != nil {
			outcome = *in.Outcome
		}
		if s.tookPlace != nil && outcome == app.OutcomeTookPlace {
			if err := s.tookPlace(ctx, tx, before.Candidate.ParticipationID); err != nil {
				return err
			}
		}
		return s.record(ctx, tx, audit.EventInterviewOutcomeRecorded, company, actor, vacancy, id, before.Candidate.ParticipationID, map[string]string{"outcome": outcome})
	})
}

// TakeBack forgets an interview that nobody was told about.
func (s *Store) TakeBack(ctx context.Context, company, actor, vacancy, id uuid.UUID, now time.Time) error {
	return s.board.Mutate(ctx, company, actor, vacancy, func(ctx context.Context, tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT 1 FROM interviews WHERE id=$1 AND company_id=$2 AND vacancy_id=$3 FOR UPDATE`, id, company, vacancy); err != nil {
			return fmt.Errorf("lock interview: %w", err)
		}
		if err := hold(ctx, tx, id); err != nil {
			return err
		}
		before, err := one(ctx, tx, company, actor, vacancy, id, now)
		if err != nil {
			return err
		}
		if before.Status != app.StatusScheduled || before.Outcome != nil {
			return app.ErrClosed
		}
		// Whoever was removed counts: they may have heard of it.
		var told bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM interview_guests g WHERE g.interview_id=$1 AND `+toldSQL+`)`, id).Scan(&told); err != nil {
			return fmt.Errorf("read who was told: %w", err)
		}
		if told {
			return app.ErrAlreadyTold
		}
		if _, err := tx.Exec(ctx, `DELETE FROM interview_emails WHERE interview_id=$1`, id); err != nil {
			return fmt.Errorf("take back emails: %w", err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM interview_links l USING interview_guests g WHERE l.guest_id=g.id AND g.interview_id=$1`, id); err != nil {
			return fmt.Errorf("take back links: %w", err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM interview_guests WHERE interview_id=$1`, id); err != nil {
			return fmt.Errorf("take back guests: %w", err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM interviews WHERE id=$1`, id); err != nil {
			return fmt.Errorf("take back interview: %w", err)
		}
		return s.record(ctx, tx, audit.EventInterviewCancelled, company, actor, vacancy, id, before.Candidate.ParticipationID, nil)
	})
}

// Of is the interviews of one candidate, the latest first; or, without one, those of the vacancy that still ask for something.
func (s *Store) Of(ctx context.Context, company, actor, vacancy, participation uuid.UUID, now time.Time) ([]app.Interview, error) {
	var out []app.Interview
	err := s.board.Read(ctx, company, actor, vacancy, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		if participation == uuid.Nil {
			out, err = interviews(ctx, tx, company, actor, now, `i.vacancy_id=$3 AND i.status='scheduled' AND i.outcome IS NULL ORDER BY i.starts_at,i.id`, vacancy)
			return err
		}
		out, err = interviews(ctx, tx, company, actor, now, `i.vacancy_id=$3 AND i.participation_id=$4 ORDER BY i.starts_at DESC,i.id`, vacancy, participation)
		return err
	})
	return out, err
}

// Calendar is what this person has to attend or to look after, and who still needs a time (E14). It opens no vacancy: each
// row says whether they can.
func (s *Store) Calendar(ctx context.Context, company, actor uuid.UUID, from, to, now time.Time) (app.Page, error) {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return app.Page{}, fmt.Errorf("read calendar: %w", err)
	}
	defer tx.Rollback(context.WithoutCancel(ctx))
	out := app.Page{Now: now.UTC(), Me: actor}
	out.Items, err = interviews(ctx, tx, company, actor, now, `i.status='scheduled' AND i.starts_at<$4 AND i.starts_at+make_interval(mins=>i.duration_minutes)>$3
 AND (`+mineSQL+` OR EXISTS (SELECT 1 FROM interview_guests g WHERE g.interview_id=i.id AND g.user_id=$2 AND g.removed_at IS NULL))
 ORDER BY i.starts_at,i.id`, from, to)
	if err != nil {
		return app.Page{}, err
	}
	if out.ToSchedule, err = waiting(ctx, tx, company, actor, now, s.names); err != nil {
		return app.Page{}, err
	}
	return out, nil
}

// opening is how the vacancy is held: Mutate or Settle.
type opening func(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(context.Context, pgx.Tx) error) error

// write holds the interview, checks that the page saw the last version, and answers with what is left.
func (s *Store) write(ctx context.Context, open opening, company, actor, vacancy, id uuid.UUID, version int64, now time.Time, fn func(context.Context, pgx.Tx, app.Interview) error) (app.Interview, error) {
	var out app.Interview
	err := open(ctx, company, actor, vacancy, func(ctx context.Context, tx pgx.Tx) error {
		// The guests answer without the lock of the vacancy, so the row is held too.
		if _, err := tx.Exec(ctx, `SELECT 1 FROM interviews WHERE id=$1 AND company_id=$2 AND vacancy_id=$3 FOR UPDATE`, id, company, vacancy); err != nil {
			return fmt.Errorf("lock interview: %w", err)
		}
		if err := hold(ctx, tx, id); err != nil {
			return err
		}
		before, err := one(ctx, tx, company, actor, vacancy, id, now)
		if err != nil {
			return err
		}
		if before.Version != version {
			return &app.Changed{Current: before}
		}
		if err := fn(ctx, tx, before); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE interviews SET version=version+1,updated_at=$2 WHERE id=$1`, id, now); err != nil {
			return fmt.Errorf("number interview: %w", err)
		}
		out, err = one(ctx, tx, company, actor, vacancy, id, now)
		return err
	})
	return out, err
}

func one(ctx context.Context, tx pgx.Tx, company, me, vacancy, id uuid.UUID, now time.Time) (app.Interview, error) {
	found, err := interviews(ctx, tx, company, me, now, `i.vacancy_id=$3 AND i.id=$4`, vacancy, id)
	if err != nil {
		return app.Interview{}, err
	}
	if len(found) == 0 {
		return app.Interview{}, app.ErrNotFound
	}
	return found[0], nil
}

// inProcess holds the candidate: somebody who is out cannot be invited (E2), and whoever has no email is named unless the
// recruiter already knows (E6).
func inProcess(ctx context.Context, tx pgx.Tx, company, vacancy, participation uuid.UUID, withoutEmail bool) error {
	var active bool
	err := tx.QueryRow(ctx, `SELECT discarded_at IS NULL FROM process_participations WHERE id=$1 AND process_id=$2 FOR UPDATE`, participation, vacancy).Scan(&active)
	if errors.Is(err, pgx.ErrNoRows) {
		return app.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("hold candidate: %w", err)
	}
	if !active {
		return app.ErrDiscarded
	}
	if withoutEmail {
		return nil
	}
	var name string
	var email *string
	if err := tx.QueryRow(ctx, `SELECT `+nameSQL+`,`+emailSQL+` FROM process_participations p`+personSQL+` WHERE p.id=$2`, company, participation).Scan(&name, &email); err != nil {
		return fmt.Errorf("read candidate: %w", err)
	}
	if email == nil {
		return &app.WithoutEmail{Guests: []app.GuestName{{Kind: app.KindCandidate, Name: name}}}
	}
	return nil
}

// invite adds whoever is not there yet. A contact belongs to the client of the vacancy and a member to the company (E3);
// anybody else is counted, because we write to them in our name (E4).
func invite(ctx context.Context, tx pgx.Tx, company, vacancy, id uuid.UUID, guests app.Guests, now time.Time) error {
	var contacts, members int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM client_contacts c JOIN job_drafts d ON d.id=$2 AND d.company_id=c.company_id AND d.requester_id=c.client_id
 WHERE c.company_id=$1 AND c.id=ANY($3) AND (c.disabled_at IS NULL OR EXISTS (SELECT 1 FROM interview_guests g WHERE g.interview_id=$4 AND g.contact_id=c.id AND g.removed_at IS NULL))`,
		company, vacancy, guests.ContactIDs, id).Scan(&contacts); err != nil {
		return fmt.Errorf("check contacts: %w", err)
	}
	if contacts != len(guests.ContactIDs) {
		return &app.Invalid{Fields: []app.Field{{Field: "guests.contact_ids", Code: "invalid"}}}
	}
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM company_members WHERE company_id=$1 AND user_id=ANY($2) AND role IN ('owner','recruiter')`, company, guests.UserIDs).Scan(&members); err != nil {
		return fmt.Errorf("check members: %w", err)
	}
	if members != len(guests.UserIDs) {
		return &app.Invalid{Fields: []app.Field{{Field: "guests.user_ids", Code: "invalid"}}}
	}
	if len(guests.Others) > 0 {
		// Two vacancies at once count together.
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('interview_others:'||$1::text,0))`, company); err != nil {
			return fmt.Errorf("count others: %w", err)
		}
	}
	added, err := tx.Exec(ctx, `INSERT INTO interview_guests (id,interview_id,kind,name,email,created_at)
 SELECT gen_random_uuid(),$1,'other',x.name,x.email,$4 FROM unnest($2::text[],$3::text[]) AS x(name,email)
 WHERE NOT EXISTS (SELECT 1 FROM interview_guests g WHERE g.interview_id=$1 AND g.email=x.email AND g.removed_at IS NULL)`, id, names(guests.Others), emails(guests.Others), now)
	if err != nil {
		return fmt.Errorf("invite others: %w", err)
	}
	if added.RowsAffected() > 0 {
		var today int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM interview_guests g JOIN interviews i ON i.id=g.interview_id
 WHERE i.company_id=$1 AND g.kind='other' AND g.created_at>$2`, company, now.Add(-24*time.Hour)).Scan(&today); err != nil {
			return fmt.Errorf("count others: %w", err)
		}
		if today > app.MaxOthersPerDay {
			return &app.Invalid{Fields: []app.Field{{Field: "guests.others", Code: "daily_limit"}}}
		}
	}
	if _, err := tx.Exec(ctx, `INSERT INTO interview_guests (id,interview_id,kind,contact_id,user_id,created_at)
 SELECT gen_random_uuid(),$1,x.kind,x.contact_id,x.user_id,$4 FROM (SELECT 'contact' AS kind,c AS contact_id,NULL::uuid AS user_id FROM unnest($2::uuid[]) c
  UNION ALL SELECT 'member',NULL,m FROM unnest($3::uuid[]) m) x
 WHERE NOT EXISTS (SELECT 1 FROM interview_guests g WHERE g.interview_id=$1 AND g.removed_at IS NULL AND (g.contact_id=x.contact_id OR g.user_id=x.user_id))`,
		id, guests.ContactIDs, guests.UserIDs, now); err != nil {
		return fmt.Errorf("invite contacts and members: %w", err)
	}
	return nil
}

// record writes ids and enums, never a name, an address or a note (§5).
func (s *Store) record(ctx context.Context, tx pgx.Tx, event string, company, actor, vacancy, id, participation uuid.UUID, more map[string]string) error {
	metadata := map[string]string{"vacancy_id": vacancy.String(), "participation_id": participation.String(), "interview_id": id.String()}
	for key, value := range more {
		metadata[key] = value
	}
	if err := s.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.New(), ActorType: audit.ActorTypeUser, ActorID: &actor, EventType: event, EntityType: audit.EntityInterview,
		EntityID: id, CompanyID: &company, VacancyID: &vacancy, Metadata: metadata}); err != nil {
		return fmt.Errorf("audit interview: %w", err)
	}
	return nil
}

func count(yes bool) int {
	if yes {
		return 1
	}
	return 0
}

func emails(others []app.Other) []string {
	out := make([]string, len(others))
	for i, other := range others {
		out[i] = other.Email
	}
	return out
}

func names(others []app.Other) []string {
	out := make([]string, len(others))
	for i, other := range others {
		out[i] = other.Name
	}
	return out
}

// People is who can be invited to an interview. It opens no vacancy: each row is one they may open.
func (s *Store) People(ctx context.Context, company, actor uuid.UUID, search string) ([]app.Person, error) {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, fmt.Errorf("search candidates to interview: %w", err)
	}
	defer tx.Rollback(context.WithoutCancel(ctx))
	return people(ctx, tx, company, actor, search)
}
