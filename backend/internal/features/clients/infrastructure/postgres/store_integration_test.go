//go:build integration

package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/db/migrations"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditrepositories "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	auditpostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres/audittest"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/clients/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/clients/domain"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
)

const (
	isolatedDSNEnv = "DRAFT_TEST_DATABASE_URL"
	isolatedDBName = "draft_test"
)

var (
	testPoolOnce sync.Once
	testPool     *pgxpool.Pool
	testPoolErr  error
)

func requirePool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv(isolatedDSNEnv)
	if dsn == "" {
		t.Skipf("%s not set; skipping integration test", isolatedDSNEnv)
	}
	testPoolOnce.Do(func() {
		cfg, err := pgxpool.ParseConfig(dsn)
		if err != nil {
			testPoolErr = fmt.Errorf("parse %s: %w", isolatedDSNEnv, err)
			return
		}
		if cfg.ConnConfig.Database != isolatedDBName || !isLoopback(cfg.ConnConfig.Host) {
			testPoolErr = fmt.Errorf("refusing non-isolated: host=%q db=%q", cfg.ConnConfig.Host, cfg.ConnConfig.Database)
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
		defer cancel()
		pool, err := pgxpool.NewWithConfig(ctx, cfg)
		if err != nil {
			testPoolErr = fmt.Errorf("connect: %w", err)
			return
		}
		if err := pool.Ping(ctx); err != nil {
			pool.Close()
			testPoolErr = fmt.Errorf("ping: %w", err)
			return
		}
		if err := applyMigrations(ctx, pool); err != nil {
			pool.Close()
			testPoolErr = fmt.Errorf("migrations: %w", err)
			return
		}
		testPool = pool
	})
	if testPoolErr != nil {
		t.Fatalf("isolated db: %v", testPoolErr)
	}
	return testPool
}

func isLoopback(host string) bool {
	switch host {
	case "localhost", "127.0.0.1", "::1", "[::1]":
		return true
	}
	return false
}

func applyMigrations(ctx context.Context, pool *pgxpool.Pool) error {
	sqlDB := stdlib.OpenDBFromPool(pool)
	defer sqlDB.Close()
	goose.SetBaseFS(migrations.MigrationsFS)
	if err := goose.SetDialect("postgres"); err != nil {
		return err
	}
	return goose.UpContext(ctx, sqlDB, ".")
}

type principal struct {
	companyID uuid.UUID
	ownerID   uuid.UUID
}

func newPrincipal(t *testing.T, pool *pgxpool.Pool) principal {
	t.Helper()
	p := principal{companyID: insertCompany(t, pool), ownerID: insertUser(t, pool)}
	insertMembership(t, pool, p.companyID, p.ownerID, "owner")
	registerCleanup(t, pool, p.companyID, p.ownerID)
	return p
}

func insertCompany(t *testing.T, pool *pgxpool.Pool) uuid.UUID {
	t.Helper()
	id := uuid.Must(uuid.NewV7())
	if _, err := pool.Exec(context.Background(),
		`INSERT INTO companies (id, name, rfc, industry_id, status) VALUES ($1, $2, $3, 'technology', 'active')`,
		id, "Test "+id.String(), strings.ToUpper(strings.ReplaceAll(id.String(), "-", "")),
	); err != nil {
		t.Fatalf("insert company: %v", err)
	}
	return id
}

func insertUser(t *testing.T, pool *pgxpool.Pool) uuid.UUID {
	t.Helper()
	id := uuid.Must(uuid.NewV7())
	if _, err := pool.Exec(context.Background(),
		`INSERT INTO users (id, cognito_sub, email, full_name, user_type) VALUES ($1, $2, $3, 'Test User', 'recruiter')`,
		id, "sub-"+id.String(), "test-"+id.String()+"@example.test",
	); err != nil {
		t.Fatalf("insert user: %v", err)
	}
	return id
}

func insertMembership(t *testing.T, pool *pgxpool.Pool, companyID, userID uuid.UUID, role string) {
	t.Helper()
	if _, err := pool.Exec(context.Background(),
		`INSERT INTO company_members (id, user_id, company_id, role) VALUES ($1, $2, $3, $4)`,
		uuid.Must(uuid.NewV7()), userID, companyID, role,
	); err != nil {
		t.Fatalf("insert membership: %v", err)
	}
}

func insertRequester(t *testing.T, pool *pgxpool.Pool, companyID uuid.UUID, kind, name string) uuid.UUID {
	t.Helper()
	id := uuid.Must(uuid.NewV7())
	if _, err := pool.Exec(context.Background(),
		`INSERT INTO job_draft_requesters (id, company_id, kind, name, name_key, normalization_version) VALUES ($1, $2, $3, $4, $5, 1)`,
		id, companyID, kind, name, strings.ToUpper(name),
	); err != nil {
		t.Fatalf("insert requester: %v", err)
	}
	return id
}

func registerCleanup(t *testing.T, pool *pgxpool.Pool, companyID uuid.UUID, userIDs ...uuid.UUID) {
	t.Helper()
	t.Cleanup(func() {
		ctx := context.Background()
		if err := audittest.Delete(ctx, pool,
			`DELETE FROM audit_events WHERE company_id = $1`, companyID); err != nil {
			t.Errorf("audit cleanup: %v", err)
		}
		for _, q := range []string{
			`DELETE FROM client_contacts WHERE company_id = $1`,
			`DELETE FROM clients WHERE company_id = $1`,
			`DELETE FROM job_draft_requesters WHERE company_id = $1`,
			`DELETE FROM company_members WHERE company_id = $1`,
			`DELETE FROM companies WHERE id = $1`,
		} {
			if _, err := pool.Exec(ctx, q, companyID); err != nil {
				t.Errorf("cleanup (%s): %v", q, err)
			}
		}
		for _, uid := range userIDs {
			pool.Exec(ctx, `DELETE FROM users WHERE id = $1`, uid)
		}
	})
}

func newStore(t *testing.T, pool *pgxpool.Pool) *Store {
	t.Helper()
	return NewStore(pool, mustAuditRepo())
}

func mustAuditRepo() auditrepositories.AuditEventRepository {
	return auditpostgres.NewAuditEventRepository()
}

func countRows(t *testing.T, pool *pgxpool.Pool, query string, args ...any) int {
	t.Helper()
	var n int
	if err := pool.QueryRow(context.Background(), query, args...).Scan(&n); err != nil {
		t.Fatalf("count (%s): %v", query, err)
	}
	return n
}

func auditCount(t *testing.T, pool *pgxpool.Pool, entityID uuid.UUID, eventType string) int {
	t.Helper()
	return countRows(t, pool,
		`SELECT count(*) FROM audit_events WHERE entity_id = $1 AND event_type = $2`,
		entityID, eventType)
}

func strPtr(s string) *string { return &s }

// === Tests ===

func TestCreateContact_PersistsContactAndAudit(t *testing.T) {
	pool := requirePool(t)
	store := newStore(t, pool)
	p := newPrincipal(t, pool)
	reqID := insertRequester(t, pool, p.companyID, "client", "ACME")
	ctx := context.Background()

	contact, err := store.CreateContact(ctx, p.companyID, reqID, p.ownerID, domain.CreateContactInput{
		FullName: "Ana García", Email: "ana@acme.com", CanDecide: true,
	})
	if err != nil {
		t.Fatalf("CreateContact: %v", err)
	}
	if contact.FullName != "Ana García" || contact.Email != "ana@acme.com" || !contact.CanDecide {
		t.Errorf("unexpected contact: %+v", contact)
	}
	if contact.ClientID != reqID {
		t.Errorf("clientID = %s, want %s", contact.ClientID, reqID)
	}

	if got := auditCount(t, pool, reqID, entities.EventClientCreated); got != 1 {
		t.Errorf("ClientCreated audit = %d, want 1", got)
	}
	if got := auditCount(t, pool, contact.ID, entities.EventClientContactCreated); got != 1 {
		t.Errorf("ContactCreated audit = %d, want 1", got)
	}

	// Second contact: no duplicate ClientCreated.
	c2, err := store.CreateContact(ctx, p.companyID, reqID, p.ownerID, domain.CreateContactInput{
		FullName: "Bob", Email: "bob@acme.com", CanDecide: false,
	})
	if err != nil {
		t.Fatalf("second CreateContact: %v", err)
	}
	if got := auditCount(t, pool, reqID, entities.EventClientCreated); got != 1 {
		t.Errorf("ClientCreated audit after 2nd = %d, want still 1", got)
	}
	if got := auditCount(t, pool, c2.ID, entities.EventClientContactCreated); got != 1 {
		t.Errorf("2nd ContactCreated audit = %d, want 1", got)
	}
}

func TestCreateContact_EmailDuplicate(t *testing.T) {
	pool := requirePool(t)
	store := newStore(t, pool)
	p := newPrincipal(t, pool)
	reqID := insertRequester(t, pool, p.companyID, "client", "Dup Corp")

	_, err := store.CreateContact(context.Background(), p.companyID, reqID, p.ownerID, domain.CreateContactInput{
		FullName: "Ana", Email: "dup@test.com", CanDecide: true,
	})
	if err != nil {
		t.Fatalf("first: %v", err)
	}

	_, err = store.CreateContact(context.Background(), p.companyID, reqID, p.ownerID, domain.CreateContactInput{
		FullName: "Bob", Email: "DUP@TEST.COM", CanDecide: true,
	})
	if !errors.Is(err, domain.ErrEmailDuplicate) {
		t.Fatalf("want ErrEmailDuplicate, got %v", err)
	}
}

func TestCreateContact_EmailFreedAfterDisable(t *testing.T) {
	pool := requirePool(t)
	store := newStore(t, pool)
	p := newPrincipal(t, pool)
	reqID := insertRequester(t, pool, p.companyID, "client", "Free Corp")
	ctx := context.Background()

	c1, err := store.CreateContact(ctx, p.companyID, reqID, p.ownerID, domain.CreateContactInput{
		FullName: "Ana", Email: "reuse@test.com", CanDecide: true,
	})
	if err != nil {
		t.Fatalf("first: %v", err)
	}
	if err := store.DisableContact(ctx, p.companyID, reqID, c1.ID, p.ownerID); err != nil {
		t.Fatalf("disable: %v", err)
	}

	c2, err := store.CreateContact(ctx, p.companyID, reqID, p.ownerID, domain.CreateContactInput{
		FullName: "Bob", Email: "reuse@test.com", CanDecide: true,
	})
	if err != nil {
		t.Fatalf("re-create after disable: %v", err)
	}
	if c2.ID == c1.ID {
		t.Error("new contact must be a different row")
	}
}

func TestSameEmailOnAnotherClient(t *testing.T) {
	pool := requirePool(t)
	store := newStore(t, pool)
	p := newPrincipal(t, pool)
	r1 := insertRequester(t, pool, p.companyID, "client", "Client A")
	r2 := insertRequester(t, pool, p.companyID, "client", "Client B")
	ctx := context.Background()

	_, err := store.CreateContact(ctx, p.companyID, r1, p.ownerID, domain.CreateContactInput{
		FullName: "Ana", Email: "shared@test.com", CanDecide: true,
	})
	if err != nil {
		t.Fatalf("first: %v", err)
	}

	_, err = store.CreateContact(ctx, p.companyID, r2, p.ownerID, domain.CreateContactInput{
		FullName: "Ana Clone", Email: "shared@test.com", CanDecide: true,
	})
	if err != nil {
		t.Fatal("same email on another client should succeed")
	}
}

func TestListClients_Pagination(t *testing.T) {
	pool := requirePool(t)
	store := newStore(t, pool)
	p := newPrincipal(t, pool)
	ctx := context.Background()

	for _, name := range []string{"Alpha", "Beta", "Gamma", "Delta", "Epsilon"} {
		insertRequester(t, pool, p.companyID, "client", name)
	}

	page1, err := store.ListClients(ctx, p.companyID, application.ListClientsRequest{Limit: 3})
	if err != nil {
		t.Fatalf("page1: %v", err)
	}
	if len(page1.Items) != 3 || page1.NextCursor == "" {
		t.Fatalf("page1: items=%d cursor=%q", len(page1.Items), page1.NextCursor)
	}

	nameKey, id, err := DecodeCursor(page1.NextCursor)
	if err != nil {
		t.Fatalf("decode cursor: %v", err)
	}
	page2, err := store.ListClients(ctx, p.companyID, application.ListClientsRequest{
		Limit: 3, AfterNameKey: nameKey, AfterID: id,
	})
	if err != nil {
		t.Fatalf("page2: %v", err)
	}
	if len(page2.Items) != 2 {
		t.Fatalf("page2: items=%d, want 2", len(page2.Items))
	}

	all := append(page1.Items, page2.Items...)
	seen := map[string]bool{}
	for _, item := range all {
		if seen[item.Name] {
			t.Errorf("duplicate: %s", item.Name)
		}
		seen[item.Name] = true
	}
	if len(seen) != 5 {
		t.Errorf("visited %d, want 5", len(seen))
	}
}

func TestListClients_BothRequesterKinds(t *testing.T) {
	pool := requirePool(t)
	store := newStore(t, pool)
	p := newPrincipal(t, pool)

	insertRequester(t, pool, p.companyID, "client", "ExtCorp")
	insertRequester(t, pool, p.companyID, "internal_area", "Sales")

	page, err := store.ListClients(context.Background(), p.companyID, application.ListClientsRequest{Limit: 50})
	if err != nil {
		t.Fatal(err)
	}
	kinds := map[string]bool{}
	for _, item := range page.Items {
		kinds[item.Kind] = true
	}
	if !kinds["client"] || !kinds["internal_area"] {
		t.Errorf("both kinds must be listed, got %v", kinds)
	}
}

func TestListClients_RequestersWithoutClientsRow(t *testing.T) {
	pool := requirePool(t)
	store := newStore(t, pool)
	p := newPrincipal(t, pool)

	insertRequester(t, pool, p.companyID, "client", "NeverUsed")

	page, err := store.ListClients(context.Background(), p.companyID, application.ListClientsRequest{Limit: 50})
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, item := range page.Items {
		if item.Name == "NeverUsed" {
			found = true
			if item.ActiveContacts != 0 {
				t.Errorf("active_contacts = %d, want 0 for requester without clients row", item.ActiveContacts)
			}
		}
	}
	if !found {
		t.Error("requester without clients row must still appear in list")
	}
}

func TestDisableContact_Idempotent(t *testing.T) {
	pool := requirePool(t)
	store := newStore(t, pool)
	p := newPrincipal(t, pool)
	reqID := insertRequester(t, pool, p.companyID, "client", "IdempCorp")
	ctx := context.Background()

	c, err := store.CreateContact(ctx, p.companyID, reqID, p.ownerID, domain.CreateContactInput{
		FullName: "Ana", Email: "idemp@test.com", CanDecide: true,
	})
	if err != nil {
		t.Fatal(err)
	}

	if err := store.DisableContact(ctx, p.companyID, reqID, c.ID, p.ownerID); err != nil {
		t.Fatalf("first disable: %v", err)
	}
	if err := store.DisableContact(ctx, p.companyID, reqID, c.ID, p.ownerID); err != nil {
		t.Fatalf("second disable (idempotent): %v", err)
	}

	if got := auditCount(t, pool, c.ID, entities.EventClientContactDisabled); got != 1 {
		t.Errorf("disable audit = %d, want exactly 1", got)
	}
}

func TestUpdateContact_NoChangeNoAudit(t *testing.T) {
	pool := requirePool(t)
	store := newStore(t, pool)
	p := newPrincipal(t, pool)
	reqID := insertRequester(t, pool, p.companyID, "client", "NoChg")
	ctx := context.Background()

	c, err := store.CreateContact(ctx, p.companyID, reqID, p.ownerID, domain.CreateContactInput{
		FullName: "Ana", Email: "nochg@test.com", Phone: strPtr("+521"), CanDecide: true,
	})
	if err != nil {
		t.Fatal(err)
	}

	_, err = store.UpdateContact(ctx, p.companyID, reqID, c.ID, p.ownerID, domain.UpdateContactInput{
		FullName: "Ana", Phone: strPtr("+521"), CanDecide: true,
	})
	if err != nil {
		t.Fatalf("no-op update: %v", err)
	}

	if got := auditCount(t, pool, c.ID, entities.EventClientContactUpdated); got != 0 {
		t.Errorf("update audit = %d, want 0 for no-op update", got)
	}
}

func TestUpdateContact_OnlyChangedFields(t *testing.T) {
	pool := requirePool(t)
	store := newStore(t, pool)
	p := newPrincipal(t, pool)
	reqID := insertRequester(t, pool, p.companyID, "client", "ChgCorp")
	ctx := context.Background()

	c, err := store.CreateContact(ctx, p.companyID, reqID, p.ownerID, domain.CreateContactInput{
		FullName: "Ana", Email: "chg@test.com", CanDecide: true,
	})
	if err != nil {
		t.Fatal(err)
	}

	_, err = store.UpdateContact(ctx, p.companyID, reqID, c.ID, p.ownerID, domain.UpdateContactInput{
		FullName: "Ana Updated", CanDecide: true,
	})
	if err != nil {
		t.Fatal(err)
	}

	var meta string
	if err := pool.QueryRow(ctx,
		`SELECT metadata->>'field_changed' FROM audit_events WHERE entity_id = $1 AND event_type = $2 ORDER BY occurred_at DESC LIMIT 1`,
		c.ID, entities.EventClientContactUpdated,
	).Scan(&meta); err != nil {
		t.Fatalf("read audit metadata: %v", err)
	}
	if meta != "full_name" {
		t.Errorf("field_changed = %q, want 'full_name'", meta)
	}
}

func TestCrossCompany_NotFound(t *testing.T) {
	pool := requirePool(t)
	store := newStore(t, pool)
	a := newPrincipal(t, pool)
	b := newPrincipal(t, pool)
	reqA := insertRequester(t, pool, a.companyID, "client", "CompA")
	ctx := context.Background()

	cA, err := store.CreateContact(ctx, a.companyID, reqA, a.ownerID, domain.CreateContactInput{
		FullName: "Ana", Email: "cross@test.com", CanDecide: true,
	})
	if err != nil {
		t.Fatal(err)
	}

	// GetClient
	_, err = store.GetClient(ctx, b.companyID, reqA)
	if !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("GetClient cross-company: want ErrNotFound, got %v", err)
	}

	// ListContacts
	_, err = store.ListContacts(ctx, b.companyID, reqA)
	if !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("ListContacts cross-company: want ErrNotFound, got %v", err)
	}

	// CreateContact on other company's requester
	_, err = store.CreateContact(ctx, b.companyID, reqA, b.ownerID, domain.CreateContactInput{
		FullName: "Eve", Email: "eve@test.com", CanDecide: true,
	})
	if !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("CreateContact cross-company: want ErrNotFound, got %v", err)
	}

	// UpdateContact
	_, err = store.UpdateContact(ctx, b.companyID, reqA, cA.ID, b.ownerID, domain.UpdateContactInput{
		FullName: "Eve", CanDecide: true,
	})
	if !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("UpdateContact cross-company: want ErrNotFound, got %v", err)
	}

	// DisableContact
	err = store.DisableContact(ctx, b.companyID, reqA, cA.ID, b.ownerID)
	if !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("DisableContact cross-company: want ErrNotFound, got %v", err)
	}

	// Verify nothing was written by cross-company attempts.
	if got := countRows(t, pool, `SELECT count(*) FROM audit_events WHERE company_id = $1`, b.companyID); got != 0 {
		t.Errorf("cross-company audit rows = %d, want 0", got)
	}
}

func TestConcurrentCreate_SameEmail_ExactlyOneContact(t *testing.T) {
	pool := requirePool(t)
	store := newStore(t, pool)
	p := newPrincipal(t, pool)
	reqID := insertRequester(t, pool, p.companyID, "client", "ConcCorp")
	ctx := context.Background()

	const workers = 8
	var wg sync.WaitGroup
	results := make(chan error, workers)
	for range workers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := store.CreateContact(ctx, p.companyID, reqID, p.ownerID, domain.CreateContactInput{
				FullName: "Ana", Email: "conc@test.com", CanDecide: true,
			})
			results <- err
		}()
	}
	wg.Wait()
	close(results)

	created, dups := 0, 0
	for err := range results {
		switch {
		case err == nil:
			created++
		case errors.Is(err, domain.ErrEmailDuplicate):
			dups++
		default:
			t.Errorf("unexpected error: %v", err)
		}
	}
	if created != 1 || dups != workers-1 {
		t.Errorf("created=%d dups=%d, want 1/%d", created, dups, workers-1)
	}

	contactCount := countRows(t, pool, `SELECT count(*) FROM client_contacts WHERE client_id = $1`, reqID)
	if contactCount != 1 {
		t.Errorf("contact rows = %d, want 1", contactCount)
	}
	if got := auditCount(t, pool, reqID, entities.EventClientCreated); got != 1 {
		t.Errorf("ClientCreated audit = %d, want 1", got)
	}
	auditContactCreated := countRows(t, pool,
		`SELECT count(*) FROM audit_events WHERE event_type = $1 AND company_id = $2`,
		entities.EventClientContactCreated, p.companyID)
	if auditContactCreated != 1 {
		t.Errorf("ContactCreated audit = %d, want 1", auditContactCreated)
	}
}

func TestClientRequesterCompanyFK(t *testing.T) {
	pool := requirePool(t)
	a := newPrincipal(t, pool)
	b := newPrincipal(t, pool)
	reqA := insertRequester(t, pool, a.companyID, "client", "FK Corp")

	// Direct insert of a clients row with company B but requester of company A must fail.
	_, err := pool.Exec(context.Background(),
		`INSERT INTO clients (requester_id, company_id) VALUES ($1, $2)`,
		reqA, b.companyID,
	)
	if err == nil {
		t.Fatal("expected FK violation for cross-company clients insert")
	}
}

func TestRollbackOnAuditFailure(t *testing.T) {
	pool := requirePool(t)
	p := newPrincipal(t, pool)
	reqID := insertRequester(t, pool, p.companyID, "client", "RollbackCorp")
	ctx := context.Background()

	failingRepo := &failAuditRepo{}
	store := NewStore(pool, failingRepo)

	_, err := store.CreateContact(ctx, p.companyID, reqID, p.ownerID, domain.CreateContactInput{
		FullName: "Ana", Email: "rollback@test.com", CanDecide: true,
	})
	if err == nil {
		t.Fatal("expected error from failing audit repo")
	}

	// Verify nothing was committed.
	contactCount := countRows(t, pool, `SELECT count(*) FROM client_contacts WHERE company_id = $1`, p.companyID)
	if contactCount != 0 {
		t.Errorf("contact rows = %d, want 0 (rollback)", contactCount)
	}
	clientCount := countRows(t, pool, `SELECT count(*) FROM clients WHERE company_id = $1`, p.companyID)
	if clientCount != 0 {
		t.Errorf("client rows = %d, want 0 (rollback)", clientCount)
	}
}

type failAuditRepo struct{}

func (r *failAuditRepo) Append(_ context.Context, _ pgx.Tx, _ entities.AuditEvent) error {
	return fmt.Errorf("simulated audit failure")
}

func TestMigration_UpDownUp(t *testing.T) {
	pool := requirePool(t)
	sqlDB := stdlib.OpenDBFromPool(pool)
	defer sqlDB.Close()

	goose.SetBaseFS(migrations.MigrationsFS)
	goose.SetDialect("postgres")

	// Down from 75.
	if err := goose.DownTo(sqlDB, ".", 74); err != nil {
		t.Fatalf("down to 74: %v", err)
	}

	// Up again.
	if err := goose.UpContext(context.Background(), sqlDB, "."); err != nil {
		t.Fatalf("re-up: %v", err)
	}
}

func TestContactPathMismatch_NotFound(t *testing.T) {
	pool := requirePool(t)
	store := newStore(t, pool)
	p := newPrincipal(t, pool)
	r1 := insertRequester(t, pool, p.companyID, "client", "Path1")
	r2 := insertRequester(t, pool, p.companyID, "client", "Path2")
	ctx := context.Background()

	c1, err := store.CreateContact(ctx, p.companyID, r1, p.ownerID, domain.CreateContactInput{
		FullName: "Ana", Email: "path@test.com", CanDecide: true,
	})
	if err != nil {
		t.Fatal(err)
	}

	// Update through wrong client path.
	_, err = store.UpdateContact(ctx, p.companyID, r2, c1.ID, p.ownerID, domain.UpdateContactInput{
		FullName: "Evil", CanDecide: true,
	})
	if !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("update through wrong client: want ErrNotFound, got %v", err)
	}

	// Disable through wrong client path.
	err = store.DisableContact(ctx, p.companyID, r2, c1.ID, p.ownerID)
	if !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("disable through wrong client: want ErrNotFound, got %v", err)
	}

	// Verify contact unchanged.
	contacts, _ := store.ListContacts(ctx, p.companyID, r1)
	if len(contacts) != 1 || contacts[0].FullName != "Ana" {
		t.Error("contact should be unchanged after cross-path attempts")
	}
}

func TestValuesStoredTrimmed(t *testing.T) {
	pool := requirePool(t)
	store := newStore(t, pool)
	p := newPrincipal(t, pool)
	reqID := insertRequester(t, pool, p.companyID, "client", "TrimCorp")
	ctx := context.Background()

	c, err := store.CreateContact(ctx, p.companyID, reqID, p.ownerID, domain.CreateContactInput{
		FullName: "  Ana  García  ", Email: "  ANA@TEST.COM  ", Phone: strPtr("  +521  "), CanDecide: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if c.FullName != "Ana García" {
		t.Errorf("full_name = %q, want trimmed", c.FullName)
	}
	if c.Email != "ANA@TEST.COM" {
		t.Errorf("email = %q, want trimmed (not lowered)", c.Email)
	}
	if c.Phone == nil || *c.Phone != "+521" {
		t.Errorf("phone = %v, want trimmed", c.Phone)
	}

	// Email normalized column should be lowercase.
	var emailNorm string
	pool.QueryRow(ctx, `SELECT email_normalized FROM client_contacts WHERE id = $1`, c.ID).Scan(&emailNorm)
	if emailNorm != "ana@test.com" {
		t.Errorf("email_normalized = %q, want lowercased", emailNorm)
	}
}

// Writes re-check the actor inside their transaction: the request's gates ran before it.
func TestWrites_RecheckActorAndCompany(t *testing.T) {
	pool := requirePool(t)
	ctx := context.Background()
	input := domain.CreateContactInput{FullName: "Ana", Email: "ana@test.com", CanDecide: true}
	for _, tc := range []struct {
		name     string
		sabotage string
		want     error
	}{
		{"deleted user", `UPDATE users SET deleted_at = now() WHERE id = $2 AND $1::uuid IS NOT NULL`, domain.ErrUnauthenticated},
		{"deleted company", `UPDATE companies SET deleted_at = now() WHERE id = $1 AND $2::uuid IS NOT NULL`, domain.ErrCompanyInactive},
		{"suspended company", `UPDATE companies SET status = 'suspended' WHERE id = $1 AND $2::uuid IS NOT NULL`, domain.ErrCompanyNotActive},
		{"removed member", `DELETE FROM company_members WHERE company_id = $1 AND user_id = $2`, domain.ErrForbidden},
		{"now a stakeholder", `UPDATE company_members SET role = 'stakeholder' WHERE company_id = $1 AND user_id = $2`, domain.ErrForbidden},
	} {
		t.Run(tc.name, func(t *testing.T) {
			p := newPrincipal(t, pool)
			store := newStore(t, pool)
			client := insertRequester(t, pool, p.companyID, "client", "Acme")
			contact, err := store.CreateContact(ctx, p.companyID, client, p.ownerID, input)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := pool.Exec(ctx, tc.sabotage, p.companyID, p.ownerID); err != nil {
				t.Fatal(err)
			}
			second := input
			second.Email = "otra@test.com"
			if _, err := store.CreateContact(ctx, p.companyID, client, p.ownerID, second); !errors.Is(err, tc.want) {
				t.Errorf("create: %v, want %v", err, tc.want)
			}
			if _, err := store.UpdateContact(ctx, p.companyID, client, contact.ID, p.ownerID, domain.UpdateContactInput{FullName: "Otra", CanDecide: false}); !errors.Is(err, tc.want) {
				t.Errorf("update: %v, want %v", err, tc.want)
			}
			if err := store.DisableContact(ctx, p.companyID, client, contact.ID, p.ownerID); !errors.Is(err, tc.want) {
				t.Errorf("disable: %v, want %v", err, tc.want)
			}
			if n := countRows(t, pool, `SELECT count(*) FROM client_contacts WHERE company_id = $1 AND full_name = 'Ana' AND can_decide AND disabled_at IS NULL`, p.companyID); n != 1 {
				t.Errorf("untouched contacts = %d, want 1", n)
			}
			if n := countRows(t, pool, `SELECT count(*) FROM audit_events WHERE company_id = $1`, p.companyID); n != 2 {
				t.Errorf("audit events = %d, want the 2 of the first create", n)
			}
		})
	}
}
