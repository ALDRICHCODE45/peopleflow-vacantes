//go:build integration

// Package postgres_migration_check exercises the migration 00005 constraints
// against a real PostgreSQL instance. It runs only when the integration build
// tag is set and a DATABASE_URL is provided, so CI on machines without a DB
// stays fast.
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

func skipIfNoDatabaseForUsers(t *testing.T) *pgxpool.Pool {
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

// TestUsersMigrationUpCreatesNamedObjects proves "up creates named objects".
// It checks that `users`, the named CHECK `users_user_type_check`, and both
// partial unique indexes exist after migration 00005 is applied.
func TestUsersMigrationUpCreatesNamedObjects(t *testing.T) {
	pool := skipIfNoDatabaseForUsers(t)
	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// table exists
	var hasTable bool
	if err := pool.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'users')`,
	).Scan(&hasTable); err != nil {
		t.Fatalf("query users table: %v", err)
	}
	if !hasTable {
		t.Fatal("expected table `users` to exist after 00005 up")
	}

	// named CHECK exists
	var hasCheck bool
	if err := pool.QueryRow(ctx,
		`SELECT EXISTS (
			SELECT 1 FROM information_schema.table_constraints
			WHERE table_name = 'users' AND constraint_name = 'users_user_type_check'
		)`,
	).Scan(&hasCheck); err != nil {
		t.Fatalf("query check constraint: %v", err)
	}
	if !hasCheck {
		t.Fatal("expected check constraint `users_user_type_check` to exist")
	}

	// both partial unique indexes exist
	for _, idx := range []string{"users_cognito_sub_unique", "users_email_unique"} {
		var hasIdx bool
		if err := pool.QueryRow(ctx,
			`SELECT EXISTS (
				SELECT 1 FROM pg_indexes
				WHERE tablename = 'users' AND indexname = $1
			)`, idx,
		).Scan(&hasIdx); err != nil {
			t.Fatalf("query index %s: %v", idx, err)
		}
		if !hasIdx {
			t.Errorf("expected index %q to exist", idx)
		}
	}
}

// TestUsersMigrationDownDropsTable proves "down drops table and indexes".
// A private database is migrated up to 00005, the real 00005 down migration
// runs, and the table must be gone. The database is dropped afterwards, so no
// hand-mirrored DDL is needed to restore a shared schema.
func TestUsersMigrationDownDropsTable(t *testing.T) {
	db := legacydb.AtVersion(t, 5)
	db.DownTo(t, 4)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, db.DSN)
	if err != nil {
		t.Fatalf("connect private database: %v", err)
	}
	defer pool.Close()

	var hasTable bool
	if err := pool.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'users')`,
	).Scan(&hasTable); err != nil {
		t.Fatalf("query users table: %v", err)
	}
	if hasTable {
		t.Fatal("expected table `users` to be gone after 00005 down")
	}
	for _, idx := range []string{"users_cognito_sub_unique", "users_email_unique"} {
		var hasIdx bool
		if err := pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = $1)`, idx).Scan(&hasIdx); err != nil {
			t.Fatalf("query index %s: %v", idx, err)
		}
		if hasIdx {
			t.Errorf("expected index %q to be gone after 00005 down", idx)
		}
	}
}

// TestUsersMigrationRejectsInvalidUserType proves the CHECK constraint blocks
// values outside the closed user_type set.
func TestUsersMigrationRejectsInvalidUserType(t *testing.T) {
	pool := skipIfNoDatabaseForUsers(t)
	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	id := uuid.New()
	_, err := pool.Exec(ctx,
		`INSERT INTO users (id, cognito_sub, email, full_name, user_type)
		 VALUES ($1, $2, $3, $4, $5)`,
		id, "ck-sub", "ck@example.com", "Ck Test", "admin",
	)
	if err == nil {
		_, _ = pool.Exec(ctx, `DELETE FROM users WHERE id = $1`, id)
		t.Fatal("expected CHECK violation for user_type='admin', got nil")
	}
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		t.Fatalf("expected pgconn.PgError, got %T: %v", err, err)
	}
	if pgErr.Code != "23514" {
		t.Errorf("expected SQLSTATE 23514 (check_violation), got %q", pgErr.Code)
	}
}

// TestUsersMigrationIdempotentRedelivery proves the spec scenario "repeated
// delivery leaves one row": two consecutive PostConfirmation calls with the
// same cognito_sub leave a single row and both return no error.
//
// This test complements the application-level PostConfirmation_RepeatedDelivery
// test by proving the same contract at the database boundary (the ON CONFLICT
// DO NOTHING clause itself).
func TestUsersMigrationIdempotentRedelivery(t *testing.T) {
	pool := skipIfNoDatabaseForUsers(t)
	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// Clean up any leftover from a previous run.
	_, _ = pool.Exec(ctx, `DELETE FROM users WHERE cognito_sub = 'idem-sub'`)

	id1 := uuid.New()
	_, err := pool.Exec(ctx,
		`INSERT INTO users (id, cognito_sub, email, full_name, user_type)
		 VALUES ($1, $2, $3, $4, $5)
		 ON CONFLICT (cognito_sub) WHERE deleted_at IS NULL DO NOTHING`,
		id1, "idem-sub", "idem@example.com", "Idem Test", "candidate",
	)
	if err != nil {
		t.Fatalf("first insert: %v", err)
	}

	// Second insert with the SAME cognito_sub but a different id. The
	// upsert should swallow it.
	id2 := uuid.New()
	_, err = pool.Exec(ctx,
		`INSERT INTO users (id, cognito_sub, email, full_name, user_type)
		 VALUES ($1, $2, $3, $4, $5)
		 ON CONFLICT (cognito_sub) WHERE deleted_at IS NULL DO NOTHING`,
		id2, "idem-sub", "idem@example.com", "Idem Test", "candidate",
	)
	if err != nil {
		t.Fatalf("second insert (should be swallowed): %v", err)
	}

	var count int
	if err := pool.QueryRow(ctx,
		`SELECT COUNT(*) FROM users WHERE cognito_sub = 'idem-sub'`,
	).Scan(&count); err != nil {
		t.Fatalf("count: %v", err)
	}
	if count != 1 {
		t.Errorf("expected exactly 1 row for cognito_sub='idem-sub', got %d", count)
	}

	// Cleanup
	_, _ = pool.Exec(ctx, `DELETE FROM users WHERE cognito_sub = 'idem-sub'`)
}
