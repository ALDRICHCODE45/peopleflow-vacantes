//go:build integration

// Migration 00072 (`company_site_media_uploads`): one row per issued direct
// hero video upload (pending/ key, signed size and type, expiry, completion);
// Down drops the disposable table.
package migrations_test

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/pressly/goose/v3"
)

func TestMigration00072UploadsTable(t *testing.T) {
	db, pool, cleanup := isolatedMigrationDB(t)
	defer cleanup()
	gooseDownTo(t, db, 72) // later migrations sit on top
	ctx := context.Background()
	_, company, actor := seedPrereqs(ctx, t, pool)
	insert := func(kind, key string, size int64, contentType string, completed bool) error {
		completedAt, media := "NULL", "NULL"
		if completed {
			completedAt = "now()"
		}
		_, err := pool.Exec(ctx, `INSERT INTO company_site_media_uploads(id,company_id,created_by,kind,object_key,size,content_type,expires_at,completed_at,media_id) VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '15 minutes',`+completedAt+`,`+media+`)`, uuid.New(), company, actor, kind, key, size, contentType)
		return err
	}
	if err := insert("hero_video", "pending/a", 20971520, "video/mp4", false); err != nil {
		t.Fatal(err)
	}
	for name, err := range map[string]error{
		"image kind":          insert("cover", "pending/b", 10, "video/mp4", false),
		"served key":          insert("hero_video", "media/c", 10, "video/mp4", false),
		"duplicate key":       insert("hero_video", "pending/a", 10, "video/mp4", false),
		"empty":               insert("hero_video", "pending/d", 0, "video/mp4", false),
		"above 20 MiB":        insert("hero_video", "pending/e", 20971521, "video/mp4", false),
		"quicktime":           insert("hero_video", "pending/f", 10, "video/quicktime", false),
		"completed, no media": insert("hero_video", "pending/g", 10, "video/mp4", true),
	} {
		if err == nil {
			t.Fatalf("%s: accepted", name)
		}
	}
	if err := gooseDownOnce(t, db); err != nil {
		t.Fatal(err)
	}
	var exists bool
	if err := pool.QueryRow(ctx, `SELECT to_regclass('company_site_media_uploads') IS NOT NULL`).Scan(&exists); err != nil || exists {
		t.Fatalf("table after Down: %v %v", exists, err)
	}
	gooseUpTo(t, db, 72)
	if version, err := goose.GetDBVersion(db); err != nil || version != 72 {
		t.Fatalf("version=%d: %v", version, err)
	}
}
