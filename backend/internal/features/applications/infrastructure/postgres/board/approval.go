package board

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/board"
	intake "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/v2"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/columninterview"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// setApproval says what is asked to the team about whoever is in a column that wants it, and what was answered there
// (column-questions-v1 §2.4). Only of their stay of now: what was closed or undone is not said.
func setApproval(ctx context.Context, tx pgx.Tx, items ...*app.Item) error {
	byID, ids := map[uuid.UUID]*app.Item{}, []uuid.UUID{}
	for _, item := range items {
		if item.Discard == nil {
			byID[item.ID], ids = item, append(ids, item.ID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := tx.Query(ctx, `SELECT DISTINCT ON (t.participation_id) t.participation_id,t.id,t.status,t.note,t.asked_at,t.due_at,
 t.status='waiting' AND t.due_at<now() AND said.asks IS NOT TRUE,
 t.outcome IS NOT NULL,t.reason_code,t.comment,by_whom.full_name,
 (SELECT u.full_name FROM vacancy_approvers a JOIN users u ON u.id=a.user_id AND u.deleted_at IS NULL JOIN company_members m ON m.user_id=a.user_id AND m.company_id=t.company_id AND m.role IN ('owner','recruiter') WHERE a.draft_id=t.process_id),
 t.status='waiting' AND said.asks IS TRUE
 FROM team_approvals t JOIN process_participations p ON p.id=t.participation_id AND p.stage_id=t.stage_id LEFT JOIN users by_whom ON by_whom.id=t.answered_by
 LEFT JOIN LATERAL (SELECT m.side='approver' AS asks FROM team_approval_messages m WHERE m.approval_id=t.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1) said ON true
 WHERE t.participation_id=ANY($1) AND t.status<>'closed' AND t.outcome IS DISTINCT FROM 'undone'
 AND t.asked_at>=COALESCE((SELECT max(h.created_at) FROM participation_stage_history h WHERE h.participation_id=p.id AND h.stage_id=p.stage_id AND h.event_kind IN ('intake','move','recovery')),p.created_at)
 ORDER BY t.participation_id,t.asked_at DESC,t.id DESC`, ids)
	if err != nil {
		return fmt.Errorf("read approvals of the board: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var participation uuid.UUID
		out := &app.ItemApproval{}
		if err := rows.Scan(&participation, &out.ID, &out.Status, &out.Note, &out.AskedAt, &out.DueAt, &out.Late, &out.Settled, &out.ReasonCode, &out.Comment, &out.AnsweredBy, &out.Answerer, &out.Question); err != nil {
			return fmt.Errorf("read approvals of the board: %w", err)
		}
		out.AskedAt, out.DueAt = out.AskedAt.UTC(), out.DueAt.UTC()
		byID[participation].Approval = out
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("read approvals of the board: %w", err)
	}
	return setDeclined(ctx, tx, byID, ids)
}

// setDeclined says whose no brought each one back to where they are: whoever follows the vacancy has to decide what is next,
// and without this they would find them there again without knowing why. Any later move or discard takes it away.
func setDeclined(ctx context.Context, tx pgx.Tx, byID map[uuid.UUID]*app.Item, ids []uuid.UUID) error {
	rows, err := tx.Query(ctx, `SELECT t.participation_id,t.id,u.full_name,t.reason_code,t.comment FROM team_approvals t JOIN users u ON u.id=t.answered_by
 WHERE t.participation_id=ANY($1) AND t.status='rejected' AND t.outcome='returned' AND t.history_id=(SELECT h.id FROM participation_stage_history h
 WHERE h.participation_id=t.participation_id AND h.event_kind IN ('intake','move','discard','recovery') ORDER BY h.created_at DESC,h.id DESC LIMIT 1)`, ids)
	if err != nil {
		return fmt.Errorf("read who was declined: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var participation uuid.UUID
		out := &app.ItemDeclined{}
		if err := rows.Scan(&participation, &out.ApprovalID, &out.By, &out.Reason, &out.Comment); err != nil {
			return fmt.Errorf("read who was declined: %w", err)
		}
		byID[participation].TeamDeclined = out
	}
	return rows.Err()
}

// askingStages are the columns where somebody of the team is asked about each person, and those where people wait for the client.
func askingStages(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID, p app.Pipeline) (team, client []string, err error) {
	rows, err := tx.Query(ctx, `SELECT c.stage,c.says->>'purpose' FROM job_draft_process_settings s, jsonb_each(COALESCE(s.settings->'columns','{}')) c(stage,says)
 WHERE s.draft_id=$1 AND (c.says->>'purpose'='client_approval' OR c.says->>'purpose'='internal_validation' AND c.says ? 'approval' AND c.says #>> '{approval,off}' IS DISTINCT FROM 'true')`, vacancy)
	if err != nil {
		return nil, nil, fmt.Errorf("read columns that ask: %w", err)
	}
	purposes := map[string]string{}
	var stage, purpose string
	if _, err := pgx.ForEachRow(rows, []any{&stage, &purpose}, func() error { purposes[stage] = purpose; return nil }); err != nil {
		return nil, nil, fmt.Errorf("read columns that ask: %w", err)
	}
	for _, stage := range p.Stages {
		switch purposes[stage.ID] {
		case "internal_validation":
			team = append(team, stage.ID)
		case "client_approval":
			client = append(client, stage.ID)
		}
	}
	return team, client, nil
}

// setInterviewDue marks who lacks the interview of their column (column-questions-v1 §3.2, I10), by the rule of the calendar.
func setInterviewDue(ctx context.Context, tx pgx.Tx, items ...*app.Item) error {
	byID, ids := map[uuid.UUID]*app.Item{}, make([]uuid.UUID, 0, len(items))
	for _, item := range items {
		byID[item.ID], ids = item, append(ids, item.ID)
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := tx.Query(ctx, `SELECT p.id,due.whom FROM process_participations p,`+columninterview.Due+` due WHERE p.id=ANY($1)`, ids)
	if err != nil {
		return fmt.Errorf("read who lacks an interview: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id uuid.UUID
		var due app.InterviewDue
		if err := rows.Scan(&id, &due.With); err != nil {
			return fmt.Errorf("read who lacks an interview: %w", err)
		}
		byID[id].InterviewDue = &due
	}
	return rows.Err()
}

// setApprovalMessages loads the messages of an approval for the detail view.
func setApprovalMessages(ctx context.Context, tx pgx.Tx, a *app.ItemApproval) error {
	rows, err := tx.Query(ctx, `SELECT m.id,m.side,u.full_name,m.body,m.created_at FROM team_approval_messages m JOIN users u ON u.id=m.author_id WHERE m.approval_id=$1 ORDER BY m.created_at,m.id`, a.ID)
	if err != nil {
		return fmt.Errorf("read approval messages: %w", err)
	}
	defer rows.Close()
	a.Messages = []app.ApprovalMessage{}
	for rows.Next() {
		var msg app.ApprovalMessage
		if err := rows.Scan(&msg.ID, &msg.Side, &msg.Author, &msg.Body, &msg.CreatedAt); err != nil {
			return fmt.Errorf("read approval messages: %w", err)
		}
		msg.CreatedAt = msg.CreatedAt.UTC()
		a.Messages = append(a.Messages, msg)
	}
	return rows.Err()
}

// Screening is what a locked participation answered when applying, with the question of each answer.
func (m *Mutation) Screening(ctx context.Context, participation uuid.UUID) ([]app.Screening, error) {
	var questions, answers []byte
	if err := m.tx.QueryRow(ctx, `SELECT questions_snapshot,answers_snapshot FROM process_participations WHERE process_id=$1 AND id=$2`, m.process, participation).Scan(&questions, &answers); err != nil {
		return nil, fmt.Errorf("read application answers: %w", err)
	}
	var qs []intake.Question
	var as []intake.Answer
	if err := errors.Join(json.Unmarshal(questions, &qs), json.Unmarshal(answers, &as)); err != nil {
		return nil, fmt.Errorf("decode application answers: %w", err)
	}
	return screeningOf(qs, as)
}

// File opens the CV of a participation for somebody that the caller authorized, and records who. The caller serves it only
// after the mutation is committed, and closes it otherwise.
func (m *Mutation) File(ctx context.Context, reader, participation uuid.UUID) (app.File, error) {
	return m.store.openFile(ctx, m.tx, m.company, reader, m.process, participation, false)
}
