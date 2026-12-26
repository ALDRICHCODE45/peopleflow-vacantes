-- +goose Up
-- T12 (S13b, S13c): let the recruiter freeze a send so that an approval does not move the candidate.
ALTER TABLE client_batches ADD COLUMN auto_advance BOOLEAN NOT NULL DEFAULT true;

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM client_batches WHERE auto_advance = false LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop client_batches.auto_advance: rows with false exist';
    END IF;
END $$;
-- +goose StatementEnd
ALTER TABLE client_batches DROP COLUMN auto_advance;
