-- +goose Up
-- +goose StatementBegin
-- Column questions v1 §2.2: who of the company says yes or no in a vacancy. Taking them away keeps the row, so that its
-- version only grows and a page opened before never writes over it.

CREATE TABLE vacancy_approvers (
    draft_id   UUID PRIMARY KEY REFERENCES job_drafts (id) ON DELETE CASCADE,
    user_id    UUID REFERENCES users (id),
    version    BIGINT NOT NULL
        CONSTRAINT vacancy_approvers_version CHECK (version > 0),
    chosen_by  UUID NOT NULL REFERENCES users (id),
    chosen_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE vacancy_approvers IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM vacancy_approvers LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop vacancy_approvers: rows exist';
    END IF;
END $$;

DROP TABLE vacancy_approvers;
-- +goose StatementEnd
