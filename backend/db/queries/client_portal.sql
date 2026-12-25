-- name: InsertClientAccessLink :one
-- Only a recipient of the batch gets a link. Returns the company for the audit event.
INSERT INTO client_access_links (id, contact_id, batch_id, token_sha256, purpose, expires_at)
SELECT @id, r.contact_id, r.batch_id, @token_sha256, 'submission_batch', clock_timestamp() + @lifetime::interval
FROM client_batch_recipients r
WHERE r.batch_id = @batch_id AND r.contact_id = @contact_id
RETURNING (SELECT b.company_id FROM client_batches b WHERE b.id = batch_id)::uuid AS company_id;

-- name: GetPortalEntry :one
-- The entry screen. No row for an unknown token, a disabled contact, a company that is not active, or a batch with
-- nothing left to show: the caller cannot tell them apart.
SELECT
    (CASE WHEN l.consumed_at IS NOT NULL THEN 'consumed'
          WHEN l.revoked_at IS NOT NULL OR l.expires_at <= clock_timestamp() THEN 'expired'
          ELSE 'valid' END)::text AS state,
    l.batch_id,
    c.full_name AS contact_name,
    c.email     AS contact_email,
    co.name     AS agency_name,
    u.full_name AS recruiter_name,
    COALESCE(convert_from(d.fields,'UTF8')::jsonb->'fields'->>'title','')::text AS vacancy_title,
    shown.count
FROM client_access_links l
JOIN client_contacts c ON c.id = l.contact_id AND c.disabled_at IS NULL
JOIN client_batches b ON b.id = l.batch_id
JOIN companies co ON co.id = b.company_id AND co.deleted_at IS NULL AND co.status = 'active'
JOIN users u ON u.id = b.sent_by
JOIN job_drafts d ON d.id = b.vacancy_id
CROSS JOIN LATERAL (SELECT count(*) AS count FROM client_submissions s WHERE s.batch_id = b.id AND s.status <> 'withdrawn') shown
WHERE l.token_sha256 = @token_sha256 AND shown.count > 0;

-- name: LockPortalLink :one
-- Holds the link while it is consumed. usable is evaluated on the row as it is once the lock is granted.
SELECT l.id, l.contact_id, l.batch_id, c.company_id,
    (l.consumed_at IS NULL AND l.revoked_at IS NULL AND l.expires_at > clock_timestamp())::boolean AS usable
FROM client_access_links l
JOIN client_contacts c ON c.id = l.contact_id AND c.disabled_at IS NULL
JOIN companies co ON co.id = c.company_id AND co.deleted_at IS NULL AND co.status = 'active'
WHERE l.token_sha256 = @token_sha256
  AND EXISTS (SELECT 1 FROM client_submissions s WHERE s.batch_id = l.batch_id AND s.status <> 'withdrawn')
FOR UPDATE OF l;

-- name: ConsumePortalLink :exec
UPDATE client_access_links SET consumed_at = clock_timestamp() WHERE id = @id;

-- name: InsertPortalSession :one
INSERT INTO client_portal_sessions (id, contact_id, link_id, token_sha256, last_seen_at, idle_deadline, expires_at)
VALUES (@id, @contact_id, @link_id, @token_sha256, now(), now() + @idle::interval, now() + @absolute::interval)
RETURNING expires_at;

-- name: GetPortalSession :one
-- Checked on every request, so a disabled contact or a suspended company is out at once.
SELECT s.id, s.contact_id, c.full_name AS contact_name, c.client_id, c.can_decide, co.id AS company_id, co.name AS agency_name,
    (s.last_seen_at <= clock_timestamp() - interval '5 minutes')::boolean AS stale
FROM client_portal_sessions s
JOIN client_contacts c ON c.id = s.contact_id AND c.disabled_at IS NULL
JOIN companies co ON co.id = c.company_id AND co.deleted_at IS NULL AND co.status = 'active'
WHERE s.token_sha256 = @token_sha256 AND s.revoked_at IS NULL
  AND s.expires_at > clock_timestamp() AND s.idle_deadline > clock_timestamp();

-- name: TouchPortalSession :exec
-- The idle deadline never passes the absolute one.
UPDATE client_portal_sessions
SET last_seen_at = clock_timestamp(), idle_deadline = LEAST(clock_timestamp() + @idle::interval, expires_at)
WHERE id = @id AND last_seen_at <= clock_timestamp() - interval '5 minutes';

-- name: RevokePortalSession :execrows
UPDATE client_portal_sessions SET revoked_at = clock_timestamp() WHERE token_sha256 = @token_sha256 AND revoked_at IS NULL;
