//go:build integration

package migrations_test

import (
	"context"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/pressly/goose/v3"
)

func TestMigration00085DownGuard(t *testing.T) {
	db, pool, cleanup := isolatedMigrationDB(t)
	defer cleanup()
	gooseDownTo(t, db, 85)
	ctx := context.Background()

	candidate, recruiter, company := uuid.New(), uuid.New(), uuid.New()
	vacancy, cv, stage := uuid.New(), uuid.New(), uuid.New()
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec: %v\n%s", err, q)
		}
	}
	exec(`INSERT INTO users(id,cognito_sub,email,full_name,user_type) VALUES($1,$2,$3,'Candidate','candidate'),($4,$5,$6,'Recruiter','recruiter')`, candidate, uuid.NewString(), uuid.NewString()+"@t", recruiter, uuid.NewString(), uuid.NewString()+"@t")
	exec(`INSERT INTO companies(id,name,rfc,industry_id,status) VALUES($1,'Co',$2,'technology','active')`, company, uuid.NewString())
	exec(`INSERT INTO job_drafts(id,company_id,created_by,fields) VALUES($1,$2,$3,$4)`, vacancy, company, recruiter, []byte(`{}`))
	exec(`INSERT INTO vacancy_processes(id,company_id,status,published_at,published_by) VALUES($1,$2,'published',now(),$3)`, vacancy, company, recruiter)
	exec(`INSERT INTO candidate_cv_versions(id,candidate_id,storage_key,size,content_type) VALUES($1,$2,$3,100,'application/pdf')`, cv, candidate, strings.ReplaceAll(uuid.NewString()+uuid.NewString(), "-", ""))

	pid := uuid.New()
	exec(`INSERT INTO process_participations(id,process_id,candidate_id,stage_id,cv_version_id,questions_snapshot,answers_snapshot,source,origin_channel,expected_salary_amount,expected_salary_currency,expected_salary_period,expected_salary_basis) VALUES($1,$2,$3,$4,$5,'[]','[]','organic','portal',32000,'MXN','monthly','net')`, pid, vacancy, candidate, stage, cv)

	if err := goose.Down(db, "."); err == nil || !strings.Contains(err.Error(), "rows with data exist") {
		t.Fatalf("down should refuse while participation salary data exists, got: %v", err)
	}

	exec(`UPDATE process_participations SET expected_salary_amount=NULL,expected_salary_currency=NULL,expected_salary_period=NULL,expected_salary_basis=NULL WHERE id=$1`, pid)

	exec(`INSERT INTO candidate_profiles(user_id,salary_currency,expected_salary_basis) VALUES($1,'MXN','net') ON CONFLICT(user_id) DO UPDATE SET expected_salary_basis='net'`, candidate)

	if err := goose.Down(db, "."); err == nil || !strings.Contains(err.Error(), "rows with data exist") {
		t.Fatalf("down should refuse while profile basis data exists, got: %v", err)
	}

	exec(`UPDATE candidate_profiles SET expected_salary_basis=NULL WHERE user_id=$1`, candidate)

	if err := goose.Down(db, "."); err != nil {
		t.Fatalf("down with no data should succeed: %v", err)
	}

	var exists bool
	pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_name='process_participations' AND column_name='expected_salary_amount')`).Scan(&exists)
	if exists {
		t.Fatal("columns should be dropped after down")
	}
}

func TestMigration00085AllOrNoneAndValueChecks(t *testing.T) {
	_, pool, cleanup := isolatedMigrationDB(t)
	defer cleanup()
	ctx := context.Background()

	candidate, recruiter, company := uuid.New(), uuid.New(), uuid.New()
	vacancy, cv, stage := uuid.New(), uuid.New(), uuid.New()
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec: %v", err)
		}
	}
	exec(`INSERT INTO users(id,cognito_sub,email,full_name,user_type) VALUES($1,$2,$3,'Candidate','candidate'),($4,$5,$6,'Recruiter','recruiter')`, candidate, uuid.NewString(), uuid.NewString()+"@t", recruiter, uuid.NewString(), uuid.NewString()+"@t")
	exec(`INSERT INTO companies(id,name,rfc,industry_id,status) VALUES($1,'Co',$2,'technology','active')`, company, uuid.NewString())
	exec(`INSERT INTO job_drafts(id,company_id,created_by,fields) VALUES($1,$2,$3,$4)`, vacancy, company, recruiter, []byte(`{}`))
	exec(`INSERT INTO vacancy_processes(id,company_id,status,published_at,published_by) VALUES($1,$2,'published',now(),$3)`, vacancy, company, recruiter)
	exec(`INSERT INTO candidate_cv_versions(id,candidate_id,storage_key,size,content_type) VALUES($1,$2,$3,100,'application/pdf')`, cv, candidate, strings.ReplaceAll(uuid.NewString()+uuid.NewString(), "-", ""))

	newCandidate := func() (uuid.UUID, uuid.UUID) {
		c := uuid.New()
		pool.Exec(ctx, `INSERT INTO users(id,cognito_sub,email,full_name,user_type) VALUES($1,$2,$3,'C','candidate')`, c, uuid.NewString(), uuid.NewString()+"@t")
		cv := uuid.New()
		pool.Exec(ctx, `INSERT INTO candidate_cv_versions(id,candidate_id,storage_key,size,content_type) VALUES($1,$2,$3,100,'application/pdf')`, cv, c, strings.ReplaceAll(uuid.NewString()+uuid.NewString(), "-", ""))
		return c, cv
	}
	tryInsert := func(amount int, currency, period, basis string) error {
		c, cv := newCandidate()
		_, err := pool.Exec(ctx, `INSERT INTO process_participations(id,process_id,candidate_id,stage_id,cv_version_id,questions_snapshot,answers_snapshot,source,origin_channel,expected_salary_amount,expected_salary_currency,expected_salary_period,expected_salary_basis) VALUES($1,$2,$3,$4,$5,'[]','[]','organic','portal',$6,$7,$8,$9)`, uuid.New(), vacancy, c, stage, cv, amount, currency, period, basis)
		return err
	}

	// Partial: only amount → all-or-none CHECK
	pc, pcv := newCandidate()
	_, err := pool.Exec(ctx, `INSERT INTO process_participations(id,process_id,candidate_id,stage_id,cv_version_id,questions_snapshot,answers_snapshot,source,origin_channel,expected_salary_amount) VALUES($1,$2,$3,$4,$5,'[]','[]','organic','portal',32000)`, uuid.New(), vacancy, pc, stage, pcv)
	if err == nil {
		t.Fatal("partial salary should violate all-or-none CHECK")
	}

	// Valid
	if err := tryInsert(32000, "MXN", "monthly", "net"); err != nil {
		t.Fatalf("valid salary rejected: %v", err)
	}
	if err := tryInsert(1, "USD", "annual", "gross"); err != nil {
		t.Fatalf("boundary salary rejected: %v", err)
	}
	if err := tryInsert(100000000, "MXN", "monthly", "net"); err != nil {
		t.Fatalf("max salary rejected: %v", err)
	}

	// Invalid
	if err := tryInsert(0, "MXN", "monthly", "net"); err == nil {
		t.Fatal("zero amount should be rejected")
	}
	if err := tryInsert(100000001, "MXN", "monthly", "net"); err == nil {
		t.Fatal("over-max amount should be rejected")
	}
	if err := tryInsert(32000, "EUR", "monthly", "net"); err == nil {
		t.Fatal("EUR should be rejected")
	}
	if err := tryInsert(32000, "MXN", "weekly", "net"); err == nil {
		t.Fatal("weekly should be rejected")
	}
	if err := tryInsert(32000, "MXN", "monthly", "before_taxes"); err == nil {
		t.Fatal("before_taxes should be rejected")
	}

	// Profile basis
	exec(`INSERT INTO candidate_profiles(user_id,salary_currency,expected_salary_basis) VALUES($1,'MXN','net') ON CONFLICT(user_id) DO UPDATE SET expected_salary_basis='net'`, candidate)
	exec(`UPDATE candidate_profiles SET expected_salary_basis='gross' WHERE user_id=$1`, candidate)
	_, err = pool.Exec(ctx, `UPDATE candidate_profiles SET expected_salary_basis='before_taxes' WHERE user_id=$1`, candidate)
	if err == nil {
		t.Fatal("before_taxes should be rejected on candidate_profiles")
	}
}
