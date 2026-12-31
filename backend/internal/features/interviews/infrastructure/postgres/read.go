package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/columninterview"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Who may open the vacancy d, and whose something is once its author can no longer open it: the rules of the inbox
// (recruiter-inbox-v1 C1, interviews-v1 E14). $1 is the company and $2 the person who asks.
const (
	openSQL = `EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id=d.company_id AND cm.user_id=%s AND (cm.role='owner'
  OR cm.role='recruiter' AND EXISTS (SELECT 1 FROM vacancy_assignments va WHERE va.draft_id=d.id AND va.user_id=cm.user_id AND va.ended_at IS NULL)))`
	followsSQL = `COALESCE((SELECT a.user_id FROM vacancy_assignment_functions f JOIN vacancy_assignments a ON a.id=f.assignment_id
  WHERE f.draft_id=d.id AND f.function='responsible' AND f.ended_at IS NULL)=$2,
  EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id=$1 AND cm.user_id=$2 AND cm.role='owner'))`

	titleSQL = `COALESCE(convert_from(d.fields,'UTF8')::jsonb->'fields'->>'title','')`
	// nameSQL is the name the company knows the candidate by, corrections included.
	nameSQL   = `COALESCE(cc.full_name,CASE WHEN o.corrections ? 'full_name' THEN o.corrections->>'full_name' ELSE u.full_name END,'')`
	emailSQL  = `NULLIF(trim(CASE WHEN p.company_candidate_id IS NOT NULL THEN cc.email WHEN o.corrections ? 'email' THEN o.corrections->>'email' ELSE u.email END),'')`
	personSQL = ` LEFT JOIN users u ON u.id=p.candidate_id
 LEFT JOIN company_candidates cc ON cc.id=p.company_candidate_id AND cc.company_id=$1
 LEFT JOIN company_candidate_corrections o ON o.company_id=$1 AND o.user_id=p.candidate_id`
	// CandidateNameSQL and CandidateEmailSQL are for the loop that sends the emails, with the same aliases.
	CandidateNameSQL  = nameSQL
	CandidateEmailSQL = emailSQL

	requesterSQL = ` LEFT JOIN job_draft_requesters rq ON rq.id=d.requester_id AND rq.company_id=d.company_id`
)

var (
	opensSQL = `(` + fmt.Sprintf(openSQL, "$2") + `)`
	mineSQL  = `CASE WHEN ` + fmt.Sprintf(openSQL, "i.scheduled_by") + ` THEN i.scheduled_by=$2 ELSE ` + followsSQL + ` END`

	guestsSQL = `(SELECT COALESCE(jsonb_agg(jsonb_build_object('id',g.id,'kind',g.kind,'contact_id',g.contact_id,'user_id',g.user_id,'me',COALESCE(g.user_id=$2,false),
   'name',CASE g.kind WHEN 'candidate' THEN ` + nameSQL + ` WHEN 'contact' THEN gc.full_name WHEN 'member' THEN gu.full_name ELSE COALESCE(g.name,'') END,
   'email',g.email,'response',g.response,'responded_at',g.responded_at,'note',g.note,'can_days',COALESCE(to_jsonb(g.can_days),'[]'::jsonb),'can_part',g.can_part,
   'leaves_process',g.leaves_process,'told',` + toldSQL + `)
   ORDER BY array_position(ARRAY['candidate','contact','member','other'],g.kind),g.created_at,g.id),'[]'::jsonb)
  FROM interview_guests g LEFT JOIN client_contacts gc ON gc.id=g.contact_id LEFT JOIN users gu ON gu.id=g.user_id
  WHERE g.interview_id=i.id AND g.removed_at IS NULL)`

	interviewSQL = `SELECT i.id,d.id,` + titleSQL + `,rq.id,rq.kind,rq.name,p.id,` + nameSQL + `,p.discarded_at IS NULL AND vp.process_status<>'finished',i.starts_at,i.duration_minutes,i.mode,i.place,i.message,
 i.status,i.outcome,i.sequence,i.version,by_user.full_name,` + mineSQL + `,` + opensSQL + `,` + guestsSQL + `
 FROM interviews i JOIN job_drafts d ON d.id=i.vacancy_id JOIN vacancy_processes vp ON vp.id=d.id JOIN process_participations p ON p.id=i.participation_id
 JOIN users by_user ON by_user.id=i.scheduled_by` + requesterSQL + personSQL + ` WHERE i.company_id=$1 AND `
)

func interviews(ctx context.Context, tx pgx.Tx, company, me uuid.UUID, now time.Time, where string, args ...any) ([]app.Interview, error) {
	rows, err := tx.Query(ctx, interviewSQL+where, append([]any{company, me}, args...)...)
	if err != nil {
		return nil, fmt.Errorf("read interviews: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (app.Interview, error) {
		var i app.Interview
		var client client
		var opens bool
		var guests []byte
		if err := row.Scan(&i.ID, &i.Vacancy.ID, &i.Vacancy.Title, &client.id, &client.kind, &client.name, &i.Candidate.ParticipationID, &i.Candidate.FullName, &i.Candidate.Active,
			&i.StartsAt, &i.Minutes, &i.Mode, &i.Place, &i.Message, &i.Status, &i.Outcome, &i.Sequence, &i.Version, &i.ScheduledBy, &i.Mine, &opens, &guests); err != nil {
			return i, err
		}
		if err := json.Unmarshal(guests, &i.Guests); err != nil {
			return i, err
		}
		i.StartsAt, i.Client, i.Can = i.StartsAt.UTC(), client.value(), i.Allow(opens, now)
		return i, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read interviews: %w", err)
	}
	if out == nil {
		out = []app.Interview{}
	}
	return out, nil
}

type client struct {
	id         *uuid.UUID
	kind, name *string
}

func (c client) value() *app.Client {
	if c.id == nil {
		return nil
	}
	return &app.Client{ID: *c.id, Kind: *c.kind, Name: *c.name}
}

// waiting reads who still needs a time (interviews-v1 §2): whoever the client approved and nobody scheduled, whoever did
// not come or was left for another day, and whoever is in a column that has an interview (column-questions-v1 §3.2). Nothing is
// stored. Moving them on takes them out, so an agency that schedules by phone is not told the same thing for ever: after the
// approval they may change stage once, which is the approval itself, and the column counts from the move that brought them.
func waiting(ctx context.Context, tx pgx.Tx, company, me uuid.UUID, now time.Time, names StageNames) ([]app.Waiting, error) {
	rows, err := tx.Query(ctx, `SELECT d.id,`+titleSQL+`,rq.id,rq.kind,rq.name,p.id,`+nameSQL+`,w.reason,w.days,w.note,w.since,w.interview_with,w.stage_id,w.pipeline
 FROM process_participations p JOIN job_drafts d ON d.id=p.process_id JOIN vacancy_processes vp ON vp.id=d.id`+requesterSQL+personSQL+`
 LEFT JOIN LATERAL (SELECT i.outcome,i.outcome_at,i.scheduled_by FROM interviews i WHERE i.participation_id=p.id AND i.status='scheduled' ORDER BY i.starts_at DESC,i.id DESC LIMIT 1) last ON true
 JOIN LATERAL (SELECT * FROM (
  SELECT last.outcome AS reason,NULL::date[] AS days,NULL::text AS note,last.outcome_at AS since,last.scheduled_by AS author,0 AS moves,
   CASE last.outcome WHEN 'no_show' THEN 1 WHEN 'to_reschedule' THEN 2 END AS priority,
   NULL::text AS interview_with,NULL::text AS stage_id,NULL::bytea AS pipeline
   WHERE last.outcome IN ('no_show','to_reschedule')
  UNION ALL
  (SELECT 'approved',ARRAY(SELECT x FROM unnest(b.availability_days) x WHERE x>=($3::timestamptz AT TIME ZONE 'America/Mexico_City')::date ORDER BY x),b.client_note,cs.effective_at,b.sent_by,1,3,
   NULL::text,NULL::text,NULL::bytea
   FROM client_submissions cs JOIN client_batches b ON b.id=cs.batch_id
   WHERE cs.participation_id=p.id AND cs.status='approved' AND cs.outcome IS NOT NULL AND cs.effective_at>=$4
   AND NOT EXISTS (SELECT 1 FROM interviews i WHERE i.participation_id=p.id AND i.status='scheduled' AND i.created_at>=cs.decided_at)
   ORDER BY cs.effective_at DESC LIMIT 1)
  UNION ALL
  SELECT 'column',NULL,NULL,due.since,NULL,1,4,due.whom,p.stage_id::text,(SELECT c.configuration FROM job_draft_pipeline_configs c WHERE c.draft_id=p.process_id)
   FROM `+columninterview.Due+` due
 ) every ORDER BY priority LIMIT 1
 ) w ON true
 WHERE d.company_id=$1 AND vp.process_status<>'finished' AND vp.status<>'closed' AND p.discarded_at IS NULL AND `+fmt.Sprintf(openSQL, "$2")+`
 AND CASE WHEN `+fmt.Sprintf(openSQL, "w.author")+` THEN w.author=$2 ELSE `+followsSQL+` END
 AND (SELECT count(*) FROM participation_stage_history h WHERE h.participation_id=p.id AND h.event_kind='move' AND h.created_at>=w.since)<=w.moves
 AND NOT EXISTS (SELECT 1 FROM participation_stage_history h WHERE h.participation_id=p.id AND h.hire AND h.created_at>=w.since)
 ORDER BY w.since,p.id`, company, me, now, now.AddDate(0, 0, -app.ApprovalDays))
	if err != nil {
		return nil, fmt.Errorf("read who needs an interview: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (app.Waiting, error) {
		w := app.Waiting{Candidate: app.Candidate{Active: true}, ClientDays: []string{}}
		var client client
		var days []time.Time
		var with, stage *string
		var pipeline []byte
		if err := row.Scan(&w.Vacancy.ID, &w.Vacancy.Title, &client.id, &client.kind, &client.name, &w.Candidate.ParticipationID, &w.Candidate.FullName, &w.Reason, &days, &w.ClientNote, &w.Since, &with, &stage, &pipeline); err != nil {
			return w, err
		}
		for _, day := range days {
			w.ClientDays = append(w.ClientDays, day.Format(time.DateOnly))
		}
		w.Client, w.Since, w.With = client.value(), w.Since.UTC(), with
		if stage != nil {
			w.Stage = &app.WaitingStage{ID: *stage}
			if names != nil {
				w.Stage.Name = names(w.Vacancy.ID, pipeline)[*stage]
			}
		}
		return w, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read who needs an interview: %w", err)
	}
	if out == nil {
		out = []app.Waiting{}
	}
	return out, nil
}

const (
	accents  = "áéíóúüñ"
	plain    = "aeiouun"
	foldText = "translate(lower(normalize(%s,NFC)),'" + accents + "','" + plain + "')"
)

// people looks for active candidates by name or vacancy, in what this person may open; the last ones to apply first.
func people(ctx context.Context, tx pgx.Tx, company, me uuid.UUID, search string) ([]app.Person, error) {
	patterns := []string{}
	for _, word := range strings.Fields(search) {
		patterns = append(patterns, "%"+strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`).Replace(word)+"%")
	}
	rows, err := tx.Query(ctx, `SELECT d.id,`+titleSQL+`,rq.id,rq.kind,rq.name,p.id,`+nameSQL+`
 FROM process_participations p JOIN job_drafts d ON d.id=p.process_id JOIN vacancy_processes vp ON vp.id=d.id`+requesterSQL+personSQL+`
 WHERE d.company_id=$1 AND vp.process_status<>'finished' AND vp.status<>'closed' AND p.discarded_at IS NULL AND `+fmt.Sprintf(openSQL, "$2")+`
 AND `+fmt.Sprintf(foldText, nameSQL+`||' '||`+titleSQL)+` LIKE ALL(SELECT `+fmt.Sprintf(foldText, "word")+` FROM unnest($3::text[]) AS word)
 ORDER BY p.created_at DESC,p.id LIMIT $4`, company, me, patterns, app.MaxPeople)
	if err != nil {
		return nil, fmt.Errorf("search candidates to interview: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (app.Person, error) {
		person := app.Person{Candidate: app.Candidate{Active: true}}
		var client client
		err := row.Scan(&person.Vacancy.ID, &person.Vacancy.Title, &client.id, &client.kind, &client.name, &person.Candidate.ParticipationID, &person.Candidate.FullName)
		person.Client = client.value()
		return person, err
	})
	if err != nil {
		return nil, fmt.Errorf("search candidates to interview: %w", err)
	}
	if out == nil {
		out = []app.Person{}
	}
	return out, nil
}
