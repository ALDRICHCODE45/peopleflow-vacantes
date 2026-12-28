-- +goose Up
-- +goose StatementBegin
-- Process templates v1 (§6): a template holds how a vacancy works, and the company
-- says which one each client starts from. client_id null is the whole company.

CREATE TABLE process_templates (
    id          UUID PRIMARY KEY,
    company_id  UUID NOT NULL REFERENCES companies(id),
    name        TEXT NOT NULL
        CONSTRAINT process_templates_name_len CHECK (char_length(name) BETWEEN 1 AND 60),
    definition  JSONB NOT NULL,
    origin      TEXT NULL
        CONSTRAINT process_templates_origin CHECK (origin IN ('direct','client_approval')),
    version     BIGINT NOT NULL DEFAULT 1,
    created_by  UUID NOT NULL REFERENCES users(id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    archived_at TIMESTAMPTZ NULL,
    -- For the FK below: a template is only used inside its own company.
    CONSTRAINT process_templates_company_id_unique UNIQUE (company_id, id)
);

CREATE UNIQUE INDEX process_templates_name_unique
    ON process_templates (company_id, lower(name)) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX process_templates_origin_unique
    ON process_templates (company_id, origin) WHERE origin IS NOT NULL;
CREATE INDEX process_templates_company
    ON process_templates (company_id) WHERE archived_at IS NULL;

CREATE TABLE process_template_uses (
    company_id  UUID NOT NULL,
    client_id   UUID NULL,
    template_id UUID NOT NULL,
    CONSTRAINT process_template_uses_client_fk
        FOREIGN KEY (company_id, client_id) REFERENCES job_draft_requesters (company_id, id),
    CONSTRAINT process_template_uses_template_fk
        FOREIGN KEY (company_id, template_id) REFERENCES process_templates (company_id, id),
    CONSTRAINT process_template_uses_company_fk
        FOREIGN KEY (company_id) REFERENCES companies (id)
);

CREATE UNIQUE INDEX process_template_uses_client_unique
    ON process_template_uses (company_id, client_id) WHERE client_id IS NOT NULL;
CREATE UNIQUE INDEX process_template_uses_company_unique
    ON process_template_uses (company_id) WHERE client_id IS NULL;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE process_template_uses IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM process_template_uses LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop process_template_uses: rows exist';
    END IF;
    LOCK TABLE process_templates IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM process_templates LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop process_templates: rows exist';
    END IF;
END $$;

DROP TABLE process_template_uses;
DROP TABLE process_templates;
-- +goose StatementEnd
