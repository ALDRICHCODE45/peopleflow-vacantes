-- +goose Up
-- process-fields-v1 §5: what the company writes of each person in a vacancy. A row is a value: what is emptied has none. The
-- type is the one it was written with (F7). A file is a document of the person, and goes away with it.
CREATE TABLE participation_field_values (
    participation_id UUID NOT NULL REFERENCES process_participations (id) ON DELETE CASCADE,
    field_id         UUID NOT NULL,
    type             TEXT NOT NULL
        CONSTRAINT participation_field_values_type CHECK (type IN ('text','number','money','date','yes_no','choice','file','link')),
    value            JSONB NULL,
    document_id      UUID NULL REFERENCES placement_documents (id) ON DELETE CASCADE,
    written_by       UUID NOT NULL REFERENCES users (id),
    written_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (participation_id, field_id),
    CONSTRAINT participation_field_values_one CHECK ((value IS NULL) = (type = 'file') AND (document_id IS NOT NULL) = (type = 'file'))
);
CREATE INDEX participation_field_values_document ON participation_field_values (document_id) WHERE document_id IS NOT NULL;

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE participation_field_values IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM participation_field_values) THEN
        RAISE EXCEPTION 'cannot drop participation_field_values: rows exist';
    END IF;
END $$;
DROP TABLE participation_field_values;
-- +goose StatementEnd
