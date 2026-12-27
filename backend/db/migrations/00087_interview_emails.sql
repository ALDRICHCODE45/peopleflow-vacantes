-- +goose Up
-- +goose StatementBegin
-- Interviews v1 (§1, §4): email outbox and guest links. No address is stored in the outbox (E5);
-- the link secret never reaches the database: only its sha256 is kept. How long a link works is read from the interview,
-- so moving the interview moves it too.

CREATE TABLE interview_links (
    id            UUID PRIMARY KEY,
    guest_id      UUID NOT NULL REFERENCES interview_guests(id),
    token_sha256  BYTEA NOT NULL UNIQUE
        CONSTRAINT interview_links_hash_len CHECK (octet_length(token_sha256) = 32),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX interview_links_guest ON interview_links (guest_id);

CREATE TABLE interview_emails (
    id                  UUID PRIMARY KEY,
    interview_id        UUID NOT NULL REFERENCES interviews(id),
    guest_id            UUID NOT NULL REFERENCES interview_guests(id),
    kind                TEXT NOT NULL
        CONSTRAINT interview_emails_kind CHECK (kind IN ('invitation','changed','cancelled','day_before','soon','nudge')),
    sequence            INTEGER NOT NULL,
    dedupe_key          TEXT NOT NULL UNIQUE
        CONSTRAINT interview_emails_dedupe_len CHECK (char_length(dedupe_key) BETWEEN 3 AND 300),
    status              TEXT NOT NULL DEFAULT 'pending'
        CONSTRAINT interview_emails_status CHECK (status IN ('pending','sent','skipped','failed')),
    skip_reason         TEXT NULL
        CONSTRAINT interview_emails_skip_reason CHECK (skip_reason IN
            ('cancelled','changed','declined','removed','no_address','suppressed','answered','too_late','recipient_gone')),
    due_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    lease_until         TIMESTAMPTZ NULL,
    attempts            INTEGER NOT NULL DEFAULT 0,
    provider_message_id TEXT NULL,
    sent_at             TIMESTAMPTZ NULL,
    -- The hour that email said: a later one can show it crossed out.
    said_starts_at      TIMESTAMPTZ NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT interview_emails_skipped CHECK ((status = 'skipped') = (skip_reason IS NOT NULL)),
    CONSTRAINT interview_emails_sent CHECK ((status = 'sent') = (sent_at IS NOT NULL)),
    CONSTRAINT interview_emails_lease CHECK (lease_until IS NULL OR status = 'pending')
);

CREATE INDEX interview_emails_due ON interview_emails (due_at, id) WHERE status = 'pending';
CREATE INDEX interview_emails_interview ON interview_emails (interview_id, guest_id, kind);
CREATE INDEX interview_emails_created ON interview_emails (created_at);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE interview_emails IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM interview_emails LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop interview_emails: rows exist';
    END IF;
    LOCK TABLE interview_links IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM interview_links LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop interview_links: rows exist';
    END IF;
END $$;

DROP TABLE interview_emails;
DROP TABLE interview_links;
-- +goose StatementEnd
