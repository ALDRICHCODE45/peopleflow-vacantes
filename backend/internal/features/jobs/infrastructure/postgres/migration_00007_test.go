//go:build integration

// Package postgres_migration_check exercises the migration 00007 (jobs
// schema) constraints against a real PostgreSQL instance. It runs only
// when the integration build tag is set and a DATABASE_URL is provided,
// so CI on machines without a DB stays fast.
//
// These tests assume `make db-migrate` has already applied 00007 (and the
// preceding migrations 00001..00006). Tests that need to validate the
// down migration DROP the table manually and recreate it with an inline
// DDL constant so the schema is left in a usable state for later tests.
package postgres

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/testsupport/legacydb"
)

func skipIfNoDatabaseForJobs(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; skipping integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Skipf("cannot connect to Postgres: %v", err)
	}
	if err := pool.Ping(ctx); err != nil {
		t.Skipf("cannot ping Postgres: %v", err)
	}
	return pool
}

// TestJobsMigrationUpCreatesNamedObjects proves "up creates named objects".
// It checks that `jobs`, the four named CHECK constraints, the generated
// `search_vector` column, and the three required indexes exist after
// migration 00007 is applied.
func TestJobsMigrationUpCreatesNamedObjects(t *testing.T) {
	pool := skipIfNoDatabaseForJobs(t)
	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// table exists
	var hasTable bool
	if err := pool.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'jobs')`,
	).Scan(&hasTable); err != nil {
		t.Fatalf("query jobs table: %v", err)
	}
	if !hasTable {
		t.Fatal("expected table `jobs` to exist after 00007 up")
	}

	// named CHECK constraints exist
	for _, ck := range []string{
		"jobs_work_mode_check",
		"jobs_employment_type_check",
		"jobs_seniority_check",
		"jobs_status_check",
		"jobs_salary_currency_check",
	} {
		var hasCheck bool
		if err := pool.QueryRow(ctx,
			`SELECT EXISTS (
				SELECT 1 FROM information_schema.table_constraints
				WHERE table_name = 'jobs' AND constraint_name = $1
			)`, ck,
		).Scan(&hasCheck); err != nil {
			t.Fatalf("query check constraint %s: %v", ck, err)
		}
		if !hasCheck {
			t.Errorf("expected check constraint %q to exist", ck)
		}
	}

	// generated `search_vector` column exists
	var hasSearchVector bool
	if err := pool.QueryRow(ctx,
		`SELECT EXISTS (
			SELECT 1 FROM information_schema.columns
			WHERE table_name = 'jobs' AND column_name = 'search_vector'
		)`,
	).Scan(&hasSearchVector); err != nil {
		t.Fatalf("query search_vector column: %v", err)
	}
	if !hasSearchVector {
		t.Fatal("expected generated column `search_vector` to exist")
	}

	// three indexes exist
	for _, idx := range []string{
		"jobs_search_idx",
		"jobs_company_id_idx",
		"jobs_public_listing_idx",
	} {
		var hasIdx bool
		if err := pool.QueryRow(ctx,
			`SELECT EXISTS (
				SELECT 1 FROM pg_indexes
				WHERE tablename = 'jobs' AND indexname = $1
			)`, idx,
		).Scan(&hasIdx); err != nil {
			t.Fatalf("query index %s: %v", idx, err)
		}
		if !hasIdx {
			t.Errorf("expected index %q to exist", idx)
		}
	}
}

// TestJobsMigrationDownDropsTable proves "down drops table and indexes".
// A private database is migrated up to 00007, the real 00007 down migration
// runs, and the table must be gone. The database is dropped afterwards, so no
// hand-mirrored DDL is needed to restore a shared schema.
func TestJobsMigrationDownDropsTable(t *testing.T) {
	db := legacydb.AtVersion(t, 7)
	db.DownTo(t, 6)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, db.DSN)
	if err != nil {
		t.Fatalf("connect private database: %v", err)
	}
	defer pool.Close()

	var hasTable bool
	if err := pool.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'jobs')`,
	).Scan(&hasTable); err != nil {
		t.Fatalf("query jobs table: %v", err)
	}
	if hasTable {
		t.Fatal("expected table `jobs` to be gone after 00007 down")
	}
	var jobIndexes int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM pg_indexes WHERE tablename = 'jobs'`).Scan(&jobIndexes); err != nil {
		t.Fatalf("query jobs indexes: %v", err)
	}
	if jobIndexes != 0 {
		t.Errorf("expected no jobs indexes after 00007 down, found %d", jobIndexes)
	}
}

// TestJobsMigrationRejectsNullRequiredField proves the NOT NULL
// constraints on title, description, work_mode, employment_type, and
// seniority reject NULL inserts with SQLSTATE 23502 (not_null_violation).
func TestJobsMigrationRejectsNullRequiredField(t *testing.T) {
	pool := skipIfNoDatabaseForJobs(t)
	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// Ensure at least one company exists so we can satisfy the FK.
	var companyID uuid.UUID
	if err := pool.QueryRow(ctx, `SELECT id FROM companies LIMIT 1`).Scan(&companyID); err != nil {
		t.Skipf("no companies row to satisfy FK (run 00008 seed first): %v", err)
	}

	cases := []struct {
		name string
		col  string
	}{
		{"title", "title"},
		{"description", "description"},
		{"work_mode", "work_mode"},
		{"employment_type", "employment_type"},
		{"seniority", "seniority"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			id := uuid.New()
			// Build the INSERT dynamically so each case targets exactly
			// one NOT NULL column. Every other required column carries
			// a valid value.
			sql := `INSERT INTO jobs
				    (id, company_id, title, description, work_mode,
				     employment_type, seniority, status)
				 VALUES ($1, $2, 't', 'd', 'remote',
				         'full_time', 'senior', 'draft')`
			switch tc.col {
			case "title":
				sql = `INSERT INTO jobs
				        (id, company_id, title, description, work_mode,
				         employment_type, seniority, status)
				       VALUES ($1, $2, NULL, 'd', 'remote',
				               'full_time', 'senior', 'draft')`
			case "description":
				sql = `INSERT INTO jobs
				        (id, company_id, title, description, work_mode,
				         employment_type, seniority, status)
				       VALUES ($1, $2, 't', NULL, 'remote',
				               'full_time', 'senior', 'draft')`
			case "work_mode":
				sql = `INSERT INTO jobs
				        (id, company_id, title, description, work_mode,
				         employment_type, seniority, status)
				       VALUES ($1, $2, 't', 'd', NULL,
				               'full_time', 'senior', 'draft')`
			case "employment_type":
				sql = `INSERT INTO jobs
				        (id, company_id, title, description, work_mode,
				         employment_type, seniority, status)
				       VALUES ($1, $2, 't', 'd', 'remote',
				               NULL, 'senior', 'draft')`
			case "seniority":
				sql = `INSERT INTO jobs
				        (id, company_id, title, description, work_mode,
				         employment_type, seniority, status)
				       VALUES ($1, $2, 't', 'd', 'remote',
				               'full_time', NULL, 'draft')`
			}
			_, err := pool.Exec(ctx, sql, id, companyID)
			if err == nil {
				_, _ = pool.Exec(ctx, `DELETE FROM jobs WHERE id = $1`, id)
				t.Fatalf("expected NOT NULL violation on %s, got nil", tc.col)
			}
			var pgErr *pgconn.PgError
			if !errors.As(err, &pgErr) {
				t.Fatalf("expected pgconn.PgError for %s, got %T: %v", tc.col, err, err)
			}
			if pgErr.Code != "23502" {
				t.Errorf("expected SQLSTATE 23502 (not_null_violation) on %s, got %q", tc.col, pgErr.Code)
			}
		})
	}
}

// TestJobsMigrationRejectsOutOfEnumWorkMode proves the work_mode CHECK
// rejects values outside the closed set.
func TestJobsMigrationRejectsOutOfEnumWorkMode(t *testing.T) {
	pool := skipIfNoDatabaseForJobs(t)
	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var companyID uuid.UUID
	if err := pool.QueryRow(ctx, `SELECT id FROM companies LIMIT 1`).Scan(&companyID); err != nil {
		t.Skipf("no companies row to satisfy FK: %v", err)
	}

	id := uuid.New()
	_, err := pool.Exec(ctx,
		`INSERT INTO jobs
		    (id, company_id, title, description, work_mode,
		     employment_type, seniority, status)
		 VALUES ($1, $2, 't', 'd', 'telecommute',
		         'full_time', 'senior', 'draft')`,
		id, companyID,
	)
	if err == nil {
		_, _ = pool.Exec(ctx, `DELETE FROM jobs WHERE id = $1`, id)
		t.Fatal("expected CHECK violation for work_mode='telecommute', got nil")
	}
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		t.Fatalf("expected pgconn.PgError, got %T: %v", err, err)
	}
	if pgErr.Code != "23514" {
		t.Errorf("expected SQLSTATE 23514 (check_violation), got %q", pgErr.Code)
	}
}

// TestJobsMigrationRejectsOutOfEnumSeniority proves the seniority CHECK
// rejects values outside the closed set.
func TestJobsMigrationRejectsOutOfEnumSeniority(t *testing.T) {
	pool := skipIfNoDatabaseForJobs(t)
	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var companyID uuid.UUID
	if err := pool.QueryRow(ctx, `SELECT id FROM companies LIMIT 1`).Scan(&companyID); err != nil {
		t.Skipf("no companies row to satisfy FK: %v", err)
	}

	id := uuid.New()
	_, err := pool.Exec(ctx,
		`INSERT INTO jobs
		    (id, company_id, title, description, work_mode,
		     employment_type, seniority, status)
		 VALUES ($1, $2, 't', 'd', 'remote',
		         'full_time', 'principal', 'draft')`,
		id, companyID,
	)
	if err == nil {
		_, _ = pool.Exec(ctx, `DELETE FROM jobs WHERE id = $1`, id)
		t.Fatal("expected CHECK violation for seniority='principal', got nil")
	}
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		t.Fatalf("expected pgconn.PgError, got %T: %v", err, err)
	}
	if pgErr.Code != "23514" {
		t.Errorf("expected SQLSTATE 23514 (check_violation), got %q", pgErr.Code)
	}
}

// TestJobsMigrationRejectsOutOfEnumEmploymentType proves the
// employment_type CHECK rejects values outside the closed set.
func TestJobsMigrationRejectsOutOfEnumEmploymentType(t *testing.T) {
	pool := skipIfNoDatabaseForJobs(t)
	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var companyID uuid.UUID
	if err := pool.QueryRow(ctx, `SELECT id FROM companies LIMIT 1`).Scan(&companyID); err != nil {
		t.Skipf("no companies row to satisfy FK: %v", err)
	}

	id := uuid.New()
	_, err := pool.Exec(ctx,
		`INSERT INTO jobs
		    (id, company_id, title, description, work_mode,
		     employment_type, seniority, status)
		 VALUES ($1, $2, 't', 'd', 'remote',
		         'freelance', 'senior', 'draft')`,
		id, companyID,
	)
	if err == nil {
		_, _ = pool.Exec(ctx, `DELETE FROM jobs WHERE id = $1`, id)
		t.Fatal("expected CHECK violation for employment_type='freelance', got nil")
	}
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		t.Fatalf("expected pgconn.PgError, got %T: %v", err, err)
	}
	if pgErr.Code != "23514" {
		t.Errorf("expected SQLSTATE 23514 (check_violation), got %q", pgErr.Code)
	}
}

// TestJobsMigrationRejectsOutOfEnumSalaryCurrency proves the
// salary_currency CHECK rejects values outside the closed set.
func TestJobsMigrationRejectsOutOfEnumSalaryCurrency(t *testing.T) {
	pool := skipIfNoDatabaseForJobs(t)
	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var companyID uuid.UUID
	if err := pool.QueryRow(ctx, `SELECT id FROM companies LIMIT 1`).Scan(&companyID); err != nil {
		t.Skipf("no companies row to satisfy FK: %v", err)
	}

	id := uuid.New()
	_, err := pool.Exec(ctx,
		`INSERT INTO jobs
		    (id, company_id, title, description, work_mode,
		     employment_type, seniority, status, salary_currency)
		 VALUES ($1, $2, 't', 'd', 'remote',
		         'full_time', 'senior', 'draft', 'EUR')`,
		id, companyID,
	)
	if err == nil {
		_, _ = pool.Exec(ctx, `DELETE FROM jobs WHERE id = $1`, id)
		t.Fatal("expected CHECK violation for salary_currency='EUR', got nil")
	}
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		t.Fatalf("expected pgconn.PgError, got %T: %v", err, err)
	}
	if pgErr.Code != "23514" {
		t.Errorf("expected SQLSTATE 23514 (check_violation), got %q", pgErr.Code)
	}
}

// TestJobsMigrationSalaryCurrencyDefaultsToMXN proves that omitting
// salary_currency produces a row with the 'MXN' default.
func TestJobsMigrationSalaryCurrencyDefaultsToMXN(t *testing.T) {
	pool := skipIfNoDatabaseForJobs(t)
	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var companyID uuid.UUID
	if err := pool.QueryRow(ctx, `SELECT id FROM companies LIMIT 1`).Scan(&companyID); err != nil {
		t.Skipf("no companies row to satisfy FK: %v", err)
	}

	id := uuid.New()
	if _, err := pool.Exec(ctx,
		`INSERT INTO jobs
		    (id, company_id, title, description, work_mode,
		     employment_type, seniority, status)
		 VALUES ($1, $2, 't', 'd', 'remote',
		         'full_time', 'senior', 'draft')`,
		id, companyID,
	); err != nil {
		t.Fatalf("insert row: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM jobs WHERE id = $1`, id)
	})

	var got string
	if err := pool.QueryRow(ctx,
		`SELECT salary_currency FROM jobs WHERE id = $1`, id,
	).Scan(&got); err != nil {
		t.Fatalf("read salary_currency: %v", err)
	}
	if got != "MXN" {
		t.Errorf("expected salary_currency='MXN' (default), got %q", got)
	}
}

// TestJobsMigrationStatusDefaultsToDraft proves that omitting status
// produces a row with the 'draft' default (REQ-04 "born draft").
func TestJobsMigrationStatusDefaultsToDraft(t *testing.T) {
	pool := skipIfNoDatabaseForJobs(t)
	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var companyID uuid.UUID
	if err := pool.QueryRow(ctx, `SELECT id FROM companies LIMIT 1`).Scan(&companyID); err != nil {
		t.Skipf("no companies row to satisfy FK: %v", err)
	}

	id := uuid.New()
	if _, err := pool.Exec(ctx,
		`INSERT INTO jobs
		    (id, company_id, title, description, work_mode,
		     employment_type, seniority)
		 VALUES ($1, $2, 't', 'd', 'remote',
		         'full_time', 'senior')`,
		id, companyID,
	); err != nil {
		t.Fatalf("insert row: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM jobs WHERE id = $1`, id)
	})

	var got string
	if err := pool.QueryRow(ctx,
		`SELECT status FROM jobs WHERE id = $1`, id,
	).Scan(&got); err != nil {
		t.Fatalf("read status: %v", err)
	}
	if got != "draft" {
		t.Errorf("expected status='draft' (default), got %q", got)
	}
}

// TestJobsMigrationPublishedIntegrityGuard proves the integrity guard
// `status <> 'published' OR published_at IS NOT NULL` rejects a row in
// status='published' without a published_at.
func TestJobsMigrationPublishedIntegrityGuard(t *testing.T) {
	pool := skipIfNoDatabaseForJobs(t)
	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var companyID uuid.UUID
	if err := pool.QueryRow(ctx, `SELECT id FROM companies LIMIT 1`).Scan(&companyID); err != nil {
		t.Skipf("no companies row to satisfy FK: %v", err)
	}

	id := uuid.New()
	_, err := pool.Exec(ctx,
		`INSERT INTO jobs
		    (id, company_id, title, description, work_mode,
		     employment_type, seniority, status, published_at)
		 VALUES ($1, $2, 't', 'd', 'remote',
		         'full_time', 'senior', 'published', NULL)`,
		id, companyID,
	)
	if err == nil {
		_, _ = pool.Exec(ctx, `DELETE FROM jobs WHERE id = $1`, id)
		t.Fatal("expected CHECK violation for published without published_at, got nil")
	}
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		t.Fatalf("expected pgconn.PgError, got %T: %v", err, err)
	}
	if pgErr.Code != "23514" {
		t.Errorf("expected SQLSTATE 23514 (check_violation), got %q", pgErr.Code)
	}
}
