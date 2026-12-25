-- +goose Up
-- +goose StatementBegin
-- Client approval v1 (§1.2, §6): access links and portal sessions.

CREATE TABLE client_access_links (
    id           UUID PRIMARY KEY,
    contact_id   UUID NOT NULL REFERENCES client_contacts(id),
    batch_id     UUID NOT NULL,
    token_sha256 BYTEA NOT NULL UNIQUE
        CONSTRAINT client_access_links_token_len CHECK (octet_length(token_sha256) = 32),
    purpose      TEXT NOT NULL
        CONSTRAINT client_access_links_purpose CHECK (purpose IN ('submission_batch')),
    expires_at   TIMESTAMPTZ NOT NULL,
    consumed_at  TIMESTAMPTZ NULL,
    revoked_at   TIMESTAMPTZ NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT client_access_links_not_consumed_and_revoked
        CHECK (consumed_at IS NULL OR revoked_at IS NULL),
    CONSTRAINT client_access_links_recipient_fk
        FOREIGN KEY (batch_id, contact_id)
        REFERENCES client_batch_recipients (batch_id, contact_id)
);

CREATE TABLE client_portal_sessions (
    id             UUID PRIMARY KEY,
    contact_id     UUID NOT NULL REFERENCES client_contacts(id),
    link_id        UUID NOT NULL REFERENCES client_access_links(id),
    token_sha256   BYTEA NOT NULL UNIQUE
        CONSTRAINT client_portal_sessions_token_len CHECK (octet_length(token_sha256) = 32),
    expires_at     TIMESTAMPTZ NOT NULL,
    last_seen_at   TIMESTAMPTZ NOT NULL,
    idle_deadline  TIMESTAMPTZ NOT NULL,
    revoked_at     TIMESTAMPTZ NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX client_portal_sessions_contact ON client_portal_sessions (contact_id, created_at);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE client_portal_sessions IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM client_portal_sessions LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop client_portal_sessions: rows exist';
    END IF;
    LOCK TABLE client_access_links IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM client_access_links LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop client_access_links: rows exist';
    END IF;
END $$;

DROP TABLE client_portal_sessions;
DROP TABLE client_access_links;
-- +goose StatementEnd
