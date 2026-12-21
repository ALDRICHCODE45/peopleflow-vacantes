-- +goose Up
-- +goose StatementBegin
-- Direct uploads for image kinds (backend/docs/site-media.md «Direct uploads», S8): company_site_media_uploads also
-- holds cover/gallery/portrait/story (image/jpeg|png|webp) and logo (image/png|webp) uploads of 1..5 MiB, mirroring
-- company_site_media; hero_video stays video/mp4 up to 20 MiB. Widens the 00072 CHECKs under the same names and adds
-- company_site_media_uploads_format_check; no row changes.
ALTER TABLE company_site_media_uploads
    DROP CONSTRAINT company_site_media_uploads_kind_check,
    DROP CONSTRAINT company_site_media_uploads_content_type_check,
    DROP CONSTRAINT company_site_media_uploads_size_check,
    ADD CONSTRAINT company_site_media_uploads_kind_check
        CHECK (kind IN ('cover','gallery','portrait','story','logo','hero_video')),
    ADD CONSTRAINT company_site_media_uploads_content_type_check
        CHECK (content_type IN ('image/jpeg','image/png','image/webp','video/mp4')),
    ADD CONSTRAINT company_site_media_uploads_size_check
        CHECK (size BETWEEN 1 AND CASE WHEN kind = 'hero_video' THEN 20971520 ELSE 5242880 END),
    ADD CONSTRAINT company_site_media_uploads_format_check
        CHECK ((kind = 'hero_video') = (content_type = 'video/mp4')
               AND (kind <> 'logo' OR content_type IN ('image/png','image/webp')));
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    -- Lock out concurrent issues before checking for lossy rollback.
    LOCK TABLE company_site_media_uploads IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM company_site_media_uploads WHERE kind <> 'hero_video') THEN
        RAISE EXCEPTION 'cannot remove image direct uploads: image upload rows exist';
    END IF;
END $$;
ALTER TABLE company_site_media_uploads
    DROP CONSTRAINT company_site_media_uploads_format_check,
    DROP CONSTRAINT company_site_media_uploads_kind_check,
    DROP CONSTRAINT company_site_media_uploads_content_type_check,
    DROP CONSTRAINT company_site_media_uploads_size_check,
    ADD CONSTRAINT company_site_media_uploads_kind_check CHECK (kind = 'hero_video'),
    ADD CONSTRAINT company_site_media_uploads_content_type_check CHECK (content_type = 'video/mp4'),
    ADD CONSTRAINT company_site_media_uploads_size_check CHECK (size BETWEEN 1 AND 20971520);
-- +goose StatementEnd
