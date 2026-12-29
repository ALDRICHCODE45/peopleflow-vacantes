-- +goose Up
-- +goose StatementBegin
-- Client portal v1 (P1, P2, §4): which contacts of the client see each vacancy. Nobody sees one until it is shared with them.
-- added_by null is the system: they received candidates of it. Taking somebody out keeps the row.

CREATE TABLE vacancy_client_contacts (
    vacancy_id UUID NOT NULL REFERENCES job_drafts (id) ON DELETE CASCADE,
    contact_id UUID NOT NULL REFERENCES client_contacts (id) ON DELETE CASCADE,
    company_id UUID NOT NULL REFERENCES companies (id),
    added_by   UUID NULL REFERENCES users (id),
    added_at   TIMESTAMPTZ NOT NULL,
    removed_at TIMESTAMPTZ NULL,
    PRIMARY KEY (vacancy_id, contact_id)
);

CREATE INDEX vacancy_client_contacts_contact ON vacancy_client_contacts (contact_id) WHERE removed_at IS NULL;

-- Whoever already received candidates of a vacancy knows that it exists.
INSERT INTO vacancy_client_contacts (vacancy_id, contact_id, company_id, added_at)
SELECT b.vacancy_id, r.contact_id, b.company_id, min(b.sent_at)
FROM client_batch_recipients r
JOIN client_batches b ON b.id = r.batch_id
GROUP BY b.vacancy_id, r.contact_id, b.company_id;

-- A vacancy from before templates may say what its client sees, and it started from none.
ALTER TABLE job_draft_process_settings ALTER COLUMN template_name DROP NOT NULL;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
-- Whoever only received candidates comes back with the next Up; what a person chose does not.
DO $$
BEGIN
    LOCK TABLE vacancy_client_contacts, job_draft_process_settings IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM vacancy_client_contacts WHERE added_by IS NOT NULL OR removed_at IS NOT NULL) THEN
        RAISE EXCEPTION 'cannot drop vacancy_client_contacts: somebody chose who sees a vacancy';
    END IF;
    IF EXISTS (SELECT 1 FROM job_draft_process_settings WHERE template_name IS NULL) THEN
        RAISE EXCEPTION 'cannot require template_name: vacancies without a template have settings';
    END IF;
END $$;

ALTER TABLE job_draft_process_settings ALTER COLUMN template_name SET NOT NULL;
DROP TABLE vacancy_client_contacts;
-- +goose StatementEnd
