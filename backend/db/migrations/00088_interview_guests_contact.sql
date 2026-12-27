-- +goose Up
-- The portal of a client asks for the interviews of one contact every time it opens.
CREATE INDEX interview_guests_contact ON interview_guests (contact_id) WHERE contact_id IS NOT NULL AND removed_at IS NULL;

-- +goose Down
DROP INDEX interview_guests_contact;
