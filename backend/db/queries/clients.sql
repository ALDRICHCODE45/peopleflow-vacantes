-- name: ListClients :many
-- Lists all requesters of a company with their active contact count.
-- Includes requesters that have no clients row yet (count = 0).
-- Keyset pagination on (name_key COLLATE "C", id).
SELECT
    r.id,
    r.kind,
    r.name,
    r.name_key,
    COALESCE(cnt.active_contacts, 0)::bigint AS active_contacts
FROM job_draft_requesters r
LEFT JOIN (
    SELECT c.requester_id,
           COUNT(cc.id) AS active_contacts
    FROM clients c
    JOIN client_contacts cc
      ON cc.client_id = c.requester_id
     AND cc.company_id = c.company_id
     AND cc.disabled_at IS NULL
    WHERE c.company_id = @company_id
    GROUP BY c.requester_id
) cnt ON cnt.requester_id = r.id
WHERE r.company_id = @company_id
  AND (sqlc.narg('after_name_key')::text IS NULL
       OR (r.name_key COLLATE "C", r.id) > (sqlc.narg('after_name_key')::text COLLATE "C", sqlc.narg('after_id')::uuid))
ORDER BY r.name_key COLLATE "C", r.id
LIMIT @page_limit;

-- name: GetClient :one
-- Returns a single client (requester) by id, scoped to company.
SELECT
    r.id,
    r.kind,
    r.name,
    COALESCE(cnt.active_contacts, 0)::bigint AS active_contacts
FROM job_draft_requesters r
LEFT JOIN (
    SELECT c.requester_id,
           COUNT(cc.id) AS active_contacts
    FROM clients c
    JOIN client_contacts cc
      ON cc.client_id = c.requester_id
     AND cc.company_id = c.company_id
     AND cc.disabled_at IS NULL
    WHERE c.company_id = @company_id
    GROUP BY c.requester_id
) cnt ON cnt.requester_id = r.id
WHERE r.id = @requester_id AND r.company_id = @company_id;

-- name: ListClientContacts :many
-- Lists contacts of a client, ordered by creation time, and what the agency should know before writing to them.
SELECT id, client_id, full_name, email, phone, can_decide, disabled_at, created_at,
    EXISTS (SELECT 1 FROM email_suppressions s WHERE s.address = email_normalized)::boolean AS email_bounced,
    (reminder_unsubscribed_at IS NOT NULL)::boolean AS reminders_off
FROM client_contacts
WHERE client_id = @client_id AND company_id = @company_id
ORDER BY created_at, id;

-- name: GetClientContact :one
SELECT id, client_id, full_name, email, phone, can_decide, disabled_at, created_at
FROM client_contacts
WHERE id = @contact_id AND company_id = @company_id;

-- name: GetClientContactForClient :one
-- Returns a contact only if it belongs to the given client AND company.
SELECT id, client_id, full_name, email, phone, can_decide, disabled_at, created_at
FROM client_contacts
WHERE id = @contact_id AND client_id = @client_id AND company_id = @company_id;

-- name: InsertClient :one
-- Returns true when the row was actually inserted (first contact).
INSERT INTO clients (requester_id, company_id, created_at)
VALUES (@requester_id, @company_id, now())
ON CONFLICT (requester_id) DO NOTHING
RETURNING true::boolean AS inserted;

-- name: InsertClientContact :one
INSERT INTO client_contacts (id, company_id, client_id, full_name, email, email_normalized, phone, can_decide, created_at)
VALUES (@id, @company_id, @client_id, @full_name, @email, @email_normalized, @phone, @can_decide, now())
RETURNING id, client_id, full_name, email, phone, can_decide, disabled_at, created_at;

-- name: UpdateClientContact :one
UPDATE client_contacts
SET full_name = @full_name, phone = @phone, can_decide = @can_decide
WHERE id = @contact_id AND client_id = @client_id AND company_id = @company_id AND disabled_at IS NULL
RETURNING id, client_id, full_name, email, phone, can_decide, disabled_at, created_at;

-- name: DisableClientContact :one
-- Returns the client_id when the row was actually disabled (not already disabled).
UPDATE client_contacts
SET disabled_at = now()
WHERE id = @contact_id AND client_id = @client_id AND company_id = @company_id AND disabled_at IS NULL
RETURNING client_id;

-- name: ClientRequesterExists :one
-- Checks that a requester exists for the given company.
SELECT EXISTS(
    SELECT 1 FROM job_draft_requesters WHERE id = @requester_id AND company_id = @company_id
) AS exists;
