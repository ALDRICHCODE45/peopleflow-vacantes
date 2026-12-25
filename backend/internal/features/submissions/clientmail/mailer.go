package clientmail

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"runtime/debug"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/clientportal"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	interval      = 5 * time.Second
	perTick       = 20
	reminderEvery = 10 * time.Minute
	purgeEvery    = time.Hour
	purgeRows     = 1000
	maxAttempts   = 8
	lease         = 2 * time.Minute
	// Longer than a database hiccup and the wait for a turn, shorter than the lease.
	stepTimeout = 10 * time.Second
	sendTimeout = 60 * time.Second
	// After an outage nobody wants the invitation of last week. A reminder is out of place the next day.
	patience = 3 * 24 * time.Hour
)

// Mailer sends the emails that are due. Every instance runs one: a lease keeps two off the same email. Delivery is at
// least once; a repeated email carries the same Message-ID.
type Mailer struct {
	pool     *pgxpool.Pool
	post     Post
	audit    auditport.AuditEventRepository
	reminded time.Time
	purged   time.Time
}

// NewMailer takes how emails leave; nil sends none and only cleans what is too old to keep.
func NewMailer(pool *pgxpool.Pool, post Post, events auditport.AuditEventRepository) *Mailer {
	return &Mailer{pool: pool, post: post, audit: events}
}

// Run works until ctx ends. Nothing escapes a round, not an error and not a panic.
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
				// What it panicked with may quote a person: the place is enough.
				slog.Error("client emails step failed", "step", name, "cause", "panic", "stack", string(debug.Stack()))
			}
		}()
		if err := do(ctx); err != nil && ctx.Err() == nil {
			slog.Error("client emails step failed", "step", name, "code_class", "internal_error", "error", err)
		}
	}
	if m.post != nil {
		if time.Since(m.reminded) >= reminderEvery {
			m.reminded = time.Now()
			step("reminders", func(ctx context.Context) error { _, err := m.Remind(ctx, time.Now()); return err })
		}
		step("send", func(ctx context.Context) error { _, err := m.Send(ctx); return err })
	}
	if time.Since(m.purged) >= purgeEvery {
		m.purged = time.Now()
		step("purge", m.Purge)
	}
}

// Remind queues the reminders whose morning has come, and says how many.
func (m *Mailer) Remind(ctx context.Context, now time.Time) (int, error) {
	q := db.New(m.pool)
	rows, err := q.ListClientReminders(ctx)
	if err != nil {
		return 0, fmt.Errorf("find reminders: %w", err)
	}
	queued := 0
	var failed []error
	for _, row := range rows {
		number := reminderNow(row.SentAt.Time, instant(row.DueAt), now)
		if number == 0 {
			continue
		}
		n, err := q.EnqueueClientReminder(ctx, db.EnqueueClientReminderParams{BatchID: row.BatchID, ContactID: row.ContactID, Number: int32(number)})
		if err != nil {
			failed = append(failed, fmt.Errorf("queue reminder of batch %s: %w", row.BatchID, err))
			continue
		}
		queued += int(n)
	}
	return queued, errors.Join(failed...)
}

// Send delivers what is due, oldest first, and says how many emails it closed or postponed.
func (m *Mailer) Send(ctx context.Context) (int, error) {
	q := db.New(m.pool)
	if n, err := q.FailExhaustedClientEmails(ctx, maxAttempts); err != nil {
		return 0, fmt.Errorf("close exhausted emails: %w", err)
	} else if n > 0 {
		slog.Error("client emails gave up", "count", n)
	}
	for done := range perTick {
		if ctx.Err() != nil {
			return done, nil
		}
		claimed, err := q.ClaimClientEmail(ctx, db.ClaimClientEmailParams{Lease: span(lease), MaxAttempts: maxAttempts})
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

// result is how one attempt ended: a provider id, a reason not to send, or an error.
type result struct {
	provider, skip string
	err            error
}

func (m *Mailer) attempt(ctx context.Context, claimed db.ClaimClientEmailRow) (out result) {
	defer func() {
		if recover() != nil {
			out = result{err: errors.New("panic")}
		}
	}()
	read, cancel := context.WithTimeout(ctx, stepTimeout)
	defer cancel()
	letter, skip, err := m.write(read, claimed)
	if err != nil || skip != "" {
		return result{skip: skip, err: err}
	}
	send, stop := context.WithTimeout(ctx, sendTimeout)
	defer stop()
	provider, err := m.post.Deliver(send, letter)
	return result{provider: provider, err: err}
}

// write reads the letter as things are now and gives it a fresh link, or says why it should not go.
func (m *Mailer) write(ctx context.Context, claimed db.ClaimClientEmailRow) (Letter, string, error) {
	kind := Kind(claimed.Kind)
	wait := patience
	if kind == Reminder {
		wait = reminderPatience
	}
	row, err := db.New(m.pool).GetClientLetter(ctx, db.GetClientLetterParams{ID: claimed.ID, Patience: span(wait)})
	if err != nil {
		return Letter{}, "", fmt.Errorf("read letter: %w", err)
	}
	if skip := whyNot(kind, row); skip != "" {
		return Letter{}, skip, nil
	}
	tx, err := m.pool.Begin(ctx)
	if err != nil {
		return Letter{}, "", err
	}
	defer tx.Rollback(ctx)
	link, err := clientportal.CreateLink(ctx, tx, m.audit, claimed.ContactID, claimed.BatchID)
	if err != nil {
		return Letter{}, "", err
	}
	// Committed before the email leaves: whoever opens it at once must find the link working.
	if err := tx.Commit(ctx); err != nil {
		return Letter{}, "", err
	}
	return Letter{ID: claimed.ID, Kind: kind, To: row.Email, Contact: row.ContactName, Recruiter: row.RecruiterName, RecruiterEmail: row.RecruiterEmail,
		Agency: row.AgencyName, Vacancy: row.VacancyTitle, Message: row.Message, DueAt: instant(row.DueAt), Total: int(row.Total), Remaining: int(row.Remaining), Link: link}, "", nil
}

// whyNot is the reason an email no longer makes sense; the values are those of client_email_deliveries.skip_reason.
func whyNot(kind Kind, row db.GetClientLetterRow) string {
	switch {
	case row.Gone:
		return "recipient_gone"
	case row.Suppressed:
		return "suppressed"
	case row.Total == 0:
		return "nothing_left"
	case row.Late:
		return "too_late"
	}
	if kind == Reminder {
		switch {
		case row.RemindersOff:
			return "reminders_off"
		case row.Finished:
			return "process_finished"
		case row.Remaining == 0:
			return "answered"
		}
	}
	return ""
}

func (m *Mailer) finish(ctx context.Context, claimed db.ClaimClientEmailRow, out result) error {
	ctx, cancel := context.WithTimeout(ctx, stepTimeout)
	defer cancel()
	q := db.New(m.pool)
	log := slog.With("delivery_id", claimed.ID, "kind", claimed.Kind, "attempt", claimed.Attempts)
	end := db.FinishClientEmailParams{ID: claimed.ID, LeaseUntil: claimed.LeaseUntil}
	switch {
	case out.err != nil && !errors.Is(out.err, ErrPermanent) && claimed.Attempts < maxAttempts:
		// The cause is not logged: a provider may quote the address.
		log.Warn("client email postponed")
		if _, err := q.RetryClientEmail(ctx, db.RetryClientEmailParams{ID: claimed.ID, LeaseUntil: claimed.LeaseUntil, Wait: span(backoff(claimed.Attempts))}); err != nil {
			return fmt.Errorf("postpone email: %w", err)
		}
		return nil
	case out.err != nil:
		log.Error("client email failed", "permanent", errors.Is(out.err, ErrPermanent))
		end.Status = "failed"
	case out.skip != "":
		log.Info("client email skipped", "reason", out.skip)
		end.Status, end.SkipReason = "skipped", pgtype.Text{String: out.skip, Valid: true}
	default:
		log.Info("client email sent")
		end.Status, end.ProviderMessageID = "sent", pgtype.Text{String: out.provider, Valid: out.provider != ""}
	}
	if _, err := q.FinishClientEmail(ctx, end); err != nil {
		return fmt.Errorf("finish email: %w", err)
	}
	return nil
}

// backoff waits 1, 2, 4… minutes after each failed attempt, an hour at most.
func backoff(attempts int32) time.Duration {
	return min(time.Minute<<(attempts-1), time.Hour)
}

// Purge forgets links and sessions thirty days after they stop working, and emails after 180 days.
func (m *Mailer) Purge(ctx context.Context) error {
	q := db.New(m.pool)
	// Sessions first: a link stays while a session points to it.
	for _, purge := range []func(context.Context, int32) (int64, error){q.PurgeClientSessions, q.PurgeClientLinks, q.PurgeClientEmails} {
		for {
			n, err := purge(ctx, purgeRows)
			if err != nil {
				return fmt.Errorf("purge client access: %w", err)
			}
			if n < purgeRows {
				break
			}
		}
	}
	return nil
}

func instant(at pgtype.Timestamptz) *time.Time {
	if !at.Valid {
		return nil
	}
	return &at.Time
}

func span(d time.Duration) pgtype.Interval {
	return pgtype.Interval{Microseconds: d.Microseconds(), Valid: true}
}
