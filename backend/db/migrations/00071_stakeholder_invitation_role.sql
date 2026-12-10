-- +goose Up
-- +goose StatementBegin
-- The member role a stakeholder invitation grants on accept (stakeholder-metrics-v1 §1.3, recruiter invitations).
-- Additive only: existing rows become stakeholder invitations through the default. Owner is never grantable by link;
-- company_members already allows recruiter (00057).
ALTER TABLE stakeholder_invitations
    ADD COLUMN role TEXT NOT NULL DEFAULT 'stakeholder'
        CONSTRAINT stakeholder_invitations_role_check CHECK (role IN ('stakeholder', 'recruiter'));
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    -- Lock out concurrent writers before checking for lossy rollback.
    LOCK TABLE stakeholder_invitations IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM stakeholder_invitations WHERE role <> 'stakeholder') THEN
        RAISE EXCEPTION 'cannot remove stakeholder invitation roles: recruiter invitations exist';
    END IF;
END $$;
ALTER TABLE stakeholder_invitations DROP COLUMN role;
-- +goose StatementEnd
