//go:build integration

// Migration 00071 (`stakeholder_invitation_role`): stakeholder_invitations.role
// is TEXT NOT NULL DEFAULT 'stakeholder' limited to stakeholder|recruiter
// (owner is never grantable by link); existing rows become stakeholder
// invitations; Down refuses while any recruiter invitation exists and
// otherwise drops only the column.
package migrations_test

import (
	"context"
	"crypto/rand"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/pressly/goose/v3"
)

type roleSeed struct{ replacementSeed }

func newRoleSeed(t *testing.T, pool *pgxpool.Pool) roleSeed {
	t.Helper()
	return roleSeed{newReplacementSeed(t, pool)}
}

func randomTokenHash(t *testing.T) []byte {
	t.Helper()
	hash := make([]byte, 32)
	if _, err := rand.Read(hash); err != nil {
		t.Fatal(err)
	}
	return hash
}

// invitation inserts a pending invitation with the given role.
func (s roleSeed) invitation(role any) (uuid.UUID, error) {
	s.t.Helper()
	id := uuid.New()
	return id, s.exec(`INSERT INTO stakeholder_invitations(id,company_id,token_sha256,created_by,created_at,expires_at,role) VALUES($1,$2,$3,$4,now(),now()+interval '7 days',$5)`, id, s.company, randomTokenHash(s.t), s.actor, role)
}

// legacyInvitation inserts without naming the column, as every writer before 00071 did.
func (s roleSeed) legacyInvitation() uuid.UUID {
	s.t.Helper()
	id := uuid.New()
	s.must(`INSERT INTO stakeholder_invitations(id,company_id,token_sha256,created_by,created_at,expires_at) VALUES($1,$2,$3,$4,now(),now()+interval '7 days')`, id, s.company, randomTokenHash(s.t), s.actor)
	return id
}

func (s roleSeed) roleOf(id uuid.UUID) string {
	s.t.Helper()
	var role string
	if err := s.pool.QueryRow(context.Background(), `SELECT role FROM stakeholder_invitations WHERE id=$1`, id).Scan(&role); err != nil {
		s.t.Fatal(err)
	}
	return role
}

func TestMigration00071UpReachesVersion71(t *testing.T) {
	db, _, cleanup := isolatedMigrationDB(t)
	defer cleanup()
	gooseDownTo(t, db, 71) // later migrations sit on top
	if version, err := goose.GetDBVersion(db); err != nil || version != 71 {
		t.Fatalf("version=%d: %v", version, err)
	}
}

// A row written before 00071 becomes a stakeholder invitation; the column
// accepts stakeholder and recruiter only, never NULL or owner.
func TestMigration00071RoleConstraint(t *testing.T) {
	db, pool, cleanup := isolatedMigrationDB(t)
	defer cleanup()
	gooseDownTo(t, db, 70) // the row below is written before 00071
	s := newRoleSeed(t, pool)
	before := s.legacyInvitation()
	gooseUpTo(t, db, 71)
	if role := s.roleOf(before); role != "stakeholder" {
		t.Fatalf("existing row role = %q, want stakeholder", role)
	}
	if role := s.roleOf(s.legacyInvitation()); role != "stakeholder" {
		t.Fatalf("default role = %q, want stakeholder", role)
	}
	for _, role := range []string{"owner", "Recruiter", "", "admin"} {
		if _, err := s.invitation(role); err == nil || !strings.Contains(err.Error(), "stakeholder_invitations_role_check") {
			t.Fatalf("%q: %v", role, err)
		}
	}
	if _, err := s.invitation(nil); err == nil || !strings.Contains(err.Error(), "null value") {
		t.Fatalf("NULL role: %v", err)
	}
	for _, role := range []string{"stakeholder", "recruiter"} {
		id, err := s.invitation(role)
		if err != nil {
			t.Fatalf("%s: %v", role, err)
		}
		if got := s.roleOf(id); got != role {
			t.Fatalf("stored %q, want %q", got, role)
		}
	}
}

// A refused Down leaves the column, the roles and goose's version untouched.
func TestMigration00071DownRefusesRecruiterInvitations(t *testing.T) {
	db, pool, cleanup := isolatedMigrationDB(t)
	defer cleanup()
	gooseDownTo(t, db, 71) // later migrations sit on top; Down below targets 00071 itself
	s := newRoleSeed(t, pool)
	s.legacyInvitation()
	id, err := s.invitation("recruiter")
	if err != nil {
		t.Fatal(err)
	}
	err = gooseDownOnce(t, db)
	if err == nil || !strings.Contains(err.Error(), "cannot remove stakeholder invitation roles: recruiter invitations exist") {
		t.Fatalf("Down refusal: %v", err)
	}
	if version, err := goose.GetDBVersion(db); err != nil || version != 71 {
		t.Fatalf("version=%d: %v", version, err)
	}
	if role := s.roleOf(id); role != "recruiter" {
		t.Fatalf("role after refused Down = %q", role)
	}
}

// With stakeholder invitations only, Down drops only the column: the
// invitations stay, and Up restores them as stakeholder invitations.
func TestMigration00071DownAndUpWithoutRecruiterInvitations(t *testing.T) {
	db, pool, cleanup := isolatedMigrationDB(t)
	defer cleanup()
	gooseDownTo(t, db, 71) // later migrations sit on top; Down below targets 00071 itself
	s := newRoleSeed(t, pool)
	kept := s.legacyInvitation()
	if _, err := s.invitation("stakeholder"); err != nil {
		t.Fatal(err)
	}
	if err := gooseDownOnce(t, db); err != nil {
		t.Fatal(err)
	}
	if columnExists(t, pool, "stakeholder_invitations", "role") {
		t.Fatal("Down left stakeholder_invitations.role behind")
	}
	if version, err := goose.GetDBVersion(db); err != nil || version != 70 {
		t.Fatalf("version after Down=%d: %v", version, err)
	}
	var invitations int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM stakeholder_invitations WHERE company_id=$1`, s.company).Scan(&invitations); err != nil || invitations != 2 {
		t.Fatalf("invitations after Down=%d %v", invitations, err)
	}
	gooseUpTo(t, db, 71)
	if role := s.roleOf(kept); role != "stakeholder" {
		t.Fatalf("role after round trip = %q", role)
	}
	if version, err := goose.GetDBVersion(db); err != nil || version != 71 {
		t.Fatalf("version after round trip=%d: %v", version, err)
	}
}
