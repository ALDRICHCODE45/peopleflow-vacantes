-- name: InsertNotificationEvent :exec
-- Capture row written by the audit-port decorator inside the caller's tx,
-- right after the audit event (notifications-v1 D1–D3). occurred_at is the DB
-- DEFAULT now(), the same transaction clock as the audit row. payload holds
-- ids/enums only.
INSERT INTO notification_events (id, audit_event_id, company_id, event_type, actor_user_id, job_id, participation_id, subject_user_id, payload)
VALUES (
    sqlc.arg('id')::uuid,
    sqlc.arg('audit_event_id')::uuid,
    sqlc.arg('company_id')::uuid,
    sqlc.arg('event_type')::text,
    sqlc.narg('actor_user_id')::uuid,
    sqlc.arg('job_id')::uuid,
    sqlc.narg('participation_id')::uuid,
    sqlc.narg('subject_user_id')::uuid,
    sqlc.arg('payload')::jsonb
);

-- name: ParticipationHasCandidateMessage :one
-- D3: the discard's candidate message is never copied; capture records only
-- whether it exists, read in the same tx after the discard UPDATE.
SELECT (candidate_message IS NOT NULL)::boolean AS has_message
FROM process_participations
WHERE id = sqlc.arg('id')::uuid;

-- name: ClaimNextNotificationEvent :one
-- Fan-out claim (notifications-v1 D4): the oldest pending, due event not
-- already tried in this tick, locked for the caller's tx; other instances
-- skip it. An event in retry backoff waits for next_attempt_at.
SELECT id, company_id, event_type, actor_user_id, job_id, participation_id, subject_user_id, payload, occurred_at
FROM notification_events
WHERE processed_at IS NULL
  AND (next_attempt_at IS NULL OR next_attempt_at <= now())
  AND NOT (id = ANY (sqlc.arg('skip')::uuid[]))
ORDER BY occurred_at, id
LIMIT 1
FOR UPDATE SKIP LOCKED;

-- name: MarkNotificationEventProcessed :exec
UPDATE notification_events SET processed_at = now()
WHERE id = sqlc.arg('id')::uuid AND processed_at IS NULL;

-- name: RecordNotificationEventFailure :one
-- One failed attempt, in its own tx after the processing tx rolled back; at
-- max_attempts the event is given up (failed, processed). Otherwise the next
-- attempt waits retry_base_ms·2^(attempts-1) after this n-th failure, capped
-- at retry_cap_ms (computed from the stored count, so racing instances agree).
UPDATE notification_events
SET attempts = attempts + 1,
    failed = attempts + 1 >= sqlc.arg('max_attempts')::integer,
    processed_at = CASE WHEN attempts + 1 >= sqlc.arg('max_attempts')::integer THEN now() END,
    next_attempt_at = CASE WHEN attempts + 1 < sqlc.arg('max_attempts')::integer
        THEN now() + interval '1 millisecond' * LEAST(sqlc.arg('retry_base_ms')::bigint * power(2, attempts), sqlc.arg('retry_cap_ms')::bigint) END
WHERE id = sqlc.arg('id')::uuid AND processed_at IS NULL
RETURNING attempts, failed;

-- name: ListNotificationTeamRecipients :many
-- Relation team (§Recipients): users with an active assignment on the job who
-- are still non-stakeholder members of the event's company, company not deleted.
SELECT DISTINCT va.user_id
FROM vacancy_assignments va
JOIN company_members cm ON cm.user_id = va.user_id AND cm.company_id = sqlc.arg('company_id')::uuid
JOIN companies c ON c.id = cm.company_id AND c.deleted_at IS NULL
WHERE va.draft_id = sqlc.arg('job_id')::uuid
  AND va.ended_at IS NULL
  AND cm.role <> 'stakeholder'
ORDER BY va.user_id;

-- name: IsNotificationActiveAssignee :one
-- Relation assignee: the user still holds an active assignment on the job and
-- is a non-stakeholder member of the company, company not deleted.
SELECT EXISTS (
    SELECT 1
    FROM vacancy_assignments va
    JOIN company_members cm ON cm.user_id = va.user_id AND cm.company_id = sqlc.arg('company_id')::uuid
    JOIN companies c ON c.id = cm.company_id AND c.deleted_at IS NULL
    WHERE va.draft_id = sqlc.arg('job_id')::uuid
      AND va.user_id = sqlc.arg('user_id')::uuid
      AND va.ended_at IS NULL
      AND cm.role <> 'stakeholder'
)::boolean AS active;

-- name: IsNotificationCompanyMember :one
-- Relation previous_assignee: still a non-stakeholder member of the company,
-- company not deleted (no assignment required, D10).
SELECT EXISTS (
    SELECT 1
    FROM company_members cm
    JOIN companies c ON c.id = cm.company_id AND c.deleted_at IS NULL
    WHERE cm.company_id = sqlc.arg('company_id')::uuid
      AND cm.user_id = sqlc.arg('user_id')::uuid
      AND cm.role <> 'stakeholder'
)::boolean AS member;

-- name: GetNotificationParticipationCandidate :one
-- Relation candidate: the account behind an organic participation of the job;
-- NULL for a manual candidate (no account).
SELECT candidate_id
FROM process_participations
WHERE id = sqlc.arg('participation_id')::uuid AND process_id = sqlc.arg('job_id')::uuid;

-- name: ListNotificationContactNames :many
-- Read-time names of a client's people (client-approval-v1 C3, C5): never stored in a payload, like every other name.
SELECT id, full_name FROM client_contacts
WHERE company_id = sqlc.arg('company_id')::uuid AND id = ANY (sqlc.arg('contact_ids')::uuid[]);

-- name: GetNotificationSender :one
-- Relation sender: who sent the candidates while they can still open the vacancy (owner, or active assignment), else its
-- active responsible. No row when there is neither. Stakeholders and deleted companies never.
SELECT cm.user_id
FROM company_members cm
JOIN companies c ON c.id = cm.company_id AND c.deleted_at IS NULL
LEFT JOIN vacancy_assignments va ON va.draft_id = sqlc.arg('job_id')::uuid AND va.user_id = cm.user_id AND va.ended_at IS NULL
WHERE cm.company_id = sqlc.arg('company_id')::uuid AND cm.role <> 'stakeholder'
  AND ((cm.user_id = sqlc.arg('subject_user_id')::uuid AND (cm.role = 'owner' OR va.id IS NOT NULL))
       OR EXISTS (SELECT 1 FROM vacancy_assignment_functions f WHERE f.assignment_id = va.id AND f.function = 'responsible' AND f.ended_at IS NULL))
ORDER BY (cm.user_id = sqlc.arg('subject_user_id')::uuid) DESC, cm.user_id
LIMIT 1;

-- name: GetNotificationMoveCause :one
-- Why the system moved somebody (column-questions-v1 §2.6): the move of the event is the last one that it made of them to
-- that column until then, and the answer that caused it, if any, points to it.
SELECT EXISTS (SELECT 1 FROM team_approvals t WHERE t.participation_id = h.participation_id AND t.history_id = h.id) AS team, b.sent_by
FROM participation_stage_history h
LEFT JOIN client_submissions s ON s.participation_id = h.participation_id AND s.outcome->>'history_id' = h.id::text
LEFT JOIN client_batches b ON b.id = s.batch_id
WHERE h.participation_id = sqlc.arg('participation_id')::uuid AND h.actor_kind = 'system' AND h.stage_id = sqlc.arg('stage_id')::uuid
  AND h.created_at <= sqlc.arg('occurred_at')::timestamptz + interval '1 second'
ORDER BY h.created_at DESC, h.id DESC LIMIT 1;

-- name: ListNotificationApproverRecipients :many
-- Relation approver (column-questions-v1 §2.5): the one chosen in the vacancy while they are an owner or a recruiter of the
-- company, or the owners when there is none; with_owners adds the owners also when somebody is chosen (what is late is theirs too).
WITH chosen AS (
    SELECT va.user_id FROM vacancy_approvers va
    JOIN company_members m ON m.user_id = va.user_id AND m.company_id = sqlc.arg('company_id')::uuid AND m.role IN ('owner','recruiter')
    WHERE va.draft_id = sqlc.arg('job_id')::uuid
)
SELECT m.user_id FROM company_members m
JOIN users u ON u.id = m.user_id AND u.deleted_at IS NULL
JOIN companies c ON c.id = m.company_id AND c.deleted_at IS NULL
WHERE m.company_id = sqlc.arg('company_id')::uuid
  AND (m.user_id IN (SELECT user_id FROM chosen)
    OR m.role = 'owner' AND (sqlc.arg('with_owners')::boolean OR NOT EXISTS (SELECT 1 FROM chosen)));

-- name: GetWaitingApproval :one
SELECT id FROM team_approvals
WHERE participation_id = sqlc.arg('participation_id')::uuid AND stage_id = sqlc.arg('stage_id')::uuid AND status = 'waiting';

-- name: ListLateApprovals :many
-- Scheduler: what waits for a yes or a no after its date, unless it is whoever answers who waits for a reply (E13).
SELECT t.id, t.process_id AS job_id, t.company_id, t.participation_id, (t.due_at AT TIME ZONE 'America/Mexico_City')::date AS due_date
FROM team_approvals t
JOIN vacancy_processes vp ON vp.id = t.process_id AND vp.process_status = 'active' AND vp.status IN ('published','paused')
WHERE t.status = 'waiting' AND t.due_at <= now()
  AND 'approver' IS DISTINCT FROM (SELECT m.side FROM team_approval_messages m WHERE m.approval_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1)
ORDER BY t.due_at, t.id;

-- name: ResolveApprovalNotifications :execrows
-- What nobody has to do any more: it was answered or closed, the question has its reply, or there are days again.
UPDATE notifications n SET resolved_at = now()
WHERE n.resolved_at IS NULL AND n.type IN ('approval_asked','approval_question','approval_late')
  AND NOT EXISTS (
    SELECT 1 FROM team_approvals t
    WHERE t.id = (n.payload->>'approval_id')::uuid AND t.status = 'waiting'
      AND CASE n.type
            WHEN 'approval_question' THEN 'approver' = (SELECT m.side FROM team_approval_messages m WHERE m.approval_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1)
            WHEN 'approval_late' THEN t.due_at <= now()
            ELSE true END);

-- name: InsertNotification :execrows
-- Immediate notification (D21): a re-processed event inserts nothing twice.
-- created_at is the event's occurred_at, so a delayed fan-out keeps the group's
-- day and the retention clock aligned with the event (L24). in_app is the
-- recipient's effective in-app preference at creation (notifications-v2 D6,
-- D7), never rewritten. Affected rows = 1 inserted / 0 deduplicated: only an
-- inserted row gets an email delivery decision (v2 D8).
INSERT INTO notifications (id, recipient_user_id, recipient_kind, recipient_reason, company_id, type, group_key, job_id, participation_id, actor_user_id, source_event_id, payload, in_app, created_at)
VALUES (
    sqlc.arg('id')::uuid,
    sqlc.arg('recipient_user_id')::uuid,
    sqlc.arg('recipient_kind')::text,
    sqlc.arg('recipient_reason')::text,
    sqlc.narg('company_id')::uuid,
    sqlc.arg('type')::text,
    sqlc.arg('group_key')::text,
    sqlc.arg('job_id')::uuid,
    sqlc.narg('participation_id')::uuid,
    sqlc.narg('actor_user_id')::uuid,
    sqlc.arg('source_event_id')::uuid,
    sqlc.arg('payload')::jsonb,
    sqlc.arg('in_app')::boolean,
    (SELECT e.occurred_at FROM notification_events e WHERE e.id = sqlc.arg('source_event_id')::uuid)
)
ON CONFLICT (recipient_user_id, source_event_id, type) WHERE source_event_id IS NOT NULL DO NOTHING;

-- name: ListNotificationPreferenceOverrides :many
-- Creation-time preferences (notifications-v2 D6, D7): the override rows of
-- one channel for a batch of recipients, read in the inserting tx, one query
-- per fan-out event / scheduler run. Arrays over-fetch at most their cross
-- product (company_id NULL = candidate tree); the caller matches exact
-- (user, company, type) keys and mandatory types ignore any row.
SELECT p.user_id, p.company_id, p.type, p.enabled
FROM notification_preferences p
WHERE p.channel = sqlc.arg('channel')::text
  AND p.user_id = ANY (sqlc.arg('user_ids')::uuid[])
  AND p.type = ANY (sqlc.arg('types')::text[])
  AND (p.company_id IS NULL OR p.company_id = ANY (sqlc.arg('company_ids')::uuid[]));

-- name: ListNotificationEmailDeliverableUsers :many
-- Email eligibility at creation (notifications-v2 D9, D19): of the given
-- recipients, those live with a non-empty address whose normalized form
-- (lower(btrim)) is not in email_suppressions. Only ids leave this query:
-- the address is never copied or returned.
SELECT u.id
FROM users u
WHERE u.id = ANY (sqlc.arg('user_ids')::uuid[])
  AND u.deleted_at IS NULL
  AND btrim(u.email) <> ''
  AND NOT EXISTS (SELECT 1 FROM email_suppressions s WHERE s.address = lower(btrim(u.email)));

-- name: UpsertCoalescedNotificationEmailDelivery :one
-- Grouped types (v2 D10, §Coalescing): the first eligible row of a
-- (recipient, group_key) with no 'pending' delivery opens a fixed 10-minute
-- window; later rows join it (the conflict returns the open delivery's id and
-- never moves send_after). A claimed delivery ('sending') is outside the
-- partial unique arbiter, so the next row opens a new window — also when this
-- statement waited on the claim's row lock (the arbiter is re-checked).
INSERT INTO notification_email_deliveries (id, recipient_user_id, recipient_kind, company_id, type, group_key, job_id, send_after)
VALUES (
    sqlc.arg('id')::uuid,
    sqlc.arg('recipient_user_id')::uuid,
    sqlc.arg('recipient_kind')::text,
    sqlc.narg('company_id')::uuid,
    sqlc.arg('type')::text,
    sqlc.arg('group_key')::text,
    sqlc.arg('job_id')::uuid,
    now() + interval '10 minutes'
)
ON CONFLICT (recipient_user_id, group_key) WHERE status = 'pending'
DO UPDATE SET updated_at = now()
RETURNING id;

-- name: InsertImmediateNotificationEmailDelivery :exec
-- Single groups (every non-grouped type, all mandatory ones included, v2
-- D10): one delivery per notification, due now. group_key is the
-- notification's own n:<id>, so it never meets an open window.
INSERT INTO notification_email_deliveries (id, recipient_user_id, recipient_kind, company_id, type, group_key, job_id, send_after)
VALUES (
    sqlc.arg('id')::uuid,
    sqlc.arg('recipient_user_id')::uuid,
    sqlc.arg('recipient_kind')::text,
    sqlc.narg('company_id')::uuid,
    sqlc.arg('type')::text,
    sqlc.arg('group_key')::text,
    sqlc.arg('job_id')::uuid,
    now()
);

-- name: LinkNotificationEmailDelivery :execrows
-- v2 D8: a notification links to its delivery once, in the tx that created
-- both; 0 affected rows means the row was missing or already linked.
UPDATE notifications
SET email_delivery_id = sqlc.arg('delivery_id')::uuid
WHERE id = sqlc.arg('notification_id')::uuid
  AND email_delivery_id IS NULL;

-- name: ClaimNextNotificationEmailDelivery :one
-- Sender claim (notifications-v2 D12, §Sender step 1), one autocommit
-- statement: the oldest due delivery — pending past its window, retry past its
-- backoff, or sending with an expired lease (crashed or stale sender) — locked
-- with SKIP LOCKED so instances never take the same row, then set sending with
-- a fresh lease. next_attempt_at is cleared (CHECK retry ⇔ next_attempt_at);
-- the returned lease fences the finalize. Leaving 'pending' closes the
-- coalescing window (the partial unique index only covers 'pending'). An
-- expired lease is reclaimed only below max_attempts: a row that already used
-- every attempt is failed by FailExhaustedNotificationEmailDeliveries instead
-- of being sent again.
UPDATE notification_email_deliveries d
SET status = 'sending',
    attempts = d.attempts + 1,
    next_attempt_at = NULL,
    lease_until = now() + interval '1 millisecond' * sqlc.arg('lease_ms')::bigint,
    updated_at = now()
WHERE d.id = (
    SELECT c.id
    FROM notification_email_deliveries c
    WHERE (c.status = 'pending' AND c.send_after <= now())
       OR (c.status = 'retry' AND c.next_attempt_at <= now())
       OR (c.status = 'sending' AND c.lease_until < now() AND c.attempts < sqlc.arg('max_attempts')::integer)
    ORDER BY c.send_after, c.id
    LIMIT 1
    FOR UPDATE SKIP LOCKED
)
RETURNING d.id, d.recipient_user_id, d.recipient_kind, d.company_id, d.type, d.job_id, d.attempts, d.lease_until;

-- name: FailExhaustedNotificationEmailDeliveries :execrows
-- Attempt cap on lease reclaim (L20): a delivery left 'sending' by a crashed
-- or stuck sender whose lease expired after its last allowed attempt is
-- failed (transient, lease cleared) without another send. Live leases are
-- left to their sender.
UPDATE notification_email_deliveries
SET status = 'failed', error_class = 'transient', lease_until = NULL, updated_at = now()
WHERE status = 'sending'
  AND lease_until < now()
  AND attempts >= sqlc.arg('max_attempts')::integer;

-- name: GetNotificationEmailRecipient :one
-- Sender re-check (v2 D11, D19): the recipient's state at send time. The
-- address is read here, used for this one send and never copied; live = not
-- soft-deleted; in_company = for a member delivery, still a member of the
-- delivery's company and the company not soft-deleted (candidates: true). No
-- row = the user is gone.
SELECT (u.deleted_at IS NULL)::boolean AS live,
       u.email,
       EXISTS (SELECT 1 FROM email_suppressions s WHERE s.address = lower(btrim(u.email)))::boolean AS suppressed,
       (sqlc.narg('company_id')::uuid IS NULL OR EXISTS (
           SELECT 1
           FROM company_members cm
           JOIN companies c ON c.id = cm.company_id AND c.deleted_at IS NULL
           WHERE cm.company_id = sqlc.narg('company_id')::uuid
             AND cm.user_id = u.id))::boolean AS in_company
FROM users u
WHERE u.id = sqlc.arg('user_id')::uuid;

-- name: ListNotificationEmailDeliveryRows :many
-- Sender re-check and view (v2 D11, §Content): the notifications linked to a
-- delivery, oldest first. Hidden rows (in_app = false) are included: they are
-- mailed and, never being read, never cause a 'read' skip. Ids, dates, flags
-- and the enum-only payload; nothing else.
SELECT n.id, n.participation_id, n.payload, n.commitment_date, n.created_at,
       (n.read_at IS NOT NULL)::boolean AS is_read,
       (n.resolved_at IS NOT NULL)::boolean AS is_resolved
FROM notifications n
WHERE n.email_delivery_id = sqlc.arg('delivery_id')::uuid
ORDER BY n.created_at, n.id;

-- name: GetNotificationEmailMemberJob :one
-- Sender view for a member delivery (§Content): the company name, the current
-- draft title (like ListNotificationJobs; has_title false when absent or the
-- job is gone) and whether the recipient can still open the job (owner of the
-- company or an active assignment on it, D19 — vacancy_unassigned's link).
SELECT c.name AS company_name,
       (d.id IS NOT NULL AND (convert_from(d.fields, 'UTF8')::jsonb -> 'fields' ->> 'title') IS NOT NULL)::boolean AS has_title,
       COALESCE(convert_from(d.fields, 'UTF8')::jsonb -> 'fields' ->> 'title', '')::text AS title,
       (d.id IS NOT NULL AND (
           EXISTS (SELECT 1 FROM company_members cm
                   WHERE cm.company_id = c.id AND cm.user_id = sqlc.arg('user_id')::uuid AND cm.role = 'owner')
           OR EXISTS (SELECT 1 FROM vacancy_assignments va
                      WHERE va.draft_id = d.id
                        AND va.company_id = d.company_id
                        AND va.user_id = sqlc.arg('user_id')::uuid
                        AND va.ended_at IS NULL)))::boolean AS can_open
FROM companies c
LEFT JOIN job_drafts d ON d.id = sqlc.arg('job_id')::uuid AND d.company_id = c.id
WHERE c.id = sqlc.arg('company_id')::uuid;

-- name: FinishNotificationEmailDeliverySent :execrows
-- Sender finalize (§Sender step 4), fenced on (id, sending, lease): 0 rows =
-- the lease expired and another instance took the delivery over (ignored).
-- Every finalize clears lease_until (CHECK sending ⇔ lease_until).
UPDATE notification_email_deliveries
SET status = 'sent', sent_at = now(), provider_message_id = sqlc.narg('provider_message_id')::text, error_class = NULL,
    lease_until = NULL, updated_at = now()
WHERE id = sqlc.arg('id')::uuid AND status = 'sending' AND lease_until = sqlc.arg('lease_until')::timestamptz;

-- name: FinishNotificationEmailDeliverySkipped :execrows
-- Sender finalize: the re-check (D11) found a reason not to send; fenced.
UPDATE notification_email_deliveries
SET status = 'skipped', skip_reason = sqlc.arg('skip_reason')::text, lease_until = NULL, updated_at = now()
WHERE id = sqlc.arg('id')::uuid AND status = 'sending' AND lease_until = sqlc.arg('lease_until')::timestamptz;

-- name: FinishNotificationEmailDeliveryFailed :execrows
-- Sender finalize: a permanent failure (ErrPermanent, or a delivery that can
-- never render) fails at once, no retry; fenced.
UPDATE notification_email_deliveries
SET status = 'failed', error_class = 'permanent', lease_until = NULL, updated_at = now()
WHERE id = sqlc.arg('id')::uuid AND status = 'sending' AND lease_until = sqlc.arg('lease_until')::timestamptz;

-- name: RetryNotificationEmailDelivery :one
-- Sender finalize: a transient failure. After the n-th attempt (counted by the
-- claim) the next one waits retry_base_ms·2^(n-1), capped at retry_cap_ms; at
-- max_attempts the delivery fails (error_class transient). Fenced; no row =
-- stale sender.
UPDATE notification_email_deliveries
SET status = CASE WHEN attempts >= sqlc.arg('max_attempts')::integer THEN 'failed' ELSE 'retry' END,
    next_attempt_at = CASE WHEN attempts < sqlc.arg('max_attempts')::integer
        THEN now() + interval '1 millisecond' * LEAST(sqlc.arg('retry_base_ms')::bigint * power(2, attempts - 1), sqlc.arg('retry_cap_ms')::bigint) END,
    error_class = 'transient',
    lease_until = NULL,
    updated_at = now()
WHERE id = sqlc.arg('id')::uuid AND status = 'sending' AND lease_until = sqlc.arg('lease_until')::timestamptz
RETURNING status, attempts;

-- name: ListScheduledDeliveryRecipients :many
-- Scheduler (notifications-v1 §Scheduler, D20, Q1): every team recipient of
-- an active published or paused process with a commitment date up to
-- today + 1 and no fulfillment row. Recipients at run time, same rules as the
-- fan-out team relation (active assignment, non-stakeholder member, company
-- not deleted); the caller applies the date rule.
SELECT vp.id AS job_id, vp.company_id, dc.commitment_date::date AS commitment_date, va.user_id
FROM vacancy_processes vp
JOIN job_draft_delivery_configs dc ON dc.draft_id = vp.id
JOIN companies c ON c.id = vp.company_id AND c.deleted_at IS NULL
JOIN vacancy_assignments va ON va.draft_id = vp.id AND va.ended_at IS NULL
JOIN company_members cm ON cm.user_id = va.user_id AND cm.company_id = vp.company_id AND cm.role <> 'stakeholder'
WHERE vp.process_status = 'active'
  AND vp.status IN ('published', 'paused')
  AND dc.commitment_date IS NOT NULL
  AND dc.commitment_date <= sqlc.arg('until')::date
  AND NOT EXISTS (SELECT 1 FROM process_delivery_fulfillments f WHERE f.process_id = vp.id)
ORDER BY vp.id, va.user_id;

-- name: ListScheduledAssignmentDeadlines :many
-- Per-recruiter deadlines (Q7): active assignments with a recruiter_deadline
-- up to today + 1, same process filter, whose user is still a non-stakeholder
-- member of the company (company not deleted). function is the open function
-- of the assignment (NULL if none is open).
SELECT va.id AS assignment_id, vp.id AS job_id, vp.company_id, va.user_id, va.recruiter_deadline::date AS recruiter_deadline, vaf.function
FROM vacancy_assignments va
JOIN vacancy_processes vp ON vp.id = va.draft_id
JOIN companies c ON c.id = vp.company_id AND c.deleted_at IS NULL
JOIN company_members cm ON cm.user_id = va.user_id AND cm.company_id = vp.company_id AND cm.role <> 'stakeholder'
LEFT JOIN vacancy_assignment_functions vaf ON vaf.assignment_id = va.id AND vaf.ended_at IS NULL
WHERE va.ended_at IS NULL
  AND va.recruiter_deadline IS NOT NULL
  AND va.recruiter_deadline <= sqlc.arg('until')::date
  AND vp.process_status = 'active'
  AND vp.status IN ('published', 'paused')
  AND NOT EXISTS (SELECT 1 FROM process_delivery_fulfillments f WHERE f.process_id = vp.id)
ORDER BY vp.id, va.user_id;

-- name: InsertScheduledNotification :execrows
-- Scheduled notification (D21): each (recipient, type, job, date) fires at
-- most once, and each approval on its own; a renegotiated date is a new key. No actor, no source event.
-- in_app as in InsertNotification (v2 D6, D7); affected rows feed v2 D8.
INSERT INTO notifications (id, recipient_user_id, recipient_kind, recipient_reason, company_id, type, group_key, job_id, participation_id, commitment_date, payload, in_app)
VALUES (
    sqlc.arg('id')::uuid,
    sqlc.arg('recipient_user_id')::uuid,
    'member',
    sqlc.arg('recipient_reason')::text,
    sqlc.arg('company_id')::uuid,
    sqlc.arg('type')::text,
    sqlc.arg('group_key')::text,
    sqlc.arg('job_id')::uuid,
    sqlc.narg('participation_id')::uuid,
    sqlc.arg('commitment_date')::date,
    sqlc.arg('payload')::jsonb,
    sqlc.arg('in_app')::boolean
)
ON CONFLICT (recipient_user_id, type, job_id, commitment_date, (COALESCE(payload->>'approval_id',''))) WHERE commitment_date IS NOT NULL DO NOTHING;

-- name: ResolveStaleScheduledNotifications :execrows
-- Resolution (D20, §Scheduler): an open deadline item stops being true when
-- the process is no longer active published/paused (closed with any process
-- value, finished, gone) or has a fulfillment row; a delivery item when the
-- current commitment_date differs (renegotiated or cleared); an assignment
-- item when its assignment ended or its recruiter_deadline differs (changed
-- or cleared); a due-soon item when an overdue item exists for the same
-- recipient, job and date.
UPDATE notifications n
SET resolved_at = now()
WHERE n.resolved_at IS NULL
  AND n.commitment_date IS NOT NULL
  AND (
    NOT EXISTS (
        SELECT 1 FROM vacancy_processes vp
        WHERE vp.id = n.job_id AND vp.process_status = 'active' AND vp.status IN ('published', 'paused'))
    OR EXISTS (SELECT 1 FROM process_delivery_fulfillments f WHERE f.process_id = n.job_id)
    OR (n.type IN ('delivery_due_soon', 'delivery_overdue') AND NOT EXISTS (
        SELECT 1 FROM job_draft_delivery_configs dc
        WHERE dc.draft_id = n.job_id AND dc.commitment_date = n.commitment_date))
    OR (n.type IN ('assignment_deadline_due_soon', 'assignment_deadline_overdue') AND NOT EXISTS (
        SELECT 1 FROM vacancy_assignments va
        WHERE va.id::text = n.payload->>'assignment_id'
          AND va.draft_id = n.job_id
          AND va.user_id = n.recipient_user_id
          AND va.ended_at IS NULL
          AND va.recruiter_deadline = n.commitment_date))
    OR (n.type IN ('delivery_due_soon', 'assignment_deadline_due_soon') AND EXISTS (
        SELECT 1 FROM notifications o
        WHERE o.recipient_user_id = n.recipient_user_id
          AND o.job_id = n.job_id
          AND o.commitment_date = n.commitment_date
          AND o.type = CASE n.type WHEN 'delivery_due_soon' THEN 'delivery_overdue' ELSE 'assignment_deadline_overdue' END))
  );

-- Read and mark queries below run in the caller's scope (notifications-v1
-- §Data model, D18): recipient_user_id = the session user and either
-- recipient_kind 'member' with company_id = the gate's company (members) or
-- recipient_kind 'candidate' with company_id NULL (candidates). The CHECK
-- (recipient_kind = 'candidate') = (company_id IS NULL) makes any other
-- combination match nothing. Every scope also filters `AND <alias>.in_app`
-- (notifications-v2 D6): a row created with the in-app channel off is never
-- listed, counted, faceted or marked (guarded by inbox/inapp_guard_test.go).

-- name: ListNotificationAttention :many
-- Attention (notifications-v1 D13), the single source of the selection: the
-- caller's unread, unresolved items of the attention types (passed by the
-- caller from the domain type table) in the caller's scope, honouring types /
-- job_ids (not state), newest first, capped; total counts every qualifying
-- item. Computed on every page: its ids are excluded from the grouped list.
SELECT n.id, n.group_key, n.type, n.job_id, n.participation_id, n.actor_user_id, n.payload, n.created_at,
       count(*) OVER () AS total
FROM notifications n
WHERE n.recipient_user_id = sqlc.arg('user_id')::uuid
  AND n.recipient_kind = sqlc.arg('recipient_kind')::text
  AND n.company_id IS NOT DISTINCT FROM sqlc.narg('company_id')::uuid
  AND n.in_app
  AND n.type = ANY (sqlc.arg('attention_types')::text[])
  AND n.read_at IS NULL
  AND n.resolved_at IS NULL
  AND (cardinality(sqlc.arg('types')::text[]) = 0 OR n.type = ANY (sqlc.arg('types')::text[]))
  AND (cardinality(sqlc.arg('job_ids')::uuid[]) = 0 OR n.job_id = ANY (sqlc.arg('job_ids')::uuid[]))
ORDER BY n.created_at DESC, n.id DESC
LIMIT sqlc.arg('attention_limit')::integer;

-- name: ListNotificationGroups :many
-- Grouped list (D11, D13, D27): the caller's scoped rows matching
-- types / job_ids, minus the attention ids returned by
-- ListNotificationAttention for the same filters (so only those are
-- excluded), grouped by group_key (one type and job per group), optionally
-- only groups with an unread member, keyset after (at, key) in latest_at DESC,
-- group_key DESC order. latest is the newest row of the group.
WITH grouped AS (
    SELECT n.group_key, n.type, n.job_id,
           count(*) AS total,
           count(*) FILTER (WHERE n.read_at IS NULL AND n.resolved_at IS NULL) AS unread,
           max(n.created_at)::timestamptz AS latest_at,
           min(n.created_at)::timestamptz AS first_at,
           bool_and(n.resolved_at IS NOT NULL) AS resolved
    FROM notifications n
    WHERE n.recipient_user_id = sqlc.arg('user_id')::uuid
      AND n.recipient_kind = sqlc.arg('recipient_kind')::text
      AND n.company_id IS NOT DISTINCT FROM sqlc.narg('company_id')::uuid
      AND n.in_app
      AND (cardinality(sqlc.arg('types')::text[]) = 0 OR n.type = ANY (sqlc.arg('types')::text[]))
      AND (cardinality(sqlc.arg('job_ids')::uuid[]) = 0 OR n.job_id = ANY (sqlc.arg('job_ids')::uuid[]))
      AND NOT (n.id = ANY (sqlc.arg('exclude_ids')::uuid[]))
    GROUP BY n.group_key, n.type, n.job_id
)
SELECT g.group_key, g.type, g.job_id, g.total, g.unread, g.latest_at, g.first_at, g.resolved,
       l.id AS latest_id, l.created_at AS latest_created_at, l.actor_user_id AS latest_actor_user_id,
       l.participation_id AS latest_participation_id, l.payload AS latest_payload
FROM grouped g
CROSS JOIN LATERAL (
    SELECT x.id, x.created_at, x.actor_user_id, x.participation_id, x.payload
    FROM notifications x
    WHERE x.recipient_user_id = sqlc.arg('user_id')::uuid
      AND x.recipient_kind = sqlc.arg('recipient_kind')::text
      AND x.company_id IS NOT DISTINCT FROM sqlc.narg('company_id')::uuid
      AND x.in_app
      AND x.group_key = g.group_key
    ORDER BY x.created_at DESC, x.id DESC
    LIMIT 1
) l
WHERE (NOT sqlc.arg('unread_only')::boolean OR g.unread > 0)
  AND (sqlc.narg('after_at')::timestamptz IS NULL
       OR (g.latest_at, g.group_key) < (sqlc.narg('after_at')::timestamptz, sqlc.narg('after_key')::text))
ORDER BY g.latest_at DESC, g.group_key DESC
LIMIT sqlc.arg('page_limit')::integer;

-- name: ListMemberNotificationSamples :many
-- Group sample (§Grouping): per group, the newest distinct participations
-- (at most sample_limit) of the caller's member-scope rows.
SELECT s.group_key, s.participation_id::uuid AS participation_id
FROM (
    SELECT n.group_key, n.participation_id,
           row_number() OVER (PARTITION BY n.group_key ORDER BY max(n.created_at) DESC, n.participation_id DESC) AS rank
    FROM notifications n
    WHERE n.recipient_user_id = sqlc.arg('user_id')::uuid
      AND n.recipient_kind = 'member'
      AND n.company_id = sqlc.arg('company_id')::uuid
      AND n.in_app
      AND n.group_key = ANY (sqlc.arg('group_keys')::text[])
      AND n.participation_id IS NOT NULL
    GROUP BY n.group_key, n.participation_id
) s
WHERE s.rank <= sqlc.arg('sample_limit')::integer
ORDER BY s.group_key, s.rank;

-- name: ListNotificationJobs :many
-- Read-time job resolution (D19): the current draft title of each job of the
-- company and whether the caller can still open it (owner of the company or
-- an active assignment on it). Jobs of other companies or gone are absent;
-- has_title is false when the draft has no title.
SELECT d.id,
       ((convert_from(d.fields, 'UTF8')::jsonb -> 'fields' ->> 'title') IS NOT NULL)::boolean AS has_title,
       COALESCE(convert_from(d.fields, 'UTF8')::jsonb -> 'fields' ->> 'title', '')::text AS title,
       (sqlc.arg('is_owner')::boolean OR EXISTS (
           SELECT 1 FROM vacancy_assignments va
           WHERE va.draft_id = d.id
             AND va.company_id = d.company_id
             AND va.user_id = sqlc.arg('user_id')::uuid
             AND va.ended_at IS NULL))::boolean AS can_open
FROM job_drafts d
WHERE d.company_id = sqlc.arg('company_id')::uuid
  AND d.id = ANY (sqlc.arg('job_ids')::uuid[]);

-- name: ListNotificationPipelineConfigs :many
-- The columns of each vacancy, to say where somebody went with the name that they have now. None with the usual ones.
SELECT draft_id, configuration FROM job_draft_pipeline_configs
WHERE draft_id = ANY (sqlc.arg('job_ids')::uuid[]);

-- name: ListNotificationCandidateNames :many
-- Read-time candidate names (D19): the name the company currently sees for
-- each participation of one of its processes (company correction, else the
-- manual candidate or account name; '' when unknown). The caller gates it by
-- vacancy access, or by is_asked: whoever answers for them, who does not open
-- the vacancy, reads only who was sent to them (column-questions-v1 E4).
SELECT p.id, p.process_id,
       (EXISTS (SELECT 1 FROM vacancy_approvers a JOIN company_members m ON m.user_id = a.user_id AND m.company_id = vp.company_id AND m.role IN ('owner','recruiter')
                WHERE a.draft_id = p.process_id AND a.user_id = sqlc.arg('user_id')::uuid)
        AND EXISTS (SELECT 1 FROM team_approvals t WHERE t.participation_id = p.id))::boolean AS is_asked,
       COALESCE(CASE WHEN o.corrections ? 'full_name' THEN o.corrections ->> 'full_name'
                     ELSE COALESCE(cc.full_name, u.full_name) END, '')::text AS name
FROM process_participations p
JOIN vacancy_processes vp ON vp.id = p.process_id AND vp.company_id = sqlc.arg('company_id')::uuid
LEFT JOIN users u ON u.id = p.candidate_id AND u.deleted_at IS NULL
LEFT JOIN company_candidates cc ON cc.id = p.company_candidate_id AND cc.company_id = vp.company_id
LEFT JOIN company_candidate_corrections o ON p.company_candidate_id IS NULL AND o.user_id = p.candidate_id AND o.company_id = vp.company_id
WHERE p.id = ANY (sqlc.arg('participation_ids')::uuid[]);

-- name: ListNotificationUserNames :many
-- Read-time names of actors and from/to users (D19): the current account name;
-- for a candidate account the company's correction wins and is_candidate lets
-- the caller gate it like a candidate name. Deleted users are absent.
SELECT u.id, (u.user_type = 'candidate')::boolean AS is_candidate,
       COALESCE(CASE WHEN o.corrections ? 'full_name' THEN o.corrections ->> 'full_name' ELSE u.full_name END, '')::text AS name
FROM users u
LEFT JOIN company_candidate_corrections o ON u.user_type = 'candidate' AND o.user_id = u.id AND o.company_id = sqlc.arg('company_id')::uuid
WHERE u.id = ANY (sqlc.arg('user_ids')::uuid[])
  AND u.deleted_at IS NULL;

-- name: CountUnreadNotifications :one
-- Bell counter (D14): unread groups (attention included) and unread rows of
-- the caller's visible scope, from notifications_recipient_unread (whose
-- predicate includes in_app since migration 00069).
SELECT count(DISTINCT n.group_key)::integer AS unread_groups, count(*)::integer AS unread_notifications
FROM notifications n
WHERE n.recipient_user_id = sqlc.arg('user_id')::uuid
  AND n.recipient_kind = sqlc.arg('recipient_kind')::text
  AND n.company_id IS NOT DISTINCT FROM sqlc.narg('company_id')::uuid
  AND n.in_app
  AND n.read_at IS NULL
  AND n.resolved_at IS NULL;

-- name: MarkNotificationsRead :one
-- POST B/read (D15, D26): stamps one statement timestamp on the caller's
-- unread, unresolved scoped rows selected by group key or id (the
-- other array is empty); rows of others are not matched. Returns the stamp
-- and the affected rows / distinct groups.
WITH stamp AS (
    SELECT statement_timestamp() AS at
), marked AS (
    UPDATE notifications n
    SET read_at = (SELECT at FROM stamp)
    WHERE n.recipient_user_id = sqlc.arg('user_id')::uuid
      AND n.recipient_kind = sqlc.arg('recipient_kind')::text
      AND n.company_id IS NOT DISTINCT FROM sqlc.narg('company_id')::uuid
      AND n.in_app
      AND n.read_at IS NULL
      AND n.resolved_at IS NULL
      AND (n.group_key = ANY (sqlc.arg('group_keys')::text[]) OR n.id = ANY (sqlc.arg('ids')::uuid[]))
    RETURNING n.group_key
)
SELECT (SELECT at FROM stamp)::timestamptz AS marked_at,
       count(*)::integer AS affected_notifications,
       count(DISTINCT m.group_key)::integer AS affected_groups
FROM marked m;

-- name: MarkNotificationsUnread :one
-- POST B/unread (D15, D26): clears read_at on the caller's read, unresolved
-- scoped rows selected by group key, id or the exact read_at of an
-- earlier mark (undo of exactly that batch); a resolved row stays read.
WITH stamp AS (
    SELECT statement_timestamp() AS at
), marked AS (
    UPDATE notifications n
    SET read_at = NULL
    WHERE n.recipient_user_id = sqlc.arg('user_id')::uuid
      AND n.recipient_kind = sqlc.arg('recipient_kind')::text
      AND n.company_id IS NOT DISTINCT FROM sqlc.narg('company_id')::uuid
      AND n.in_app
      AND n.read_at IS NOT NULL
      AND n.resolved_at IS NULL
      AND (n.group_key = ANY (sqlc.arg('group_keys')::text[])
           OR n.id = ANY (sqlc.arg('ids')::uuid[])
           OR n.read_at = sqlc.narg('marked_at')::timestamptz)
    RETURNING n.group_key
)
SELECT (SELECT at FROM stamp)::timestamptz AS marked_at,
       count(*)::integer AS affected_notifications,
       count(DISTINCT m.group_key)::integer AS affected_groups
FROM marked m;

-- name: MarkAllNotificationsRead :one
-- POST B/read-all (D16): stamps one statement timestamp on every unread,
-- unresolved scoped row of the caller matching types / job_ids (empty =
-- all) created at or before `before` (NULL = the stamp), attention included.
WITH stamp AS (
    SELECT statement_timestamp() AS at
), marked AS (
    UPDATE notifications n
    SET read_at = (SELECT at FROM stamp)
    WHERE n.recipient_user_id = sqlc.arg('user_id')::uuid
      AND n.recipient_kind = sqlc.arg('recipient_kind')::text
      AND n.company_id IS NOT DISTINCT FROM sqlc.narg('company_id')::uuid
      AND n.in_app
      AND n.read_at IS NULL
      AND n.resolved_at IS NULL
      AND (cardinality(sqlc.arg('types')::text[]) = 0 OR n.type = ANY (sqlc.arg('types')::text[]))
      AND (cardinality(sqlc.arg('job_ids')::uuid[]) = 0 OR n.job_id = ANY (sqlc.arg('job_ids')::uuid[]))
      AND n.created_at <= COALESCE(sqlc.narg('before')::timestamptz, (SELECT at FROM stamp))
    RETURNING n.group_key
)
SELECT (SELECT at FROM stamp)::timestamptz AS marked_at,
       count(*)::integer AS affected_notifications,
       count(DISTINCT m.group_key)::integer AS affected_groups
FROM marked m;

-- name: ListNotificationFacetTypes :many
-- GET B/facets (D17): groups of the caller's scope (attention
-- included) per type, only groups with an unread member when unread_only;
-- zero counts are absent.
SELECT g.type, count(*)::integer AS count
FROM (
    SELECT n.group_key, n.type, bool_or(n.read_at IS NULL AND n.resolved_at IS NULL) AS unread
    FROM notifications n
    WHERE n.recipient_user_id = sqlc.arg('user_id')::uuid
      AND n.recipient_kind = sqlc.arg('recipient_kind')::text
      AND n.company_id IS NOT DISTINCT FROM sqlc.narg('company_id')::uuid
      AND n.in_app
    GROUP BY n.group_key, n.type
) g
WHERE NOT sqlc.arg('unread_only')::boolean OR g.unread
GROUP BY g.type
ORDER BY count(*) DESC, g.type;

-- name: ListNotificationFacetJobs :many
-- GET B/facets (D17): the same groups per job with the current title
-- (members: the draft title of the company; candidates: the public title they
-- see in /v2/me/applications, only for a process they participate in;
-- has_title false when gone or untitled), ordered by count
-- DESC, title (untitled last), job id; capped at jobs_limit, total = every
-- job with a group in that state.
WITH jobs AS (
    SELECT g.job_id, count(*) AS count
    FROM (
        SELECT n.group_key, n.job_id, bool_or(n.read_at IS NULL AND n.resolved_at IS NULL) AS unread
        FROM notifications n
        WHERE n.recipient_user_id = sqlc.arg('user_id')::uuid
          AND n.recipient_kind = sqlc.arg('recipient_kind')::text
          AND n.company_id IS NOT DISTINCT FROM sqlc.narg('company_id')::uuid
          AND n.in_app
        GROUP BY n.group_key, n.job_id
    ) g
    WHERE NOT sqlc.arg('unread_only')::boolean OR g.unread
    GROUP BY g.job_id
), titled AS (
    SELECT j.job_id, j.count,
           CASE WHEN sqlc.arg('recipient_kind')::text = 'candidate' THEN (
               SELECT v.title FROM vacancy_public_projections v
               WHERE v.id = j.job_id
                 AND EXISTS (SELECT 1 FROM process_participations p
                             WHERE p.process_id = v.id AND p.candidate_id = sqlc.arg('user_id')::uuid))
           ELSE (
               SELECT convert_from(d.fields, 'UTF8')::jsonb -> 'fields' ->> 'title' FROM job_drafts d
               WHERE d.id = j.job_id AND d.company_id = sqlc.narg('company_id')::uuid)
           END AS title
    FROM jobs j
)
SELECT t.job_id, (t.title IS NOT NULL)::boolean AS has_title, COALESCE(t.title, '')::text AS title,
       t.count::integer AS count, (count(*) OVER ())::integer AS total
FROM titled t
ORDER BY t.count DESC, t.title NULLS LAST, t.job_id
LIMIT sqlc.arg('jobs_limit')::integer;

-- name: GetNotificationCandidateUser :one
-- Candidate scope (notifications-v1 D18): the live candidate account of the
-- session subject, resolved after the candidate gate passed.
SELECT u.id FROM users u
WHERE u.cognito_sub = sqlc.arg('cognito_sub')::text
  AND u.user_type = 'candidate'
  AND u.deleted_at IS NULL;

-- name: ListCandidateNotificationJobs :many
-- Read-time job resolution for candidates (§Endpoints): the title the
-- candidate sees in /v2/me/applications (public projection; has_title false
-- when absent) and the company {id, name} of the process, only for processes
-- the candidate participates in. Jobs gone or foreign are absent.
SELECT vp.id,
       (v.title IS NOT NULL)::boolean AS has_title,
       COALESCE(v.title, '')::text AS title,
       c.id AS company_id,
       c.name AS company_name
FROM vacancy_processes vp
JOIN companies c ON c.id = vp.company_id
LEFT JOIN vacancy_public_projections v ON v.id = vp.id
WHERE vp.id = ANY (sqlc.arg('job_ids')::uuid[])
  AND EXISTS (SELECT 1 FROM process_participations p
              WHERE p.process_id = vp.id AND p.candidate_id = sqlc.arg('user_id')::uuid);

-- name: ListNotificationPreferences :many
-- Personal preferences (notifications-v2 D1, D2): the caller's sparse override
-- rows in their scope, member (user, company) or candidate (user, NULL). The
-- catalog and the defaults come from the domain table.
SELECT p.type, p.channel, p.enabled
FROM notification_preferences p
WHERE p.user_id = sqlc.arg('user_id')::uuid
  AND p.company_id IS NOT DISTINCT FROM sqlc.narg('company_id')::uuid;

-- name: GetNotificationEmailDeliverable :one
-- email_deliverable of the preferences catalog (§Preferences): the account is
-- live, has a non-empty address and lower(btrim(address)) is not suppressed.
-- Neither the address nor the suppression reason leaves this query.
SELECT (u.deleted_at IS NULL AND btrim(u.email) <> ''
        AND NOT EXISTS (SELECT 1 FROM email_suppressions s
                        WHERE s.address = lower(btrim(u.email))))::boolean AS deliverable
FROM users u
WHERE u.id = sqlc.arg('user_id')::uuid;

-- name: UpsertNotificationPreference :exec
-- PUT …/preferences (D4): one explicit settings row per validated entry, even
-- when equal to the default; the caller runs every entry of a body in one tx
-- (all or nothing). Mandatory types are refused before (and by the table
-- CHECK). Not audited (D5): source + updated_at are the support trace.
INSERT INTO notification_preferences (user_id, company_id, type, channel, enabled, source, updated_at)
VALUES (sqlc.arg('user_id')::uuid, sqlc.narg('company_id')::uuid, sqlc.arg('type')::text,
        sqlc.arg('channel')::text, sqlc.arg('enabled')::boolean, 'settings', now())
ON CONFLICT ON CONSTRAINT notification_preferences_key
DO UPDATE SET enabled = EXCLUDED.enabled, source = EXCLUDED.source, updated_at = EXCLUDED.updated_at;

-- name: GetNotificationUnsubscribeTarget :one
-- Public unsubscribe (notifications-v2 §Unsubscribe): the state of a verified
-- token's (user, company, type). One row only for a live user; user_type lets
-- the caller refuse the other tree, company_name is NULL when the token's
-- company is NULL, missing or soft-deleted, email_override is the email row
-- (NULL = no row, the default applies). Nothing else about the user leaves
-- this query.
SELECT u.user_type,
       c.name AS company_name,
       p.enabled AS email_override
FROM users u
LEFT JOIN companies c ON c.id = sqlc.narg('company_id')::uuid AND c.deleted_at IS NULL
LEFT JOIN notification_preferences p
       ON p.user_id = u.id
      AND p.company_id IS NOT DISTINCT FROM sqlc.narg('company_id')::uuid
      AND p.type = sqlc.arg('type')::text
      AND p.channel = 'email'
WHERE u.id = sqlc.arg('user_id')::uuid
  AND u.deleted_at IS NULL;

-- name: UnsubscribeNotificationEmail :exec
-- POST /v2/notifications/unsubscribe (§Unsubscribe, D17): email off for the
-- token's (user, company, type), source 'unsubscribe'. Idempotent: a row that
-- is already off (from settings or a previous unsubscribe) is left untouched,
-- so repeats change nothing. Mandatory types never reach here (refused by the
-- token check and by the table CHECK). Not audited (D5).
INSERT INTO notification_preferences (user_id, company_id, type, channel, enabled, source, updated_at)
VALUES (sqlc.arg('user_id')::uuid, sqlc.narg('company_id')::uuid, sqlc.arg('type')::text,
        'email', false, 'unsubscribe', now())
ON CONFLICT ON CONSTRAINT notification_preferences_key
DO UPDATE SET enabled = false, source = 'unsubscribe', updated_at = now()
WHERE notification_preferences.enabled;

-- name: CountExpiredNotifications :one
-- Retention (notifications-v1 D22): rows older than 180 days, read or not.
-- The cutoff must stay identical in the six retention queries.
SELECT count(*) FROM notifications
WHERE created_at < now() - interval '180 days';

-- name: DeleteExpiredNotifications :execrows
-- One purge batch, oldest first; rows another connection holds are left for
-- the next batch or run.
DELETE FROM notifications
WHERE id IN (
    SELECT id FROM notifications
    WHERE created_at < now() - interval '180 days'
    ORDER BY created_at, id
    LIMIT sqlc.arg('batch_size')::integer
    FOR UPDATE SKIP LOCKED
);

-- name: CountExpiredNotificationEvents :one
-- Retention (D22): processed (or given-up) events older than 180 days; a
-- pending event (processed_at NULL) is never selected. Dry-run forecast of
-- DeleteExpiredNotificationEvents after the notifications pass: an event still
-- referenced by a notification inside the retention is not counted.
SELECT count(*) FROM notification_events e
WHERE e.processed_at < now() - interval '180 days'
  AND NOT EXISTS (SELECT 1 FROM notifications n
                  WHERE n.source_event_id = e.id
                    AND n.created_at >= now() - interval '180 days');

-- name: DeleteExpiredNotificationEvents :execrows
-- Runs after the notifications pass. An event any notification still
-- references is kept: ON DELETE SET NULL would break the notifications CHECK
-- (immediate rows require source_event_id), failing the batch. It goes on the
-- run after its last notification expires.
DELETE FROM notification_events
WHERE id IN (
    SELECT e.id FROM notification_events e
    WHERE e.processed_at < now() - interval '180 days'
      AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.source_event_id = e.id)
    ORDER BY e.processed_at, e.id
    LIMIT sqlc.arg('batch_size')::integer
    FOR UPDATE SKIP LOCKED
);

-- name: CountExpiredNotificationEmailDeliveries :one
-- Retention (notifications-v2 D20): terminal deliveries (sent, skipped,
-- failed) created more than 180 days ago; pending, retry and sending rows are
-- never selected, whatever their age. Exact dry-run forecast of
-- DeleteExpiredNotificationEmailDeliveries (no other pass changes this set).
SELECT count(*) FROM notification_email_deliveries
WHERE status IN ('sent', 'skipped', 'failed')
  AND created_at < now() - interval '180 days';

-- name: DeleteExpiredNotificationEmailDeliveries :execrows
-- One purge batch, oldest first, after the notifications pass (most linked
-- rows are already gone). A notification still inside the retention that
-- links a purged delivery keeps a valid row: notifications.email_delivery_id
-- is ON DELETE SET NULL and no CHECK involves it. Rows another connection
-- holds are left for the next batch or run; the sender only locks
-- non-terminal rows, which are never selected here.
DELETE FROM notification_email_deliveries
WHERE id IN (
    SELECT id FROM notification_email_deliveries
    WHERE status IN ('sent', 'skipped', 'failed')
      AND created_at < now() - interval '180 days'
    ORDER BY created_at, id
    LIMIT sqlc.arg('batch_size')::integer
    FOR UPDATE SKIP LOCKED
);
