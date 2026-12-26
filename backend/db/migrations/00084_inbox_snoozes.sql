-- +goose Up
-- What a person postponed in their inbox (recruiter-inbox-v1 S3c). Everything else in the inbox is read from the facts.
CREATE TABLE inbox_snoozes (
    company_id UUID NOT NULL REFERENCES companies(id),
    user_id    UUID NOT NULL REFERENCES users(id),
    -- The matter, «kind:id» or «stalled:vacancy:stage». Not a foreign key: it may be solved while it waits.
    item_id    TEXT NOT NULL
        CONSTRAINT inbox_snoozes_item_len CHECK (char_length(item_id) BETWEEN 1 AND 120),
    fact_at    TIMESTAMPTZ NOT NULL,
    until      TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (company_id, user_id, item_id)
);

-- +goose Down
-- A reminder of one person, which they can write again: it does not stop a rollback.
DROP TABLE inbox_snoozes;
