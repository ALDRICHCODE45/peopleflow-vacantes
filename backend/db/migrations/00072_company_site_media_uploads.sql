-- +goose Up
-- +goose StatementBegin
-- Direct hero video uploads (browser → S3 presigned PUT, backend/docs/site-media.md «Direct uploads»): one row per
-- issued upload. object_key is the pending/ key the PUT targets; size and content_type are the signed values;
-- expires_at is the presigned URL's expiry (completable until expires_at + 1 h). completed_at/media_id are set
-- together, in the transaction that writes the company_site_media row. Rows are ephemeral: the issue route purges the
-- company's rows older than a day and abandoned objects expire through the bucket's pending/ lifecycle rule.
CREATE TABLE company_site_media_uploads (
    id           uuid PRIMARY KEY,
    company_id   uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    created_by   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind         text NOT NULL CHECK (kind = 'hero_video'),
    object_key   text NOT NULL UNIQUE CHECK (object_key LIKE 'pending/%'),
    size         bigint NOT NULL CHECK (size BETWEEN 1 AND 20971520),
    content_type text NOT NULL CHECK (content_type = 'video/mp4'),
    created_at   timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz NOT NULL,
    completed_at timestamptz,
    media_id     uuid REFERENCES company_site_media(id) ON DELETE CASCADE,
    CONSTRAINT company_site_media_uploads_completed_check CHECK ((completed_at IS NULL) = (media_id IS NULL)),
    CONSTRAINT company_site_media_uploads_expiry_check CHECK (expires_at > created_at)
);
CREATE INDEX company_site_media_uploads_company_expires_idx ON company_site_media_uploads(company_id, expires_at);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
-- Upload rows are disposable (no media or bytes are lost: completed media live in company_site_media).
DROP TABLE company_site_media_uploads;
-- +goose StatementEnd
