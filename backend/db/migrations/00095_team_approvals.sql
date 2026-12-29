-- +goose Up
-- +goose StatementBegin
-- Column questions v1 §2.3: the yes or no of somebody of the company about each person of a column.
CREATE TABLE team_approvals (
    id               UUID PRIMARY KEY,
    company_id       UUID NOT NULL REFERENCES companies (id),
    process_id       UUID NOT NULL REFERENCES vacancy_processes (id) ON DELETE CASCADE,
    participation_id UUID NOT NULL REFERENCES process_participations (id) ON DELETE CASCADE,
    stage_id         UUID NOT NULL,
    -- Null when it was asked by coming into the column.
    asked_by         UUID REFERENCES users (id),
    -- What the recruiter and whoever answers write is personal data: it goes away with the participation.
    note             TEXT,
    asked_at         TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    due_at           TIMESTAMPTZ NOT NULL,
    status           TEXT NOT NULL DEFAULT 'waiting'
        CONSTRAINT team_approvals_status CHECK (status IN ('waiting', 'approved', 'rejected', 'closed')),
    reason_code      TEXT
        CONSTRAINT team_approvals_reason CHECK (reason_code IS NULL OR status = 'rejected'
            AND reason_code IN ('lacks_experience', 'wrong_profile', 'location_availability', 'already_have_someone', 'other')),
    comment          TEXT,
    answered_by      UUID REFERENCES users (id),
    answered_at      TIMESTAMPTZ,
    acts_at          TIMESTAMPTZ,
    outcome          TEXT
        CONSTRAINT team_approvals_outcome CHECK (outcome IN ('moved', 'proposed', 'returned', 'stayed', 'undone')),
    history_id       UUID,
    reminded_at      TIMESTAMPTZ,
    CONSTRAINT team_approvals_answered CHECK ((status IN ('approved', 'rejected')) = (answered_by IS NOT NULL)
        AND (answered_by IS NULL) = (answered_at IS NULL) AND (answered_by IS NULL) = (acts_at IS NULL)
        AND (answered_by IS NOT NULL OR outcome IS NULL))
);

-- Somebody is in one column at a time, so that at most one waits.
CREATE UNIQUE INDEX team_approvals_one_waiting ON team_approvals (participation_id) WHERE status = 'waiting';
CREATE INDEX team_approvals_of_a_process ON team_approvals (process_id, status);
CREATE INDEX team_approvals_of_a_person ON team_approvals (participation_id, asked_at DESC);
CREATE INDEX team_approvals_due ON team_approvals (acts_at) WHERE outcome IS NULL AND acts_at IS NOT NULL;

-- Whoever leaves the column, by whatever way, is no longer waiting for an answer (E9). Here and not in each way of leaving:
-- a new one would forget it, and somebody would answer about a person who is not there.
CREATE FUNCTION close_team_approvals() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE team_approvals SET status = 'closed' WHERE participation_id = NEW.id AND status = 'waiting';
    RETURN NULL;
END;
$$;

CREATE TRIGGER process_participations_close_approvals
    AFTER UPDATE OF stage_id, discarded_at ON process_participations
    FOR EACH ROW
    WHEN (OLD.stage_id IS DISTINCT FROM NEW.stage_id OR OLD.discarded_at IS NULL AND NEW.discarded_at IS NOT NULL)
    EXECUTE FUNCTION close_team_approvals();
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE team_approvals IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM team_approvals WHERE answered_by IS NOT NULL OR note IS NOT NULL) THEN
        RAISE EXCEPTION 'cannot drop team_approvals: people wrote in it';
    END IF;
END $$;

DROP TRIGGER process_participations_close_approvals ON process_participations;
DROP FUNCTION close_team_approvals();
DROP TABLE team_approvals;
-- +goose StatementEnd
