package postgres

import (
	"context"
	"fmt"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/inbox/application"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// The one chosen in the vacancy d while they may still answer: an owner or a recruiter of the company.
const approverSQL = ` LEFT JOIN LATERAL (SELECT a.user_id,au.full_name FROM vacancy_approvers a JOIN company_members m ON m.user_id=a.user_id AND m.company_id=d.company_id AND m.role IN ('owner','recruiter')
  JOIN users au ON au.id=a.user_id AND au.deleted_at IS NULL WHERE a.draft_id=d.id) chosen ON true`

// decisions reads what is asked to the team about whoever is still in the column, and what was answered and moved nobody
// (column-questions-v1, E7). It is the owners' when nobody is chosen, when the chosen one can no longer answer, or when it is late.
func (r *reader) decisions(ctx context.Context) ([]app.Decision, error) {
	rows, err := r.tx.Query(ctx, `SELECT t.id,t.status,t.asked_at,t.due_at,t.note,t.reason_code,t.comment,t.answered_at,by_whom.full_name,COALESCE(asker.full_name,(SELECT ru.full_name FROM users ru WHERE ru.id=`+responsibleSQL+`)),chosen.full_name,
 COALESCE(chosen.user_id=$3,false) OR $4 AND (chosen.user_id IS NULL OR t.due_at<$5 AND said.side IS DISTINCT FROM 'approver'),
 p.id,p.process_id,`+nameSQL+`,p.stage_id,`+enteredSQL+`,`+followsSQL+`,
 t.outcome IN ('stayed','proposed') AND t.history_id=(SELECT h.id FROM participation_stage_history h WHERE h.participation_id=p.id ORDER BY h.created_at DESC,h.id DESC LIMIT 1),
 said.side,said.author_id,said.full_name,said.body,said.created_at
 FROM team_approvals t JOIN process_participations p ON p.id=t.participation_id AND p.discarded_at IS NULL AND p.stage_id=t.stage_id
 JOIN vacancy_processes vp ON vp.id=t.process_id AND vp.process_status<>'finished' JOIN job_drafts d ON d.id=p.process_id`+personSQL+approverSQL+`
 LEFT JOIN users asker ON asker.id=t.asked_by LEFT JOIN users by_whom ON by_whom.id=t.answered_by
 LEFT JOIN LATERAL (SELECT m.side,m.author_id,u.full_name,m.body,m.created_at FROM team_approval_messages m JOIN users u ON u.id=m.author_id WHERE m.approval_id=t.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1) said ON true
 WHERE t.company_id=$1 AND (t.process_id=ANY($2) OR chosen.user_id=$3) AND t.status<>'closed' AND t.outcome IS DISTINCT FROM 'undone' AND t.outcome IS DISTINCT FROM 'moved' AND t.outcome IS DISTINCT FROM 'returned'
 AND NOT EXISTS (SELECT 1 FROM team_approvals later WHERE later.participation_id=t.participation_id AND later.asked_at>t.asked_at)`, r.company, r.ids, r.user, r.owner, r.now)
	if err != nil {
		return nil, fmt.Errorf("read approvals: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (app.Decision, error) {
		var d app.Decision
		var vacancy uuid.UUID
		var stage string
		var settled *bool
		var side, by, body *string
		var author *uuid.UUID
		var said *time.Time
		if err := row.Scan(&d.ID, &d.Status, &d.AskedAt, &d.DueAt, &d.Note, &d.ReasonCode, &d.Comment, &d.AnsweredAt, &d.AnsweredBy, &d.AskedBy, &d.Answerer, &d.Answers,
			&d.Participation, &vacancy, &d.Name, &stage, &d.EnteredStage, &d.Mine, &settled, &side, &author, &by, &body, &said); err != nil {
			return d, err
		}
		r.place(&d.Person, vacancy, stage)
		d.AskedAt, d.DueAt, d.AnsweredAt, d.Settled = d.AskedAt.UTC(), d.DueAt.UTC(), utc(d.AnsweredAt), settled != nil && *settled
		d.Mine = d.Mine && r.byID[vacancy].opens
		switch {
		case side == nil:
		case *side == "approver":
			d.Asked = &app.Doubt{By: *author, Name: *by, Body: *body, At: said.UTC()}
		default:
			d.RepliedAt = utc(said)
		}
		return d, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read approvals: %w", err)
	}
	return out, nil
}

// decided reads what this person answered in the last days, and what somebody else answered about whoever they follow.
func (r *reader) decided(ctx context.Context) ([]app.Item, error) {
	rows, err := r.tx.Query(ctx, `SELECT t.id,t.answered_by=$3,t.outcome,t.status,t.asked_at,t.answered_at,by_whom.full_name,t.reason_code,t.comment,p.id,p.process_id,`+nameSQL+`,p.stage_id
 FROM team_approvals t JOIN process_participations p ON p.id=t.participation_id JOIN job_drafts d ON d.id=p.process_id`+personSQL+` JOIN users by_whom ON by_whom.id=t.answered_by
 WHERE t.company_id=$1 AND t.answered_at>=$5 AND t.outcome IS DISTINCT FROM 'undone' AND (t.answered_by=$3 OR t.process_id=ANY($2) AND t.outcome IN ('moved','returned') AND `+followsSQL+`)
 ORDER BY t.answered_at DESC,t.id LIMIT `+fmt.Sprint(app.MaxDone), r.company, r.ids, r.user, r.owner, r.now.AddDate(0, 0, -app.DoneDays))
	if err != nil {
		return nil, fmt.Errorf("read answered approvals: %w", err)
	}
	type answered struct {
		app.Item
		known bool
	}
	found, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (answered, error) {
		item := app.Item{CandidatesTotal: 1, Contacts: []app.Contact{}, Done: &app.Done{}, Approval: &app.Approval{}}
		var person app.Person
		var mine bool
		var outcome *string
		var status, stage string
		var vacancy uuid.UUID
		if err := row.Scan(&item.Approval.ID, &mine, &outcome, &status, &item.At, &item.Done.At, &item.Done.ByName, &item.ReasonCode, &item.Text, &person.Participation, &vacancy, &person.Name, &stage); err != nil {
			return answered{}, err
		}
		// Whoever was changed since then no longer reads about that vacancy.
		if r.byID[vacancy] == nil {
			return answered{}, nil
		}
		r.place(&person, vacancy, stage)
		switch {
		case mine:
			item.Kind, item.Done.Result = app.KindApproval, status
		case *outcome == "moved":
			item.Kind, item.Done.Result = app.KindTeamApproved, app.ResultAdvanced
		default:
			item.Kind, item.Done.Result = app.KindTeamDeclined, app.ResultReturned
		}
		item.ID = item.Kind + ":" + item.Approval.ID.String()
		item.ContactName, item.At, item.Done.At = item.Done.ByName, item.At.UTC(), item.Done.At.UTC()
		item.Vacancy, item.Client, item.Stage = person.Vacancy, person.Client, &person.Stage
		item.Candidates = []app.Candidate{{ParticipationID: person.Participation, FullName: person.Name}}
		return answered{item, true}, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read answered approvals: %w", err)
	}
	out := []app.Item{}
	for _, one := range found {
		if one.known {
			out = append(out, one.Item)
		}
	}
	return out, nil
}
