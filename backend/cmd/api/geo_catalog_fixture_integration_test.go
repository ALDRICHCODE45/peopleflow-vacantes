//go:build integration

package main

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// draftFlowSeedGeoCatalog makes the minimal geography catalog rows the flow
// fixtures reference (countries MX/US/CO, MX states 09/14 and their
// municipalities 09002/14039) present in the disposable test database, so a
// test no longer depends on an earlier test (or a manual geo-import) having
// seeded them. Rows are inserted idempotently and deliberately left in place:
// they are reference data that every real environment imports, other tests
// insert the same rows with ON CONFLICT DO NOTHING (and delete only what they
// themselves inserted), and deleting them here could violate FKs held by
// fixtures that are cleaned up later in LIFO order.
func draftFlowSeedGeoCatalog(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()
	ctx := context.Background()
	for _, q := range []string{
		`INSERT INTO geo_countries(code,name_es,name_en) VALUES('MX','México','Mexico'),('US','Estados Unidos','United States'),('CO','Colombia','Colombia') ON CONFLICT DO NOTHING`,
		`INSERT INTO geo_states(country_code,code,name,abbreviation) VALUES('MX','09','Ciudad de México','CDMX'),('MX','14','Jalisco','Jal.') ON CONFLICT DO NOTHING`,
		`INSERT INTO geo_municipalities(country_code,state_code,code,name) VALUES('MX','09','09002','Azcapotzalco'),('MX','14','14039','Guadalajara') ON CONFLICT DO NOTHING`,
	} {
		if _, err := pool.Exec(ctx, q); err != nil {
			t.Fatalf("seed geo catalog fixture: %v", err)
		}
	}
}
