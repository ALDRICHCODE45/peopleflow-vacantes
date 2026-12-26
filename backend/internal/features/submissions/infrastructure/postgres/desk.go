package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/application"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// maxListed bounds one vacancy's list; older submissions stay reachable by id.
const maxListed = 500

// itemSQL is one submission as the recruiter sees it. Recipients travel in the same row, in a stable order; the first
// view is the earliest of theirs. A client message is unanswered until a recruiter writes after it.
const itemSQL = `SELECT cs.id,cs.participation_id,cs.batch_id,cs.status,cs.disclosed->>'full_name',
 b.sent_by,u.full_name,b.sent_at,b.due_at,cs.decided_by_contact,decider.full_name,cs.decided_at,
 cs.decision_reason_code,cs.decision_comment,cs.effective_at,cs.outcome,recipients.list,recipients.first_viewed_at,
 COALESCE((SELECT m.author_kind='client_contact' FROM client_submission_messages m WHERE m.submission_id=cs.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1),false),
 COALESCE(ARRAY(SELECT to_char(day,'YYYY-MM-DD') FROM unnest(b.availability_days) day ORDER BY day),'{}'),b.client_note,b.auto_advance,
 cs.disclosed,cs.checklist_snapshot,cs.recruiter_note,cs.version
 FROM client_submissions cs
 JOIN client_batches b ON b.id=cs.batch_id
 JOIN users u ON u.id=b.sent_by
 LEFT JOIN client_contacts decider ON decider.id=cs.decided_by_contact
 CROSS JOIN LATERAL (SELECT min(r.first_viewed_at) AS first_viewed_at,
  COALESCE(jsonb_agg(jsonb_build_object('contact_id',c.id,'full_name',c.full_name,'first_viewed_at',r.first_viewed_at,'undelivered',r.first_viewed_at IS NULL AND (
    EXISTS(SELECT 1 FROM client_email_deliveries e WHERE e.batch_id=r.batch_id AND e.contact_id=r.contact_id AND e.kind='invitation' AND (e.status='failed' OR e.skip_reason='suppressed'))
    OR EXISTS(SELECT 1 FROM email_suppressions x WHERE x.address=c.email_normalized))) ORDER BY c.full_name,c.id),'[]'::jsonb) AS list
  FROM client_batch_recipients r JOIN client_contacts c ON c.id=r.contact_id WHERE r.batch_id=b.id) recipients
 WHERE cs.company_id=$1 AND cs.vacancy_id=$2 `

func scanDetail(row pgx.CollectableRow) (app.SubmissionDetail, error) {
	var d app.SubmissionDetail
	var recipients []byte
	if err := row.Scan(&d.ID, &d.ParticipationID, &d.BatchID, &d.Status, &d.CandidateName, &d.SentBy, &d.SentByName, &d.SentAt, &d.DueAt,
		&d.DecidedByContact, &d.DecidedByName, &d.DecidedAt, &d.ReasonCode, &d.Comment, &d.EffectiveAt, &d.Outcome, &recipients, &d.FirstViewedAt,
		&d.HasUnanswered, &d.AvailabilityDays, &d.ClientNote, &d.AutoAdvance, &d.Disclosed, &d.ChecklistSnapshot, &d.RecruiterNote, &d.Version); err != nil {
		return d, err
	}
	if err := json.Unmarshal(recipients, &d.Recipients); err != nil {
		return d, err
	}
	d.SentAt = d.SentAt.UTC()
	for _, at := range []*time.Time{d.DueAt, d.DecidedAt, d.EffectiveAt, d.FirstViewedAt} {
		if at != nil {
			*at = at.UTC()
		}
	}
	for _, recipient := range d.Recipients {
		if recipient.FirstViewedAt != nil {
			*recipient.FirstViewedAt = recipient.FirstViewedAt.UTC()
		}
	}
	return d, nil
}

// List returns the latest submissions of a vacancy, newest first, without what was disclosed, and who the client is.
func (s *Store) List(ctx context.Context, company, actor, vacancy uuid.UUID) (app.Overview, error) {
	out := app.Overview{Items: []app.SubmissionItem{}, SendingEnabled: s.enabled}
	err := s.board.Read(ctx, company, actor, vacancy, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, itemSQL+`ORDER BY cs.created_at DESC,cs.id DESC LIMIT $3`, company, vacancy, maxListed)
		if err != nil {
			return fmt.Errorf("list submissions: %w", err)
		}
		details, err := pgx.CollectRows(rows, scanDetail)
		if err != nil {
			return fmt.Errorf("list submissions: %w", err)
		}
		for _, detail := range details {
			out.Items = append(out.Items, detail.SubmissionItem)
		}
		var client app.Client
		err = tx.QueryRow(ctx, `SELECT r.id,r.kind,r.name FROM job_drafts d JOIN job_draft_requesters r ON r.id=d.requester_id AND r.company_id=d.company_id WHERE d.id=$1 AND d.company_id=$2`, vacancy, company).Scan(&client.ID, &client.Kind, &client.Name)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("read client of vacancy: %w", err)
		}
		out.Client = &client
		return nil
	})
	return out, err
}

func (s *Store) Detail(ctx context.Context, company, actor, vacancy, submission uuid.UUID) (app.SubmissionDetail, error) {
	var out app.SubmissionDetail
	err := s.board.Read(ctx, company, actor, vacancy, func(ctx context.Context, tx pgx.Tx) (err error) {
		out, err = readDetail(ctx, tx, company, vacancy, submission)
		return err
	})
	return out, err
}

func readDetail(ctx context.Context, tx pgx.Tx, company, vacancy, submission uuid.UUID) (app.SubmissionDetail, error) {
	rows, err := tx.Query(ctx, itemSQL+`AND cs.id=$3`, company, vacancy, submission)
	if err != nil {
		return app.SubmissionDetail{}, fmt.Errorf("read submission: %w", err)
	}
	detail, err := pgx.CollectExactlyOneRow(rows, scanDetail)
	if errors.Is(err, pgx.ErrNoRows) {
		return detail, app.ErrNotFound
	}
	if err != nil {
		return detail, fmt.Errorf("read submission: %w", err)
	}
	return detail, nil
}

// Messages returns the conversation, oldest first. Names are read now, so a renamed person shows their current name.
func (s *Store) Messages(ctx context.Context, company, actor, vacancy, submission uuid.UUID) ([]app.Message, error) {
	out := []app.Message{}
	err := s.board.Read(ctx, company, actor, vacancy, func(ctx context.Context, tx pgx.Tx) error {
		if _, err := readDetail(ctx, tx, company, vacancy, submission); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT m.id,m.author_kind,m.author_id,COALESCE(u.full_name,c.full_name),m.body,m.created_at
 FROM client_submission_messages m
 LEFT JOIN users u ON m.author_kind='recruiter' AND u.id=m.author_id
 LEFT JOIN client_contacts c ON m.author_kind='client_contact' AND c.id=m.author_id
 WHERE m.submission_id=$1 ORDER BY m.created_at,m.id`, submission)
		if err != nil {
			return fmt.Errorf("read messages: %w", err)
		}
		messages, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (app.Message, error) {
			var m app.Message
			err := row.Scan(&m.ID, &m.AuthorKind, &m.AuthorID, &m.AuthorName, &m.Body, &m.CreatedAt)
			m.CreatedAt = m.CreatedAt.UTC()
			return m, err
		})
		if err != nil {
			return fmt.Errorf("read messages: %w", err)
		}
		out = append(out, messages...)
		return nil
	})
	return out, err
}

// lockSubmission holds one submission of the vacancy for a write.
func lockSubmission(ctx context.Context, tx pgx.Tx, company, vacancy, submission uuid.UUID) (status string, batch uuid.UUID, withdrawable bool, err error) {
	err = tx.QueryRow(ctx, `SELECT status,batch_id,status='sent' OR (status IN ('approved','rejected') AND outcome IS NULL AND effective_at>clock_timestamp())
 FROM client_submissions WHERE company_id=$1 AND vacancy_id=$2 AND id=$3 FOR UPDATE`, company, vacancy, submission).Scan(&status, &batch, &withdrawable)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", uuid.Nil, false, app.ErrNotFound
	}
	if err != nil {
		return "", uuid.Nil, false, fmt.Errorf("lock submission: %w", err)
	}
	return status, batch, withdrawable, nil
}

// Withdraw takes a submission back before the client's answer takes effect. It never moves the candidate. A second call
// answers the same and records nothing.
func (s *Store) Withdraw(ctx context.Context, company, actor, vacancy, submission uuid.UUID) (app.SubmissionDetail, error) {
	var out app.SubmissionDetail
	err := s.board.Mutate(ctx, company, actor, vacancy, func(ctx context.Context, v app.Vacancy) error {
		tx := v.Tx()
		status, batch, withdrawable, err := lockSubmission(ctx, tx, company, vacancy, submission)
		if err != nil {
			return err
		}
		if status != app.StatusWithdrawn {
			if !withdrawable {
				return app.ErrWithdrawNotAllowed
			}
			if _, err := tx.Exec(ctx, `UPDATE client_submissions SET status=$2,version=version+1,updated_at=now() WHERE id=$1`, submission, app.StatusWithdrawn); err != nil {
				return fmt.Errorf("withdraw submission: %w", err)
			}
			if err := s.record(ctx, tx, company, actor, vacancy, submission, audit.EventSubmissionWithdrawn, map[string]any{"submission_id": submission.String(), "batch_id": batch.String()}); err != nil {
				return err
			}
		}
		out, err = readDetail(ctx, tx, company, vacancy, submission)
		return err
	})
	return out, err
}

// SendMessage adds a recruiter's message to a submission the client can still see.
func (s *Store) SendMessage(ctx context.Context, company, actor, vacancy, submission uuid.UUID, body string) (app.Message, error) {
	out := app.Message{ID: uuid.Must(uuid.NewV7()), AuthorKind: app.AuthorRecruiter, AuthorID: actor, Body: body}
	err := s.board.Mutate(ctx, company, actor, vacancy, func(ctx context.Context, v app.Vacancy) error {
		tx := v.Tx()
		status, _, _, err := lockSubmission(ctx, tx, company, vacancy, submission)
		if err != nil {
			return err
		}
		if status == app.StatusWithdrawn {
			return app.ErrSubmissionWithdrawn
		}
		if err := tx.QueryRow(ctx, `WITH added AS (INSERT INTO client_submission_messages(id,company_id,submission_id,author_kind,author_id,body,created_at) VALUES($1,$2,$3,$4,$5,$6,clock_timestamp()) RETURNING author_id,created_at)
 SELECT u.full_name,added.created_at FROM added JOIN users u ON u.id=added.author_id`, out.ID, company, submission, out.AuthorKind, actor, body).Scan(&out.AuthorName, &out.CreatedAt); err != nil {
			return fmt.Errorf("insert message: %w", err)
		}
		out.CreatedAt = out.CreatedAt.UTC()
		if err := db.New(tx).EnqueueClientReply(ctx, db.EnqueueClientReplyParams{MessageID: out.ID, SubmissionID: submission}); err != nil {
			return fmt.Errorf("queue reply email: %w", err)
		}
		return s.record(ctx, tx, company, actor, vacancy, submission, audit.EventSubmissionMessageSent, map[string]any{"submission_id": submission.String(), "author_kind": out.AuthorKind})
	})
	return out, err
}

func (s *Store) record(ctx context.Context, tx pgx.Tx, company, actor, vacancy, submission uuid.UUID, event string, metadata map[string]any) error {
	if err := s.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.New(), ActorType: audit.ActorTypeUser, ActorID: &actor, EventType: event, EntityType: audit.EntityClientSubmission, EntityID: submission, CompanyID: &company, VacancyID: &vacancy, StructuredMetadata: metadata}); err != nil {
		return fmt.Errorf("audit submission: %w", err)
	}
	return nil
}
