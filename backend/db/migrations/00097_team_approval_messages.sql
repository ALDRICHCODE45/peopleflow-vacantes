-- +goose Up
-- +goose StatementBegin
-- Column questions v1 §2.5: whoever answers may ask something before deciding.
CREATE TABLE team_approval_messages (
    id          UUID PRIMARY KEY,
    approval_id UUID NOT NULL REFERENCES team_approvals (id) ON DELETE CASCADE,
    author_id   UUID NOT NULL REFERENCES users (id),
    side        TEXT NOT NULL
        CONSTRAINT team_approval_messages_side CHECK (side IN ('approver', 'recruiter')),
    body        TEXT NOT NULL
        CONSTRAINT team_approval_messages_body CHECK (char_length(trim(both from body)) BETWEEN 1 AND 1000),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX team_approval_messages_by_approval ON team_approval_messages (approval_id, created_at, id);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE team_approval_messages IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM team_approval_messages) THEN
        RAISE EXCEPTION 'cannot drop team_approval_messages: people wrote in it';
    END IF;
END $$;

DROP TABLE team_approval_messages;
-- +goose StatementEnd
