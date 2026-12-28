package postgres

import (
	"context"
	"fmt"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/automations/application"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Arrived writes that somebody came into a column that tells somebody, inside the transaction that moved them. Whatever they
// had pending in the column they left is over. A notice that cannot be read tells nobody: it never keeps anybody from moving.
func Arrived(ctx context.Context, tx pgx.Tx, participation, stage uuid.UUID) error {
	if _, err := tx.Exec(ctx, `UPDATE automation_arrivals SET done_at=clock_timestamp() WHERE participation_id=$1 AND done_at IS NULL`, participation); err != nil {
		return fmt.Errorf("finish what the last column asked: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO automation_arrivals (id,company_id,process_id,participation_id,stage_id,recipient,text,created_at)
 SELECT $1,v.company_id,p.process_id,p.id,$3::uuid,n.notice->>'to',n.notice->>'text',clock_timestamp()
 FROM process_participations p JOIN vacancy_processes v ON v.id=p.process_id JOIN job_draft_process_settings s ON s.draft_id=p.process_id
 CROSS JOIN LATERAL (SELECT s.settings #> ARRAY['columns',$3::text,'notice'] AS notice) n
 WHERE p.id=$2 AND jsonb_typeof(n.notice)='object' AND n.notice->>'off' IS DISTINCT FROM 'true'
 AND n.notice->>'to' IN ('responsible','team') AND char_length(n.notice->>'text') BETWEEN 1 AND 120`, uuid.New(), participation, stage); err != nil {
		return fmt.Errorf("record arrival: %w", err)
	}
	return nil
}

// Finish says that what a column asked about these people is done, for everybody it told. Twice is once.
func (s *Store) Finish(ctx context.Context, company, actor, vacancy uuid.UUID, participations []uuid.UUID) error {
	return s.board.Mutate(ctx, company, actor, vacancy, func(ctx context.Context, v app.Vacancy) error {
		if _, err := v.Tx().Exec(ctx, `UPDATE automation_arrivals SET done_at=clock_timestamp(),done_by=$3 WHERE process_id=$1 AND participation_id=ANY($2) AND done_at IS NULL`, vacancy, participations, actor); err != nil {
			return fmt.Errorf("finish arrivals: %w", err)
		}
		return nil
	})
}
