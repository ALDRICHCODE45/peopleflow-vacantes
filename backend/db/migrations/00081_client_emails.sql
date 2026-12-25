-- +goose Up
-- +goose StatementBegin
-- Client approval v1 (§8): the emails to the people of a client. They have no account, so notification_email_deliveries,
-- which belongs to users, cannot carry them. No address and no link is stored: both exist only while the email is written.
CREATE TABLE client_email_deliveries (
    id                  UUID PRIMARY KEY,               -- also the Message-ID
    company_id          UUID NOT NULL REFERENCES companies(id),
    batch_id            UUID NOT NULL,
    contact_id          UUID NOT NULL,
    kind                TEXT NOT NULL
        CONSTRAINT client_email_deliveries_kind CHECK (kind IN ('invitation','reminder','renewal','reply')),
    -- One email per cause, however many times it is asked for.
    dedupe_key          TEXT NOT NULL UNIQUE
        CONSTRAINT client_email_deliveries_dedupe_len CHECK (char_length(dedupe_key) BETWEEN 3 AND 200),
    status              TEXT NOT NULL DEFAULT 'pending'
        CONSTRAINT client_email_deliveries_status CHECK (status IN ('pending','sent','skipped','failed')),
    skip_reason         TEXT NULL
        CONSTRAINT client_email_deliveries_skip_reason CHECK (skip_reason IN
            ('recipient_gone','suppressed','nothing_left','answered','reminders_off','process_finished','too_late')),
    due_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    lease_until         TIMESTAMPTZ NULL,
    attempts            INTEGER NOT NULL DEFAULT 0,
    provider_message_id TEXT NULL,
    sent_at             TIMESTAMPTZ NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT client_email_deliveries_recipient_fk
        FOREIGN KEY (batch_id, contact_id) REFERENCES client_batch_recipients (batch_id, contact_id),
    CONSTRAINT client_email_deliveries_skipped CHECK ((status = 'skipped') = (skip_reason IS NOT NULL)),
    CONSTRAINT client_email_deliveries_sent CHECK ((status = 'sent') = (sent_at IS NOT NULL)),
    CONSTRAINT client_email_deliveries_lease CHECK (lease_until IS NULL OR status = 'pending')
);

CREATE INDEX client_email_deliveries_due ON client_email_deliveries (due_at, id) WHERE status = 'pending';
CREATE INDEX client_email_deliveries_recipient ON client_email_deliveries (batch_id, contact_id, kind);
CREATE INDEX client_email_deliveries_created ON client_email_deliveries (created_at);
-- A typed address looks for its contacts across clients.
CREATE INDEX client_contacts_email ON client_contacts (email_normalized) WHERE disabled_at IS NULL;
-- An old link goes only once no session points to it.
CREATE INDEX client_portal_sessions_link ON client_portal_sessions (link_id);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE client_email_deliveries IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM client_email_deliveries LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop client_email_deliveries: rows exist';
    END IF;
END $$;

DROP INDEX client_portal_sessions_link;
DROP INDEX client_contacts_email;
DROP TABLE client_email_deliveries;
-- +goose StatementEnd
