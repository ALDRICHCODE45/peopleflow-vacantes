-- +goose Up
-- +goose StatementBegin
-- Automations v1 (§4): what a rule has to do, and what it did. Only ids and closed values: no names, answers or results.

CREATE TABLE automation_runs (
    id               UUID PRIMARY KEY,
    company_id       UUID NOT NULL REFERENCES companies (id),
    process_id       UUID NOT NULL REFERENCES vacancy_processes (id),
    participation_id UUID NOT NULL REFERENCES process_participations (id),
    stage_id         UUID NOT NULL,
    trigger          TEXT NOT NULL
        CONSTRAINT automation_runs_trigger CHECK (trigger IN ('answers_wanted','checklist_done','test_finished','interview_done')),
    due_at           TIMESTAMPTZ NOT NULL,
    outcome          TEXT NULL
        CONSTRAINT automation_runs_outcome CHECK (outcome IN ('moved','proposed','skipped')),
    reason           TEXT NULL
        CONSTRAINT automation_runs_reason CHECK (reason IN ('already_moved','discarded','not_met','turned_off','not_applicable','vacancy_closed')),
    -- The last thing that had happened to the person when it acted: its own move, or what was there when it proposed.
    history_id       UUID NULL REFERENCES participation_stage_history (id),
    acted_at         TIMESTAMPTZ NULL,
    answered         TEXT NULL
        CONSTRAINT automation_runs_answered CHECK (answered IN ('accepted','dismissed','undone')),
    answered_by      UUID NULL REFERENCES users (id),
    answered_at      TIMESTAMPTZ NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT automation_runs_acted CHECK (
        (outcome IS NULL) = (acted_at IS NULL) AND
        (reason IS NOT NULL) = (outcome IS NOT DISTINCT FROM 'skipped') AND
        (history_id IS NOT NULL) = COALESCE(outcome IN ('moved','proposed'), FALSE)
    ),
    CONSTRAINT automation_runs_answer CHECK (
        (answered IS NULL) = (answered_at IS NULL) AND
        (answered IS NULL) = (answered_by IS NULL) AND
        (answered IS NULL OR (outcome = 'moved') = (answered = 'undone'))
    )
);

-- A rule moves a person out of a column once (A3). One that did nothing lets it try again.
CREATE UNIQUE INDEX automation_runs_once ON automation_runs (participation_id, stage_id, trigger) WHERE outcome IS DISTINCT FROM 'skipped';
CREATE INDEX automation_runs_due ON automation_runs (due_at, id) WHERE outcome IS NULL;
CREATE INDEX automation_runs_history ON automation_runs (history_id) WHERE history_id IS NOT NULL;
CREATE INDEX automation_runs_proposed ON automation_runs (company_id, process_id) WHERE outcome = 'proposed' AND answered IS NULL;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE automation_runs IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM automation_runs LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop automation_runs: rows exist';
    END IF;
END $$;

DROP TABLE automation_runs;
-- +goose StatementEnd
