//go:build integration

// Package legacydb isolates integration-test packages that still read
// DATABASE_URL directly. Those tests were written against a long-lived,
// already-migrated database (historically whatever backend/.env pointed at)
// and some of them DROP and re-create tables, so sharing one database makes
// them order-dependent and destructive.
//
// Main gives each such test package its own fully migrated, disposable
// database derived from DRAFT_TEST_DATABASE_URL (loopback + draft_test only),
// points DATABASE_URL at it for the duration of the package, and drops it
// afterwards. It never connects to anything else: when
// DRAFT_TEST_DATABASE_URL is unset it clears DATABASE_URL, so the legacy tests
// skip instead of reaching a non-disposable database.
//
// Usage, in a `//go:build integration` test file of the package:
//
//	func TestMain(m *testing.M) { os.Exit(legacydb.Main(m)) }
package legacydb

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	_ "github.com/jackc/pgx/v5/stdlib" // registers the "pgx" database/sql driver
	"github.com/pressly/goose/v3"

	"github.com/aldrichcode45/peopleflow-vacantes/db/migrations"
)

const (
	// SourceEnv names the only DSN this package derives databases from.
	SourceEnv = "DRAFT_TEST_DATABASE_URL"
	// TargetEnv is the variable the legacy tests read.
	TargetEnv = "DATABASE_URL"
	// bootstrapDB is the only bootstrap database name accepted.
	bootstrapDB = "draft_test"
	namePrefix  = "draft_test_legacy_"
)

// Main runs the package's tests against a private migrated database and
// returns the exit code for os.Exit.
func Main(m *testing.M) int {
	base := os.Getenv(SourceEnv)
	if base == "" {
		_ = os.Unsetenv(TargetEnv)
		fmt.Fprintf(os.Stderr, "legacydb: %s not set; %s cleared so legacy integration tests cannot reach a non-disposable database\n", SourceEnv, TargetEnv)
		return m.Run()
	}
	dsn, drop, err := Create(base)
	if err != nil {
		fmt.Fprintf(os.Stderr, "legacydb: %v\n", err)
		return 1
	}
	if err := os.Setenv(TargetEnv, dsn); err != nil {
		fmt.Fprintf(os.Stderr, "legacydb: set %s: %v\n", TargetEnv, err)
		_ = drop()
		return 1
	}
	code := m.Run()
	if err := drop(); err != nil {
		fmt.Fprintf(os.Stderr, "legacydb: %v\n", err)
		if code == 0 {
			code = 1
		}
	}
	return code
}

// Create derives a new database from base (which must be a loopback
// postgres URL whose database is draft_test), applies every embedded
// migration and returns its DSN plus a function that drops it.
func Create(base string) (string, func() error, error) {
	dsn, drop, err := createEmpty(base)
	if err != nil {
		return "", nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	if err := withProvider(dsn, func(p *goose.Provider) error { _, err := p.Up(ctx); return err }); err != nil {
		return "", nil, errors.Join(fmt.Errorf("migrate disposable database: %w", err), drop())
	}
	return dsn, drop, nil
}

// EnsureMigrated applies any pending embedded migration to the guarded
// DRAFT_TEST_DATABASE_URL bootstrap database (idempotent), for tests that use
// it directly and would otherwise depend on an earlier package having
// migrated it. It skips the test when the variable is unset.
func EnsureMigrated(t testing.TB) string {
	t.Helper()
	base := os.Getenv(SourceEnv)
	if base == "" {
		t.Skipf("%s not set; isolated database execution skipped", SourceEnv)
	}
	if _, err := safeBase(base); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	if err := withProvider(base, func(p *goose.Provider) error { _, err := p.Up(ctx); return err }); err != nil {
		t.Fatalf("migrate %s: %v", SourceEnv, err)
	}
	return base
}

// Versioned is a private database whose schema version the test moves
// explicitly with the real embedded up/down migrations.
type Versioned struct {
	// DSN connects to the private database.
	DSN string
}

// AtVersion creates a private database migrated up to version (inclusive)
// and drops it when the test ends. It skips the test when
// DRAFT_TEST_DATABASE_URL is unset.
func AtVersion(t testing.TB, version int64) *Versioned {
	t.Helper()
	base := os.Getenv(SourceEnv)
	if base == "" {
		t.Skipf("%s not set; isolated database execution skipped", SourceEnv)
	}
	dsn, drop, err := createEmpty(base)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := drop(); err != nil {
			t.Error(err)
		}
	})
	v := &Versioned{DSN: dsn}
	v.move(t, func(ctx context.Context, p *goose.Provider) error { _, err := p.UpTo(ctx, version); return err })
	return v
}

// DownTo runs the real down migrations until the schema is at version.
func (v *Versioned) DownTo(t testing.TB, version int64) {
	t.Helper()
	v.move(t, func(ctx context.Context, p *goose.Provider) error { _, err := p.DownTo(ctx, version); return err })
}

func (v *Versioned) move(t testing.TB, step func(context.Context, *goose.Provider) error) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	if err := withProvider(v.DSN, func(p *goose.Provider) error { return step(ctx, p) }); err != nil {
		t.Fatalf("migrate private database: %v", err)
	}
}

// createEmpty creates an empty uniquely named database next to the guarded
// bootstrap database and returns its DSN plus a function that drops it.
func createEmpty(base string) (string, func() error, error) {
	u, err := safeBase(base)
	if err != nil {
		return "", nil, err
	}
	name := namePrefix + strings.ReplaceAll(uuid.NewString(), "-", "")
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	admin, err := sql.Open("pgx", u.String())
	if err != nil {
		return "", nil, fmt.Errorf("open %s: %w", SourceEnv, err)
	}
	quoted := pgx.Identifier{name}.Sanitize()
	if _, err := admin.ExecContext(ctx, "CREATE DATABASE "+quoted); err != nil {
		_ = admin.Close()
		return "", nil, fmt.Errorf("create disposable database (role needs CREATEDB): %w", err)
	}
	drop := func() error {
		defer admin.Close()
		dctx, dcancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer dcancel()
		if _, err := admin.ExecContext(dctx, "DROP DATABASE "+quoted+" WITH (FORCE)"); err != nil {
			return fmt.Errorf("drop disposable database %s: %w", name, err)
		}
		return nil
	}
	target := *u
	target.Path = "/" + name
	return target.String(), drop, nil
}

// withProvider runs fn with a goose provider over the embedded migrations
// (no goose global state is touched).
func withProvider(dsn string, fn func(*goose.Provider) error) error {
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		return err
	}
	defer db.Close()
	provider, err := goose.NewProvider(goose.DialectPostgres, db, migrations.MigrationsFS)
	if err != nil {
		return err
	}
	return fn(provider)
}

// safeBase accepts only postgres URLs on a loopback host naming draft_test.
func safeBase(base string) (*url.URL, error) {
	u, err := url.Parse(base)
	if err != nil || (u.Scheme != "postgres" && u.Scheme != "postgresql") {
		return nil, fmt.Errorf("%s must be a postgres:// URL", SourceEnv)
	}
	if strings.TrimPrefix(u.Path, "/") != bootstrapDB {
		return nil, fmt.Errorf("%s must name the %q bootstrap database", SourceEnv, bootstrapDB)
	}
	if !isLoopback(u.Hostname()) {
		return nil, fmt.Errorf("%s must point at a loopback host", SourceEnv)
	}
	return u, nil
}

func isLoopback(host string) bool {
	if host == "localhost" {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}
