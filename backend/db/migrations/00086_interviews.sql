-- +goose Up
-- +goose StatementBegin
-- Interviews v1 (§1): one time for one participation, with 1 to 10 guests. Calendars hold a copy; the interview lives here.

CREATE TABLE interviews (
    id                UUID PRIMARY KEY,
    company_id        UUID NOT NULL REFERENCES companies(id),
    vacancy_id        UUID NOT NULL REFERENCES job_drafts(id),
    participation_id  UUID NOT NULL REFERENCES process_participations(id),
    scheduled_by      UUID NOT NULL REFERENCES users(id),
    starts_at         TIMESTAMPTZ NOT NULL,
    duration_minutes  INTEGER NOT NULL
        CONSTRAINT interviews_duration CHECK (duration_minutes BETWEEN 5 AND 720),
    mode              TEXT NOT NULL
        CONSTRAINT interviews_mode CHECK (mode IN ('video','in_person','phone')),
    place             TEXT NULL
        CONSTRAINT interviews_place_len CHECK (char_length(place) <= 500),
    message           TEXT NULL
        CONSTRAINT interviews_message_len CHECK (char_length(message) <= 1000),
    status            TEXT NOT NULL DEFAULT 'scheduled'
        CONSTRAINT interviews_status CHECK (status IN ('scheduled','cancelled')),
    cancel_message    TEXT NULL
        CONSTRAINT interviews_cancel_message_len CHECK (char_length(cancel_message) <= 500),
    cancelled_by      UUID NULL REFERENCES users(id),
    cancelled_at      TIMESTAMPTZ NULL,
    outcome           TEXT NULL
        CONSTRAINT interviews_outcome CHECK (outcome IN ('took_place','no_show','to_reschedule')),
    outcome_by        UUID NULL REFERENCES users(id),
    outcome_at        TIMESTAMPTZ NULL,
    sequence          INTEGER NOT NULL DEFAULT 1,
    version           BIGINT NOT NULL DEFAULT 1,
    content_hash      BYTEA NOT NULL
        CONSTRAINT interviews_content_hash_len CHECK (octet_length(content_hash) = 32),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT interviews_cancelled CHECK (
        (status = 'cancelled') = (cancelled_at IS NOT NULL) AND
        (status = 'cancelled') = (cancelled_by IS NOT NULL)
    ),
    CONSTRAINT interviews_outcome_set CHECK (
        (outcome IS NULL) = (outcome_at IS NULL) AND
        (outcome IS NULL) = (outcome_by IS NULL)
    )
);

CREATE INDEX interviews_participation ON interviews (participation_id, starts_at);
CREATE INDEX interviews_company_starts ON interviews (company_id, starts_at) WHERE status = 'scheduled';

CREATE TABLE interview_guests (
    id               UUID PRIMARY KEY,
    interview_id     UUID NOT NULL REFERENCES interviews(id),
    kind             TEXT NOT NULL
        CONSTRAINT interview_guests_kind CHECK (kind IN ('candidate','contact','member','other')),
    contact_id       UUID NULL REFERENCES client_contacts(id),
    user_id          UUID NULL REFERENCES users(id),
    name             TEXT NULL
        CONSTRAINT interview_guests_name_len CHECK (char_length(name) BETWEEN 1 AND 120),
    email            TEXT NULL
        CONSTRAINT interview_guests_email_len CHECK (char_length(email) BETWEEN 3 AND 254),
    response         TEXT NOT NULL DEFAULT 'pending'
        CONSTRAINT interview_guests_response CHECK (response IN ('pending','confirmed','declined')),
    responded_at     TIMESTAMPTZ NULL,
    note             TEXT NULL
        CONSTRAINT interview_guests_note_len CHECK (char_length(note) <= 500),
    can_days         DATE[] NULL,
    can_part         TEXT NULL
        CONSTRAINT interview_guests_can_part CHECK (can_part IN ('morning','afternoon','any')),
    leaves_process   BOOLEAN NOT NULL DEFAULT false,
    removed_at       TIMESTAMPTZ NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT interview_guests_response_at CHECK (
        (response = 'pending') = (responded_at IS NULL)
    ),
    CONSTRAINT interview_guests_candidate CHECK (
        kind <> 'candidate' OR (contact_id IS NULL AND user_id IS NULL AND name IS NULL AND email IS NULL)
    ),
    CONSTRAINT interview_guests_contact CHECK (
        kind <> 'contact' OR (contact_id IS NOT NULL AND user_id IS NULL AND name IS NULL AND email IS NULL)
    ),
    CONSTRAINT interview_guests_member CHECK (
        kind <> 'member' OR (contact_id IS NULL AND user_id IS NOT NULL AND name IS NULL AND email IS NULL)
    ),
    CONSTRAINT interview_guests_other CHECK (
        kind <> 'other' OR (contact_id IS NULL AND user_id IS NULL AND name IS NOT NULL AND email IS NOT NULL)
    )
);

-- One row for each person that is invited; whoever left and came back has two.
CREATE UNIQUE INDEX interview_guests_candidate_once ON interview_guests (interview_id) WHERE kind = 'candidate' AND removed_at IS NULL;
CREATE UNIQUE INDEX interview_guests_contact_once ON interview_guests (interview_id, contact_id) WHERE contact_id IS NOT NULL AND removed_at IS NULL;
CREATE UNIQUE INDEX interview_guests_member_once ON interview_guests (interview_id, user_id) WHERE user_id IS NOT NULL AND removed_at IS NULL;
CREATE INDEX interview_guests_interview ON interview_guests (interview_id);
CREATE INDEX interview_guests_user ON interview_guests (user_id) WHERE user_id IS NOT NULL AND removed_at IS NULL;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE interview_guests IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM interview_guests LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop interview_guests: rows exist';
    END IF;
    LOCK TABLE interviews IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM interviews LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop interviews: rows exist';
    END IF;
END $$;

DROP TABLE interview_guests;
DROP TABLE interviews;
-- +goose StatementEnd
