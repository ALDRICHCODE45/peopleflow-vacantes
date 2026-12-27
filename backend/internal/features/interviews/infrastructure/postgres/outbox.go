package postgres

import (
	"context"
	"fmt"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/application"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// What each guest is told, queued with the write that causes it (interviews-v1 §4). The rows are facts to send later:
// the loop reads the interview again before every email.

const (
	zone = `'America/Mexico_City'`
	// toldSQL is whether the guest g heard of the interview, or is hearing right now: an attempt may have arrived.
	toldSQL = `EXISTS (SELECT 1 FROM interview_emails told WHERE told.guest_id=g.id AND told.kind IN ('invitation','changed','nudge')
  AND (told.status='sent' OR told.status='pending' AND told.attempts>0))`
	// waitingSQL is an email nobody is sending. What was already on its way is checked by the loop itself.
	waitingSQL = `e.status='pending' AND e.lease_until IS NULL`
)

// hold keeps the loop from taking an email of this interview until the write ends. The statements after it see what the
// loop took before.
func hold(ctx context.Context, tx pgx.Tx, id uuid.UUID) error {
	if _, err := tx.Exec(ctx, `SELECT 1 FROM interview_emails WHERE interview_id=$1 AND status='pending' ORDER BY id FOR UPDATE`, id); err != nil {
		return fmt.Errorf("hold emails: %w", err)
	}
	return nil
}

// announce queues what is missing for whoever is invited: the news in a minute, so that it can be undone, and the
// reminders still to come (E10). Whoever has emails of this sequence keeps them.
func announce(ctx context.Context, tx pgx.Tx, id uuid.UUID, now time.Time) error {
	if _, err := tx.Exec(ctx, `INSERT INTO interview_emails (id,interview_id,guest_id,kind,sequence,dedupe_key,due_at)
 SELECT gen_random_uuid(),i.id,g.id,x.kind,i.sequence,concat_ws(':',i.id,g.id,x.kind,i.sequence),x.due_at
 FROM interviews i JOIN interview_guests g ON g.interview_id=i.id AND g.removed_at IS NULL
 CROSS JOIN LATERAL (VALUES (CASE WHEN `+toldSQL+` THEN 'changed' ELSE 'invitation' END,$2::timestamptz+interval '60 seconds'),
  ('day_before',(date_trunc('day',i.starts_at AT TIME ZONE `+zone+`)-interval '15 hours') AT TIME ZONE `+zone+`),
  ('soon',i.starts_at-interval '30 minutes')) AS x(kind,due_at)
 WHERE i.id=$1 AND x.due_at>$2
 AND NOT EXISTS (SELECT 1 FROM interview_emails e WHERE e.guest_id=g.id AND e.sequence=i.sequence AND e.kind<>'nudge')`, id, now); err != nil {
		return fmt.Errorf("queue emails: %w", err)
	}
	return nil
}

// outdate drops the emails that talk about the hour or the place that changed.
func outdate(ctx context.Context, tx pgx.Tx, id uuid.UUID) error {
	if _, err := tx.Exec(ctx, `UPDATE interview_emails e SET status='skipped',skip_reason='changed' WHERE e.interview_id=$1 AND e.kind<>'cancelled' AND `+waitingSQL, id); err != nil {
		return fmt.Errorf("drop old emails: %w", err)
	}
	return nil
}

// dismiss drops what was waiting for whoever is no longer expected, because they were removed or it was cancelled, and
// tells them once, only if they had heard of it (E9).
func dismiss(ctx context.Context, tx pgx.Tx, id uuid.UUID, now time.Time) error {
	const gone = ` FROM interviews i JOIN interview_guests g ON g.interview_id=i.id WHERE i.id=$1 AND (g.removed_at IS NOT NULL OR i.status='cancelled')`
	if _, err := tx.Exec(ctx, `UPDATE interview_emails e SET status='skipped',skip_reason=x.reason
 FROM (SELECT g.id,CASE WHEN g.removed_at IS NOT NULL THEN 'removed' ELSE 'cancelled' END AS reason`+gone+`) x
 WHERE e.guest_id=x.id AND e.kind<>'cancelled' AND `+waitingSQL, id); err != nil {
		return fmt.Errorf("drop emails of who is not expected: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO interview_emails (id,interview_id,guest_id,kind,sequence,dedupe_key,due_at)
 SELECT gen_random_uuid(),i.id,g.id,'cancelled',i.sequence,concat_ws(':',i.id,g.id,'cancelled'),$2`+gone+` AND `+toldSQL+`
 ON CONFLICT (dedupe_key) DO NOTHING`, id, now); err != nil {
		return fmt.Errorf("queue cancellations: %w", err)
	}
	return nil
}

// Nudge reminds one guest who has not answered, once a day. Whoever is about to get the invitation needs none.
func (s *Store) Nudge(ctx context.Context, company, actor, vacancy, id, guest uuid.UUID, now time.Time) error {
	return s.board.Mutate(ctx, company, actor, vacancy, func(ctx context.Context, tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT 1 FROM interviews WHERE id=$1 AND company_id=$2 AND vacancy_id=$3 FOR UPDATE`, id, company, vacancy); err != nil {
			return fmt.Errorf("lock interview: %w", err)
		}
		interview, err := one(ctx, tx, company, actor, vacancy, id, now)
		if err != nil {
			return err
		}
		var asked *app.Guest
		for i := range interview.Guests {
			if interview.Guests[i].ID == guest {
				asked = &interview.Guests[i]
			}
		}
		if asked == nil {
			return app.ErrNotFound
		}
		if interview.Status != app.StatusScheduled || !now.Before(interview.StartsAt) || asked.Response != app.ResponsePending {
			return app.ErrClosed
		}
		if asked.Kind == app.KindCandidate {
			if err := inProcess(ctx, tx, company, vacancy, interview.Candidate.ParticipationID, false); err != nil {
				return err
			}
		}
		queued, err := tx.Exec(ctx, `INSERT INTO interview_emails (id,interview_id,guest_id,kind,sequence,dedupe_key,due_at)
 SELECT gen_random_uuid(),i.id,$2,'nudge',i.sequence,concat_ws(':',i.id,$2::uuid,'nudge',($3::timestamptz AT TIME ZONE `+zone+`)::date),$3 FROM interviews i WHERE i.id=$1
 AND NOT EXISTS (SELECT 1 FROM interview_emails e WHERE e.guest_id=$2 AND e.kind IN ('invitation','changed') AND e.status='pending')
 ON CONFLICT (dedupe_key) DO NOTHING`, id, guest, now)
		if err != nil {
			return fmt.Errorf("queue nudge: %w", err)
		}
		if queued.RowsAffected() == 0 {
			return app.ErrAlreadyReminded
		}
		return nil
	})
}
