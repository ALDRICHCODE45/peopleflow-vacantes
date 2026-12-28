-- +goose Up
-- +goose StatementBegin
-- Process templates v1 (§4, §6): what a vacancy keeps of how it is worked and had no place before, and the template it
-- started from. No row is a vacancy from before templates. The name is the one the template had then.

CREATE TABLE job_draft_process_settings (
    draft_id         UUID PRIMARY KEY REFERENCES job_drafts (id) ON DELETE CASCADE,
    version          BIGINT NOT NULL
        CONSTRAINT job_draft_process_settings_version CHECK (version > 0),
    settings         JSONB NOT NULL,
    template_id      UUID NULL REFERENCES process_templates (id) ON DELETE SET NULL,
    template_version BIGINT NULL,
    template_name    TEXT NOT NULL
        CONSTRAINT job_draft_process_settings_name CHECK (char_length(template_name) BETWEEN 1 AND 60)
);

CREATE INDEX job_draft_process_settings_template ON job_draft_process_settings (template_id) WHERE template_id IS NOT NULL;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE job_draft_process_settings IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM job_draft_process_settings LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop job_draft_process_settings: rows exist';
    END IF;
END $$;

DROP TABLE job_draft_process_settings;
-- +goose StatementEnd
