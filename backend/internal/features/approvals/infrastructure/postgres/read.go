package postgres

import (
	"context"
	"fmt"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/approvals/application"
	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// seen runs fn for whoever may answer, with the person that the request is about. Once they left the column without an answer
// there is nothing to decide, and nobody reads about them here.
func (s *Store) seen(ctx context.Context, company, actor, id uuid.UUID, fn func(ctx context.Context, v app.Vacancy, a approval, person *app.Person, finished bool) error) error {
	return s.open(ctx, company, id, func(ctx context.Context, v app.Vacancy, a approval, finished bool) error {
		if err := authorize(ctx, v.Tx(), company, actor, a.vacancy); err != nil {
			return err
		}
		if a.status == app.Closed || finished && a.status == app.Waiting {
			return app.ErrClosed
		}
		person, err := v.Lock(ctx, a.participation)
		if err != nil {
			return err
		}
		return fn(ctx, v, a, person, finished)
	})
}

// Read is the request with what is needed to answer it. The read records itself, as the one of the board.
func (s *Store) Read(ctx context.Context, company, actor, id uuid.UUID) (app.Reading, error) {
	var out app.Reading
	err := s.seen(ctx, company, actor, id, func(ctx context.Context, v app.Vacancy, a approval, person *app.Person, finished bool) error {
		out = app.Reading{ID: id, Status: a.status}
		out.Vacancy.ID = a.vacancy
		for _, stage := range v.Stages() {
			if stage.ID == a.stage {
				out.Stage = stage.Name
			}
		}
		var err error
		if out.Candidate, err = v.Read(ctx, person); err != nil {
			return err
		}
		if err := v.Tx().QueryRow(ctx, `SELECT COALESCE(convert_from(d.fields,'UTF8')::jsonb->'fields'->>'title',''),rq.name,t.note,asker.full_name,t.asked_at,t.due_at,t.status='waiting' AND t.due_at<clock_timestamp() AND said.asks IS NOT TRUE,
 CASE WHEN t.answered_by IS NOT NULL THEN jsonb_build_object('decision',t.status,'reason_code',t.reason_code,'comment',t.comment,'by_name',answerer.full_name,'at',t.answered_at,'acts_at',t.acts_at,'outcome',t.outcome) END
 FROM team_approvals t JOIN job_drafts d ON d.id=t.process_id LEFT JOIN job_draft_requesters rq ON rq.id=d.requester_id AND rq.company_id=d.company_id
 LEFT JOIN users answerer ON answerer.id=t.answered_by LEFT JOIN LATERAL (SELECT m.side='approver' AS asks FROM team_approval_messages m WHERE m.approval_id=t.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1) said ON true
 LEFT JOIN users asker ON asker.id=COALESCE(t.asked_by,(SELECT va.user_id FROM vacancy_assignment_functions f JOIN vacancy_assignments va ON va.id=f.assignment_id WHERE f.draft_id=d.id AND f.function='responsible' AND f.ended_at IS NULL))
 WHERE t.id=$1`, id).Scan(&out.Vacancy.Title, &out.Vacancy.Client, &out.Note, &out.AskedBy, &out.AskedAt, &out.DueAt, &out.Late, &out.Answer); err != nil {
			return fmt.Errorf("read approval: %w", err)
		}
		out.AskedAt, out.DueAt = out.AskedAt.UTC(), out.DueAt.UTC()
		last, err := lastHistory(ctx, v.Tx(), a.participation)
		if err != nil {
			return err
		}
		out.CanUndo = out.Answer != nil && !finished && undoable(a, person, v.Stages(), last)
		if out.Messages, err = readMessages(ctx, v.Tx(), id); err != nil {
			return err
		}
		if err := s.audit.Append(ctx, v.Tx(), audit.AuditEvent{ID: uuid.Must(uuid.NewV7()), ActorType: audit.ActorTypeUser, ActorID: &actor, EventType: audit.EventParticipationViewed, EntityType: "process_participation", EntityID: a.participation, CompanyID: &company, VacancyID: &a.vacancy, Metadata: map[string]string{}}); err != nil {
			return fmt.Errorf("audit approval read: %w", err)
		}
		return nil
	})
	if err != nil {
		return app.Reading{}, err
	}
	return out, nil
}

// readMessages returns the messages of an approval, oldest first.
func readMessages(ctx context.Context, tx pgx.Tx, approvalID uuid.UUID) ([]app.ReadingMessage, error) {
	rows, err := tx.Query(ctx, `SELECT m.id,m.side,u.full_name,m.body,m.created_at FROM team_approval_messages m JOIN users u ON u.id=m.author_id WHERE m.approval_id=$1 ORDER BY m.created_at,m.id`, approvalID)
	if err != nil {
		return nil, fmt.Errorf("read messages: %w", err)
	}
	var out []app.ReadingMessage
	for rows.Next() {
		var msg app.ReadingMessage
		if err := rows.Scan(&msg.ID, &msg.Side, &msg.Author, &msg.Body, &msg.CreatedAt); err != nil {
			return nil, fmt.Errorf("read messages: %w", err)
		}
		msg.CreatedAt = msg.CreatedAt.UTC()
		out = append(out, msg)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read messages: %w", err)
	}
	if out == nil {
		out = []app.ReadingMessage{}
	}
	return out, nil
}

// File is the CV of whoever the request is about.
func (s *Store) File(ctx context.Context, company, actor, id uuid.UUID) (app.File, error) {
	var out app.File
	err := s.seen(ctx, company, actor, id, func(ctx context.Context, v app.Vacancy, _ approval, person *app.Person, _ bool) error {
		var err error
		out, err = v.File(ctx, actor, person)
		return err
	})
	if err != nil {
		if out.Reader != nil {
			_ = out.Reader.Close()
		}
		return app.File{}, err
	}
	return out, nil
}
