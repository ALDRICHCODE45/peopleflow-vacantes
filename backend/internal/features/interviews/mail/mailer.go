package mail

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"runtime/debug"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/infrastructure/postgres"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	interval    = 5 * time.Second
	perTick     = 20
	purgeEvery  = time.Hour
	purgeRows   = 1000
	maxAttempts = 8
	lease       = 2 * time.Minute
	stepTimeout = 10 * time.Second
	sendTimeout = 60 * time.Second
	tokenBytes  = 32
)

var zone = func() *time.Location {
	at, err := time.LoadLocation("America/Mexico_City")
	if err != nil {
		panic("load America/Mexico_City: " + err.Error())
	}
	return at
}()

// Mailer sends what is due, one email at a time, and forgets what is old. Several instances may run at once.
type Mailer struct {
	pool   *pgxpool.Pool
	post   Post
	purged time.Time
}

// NewMailer sends through post; without one nothing is sent, and the purge still runs.
func NewMailer(pool *pgxpool.Pool, post Post) *Mailer {
	return &Mailer{pool: pool, post: post}
}

// Run works until ctx ends.
func (m *Mailer) Run(ctx context.Context) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for ctx.Err() == nil {
		m.round(ctx)
		select {
		case <-ctx.Done():
		case <-ticker.C:
		}
	}
}

func (m *Mailer) round(ctx context.Context) {
	step := func(name string, do func(context.Context) error) {
		defer func() {
			if recover() != nil {
				slog.Error("interview emails step failed", "step", name, "cause", "panic", "stack", string(debug.Stack()))
			}
		}()
		if err := do(ctx); err != nil && ctx.Err() == nil {
			slog.Error("interview emails step failed", "step", name, "code_class", "internal_error", "error", err)
		}
	}
	if m.post != nil {
		step("send", func(ctx context.Context) error { _, err := m.Send(ctx); return err })
	}
	if time.Since(m.purged) >= purgeEvery {
		m.purged = time.Now()
		step("purge", m.Purge)
	}
}

// Send delivers what is due, oldest first, and says how many emails it closed or postponed.
func (m *Mailer) Send(ctx context.Context) (int, error) {
	if n, err := m.failExhausted(ctx); err != nil {
		return 0, fmt.Errorf("close exhausted emails: %w", err)
	} else if n > 0 {
		slog.Error("interview emails gave up", "count", n)
	}
	for done := range perTick {
		if ctx.Err() != nil {
			return done, nil
		}
		claimed, err := m.claim(ctx)
		if errors.Is(err, pgx.ErrNoRows) {
			return done, nil
		}
		if err != nil {
			return done, fmt.Errorf("claim email: %w", err)
		}
		// From here on a shutdown waits: an email on its way must be recorded as sent.
		if err := m.finish(context.WithoutCancel(ctx), claimed, m.attempt(context.WithoutCancel(ctx), claimed)); err != nil {
			return done, err
		}
	}
	return perTick, nil
}

type claimed struct {
	id         uuid.UUID
	interview  uuid.UUID
	guest      uuid.UUID
	kind       string
	sequence   int
	attempts   int32
	leaseUntil time.Time
}

type result struct {
	provider, skip string
	startsAt       time.Time
	err            error
}

func (m *Mailer) attempt(ctx context.Context, c claimed) (out result) {
	defer func() {
		if recover() != nil {
			out = result{err: errors.New("panic")}
		}
	}()
	read, cancel := context.WithTimeout(ctx, stepTimeout)
	defer cancel()
	letter, skip, err := m.write(read, c)
	if err != nil || skip != "" {
		return result{skip: skip, err: err}
	}
	send, stop := context.WithTimeout(ctx, sendTimeout)
	defer stop()
	provider, err := m.post.Deliver(send, letter)
	return result{provider: provider, startsAt: letter.StartsAt, err: err}
}

// write reads the letter as things are now and gives it a fresh link, or says why it should not go.
func (m *Mailer) write(ctx context.Context, c claimed) (Letter, string, error) {
	row, err := m.readLetter(ctx, c)
	if err != nil {
		return Letter{}, "", fmt.Errorf("read letter: %w", err)
	}
	if skip := whyNot(Kind(c.kind), c.sequence, row, time.Now()); skip != "" {
		return Letter{}, skip, nil
	}
	tx, err := m.pool.Begin(ctx)
	if err != nil {
		return Letter{}, "", err
	}
	defer tx.Rollback(ctx)
	secret, hash := newToken()
	if _, err := tx.Exec(ctx, `INSERT INTO interview_links (id,guest_id,token_sha256) VALUES ($1,$2,$3)`, uuid.Must(uuid.NewV7()), c.guest, hash); err != nil {
		return Letter{}, "", fmt.Errorf("insert interview link: %w", err)
	}
	// Committed before the email leaves: whoever opens it at once must find the link working.
	if err := tx.Commit(ctx); err != nil {
		return Letter{}, "", err
	}
	return Letter{
		ID: c.interview, DeliveryID: c.id, Kind: Kind(c.kind),
		GuestName: row.guestName, GuestEmail: *row.email, ForCandidate: row.forCandidate,
		Recruiter: row.recruiter, RecruiterEmail: row.recruiterEmail,
		Agency: row.agency, VacancyTitle: row.vacancyTitle, CandidateName: row.candidateName, ClientName: row.client, With: row.with, Before: row.before,
		Revision: row.revision, Minutes: row.minutes, StartsAt: row.startsAt,
		Mode: row.mode, Place: row.place, Message: row.message, CancelMessage: row.cancelMessage,
		Answered: row.response == "confirmed", Link: secret,
	}, "", nil
}

type letterRow struct {
	email                                          *string
	guestName, recruiter, recruiterEmail           string
	agency, vacancyTitle, candidateName            string
	mode, status, response                         string
	place, message, cancelMessage                  *string
	client                                         string
	with                                           []string
	before                                         *time.Time
	sequence, revision, minutes                    int
	startsAt                                       time.Time
	forCandidate, removed, suppressed, unreachable bool
}

// readLetter is everything an email says, as it is now. The address is read here and stored nowhere (E5). Whoever left the
// agency signs no more: their address must not get the answers.
func (m *Mailer) readLetter(ctx context.Context, c claimed) (letterRow, error) {
	const address = `CASE g.kind WHEN 'candidate' THEN ` + postgres.CandidateEmailSQL + ` WHEN 'contact' THEN gc.email WHEN 'member' THEN gu.email ELSE g.email END`
	var r letterRow
	err := m.pool.QueryRow(ctx, `SELECT x.address,x.name,g.kind='candidate',COALESCE(sc.full_name,''),COALESCE(sc.email,''),co.name,COALESCE(convert_from(d.fields,'UTF8')::jsonb->'fields'->>'title',''),
 `+postgres.CandidateNameSQL+`,i.sequence,1+floor(extract(epoch FROM e.created_at-i.created_at))::int,i.duration_minutes,i.starts_at,i.mode,i.place,i.message,i.cancel_message,COALESCE(CASE WHEN rq.kind='client' THEN rq.name END,''),
 ARRAY(SELECT CASE y.kind WHEN 'contact' THEN yc.full_name WHEN 'member' THEN yu.full_name ELSE y.name END FROM interview_guests y LEFT JOIN client_contacts yc ON yc.id=y.contact_id LEFT JOIN users yu ON yu.id=y.user_id
  WHERE y.interview_id=i.id AND y.id<>g.id AND y.kind<>'candidate' AND y.removed_at IS NULL ORDER BY array_position(ARRAY['contact','member','other'],y.kind),y.created_at,y.id),
 (SELECT t.said_starts_at FROM interview_emails t WHERE t.guest_id=g.id AND t.status='sent' ORDER BY t.sent_at DESC,t.id DESC LIMIT 1),g.response,i.status,g.removed_at IS NOT NULL,
 EXISTS (SELECT 1 FROM email_suppressions s WHERE s.address=lower(btrim(x.address))),
 co.deleted_at IS NOT NULL OR co.status<>'active' OR gc.disabled_at IS NOT NULL OR g.kind='member' AND NOT EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id=i.company_id AND cm.user_id=g.user_id)
 FROM interview_emails e JOIN interviews i ON i.id=e.interview_id JOIN interview_guests g ON g.id=e.guest_id JOIN job_drafts d ON d.id=i.vacancy_id
 JOIN companies co ON co.id=i.company_id JOIN process_participations p ON p.id=i.participation_id
 LEFT JOIN users u ON u.id=p.candidate_id LEFT JOIN company_candidates cc ON cc.id=p.company_candidate_id AND cc.company_id=i.company_id
 LEFT JOIN company_candidate_corrections o ON o.company_id=i.company_id AND o.user_id=p.candidate_id
 LEFT JOIN job_draft_requesters rq ON rq.id=d.requester_id AND rq.company_id=d.company_id
 LEFT JOIN client_contacts gc ON gc.id=g.contact_id LEFT JOIN users gu ON gu.id=g.user_id
 LEFT JOIN users sc ON sc.id=i.scheduled_by AND EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id=i.company_id AND cm.user_id=sc.id)
 CROSS JOIN LATERAL (SELECT NULLIF(btrim(`+address+`),'') AS address,CASE g.kind WHEN 'candidate' THEN `+postgres.CandidateNameSQL+` WHEN 'contact' THEN gc.full_name WHEN 'member' THEN gu.full_name ELSE COALESCE(g.name,'') END AS name) x
 WHERE e.id=$1`, c.id).Scan(&r.email, &r.guestName, &r.forCandidate, &r.recruiter, &r.recruiterEmail, &r.agency, &r.vacancyTitle,
		&r.candidateName, &r.sequence, &r.revision, &r.minutes, &r.startsAt, &r.mode, &r.place, &r.message, &r.cancelMessage, &r.client, &r.with, &r.before, &r.response, &r.status, &r.removed, &r.suppressed, &r.unreachable)
	return r, err
}

// whyNot is the reason an email no longer makes sense; the values are those of interview_emails.skip_reason.
func whyNot(kind Kind, sequence int, r letterRow, now time.Time) string {
	if kind != Cancelled {
		switch {
		case r.status == "cancelled":
			return "cancelled"
		case r.removed:
			return "removed"
		case sequence < r.sequence:
			return "changed"
		case r.response == "declined" && kind != Invitation:
			return "declined"
		case r.response != "pending" && kind == Nudge:
			return "answered"
		}
	}
	switch {
	case r.unreachable:
		return "recipient_gone"
	case r.email == nil:
		return "no_address"
	case r.suppressed:
		return "suppressed"
	case !now.Before(lastMoment(kind, r)):
		return "too_late"
	}
	return ""
}

// lastMoment is until when an email that could not leave on time still says something true: «tomorrow» only the day before.
func lastMoment(kind Kind, r letterRow) time.Time {
	switch kind {
	case DayBefore:
		day := r.startsAt.In(zone)
		return time.Date(day.Year(), day.Month(), day.Day(), 0, 0, 0, 0, zone)
	case Cancelled:
		return r.startsAt.Add(time.Duration(r.minutes) * time.Minute)
	}
	return r.startsAt
}

func (m *Mailer) finish(ctx context.Context, c claimed, out result) error {
	ctx, cancel := context.WithTimeout(ctx, stepTimeout)
	defer cancel()
	log := slog.With("delivery_id", c.id, "kind", c.kind, "attempt", c.attempts)
	switch {
	case out.err != nil && !errors.Is(out.err, ErrPermanent) && c.attempts < int32(maxAttempts):
		// The cause is not logged: a provider may quote the address.
		log.Warn("interview email postponed")
		_, err := m.pool.Exec(ctx, `UPDATE interview_emails SET due_at=now()+$2,lease_until=NULL WHERE id=$1 AND status='pending' AND lease_until=$3`,
			c.id, span(backoff(c.attempts)), c.leaseUntil)
		if err != nil {
			return fmt.Errorf("postpone email: %w", err)
		}
		return nil
	case out.err != nil:
		log.Error("interview email failed", "permanent", errors.Is(out.err, ErrPermanent))
		return m.finishRow(ctx, c, "failed", out)
	case out.skip != "":
		log.Info("interview email skipped", "reason", out.skip)
		return m.finishRow(ctx, c, "skipped", out)
	default:
		log.Info("interview email sent")
		return m.finishRow(ctx, c, "sent", out)
	}
}

func (m *Mailer) finishRow(ctx context.Context, c claimed, status string, out result) error {
	if _, err := m.pool.Exec(ctx, `UPDATE interview_emails SET status=$2,skip_reason=$3,provider_message_id=$4,
 sent_at=CASE WHEN $2='sent' THEN now() END,said_starts_at=CASE WHEN $2='sent' THEN $6::timestamptz END,lease_until=NULL
 WHERE id=$1 AND status='pending' AND lease_until=$5`, c.id, status, nilText(out.skip), nilText(out.provider), c.leaseUntil, out.startsAt); err != nil {
		return fmt.Errorf("finish email: %w", err)
	}
	return nil
}

func (m *Mailer) claim(ctx context.Context) (claimed, error) {
	var c claimed
	err := m.pool.QueryRow(ctx, `UPDATE interview_emails e
 SET attempts=e.attempts+1, lease_until=now()+$1
 WHERE e.id=(SELECT c.id FROM interview_emails c WHERE c.status='pending' AND c.due_at<=now()
   AND (c.lease_until IS NULL OR c.lease_until<now()) AND c.attempts<$2
   ORDER BY c.due_at,c.id LIMIT 1 FOR UPDATE SKIP LOCKED)
 RETURNING e.id,e.interview_id,e.guest_id,e.kind,e.sequence,e.attempts,e.lease_until`,
		span(lease), maxAttempts).Scan(&c.id, &c.interview, &c.guest, &c.kind, &c.sequence, &c.attempts, &c.leaseUntil)
	return c, err
}

func (m *Mailer) failExhausted(ctx context.Context) (int64, error) {
	tag, err := m.pool.Exec(ctx, `UPDATE interview_emails SET status='failed',lease_until=NULL
 WHERE status='pending' AND lease_until<now() AND attempts>=$1`, maxAttempts)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}

// Purge forgets links 30 days after the interview, emails after 180, and who was invited by name and email then too (§1).
func (m *Mailer) Purge(ctx context.Context) error {
	for _, purge := range []string{
		`DELETE FROM interview_links WHERE id IN (
			SELECT l.id FROM interview_links l JOIN interview_guests g ON g.id=l.guest_id JOIN interviews i ON i.id=g.interview_id
			WHERE i.starts_at+make_interval(mins=>i.duration_minutes)<now()-interval '30 days' LIMIT $1 FOR UPDATE OF l SKIP LOCKED)`,
		`DELETE FROM interview_emails WHERE id IN (
			SELECT e.id FROM interview_emails e WHERE e.created_at<now()-interval '180 days' AND e.status<>'pending'
			AND EXISTS (SELECT 1 FROM interviews i WHERE i.id=e.interview_id AND i.starts_at<now()-interval '30 days') LIMIT $1 FOR UPDATE SKIP LOCKED)`,
		`UPDATE interview_guests SET name='Invitado',email='borrado@invalid'
			WHERE id IN (SELECT g.id FROM interview_guests g JOIN interviews i ON i.id=g.interview_id
			WHERE g.kind='other' AND g.email<>'borrado@invalid' AND i.starts_at+make_interval(mins=>i.duration_minutes)<now()-interval '180 days' LIMIT $1 FOR UPDATE OF g SKIP LOCKED)`,
	} {
		for {
			tag, err := m.pool.Exec(ctx, purge, purgeRows)
			if err != nil {
				return fmt.Errorf("purge interview data: %w", err)
			}
			if tag.RowsAffected() < int64(purgeRows) {
				break
			}
		}
	}
	return nil
}

func backoff(attempts int32) time.Duration {
	return min(time.Minute<<(attempts-1), time.Hour)
}

func newToken() (secret string, hash []byte) {
	raw := make([]byte, tokenBytes)
	_, _ = rand.Read(raw)
	secret = base64.RawURLEncoding.EncodeToString(raw)
	sum := sha256.Sum256([]byte(secret))
	return secret, sum[:]
}

func span(d time.Duration) pgtype.Interval {
	return pgtype.Interval{Microseconds: d.Microseconds(), Valid: true}
}

func nilText(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}
