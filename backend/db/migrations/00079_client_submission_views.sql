-- +goose Up
-- +goose StatementBegin
-- Client approval v1 (§1.3): who opened which candidate, the order the recruiter chose, and what the client says about
-- the whole group.

CREATE TABLE client_submission_views (
    submission_id UUID NOT NULL REFERENCES client_submissions(id),
    contact_id    UUID NOT NULL REFERENCES client_contacts(id),
    viewed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (submission_id, contact_id)
);

ALTER TABLE client_batches ADD COLUMN client_note TEXT NULL
    CONSTRAINT client_batches_client_note_len CHECK (client_note IS NULL OR char_length(client_note) BETWEEN 1 AND 500);

ALTER TABLE client_submissions ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE client_batches, client_submission_views IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM client_submission_views LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop client_submission_views: rows exist';
    END IF;
    IF EXISTS (SELECT 1 FROM client_batches WHERE client_note IS NOT NULL LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop client_batches.client_note: values exist';
    END IF;
END $$;

ALTER TABLE client_submissions DROP COLUMN position;
ALTER TABLE client_batches DROP COLUMN client_note;
DROP TABLE client_submission_views;
-- +goose StatementEnd
