-- +goose Up
-- +goose StatementBegin
-- Client approval v1 (§1.3): send candidates to a client for approval.

CREATE TABLE client_batches (
    id              UUID PRIMARY KEY,
    company_id      UUID NOT NULL REFERENCES companies(id),
    vacancy_id      UUID NOT NULL REFERENCES job_drafts(id),
    client_id       UUID NOT NULL,
    message         TEXT NOT NULL
        CONSTRAINT client_batches_message_len CHECK (char_length(message) BETWEEN 1 AND 2000),
    due_at          TIMESTAMPTZ NULL,
    availability_days DATE[] NULL,
    notice_seq      INTEGER NOT NULL DEFAULT 0,
    sent_by         UUID NOT NULL REFERENCES users(id),
    sent_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- SHA-256 of the normalized request: the same id with other content is a conflict, not a replay.
    content_hash    BYTEA NOT NULL
        CONSTRAINT client_batches_content_hash_len CHECK (octet_length(content_hash) = 32),
    CONSTRAINT client_batches_client_fk
        FOREIGN KEY (company_id, client_id)
        REFERENCES clients (company_id, requester_id)
);

CREATE INDEX client_batches_vacancy ON client_batches (vacancy_id, created_at);

CREATE TABLE client_batch_recipients (
    batch_id    UUID NOT NULL REFERENCES client_batches(id),
    contact_id  UUID NOT NULL REFERENCES client_contacts(id),
    first_viewed_at   TIMESTAMPTZ NULL,
    reminders_sent    INTEGER NOT NULL DEFAULT 0
        CONSTRAINT client_batch_recipients_reminders CHECK (reminders_sent BETWEEN 0 AND 2),
    last_reminded_at  TIMESTAMPTZ NULL,
    PRIMARY KEY (batch_id, contact_id)
);

CREATE TABLE client_submissions (
    id                 UUID PRIMARY KEY,
    company_id         UUID NOT NULL REFERENCES companies(id),
    vacancy_id         UUID NOT NULL REFERENCES job_drafts(id),
    client_id          UUID NOT NULL,
    participation_id   UUID NOT NULL REFERENCES process_participations(id),
    batch_id           UUID NOT NULL REFERENCES client_batches(id),
    purpose            TEXT NOT NULL
        CONSTRAINT client_submissions_purpose CHECK (purpose IN ('approval')),
    status             TEXT NOT NULL
        CONSTRAINT client_submissions_status CHECK (status IN ('sent','approved','rejected','withdrawn')),
    disclosed          JSONB NOT NULL,
    checklist_snapshot JSONB NULL,
    cv_source          TEXT NULL
        CONSTRAINT client_submissions_cv_source CHECK (cv_source IN ('candidate','company')),
    cv_version_ref     UUID NULL,
    recruiter_note     TEXT NULL
        CONSTRAINT client_submissions_note_len CHECK (recruiter_note IS NULL OR char_length(recruiter_note) BETWEEN 1 AND 2000),
    consent_basis      TEXT NOT NULL
        CONSTRAINT client_submissions_consent CHECK (consent_basis IN ('candidate_informed','explicit_consent')),
    sent_from_stage    UUID NOT NULL,
    awaiting_stage_id  UUID NOT NULL,
    decided_by_contact UUID NULL REFERENCES client_contacts(id),
    decided_at         TIMESTAMPTZ NULL,
    effective_at       TIMESTAMPTZ NULL,
    decision_reason_code TEXT NULL
        CONSTRAINT client_submissions_reason CHECK (decision_reason_code IS NULL OR
            decision_reason_code IN ('lacks_experience','wrong_profile','location_availability',
                                     'already_have_someone','other')),
    decision_comment   TEXT NULL
        CONSTRAINT client_submissions_comment_len CHECK (decision_comment IS NULL OR char_length(decision_comment) BETWEEN 1 AND 500),
    outcome            JSONB NULL,
    notified_at        TIMESTAMPTZ NULL,
    version            BIGINT NOT NULL DEFAULT 1
        CONSTRAINT client_submissions_version CHECK (version > 0),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT client_submissions_client_fk
        FOREIGN KEY (company_id, client_id)
        REFERENCES clients (company_id, requester_id),
    CONSTRAINT client_submissions_cv_pair
        CHECK ((cv_source IS NULL) = (cv_version_ref IS NULL))
);

-- One open submission per participation + client + purpose.
CREATE UNIQUE INDEX client_submissions_open
    ON client_submissions (participation_id, client_id, purpose)
    WHERE status = 'sent';

CREATE INDEX client_submissions_batch ON client_submissions (batch_id);
CREATE INDEX client_submissions_vacancy ON client_submissions (vacancy_id, created_at);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE client_submissions IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM client_submissions LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop client_submissions: rows exist';
    END IF;
    LOCK TABLE client_batch_recipients IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM client_batch_recipients LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop client_batch_recipients: rows exist';
    END IF;
    LOCK TABLE client_batches IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM client_batches LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop client_batches: rows exist';
    END IF;
END $$;

DROP TABLE client_submissions;
DROP TABLE client_batch_recipients;
DROP TABLE client_batches;
-- +goose StatementEnd
