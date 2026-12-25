-- +goose Up
-- +goose StatementBegin
-- Client approval v1 (§1.1): clients extend the existing requester catalog;
-- client_contacts hold the people who will receive candidates.

-- The composite unique on job_draft_requesters lets clients reference with
-- company consistency. requester_id is already the PK so uniqueness holds;
-- the index makes the composite FK legal.
CREATE UNIQUE INDEX job_draft_requesters_company_id
    ON job_draft_requesters (company_id, id);

CREATE TABLE clients (
    requester_id UUID PRIMARY KEY,
    company_id   UUID NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT clients_requester_fk
        FOREIGN KEY (company_id, requester_id)
        REFERENCES job_draft_requesters (company_id, id)
);

-- Company-consistent composite unique on clients for the contacts FK.
CREATE UNIQUE INDEX clients_company_requester ON clients (company_id, requester_id);

CREATE TABLE client_contacts (
    id                       UUID PRIMARY KEY,
    company_id               UUID NOT NULL,
    client_id                UUID NOT NULL,
    full_name                TEXT NOT NULL
        CONSTRAINT client_contacts_full_name_len CHECK (char_length(full_name) BETWEEN 1 AND 120),
    email                    TEXT NOT NULL
        CONSTRAINT client_contacts_email_len CHECK (char_length(email) BETWEEN 1 AND 320),
    email_normalized         TEXT NOT NULL,
    phone                    TEXT NULL
        CONSTRAINT client_contacts_phone_len CHECK (phone IS NULL OR char_length(phone) BETWEEN 1 AND 30),
    can_decide               BOOLEAN NOT NULL DEFAULT true,
    disabled_at              TIMESTAMPTZ NULL,
    reminder_unsubscribed_at TIMESTAMPTZ NULL,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT client_contacts_client_fk
        FOREIGN KEY (company_id, client_id)
        REFERENCES clients (company_id, requester_id)
);

-- One active contact per email per client (partial unique index).
CREATE UNIQUE INDEX client_contacts_email_active
    ON client_contacts (client_id, email_normalized)
    WHERE disabled_at IS NULL;

-- For listing contacts of a client, ordered by creation.
CREATE INDEX client_contacts_client_id ON client_contacts (client_id, created_at);

-- client-approval-v1 §10: portal actions attributed to a contact.
ALTER TABLE audit_events
    DROP CONSTRAINT audit_events_actor_type_check,
    ADD CONSTRAINT audit_events_actor_type_check
        CHECK (actor_type IN ('user', 'system', 'client_contact'));
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE client_contacts IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM client_contacts LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop client_contacts: rows exist';
    END IF;
    LOCK TABLE clients IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM clients LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop clients: rows exist';
    END IF;
    IF EXISTS (SELECT 1 FROM audit_events WHERE actor_type = 'client_contact' LIMIT 1) THEN
        RAISE EXCEPTION 'cannot revert actor_type CHECK: client_contact audit rows exist';
    END IF;
END $$;

DROP TABLE client_contacts;
DROP TABLE clients;
DROP INDEX job_draft_requesters_company_id;

ALTER TABLE audit_events
    DROP CONSTRAINT audit_events_actor_type_check,
    ADD CONSTRAINT audit_events_actor_type_check
        CHECK (actor_type IN ('user', 'system'));
-- +goose StatementEnd
