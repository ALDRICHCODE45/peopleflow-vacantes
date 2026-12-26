//go:build integration

package migrations_test

import (
	"context"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// schema is every column, constraint and index, so that two versions can be compared.
func schema(t *testing.T, pool *pgxpool.Pool) string {
	t.Helper()
	var out string
	if err := pool.QueryRow(context.Background(), `SELECT string_agg(line,E'\n' ORDER BY line) FROM (
 SELECT format('%s.%s %s %s %s',table_name,column_name,data_type,is_nullable,column_default) line FROM information_schema.columns WHERE table_schema='public'
 UNION ALL SELECT format('%s %s %s',conrelid::regclass,conname,pg_get_constraintdef(oid)) FROM pg_constraint WHERE connamespace='public'::regnamespace
 UNION ALL SELECT indexdef FROM pg_indexes WHERE schemaname='public') all_of_it`).Scan(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

// Migrations 00075 to 00083 (client-approval-v1) can be taken back while nobody used them, and leave nothing behind.
func TestMigrationsClientApproval_ThereAndBack(t *testing.T) {
	db, pool, cleanup := isolatedMigrationDB(t)
	defer cleanup()
	gooseDownTo(t, db, 74)
	before := schema(t, pool)
	gooseUpTo(t, db, 83)
	complete := schema(t, pool)
	if before == complete {
		t.Fatal("the comparison sees nothing")
	}
	gooseDownTo(t, db, 74)
	if after := schema(t, pool); after != before {
		t.Errorf("going back left the schema different")
	}
	gooseUpTo(t, db, 83)
	if again := schema(t, pool); again != complete {
		t.Errorf("a second time gives another schema")
	}
}

// 00083 cannot be taken back once somebody chose to move the candidates: they would start to advance on their own.
func TestMigration00083_DownRefusesAChosenSend(t *testing.T) {
	db, pool, cleanup := isolatedMigrationDB(t)
	defer cleanup()
	gooseDownTo(t, db, 83)
	// Only the batch matters here, not the vacancy and the client it belongs to.
	if _, err := pool.Exec(context.Background(), `DO $$ BEGIN
 SET LOCAL session_replication_role = replica;
 INSERT INTO client_batches(id,company_id,vacancy_id,client_id,message,auto_advance,sent_by,content_hash)
 VALUES(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'Hola',false,gen_random_uuid(),decode(repeat('00',32),'hex'));
END $$`); err != nil {
		t.Fatal(err)
	}
	if err := gooseDownOnce(t, db); err == nil || !strings.Contains(err.Error(), "auto_advance") {
		t.Fatalf("down: %v", err)
	}
}

// What a notice needs cannot be taken away while there are notices.
func TestMigration00082_DownRefusesNotices(t *testing.T) {
	db, pool, cleanup := isolatedMigrationDB(t)
	defer cleanup()
	ctx := context.Background()
	gooseDownTo(t, db, 82)
	_, company, actor := seedPrereqs(ctx, t, pool)
	if _, err := pool.Exec(ctx, `INSERT INTO notification_preferences(user_id,company_id,type,channel,enabled,source) VALUES($1,$2,'client_question','email',false,'settings')`, actor, company); err != nil {
		t.Fatal(err)
	}
	if err := gooseDownOnce(t, db); err == nil || !strings.Contains(err.Error(), "notification_preferences rows use") {
		t.Fatalf("down: %v", err)
	}
	var kept bool
	if err := pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM notification_preferences WHERE user_id=$1)`, actor).Scan(&kept); err != nil || !kept {
		t.Fatalf("kept %v, %v", kept, err)
	}
}
