-- +goose Up
-- +goose StatementBegin
-- Automations v1 (§5): who came into a column that tells somebody, until somebody says that it is done or they leave.
-- The text is what the agency wrote in the column when they arrived: turning a notice on tells nothing of whoever was there.

CREATE TABLE automation_arrivals (
    id               UUID PRIMARY KEY,
    company_id       UUID NOT NULL REFERENCES companies (id),
    process_id       UUID NOT NULL REFERENCES vacancy_processes (id) ON DELETE CASCADE,
    participation_id UUID NOT NULL REFERENCES process_participations (id) ON DELETE CASCADE,
    stage_id         UUID NOT NULL,
    recipient        TEXT NOT NULL
        CONSTRAINT automation_arrivals_recipient CHECK (recipient IN ('responsible','team')),
    text             TEXT NOT NULL
        CONSTRAINT automation_arrivals_text CHECK (char_length(text) BETWEEN 1 AND 120),
    created_at       TIMESTAMPTZ NOT NULL,
    done_at          TIMESTAMPTZ NULL,
    -- Null with done_at: they left the column.
    done_by          UUID NULL REFERENCES users (id),
    CONSTRAINT automation_arrivals_done CHECK (done_by IS NULL OR done_at IS NOT NULL)
);

-- Somebody is in one column at a time.
CREATE UNIQUE INDEX automation_arrivals_open ON automation_arrivals (participation_id) WHERE done_at IS NULL;
CREATE INDEX automation_arrivals_process ON automation_arrivals (process_id) WHERE done_at IS NULL;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE automation_arrivals IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM automation_arrivals LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop automation_arrivals: rows exist';
    END IF;
END $$;

DROP TABLE automation_arrivals;
-- +goose StatementEnd
