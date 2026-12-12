//go:build integration

// Migration 00074 (`companies_logo_media`): companies.logo_media_id is a nullable
// FK to company_site_media(id) ON DELETE SET NULL; existing logo_url values are
// untouched. Down refuses while any company references a logo media and
// otherwise drops the column (odd/tasks/company-logo-upload.md S7).
package migrations_test

import (
	"context"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/pressly/goose/v3"
)

func TestMigration00074CompanyLogoMedia(t *testing.T) {
	db, pool, cleanup := isolatedMigrationDB(t)
	defer cleanup()
	ctx := context.Background()
	gooseDownTo(t, db, 73)
	s := newLogoSeed(t, pool)
	if _, err := pool.Exec(ctx, `UPDATE companies SET logo_url='https://legacy.example.test/logo.png' WHERE id=$1`, s.company); err != nil {
		t.Fatal(err)
	}
	if columnExists(t, pool, "companies", "logo_media_id") {
		t.Fatal("logo_media_id before 00074")
	}
	gooseUpTo(t, db, 74)

	// Existing rows keep logo_url and start without a logo media.
	var url string
	var media *uuid.UUID
	read := func() {
		t.Helper()
		if err := pool.QueryRow(ctx, `SELECT logo_url, logo_media_id FROM companies WHERE id=$1`, s.company).Scan(&url, &media); err != nil {
			t.Fatal(err)
		}
	}
	read()
	if url != "https://legacy.example.test/logo.png" || media != nil {
		t.Fatalf("existing row changed: %q %v", url, media)
	}
	var nullable, typ, rule string
	if err := pool.QueryRow(ctx, `SELECT c.is_nullable, c.data_type, r.delete_rule
		FROM information_schema.columns c
		JOIN information_schema.key_column_usage k ON k.table_name=c.table_name AND k.column_name=c.column_name
		JOIN information_schema.referential_constraints r ON r.constraint_name=k.constraint_name
		JOIN information_schema.constraint_column_usage u ON u.constraint_name=k.constraint_name
		WHERE c.table_name='companies' AND c.column_name='logo_media_id' AND u.table_name='company_site_media' AND u.column_name='id'`).Scan(&nullable, &typ, &rule); err != nil {
		t.Fatal(err)
	}
	if nullable != "YES" || typ != "uuid" || rule != "SET NULL" {
		t.Fatalf("column %s %s %s", nullable, typ, rule)
	}

	// The FK rejects unknown media; deleting the media clears the reference only.
	if _, err := pool.Exec(ctx, `UPDATE companies SET logo_media_id=$1 WHERE id=$2`, uuid.New(), s.company); err == nil || !strings.Contains(err.Error(), "companies_logo_media_id_fkey") {
		t.Fatalf("unknown media accepted: %v", err)
	}
	logo, err := s.media("logo", "image/png", 64, 64)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE companies SET logo_media_id=$1 WHERE id=$2`, logo, s.company); err != nil {
		t.Fatal(err)
	}

	// Down refuses while a company references a logo media; nothing changes.
	if err := gooseDownOnce(t, db); err == nil || !strings.Contains(err.Error(), "cannot drop companies.logo_media_id: companies reference logo media") {
		t.Fatalf("Down refusal: %v", err)
	}
	if version, err := goose.GetDBVersion(db); err != nil || version != 74 {
		t.Fatalf("version=%d: %v", version, err)
	}
	read()
	if media == nil || *media != logo {
		t.Fatalf("refused Down changed the row: %v", media)
	}

	if _, err := pool.Exec(ctx, `DELETE FROM company_site_media WHERE id=$1`, logo); err != nil {
		t.Fatal(err)
	}
	read()
	if media != nil || url != "https://legacy.example.test/logo.png" {
		t.Fatalf("ON DELETE SET NULL: %q %v", url, media)
	}

	// Without references Down drops the column and Up re-adds it.
	if err := gooseDownOnce(t, db); err != nil {
		t.Fatal(err)
	}
	if version, err := goose.GetDBVersion(db); err != nil || version != 73 || columnExists(t, pool, "companies", "logo_media_id") {
		t.Fatalf("after Down: version=%d err=%v", version, err)
	}
	gooseUpTo(t, db, 74)
	if !columnExists(t, pool, "companies", "logo_media_id") {
		t.Fatal("Up did not re-add the column")
	}
	gooseUpAll(t, db)
}
