-- What a person postponed in their inbox (recruiter-inbox-v1 C7, C8).

-- name: ListInboxSnoozes :many
-- What to do after an interview exists only because somebody asked to be told, so its date is kept once it passes.
SELECT item_id, fact_at, until FROM inbox_snoozes WHERE company_id = $1 AND user_id = $2 AND (until > $3 OR item_id LIKE 'interview_next:%');

-- name: PutInboxSnooze :exec
WITH expired AS (DELETE FROM inbox_snoozes WHERE company_id = $1 AND user_id = $2 AND until <= now() AND item_id <> $3
    AND (item_id NOT LIKE 'interview_next:%' OR until <= now() - interval '60 days'))
INSERT INTO inbox_snoozes (company_id, user_id, item_id, fact_at, until) VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (company_id, user_id, item_id) DO UPDATE SET fact_at = excluded.fact_at, until = excluded.until, created_at = now();

-- name: DeleteInboxSnooze :exec
DELETE FROM inbox_snoozes WHERE company_id = $1 AND user_id = $2 AND item_id = $3;
