package postgres

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"time"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/application"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// stillOpenSQL is true while an answer of the batch can change or has not been carried out yet.
const stillOpenSQL = `EXISTS (SELECT 1 FROM client_submissions o WHERE o.batch_id=s.batch_id AND o.status IN ('approved','rejected') AND (o.outcome IS NULL OR o.effective_at>clock_timestamp()))`

// Notify tells the recruiter once about each group whose answers are final (client-approval-v1 §2.1), and says how many
// groups. It is its own step because a withdrawal can close the last window with nothing left to carry out.
func (e *Effects) Notify(ctx context.Context) (int, error) {
	done := 0
	var failed []error
	for range effectsPerTick {
		var batch uuid.UUID
		err := e.pool.QueryRow(ctx, `SELECT s.batch_id FROM client_submissions s
 WHERE s.outcome IS NOT NULL AND s.notified_at IS NULL AND s.batch_id<>ALL($1) AND NOT `+stillOpenSQL+`
 GROUP BY s.batch_id ORDER BY min(s.effective_at),s.batch_id LIMIT 1`, e.postponed()).Scan(&batch)
		if errors.Is(err, pgx.ErrNoRows) {
			break
		}
		if err != nil {
			return done, fmt.Errorf("find groups to notify: %w", err)
		}
		told, err := e.notify(ctx, batch)
		if ctx.Err() != nil {
			return done, ctx.Err()
		}
		if err != nil {
			e.waiting[batch] = time.Now().Add(effectsRetry)
			failed = append(failed, fmt.Errorf("batch %s: %w", batch, err))
			continue
		}
		if !told {
			// Another instance has it, or it changed meanwhile. It is looked at again in the next round.
			break
		}
		done++
	}
	return done, errors.Join(failed...)
}

// notify covers what is final and not told yet, in one transaction with its audit event, which the notifications feature
// turns into the notice.
func (e *Effects) notify(ctx context.Context, batch uuid.UUID) (bool, error) {
	tx, err := e.pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer tx.Rollback(context.WithoutCancel(ctx))
	var company, vacancy, sender uuid.UUID
	err = tx.QueryRow(ctx, `SELECT company_id,vacancy_id,sent_by FROM client_batches WHERE id=$1 FOR NO KEY UPDATE SKIP LOCKED`, batch).Scan(&company, &vacancy, &sender)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("lock batch: %w", err)
	}
	type answer struct {
		participation, contact uuid.UUID
		status                 string
		at                     time.Time
	}
	rows, err := tx.Query(ctx, `UPDATE client_submissions s SET notified_at=clock_timestamp()
 WHERE s.batch_id=$1 AND s.outcome IS NOT NULL AND s.notified_at IS NULL AND NOT `+stillOpenSQL+`
 RETURNING s.participation_id,s.decided_by_contact,s.status,s.decided_at`, batch)
	if err != nil {
		return false, fmt.Errorf("mark answers told: %w", err)
	}
	answers, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (answer, error) {
		var a answer
		return a, row.Scan(&a.participation, &a.contact, &a.status, &a.at)
	})
	if err != nil {
		return false, fmt.Errorf("mark answers told: %w", err)
	}
	if len(answers) == 0 {
		return false, nil
	}
	approved, last := 0, answers[0]
	for _, a := range answers {
		if a.status == app.StatusApproved {
			approved++
		}
		if a.at.After(last.at) {
			last = a
		}
	}
	metadata := map[string]string{"batch_id": batch.String(), "vacancy_id": vacancy.String(), "recipient_user_id": sender.String(), "contact_id": last.contact.String(),
		"approved": strconv.Itoa(approved), "rejected": strconv.Itoa(len(answers) - approved)}
	if len(answers) == 1 {
		metadata["participation_id"] = last.participation.String()
	}
	if _, err := tx.Exec(ctx, `UPDATE client_batches SET notice_seq=notice_seq+1 WHERE id=$1`, batch); err != nil {
		return false, fmt.Errorf("count notice: %w", err)
	}
	if err := e.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.New(), ActorType: audit.ActorTypeSystem, EventType: audit.EventSubmissionAnswersNotified, EntityType: audit.EntityClientBatch, EntityID: batch, CompanyID: &company, VacancyID: &vacancy, Metadata: metadata}); err != nil {
		return false, fmt.Errorf("audit notice: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return false, fmt.Errorf("commit notice: %w", err)
	}
	return true, nil
}
