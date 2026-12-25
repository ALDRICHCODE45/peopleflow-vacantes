-- Emails to the people of a client (client-approval-v1 §8).

-- name: EnqueueClientInvitations :exec
-- One per recipient, in the transaction of the send.
INSERT INTO client_email_deliveries (id, company_id, batch_id, contact_id, kind, dedupe_key)
SELECT gen_random_uuid(), b.company_id, r.batch_id, r.contact_id, 'invitation', 'invitation:' || r.batch_id || ':' || r.contact_id
FROM client_batch_recipients r JOIN client_batches b ON b.id = r.batch_id
WHERE r.batch_id = @batch_id
ON CONFLICT (dedupe_key) DO NOTHING;

-- name: EnqueueClientReply :exec
-- To whoever wrote in the conversation, or to everybody when the recruiter wrote first. It waits a minute so that
-- several messages in a row make one email.
INSERT INTO client_email_deliveries (id, company_id, batch_id, contact_id, kind, dedupe_key, due_at)
SELECT gen_random_uuid(), s.company_id, r.batch_id, r.contact_id, 'reply', 'reply:' || @message_id::uuid || ':' || r.contact_id, now() + interval '1 minute'
FROM client_submissions s JOIN client_batch_recipients r ON r.batch_id = s.batch_id
WHERE s.id = @submission_id
  AND (EXISTS (SELECT 1 FROM client_submission_messages m WHERE m.submission_id = s.id AND m.author_kind = 'client_contact' AND m.author_id = r.contact_id)
       OR NOT EXISTS (SELECT 1 FROM client_submission_messages m WHERE m.submission_id = s.id AND m.author_kind = 'client_contact'))
  AND NOT EXISTS (SELECT 1 FROM client_email_deliveries d WHERE d.batch_id = r.batch_id AND d.contact_id = r.contact_id
                  AND d.kind = 'reply' AND d.status = 'pending' AND d.lease_until IS NULL)
ON CONFLICT (dedupe_key) DO NOTHING;

-- name: EnqueueClientRenewalByLink :exec
-- A new link for whoever holds an old one: at most one email every two minutes. Asked again after the last one left, it
-- waits for its turn instead of being lost, because the page says that it is on its way.
INSERT INTO client_email_deliveries (id, company_id, batch_id, contact_id, kind, dedupe_key, due_at)
SELECT gen_random_uuid(), c.company_id, l.batch_id, l.contact_id, 'renewal', 'renewal:' || l.contact_id || ':' || turn.number, GREATEST(now(), to_timestamp(turn.number * 120))
FROM client_access_links l JOIN client_contacts c ON c.id = l.contact_id AND c.disabled_at IS NULL
CROSS JOIN LATERAL (
    SELECT w.number + (CASE WHEN EXISTS (SELECT 1 FROM client_email_deliveries d WHERE d.dedupe_key = 'renewal:' || c.id || ':' || w.number AND d.status <> 'pending') THEN 1 ELSE 0 END) AS number
    FROM (SELECT floor(extract(epoch FROM now()) / 120)::bigint AS number) w) turn
WHERE l.token_sha256 = @token_sha256
ON CONFLICT (dedupe_key) DO NOTHING;

-- name: EnqueueClientRenewalByEmail :exec
-- The same for a typed address: for each contact with it, the newest group that still shows somebody.
INSERT INTO client_email_deliveries (id, company_id, batch_id, contact_id, kind, dedupe_key, due_at)
SELECT gen_random_uuid(), c.company_id, latest.batch_id, c.id, 'renewal', 'renewal:' || c.id || ':' || turn.number, GREATEST(now(), to_timestamp(turn.number * 120))
FROM (SELECT id, company_id FROM client_contacts WHERE email_normalized = lower(btrim(@email::text)) AND disabled_at IS NULL ORDER BY created_at DESC, id LIMIT 5) c
CROSS JOIN LATERAL (
    SELECT r.batch_id FROM client_batch_recipients r JOIN client_batches b ON b.id = r.batch_id
    WHERE r.contact_id = c.id AND EXISTS (SELECT 1 FROM client_submissions s WHERE s.batch_id = b.id AND s.status <> 'withdrawn')
    ORDER BY b.sent_at DESC, b.id DESC LIMIT 1) latest
CROSS JOIN LATERAL (
    SELECT w.number + (CASE WHEN EXISTS (SELECT 1 FROM client_email_deliveries d WHERE d.dedupe_key = 'renewal:' || c.id || ':' || w.number AND d.status <> 'pending') THEN 1 ELSE 0 END) AS number
    FROM (SELECT floor(extract(epoch FROM now()) / 120)::bigint AS number) w) turn
ON CONFLICT (dedupe_key) DO NOTHING;

-- name: ListClientReminders :many
-- Everybody who may still be reminded; the days are the caller's rule.
SELECT r.batch_id, r.contact_id, r.reminders_sent, b.sent_at, b.due_at
FROM client_batch_recipients r
JOIN client_batches b ON b.id = r.batch_id
JOIN client_contacts c ON c.id = r.contact_id AND c.disabled_at IS NULL AND c.can_decide AND c.reminder_unsubscribed_at IS NULL
JOIN companies co ON co.id = b.company_id AND co.deleted_at IS NULL AND co.status = 'active'
WHERE r.reminders_sent < 2
  AND EXISTS (SELECT 1 FROM client_submissions s WHERE s.batch_id = b.id AND s.status = 'sent')
  AND NOT EXISTS (SELECT 1 FROM vacancy_processes vp WHERE vp.id = b.vacancy_id AND vp.process_status = 'finished');

-- name: EnqueueClientReminder :execrows
-- The email and its count go together; a second instance finds the key taken and counts nothing.
WITH added AS (
    INSERT INTO client_email_deliveries (id, company_id, batch_id, contact_id, kind, dedupe_key)
    SELECT gen_random_uuid(), b.company_id, b.id, @contact_id, 'reminder', 'reminder:' || b.id || ':' || @contact_id::uuid || ':' || @number::integer
    FROM client_batches b WHERE b.id = @batch_id
    ON CONFLICT (dedupe_key) DO NOTHING
    RETURNING batch_id, contact_id)
UPDATE client_batch_recipients r SET reminders_sent = r.reminders_sent + 1, last_reminded_at = now()
FROM added WHERE r.batch_id = added.batch_id AND r.contact_id = added.contact_id;

-- name: FailExhaustedClientEmails :execrows
-- A sender that died on the last attempt left nobody to close it.
UPDATE client_email_deliveries SET status = 'failed', lease_until = NULL
WHERE status = 'pending' AND lease_until < now() AND attempts >= @max_attempts::integer;

-- name: ClaimClientEmail :one
-- One statement, no transaction left open. The lease keeps other instances away and lets only its holder finish.
UPDATE client_email_deliveries d
SET attempts = d.attempts + 1, lease_until = now() + @lease::interval
WHERE d.id = (
    SELECT c.id FROM client_email_deliveries c
    WHERE c.status = 'pending' AND c.due_at <= now() AND (c.lease_until IS NULL OR c.lease_until < now()) AND c.attempts < @max_attempts::integer
    ORDER BY c.due_at, c.id LIMIT 1 FOR UPDATE SKIP LOCKED)
RETURNING d.id, d.kind, d.batch_id, d.contact_id, d.attempts, d.lease_until;

-- name: GetClientLetter :one
-- Everything an email says, as it is now. Names of candidates are never read here.
SELECT c.email, c.full_name AS contact_name,
    (c.disabled_at IS NOT NULL OR co.deleted_at IS NOT NULL OR co.status <> 'active')::boolean AS gone,
    EXISTS (SELECT 1 FROM email_suppressions x WHERE x.address = c.email_normalized)::boolean AS suppressed,
    (c.reminder_unsubscribed_at IS NOT NULL)::boolean AS reminders_off,
    (d.created_at < now() - @patience::interval)::boolean AS late,
    EXISTS (SELECT 1 FROM vacancy_processes vp WHERE vp.id = b.vacancy_id AND vp.process_status = 'finished')::boolean AS finished,
    co.name AS agency_name, u.full_name AS recruiter_name, u.email AS recruiter_email,
    COALESCE(convert_from(j.fields,'UTF8')::jsonb->'fields'->>'title','')::text AS vacancy_title,
    b.message, b.due_at,
    (SELECT count(*) FROM client_submissions s WHERE s.batch_id = b.id AND s.status <> 'withdrawn') AS total,
    (SELECT count(*) FROM client_submissions s WHERE s.batch_id = b.id AND s.status = 'sent') AS remaining
FROM client_email_deliveries d
JOIN client_contacts c ON c.id = d.contact_id
JOIN client_batches b ON b.id = d.batch_id
JOIN companies co ON co.id = b.company_id
JOIN users u ON u.id = b.sent_by
JOIN job_drafts j ON j.id = b.vacancy_id
WHERE d.id = @id;

-- name: FinishClientEmail :execrows
UPDATE client_email_deliveries
SET status = @status, skip_reason = sqlc.narg('skip_reason'), provider_message_id = sqlc.narg('provider_message_id'),
    sent_at = CASE WHEN @status = 'sent' THEN now() END, lease_until = NULL
WHERE id = @id AND status = 'pending' AND lease_until = @lease_until;

-- name: RetryClientEmail :execrows
UPDATE client_email_deliveries SET due_at = now() + @wait::interval, lease_until = NULL
WHERE id = @id AND status = 'pending' AND lease_until = @lease_until;

-- name: StopClientReminders :one
-- By any link of the contact, also a used or expired one: it came from their own inbox. stopped says whether it changed.
WITH holder AS (
    SELECT c.id, c.company_id, c.reminder_unsubscribed_at IS NULL AS on_now
    FROM client_access_links l JOIN client_contacts c ON c.id = l.contact_id AND c.disabled_at IS NULL
    WHERE l.token_sha256 = @token_sha256 FOR UPDATE OF c),
changed AS (
    UPDATE client_contacts c SET reminder_unsubscribed_at = now() FROM holder h WHERE c.id = h.id AND h.on_now RETURNING c.id)
SELECT h.id, h.company_id, EXISTS (SELECT 1 FROM changed)::boolean AS stopped FROM holder h;

-- name: PurgeClientSessions :execrows
DELETE FROM client_portal_sessions WHERE id IN (
    SELECT s.id FROM client_portal_sessions s
    WHERE LEAST(s.expires_at, s.idle_deadline, s.revoked_at) < now() - interval '30 days' LIMIT @rows_limit FOR UPDATE SKIP LOCKED);

-- name: PurgeClientLinks :execrows
DELETE FROM client_access_links WHERE id IN (
    SELECT l.id FROM client_access_links l
    WHERE LEAST(l.expires_at, l.revoked_at) < now() - interval '30 days'
      AND NOT EXISTS (SELECT 1 FROM client_portal_sessions s WHERE s.link_id = l.id) LIMIT @rows_limit FOR UPDATE SKIP LOCKED);

-- name: PurgeClientEmails :execrows
DELETE FROM client_email_deliveries WHERE id IN (
    SELECT d.id FROM client_email_deliveries d
    WHERE d.created_at < now() - interval '180 days' AND d.status <> 'pending' LIMIT @rows_limit FOR UPDATE SKIP LOCKED);
