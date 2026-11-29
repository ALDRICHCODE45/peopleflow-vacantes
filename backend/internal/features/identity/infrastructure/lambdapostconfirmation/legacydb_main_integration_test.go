//go:build integration

package lambdapostconfirmation

import (
	"os"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/testsupport/legacydb"
)

// TestMain gives this package's legacy DATABASE_URL tests a private, fully
// migrated database derived from DRAFT_TEST_DATABASE_URL (dropped afterwards),
// so they never share state with other packages or reach the dev database.
func TestMain(m *testing.M) { os.Exit(legacydb.Main(m)) }
