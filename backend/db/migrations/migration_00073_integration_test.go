//go:build integration

// Migration 00073 (`company_site_media_uploads_images`): direct upload rows
// also hold image kinds (cover/gallery/portrait/story: JPEG/PNG/WebP, logo:
// PNG/WebP, 1..5 MiB); hero_video is unchanged. Down refuses while image rows
// exist and otherwise restores the 00072 video-only CHECKs.
package migrations_test

import (
	"context"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/pressly/goose/v3"
)

func insertUpload(pool *pgxpool.Pool, company, actor uuid.UUID, kind string, size int64, contentType string) (uuid.UUID, error) {
	id := uuid.New()
	_, err := pool.Exec(context.Background(), `INSERT INTO company_site_media_uploads(id,company_id,created_by,kind,object_key,size,content_type,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '15 minutes')`, id, company, actor, kind, "pending/"+strings.ReplaceAll(id.String(), "-", ""), size, contentType)
	return id, err
}

func TestMigration00073ImageUploads(t *testing.T) {
	db, pool, cleanup := isolatedMigrationDB(t)
	defer cleanup()
	gooseDownTo(t, db, 73) // later migrations sit on top
	_, company, actor := seedPrereqs(context.Background(), t, pool)
	for _, ok := range []struct {
		kind, typ string
		size      int64
	}{
		{"cover", "image/jpeg", 5242880}, {"gallery", "image/png", 1}, {"portrait", "image/webp", 10}, {"story", "image/jpeg", 10},
		{"logo", "image/png", 10}, {"logo", "image/webp", 10}, {"hero_video", "video/mp4", 20971520},
	} {
		if _, err := insertUpload(pool, company, actor, ok.kind, ok.size, ok.typ); err != nil {
			t.Fatalf("%s %s: %v", ok.kind, ok.typ, err)
		}
	}
	for _, bad := range []struct {
		kind, typ string
		size      int64
	}{
		{"logo", "image/jpeg", 10}, {"cover", "video/mp4", 10}, {"hero_video", "image/png", 10}, {"cover", "image/gif", 10},
		{"cover", "image/png", 5242881}, {"banner", "image/png", 10}, {"hero_video", "video/mp4", 20971521}, {"story", "image/png", 0},
	} {
		if _, err := insertUpload(pool, company, actor, bad.kind, bad.size, bad.typ); err == nil {
			t.Fatalf("%s %s %d: accepted", bad.kind, bad.typ, bad.size)
		}
	}
	// Down refuses while image rows exist, leaving the version untouched.
	if err := gooseDownOnce(t, db); err == nil || !strings.Contains(err.Error(), "cannot remove image direct uploads: image upload rows exist") {
		t.Fatalf("Down refusal: %v", err)
	}
	if version, err := goose.GetDBVersion(db); err != nil || version != 73 {
		t.Fatalf("version=%d: %v", version, err)
	}
	// With video rows only, Down restores the video-only CHECKs and Up widens them again.
	if _, err := pool.Exec(context.Background(), `DELETE FROM company_site_media_uploads WHERE kind <> 'hero_video'`); err != nil {
		t.Fatal(err)
	}
	if err := gooseDownOnce(t, db); err != nil {
		t.Fatal(err)
	}
	if _, err := insertUpload(pool, company, actor, "cover", 10, "image/png"); err == nil {
		t.Fatal("image row accepted after Down")
	}
	if _, err := insertUpload(pool, company, actor, "hero_video", 10, "video/mp4"); err != nil {
		t.Fatal(err)
	}
	gooseUpTo(t, db, 73)
	if _, err := insertUpload(pool, company, actor, "logo", 10, "image/webp"); err != nil {
		t.Fatal(err)
	}
}
