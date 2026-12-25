-- +goose Up
-- +goose StatementBegin
-- Client approval v1 (§1.3): messages between recruiter and client on a submission.

CREATE TABLE client_submission_messages (
    id              UUID PRIMARY KEY,
    company_id      UUID NOT NULL REFERENCES companies(id),
    submission_id   UUID NOT NULL REFERENCES client_submissions(id),
    author_kind     TEXT NOT NULL
        CONSTRAINT client_submission_messages_author CHECK (author_kind IN ('recruiter','client_contact')),
    author_id       UUID NOT NULL,
    body            TEXT NOT NULL
        CONSTRAINT client_submission_messages_body_len CHECK (char_length(body) BETWEEN 1 AND 2000),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX client_submission_messages_submission
    ON client_submission_messages (submission_id, created_at);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE client_submission_messages IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM client_submission_messages LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop client_submission_messages: rows exist';
    END IF;
END $$;

DROP TABLE client_submission_messages;
-- +goose StatementEnd
