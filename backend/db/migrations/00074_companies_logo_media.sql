-- +goose Up
-- +goose StatementBegin
-- Company logo upload (odd/tasks/company-logo-upload.md S7, backend/docs/site-media.md «Company logo»): the owner picks
-- a site media of kind `logo` as the company logo. PUT /v2/me/company/logo writes logo_media_id and logo_url
-- (APP_BASE_URL + /media/sitios/<id>) in one UPDATE; every reader keeps reading logo_url. Existing logo_url values are
-- untouched. ON DELETE SET NULL keeps a company row valid if its media row ever goes (logo_url stays as written).
ALTER TABLE companies
    ADD COLUMN logo_media_id uuid NULL
        CONSTRAINT companies_logo_media_id_fkey REFERENCES company_site_media(id) ON DELETE SET NULL;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    -- Lock out concurrent logo writes before checking for lossy rollback.
    LOCK TABLE companies IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM companies WHERE logo_media_id IS NOT NULL) THEN
        RAISE EXCEPTION 'cannot drop companies.logo_media_id: companies reference logo media';
    END IF;
END $$;
ALTER TABLE companies DROP COLUMN logo_media_id;
-- +goose StatementEnd
