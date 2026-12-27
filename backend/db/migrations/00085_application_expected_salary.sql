-- +goose Up
ALTER TABLE process_participations
    ADD COLUMN expected_salary_amount   INTEGER NULL,
    ADD COLUMN expected_salary_currency TEXT    NULL,
    ADD COLUMN expected_salary_period   TEXT    NULL,
    ADD COLUMN expected_salary_basis    TEXT    NULL;

ALTER TABLE process_participations
    ADD CONSTRAINT chk_expected_salary_all_or_none CHECK (
        (expected_salary_amount IS NULL AND expected_salary_currency IS NULL AND expected_salary_period IS NULL AND expected_salary_basis IS NULL)
     OR (expected_salary_amount IS NOT NULL AND expected_salary_currency IS NOT NULL AND expected_salary_period IS NOT NULL AND expected_salary_basis IS NOT NULL)
    ),
    ADD CONSTRAINT chk_expected_salary_amount_range CHECK (
        expected_salary_amount IS NULL OR (expected_salary_amount >= 1 AND expected_salary_amount <= 100000000)
    ),
    ADD CONSTRAINT chk_expected_salary_currency_values CHECK (
        expected_salary_currency IS NULL OR expected_salary_currency IN ('MXN', 'USD')
    ),
    ADD CONSTRAINT chk_expected_salary_period_values CHECK (
        expected_salary_period IS NULL OR expected_salary_period IN ('monthly', 'annual')
    ),
    ADD CONSTRAINT chk_expected_salary_basis_values CHECK (
        expected_salary_basis IS NULL OR expected_salary_basis IN ('net', 'gross')
    );

ALTER TABLE candidate_profiles
    ADD COLUMN expected_salary_basis TEXT NULL;

ALTER TABLE candidate_profiles
    ADD CONSTRAINT chk_candidate_expected_salary_basis_values CHECK (
        expected_salary_basis IS NULL OR expected_salary_basis IN ('net', 'gross')
    );

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM process_participations WHERE expected_salary_amount IS NOT NULL LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop expected_salary columns: rows with data exist in process_participations';
    END IF;
    IF EXISTS (SELECT 1 FROM candidate_profiles WHERE expected_salary_basis IS NOT NULL LIMIT 1) THEN
        RAISE EXCEPTION 'cannot drop expected_salary_basis: rows with data exist in candidate_profiles';
    END IF;
END $$;
-- +goose StatementEnd
ALTER TABLE candidate_profiles DROP CONSTRAINT chk_candidate_expected_salary_basis_values;
ALTER TABLE candidate_profiles DROP COLUMN expected_salary_basis;
ALTER TABLE process_participations DROP CONSTRAINT chk_expected_salary_basis_values;
ALTER TABLE process_participations DROP CONSTRAINT chk_expected_salary_period_values;
ALTER TABLE process_participations DROP CONSTRAINT chk_expected_salary_currency_values;
ALTER TABLE process_participations DROP CONSTRAINT chk_expected_salary_amount_range;
ALTER TABLE process_participations DROP CONSTRAINT chk_expected_salary_all_or_none;
ALTER TABLE process_participations DROP COLUMN expected_salary_basis;
ALTER TABLE process_participations DROP COLUMN expected_salary_period;
ALTER TABLE process_participations DROP COLUMN expected_salary_currency;
ALTER TABLE process_participations DROP COLUMN expected_salary_amount;
