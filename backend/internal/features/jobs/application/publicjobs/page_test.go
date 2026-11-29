package publicjobs

import (
	"context"
	"errors"
	"net/url"
	"testing"
	"time"

	"github.com/google/uuid"
)

// public-jobs-page-pagination S1-S3: page is a strict integer >= 1, single,
// exclusive with cursor, capped at ceil(DefaultTotalCap/limit) with the
// received limit.
func TestParseQueryPage(t *testing.T) {
	for raw, want := range map[string]struct{ page, limit int }{
		"":                       {0, 20},
		"page=1":                 {1, 20},
		"page=2&limit=10":        {2, 10},
		"limit=10&page=100":      {100, 10},
		"page=100&limit=10":      {100, 10},
		"page=50":                {50, 20},
		"limit=20&page=50":       {50, 20},
		"limit=50&page=20":       {20, 50},
		"limit=7&page=143":       {143, 7},
		"limit=3&page=334":       {334, 3},
		"limit=1&page=1000":      {1000, 1},
		"page=3&sort=salary_asc": {3, 20},
	} {
		q, err := ParseQuery(raw)
		if err != nil || q.Page != want.page || q.Limit != want.limit {
			t.Fatalf("%q: page=%d limit=%d err=%v", raw, q.Page, q.Limit, err)
		}
	}
	for _, raw := range []string{
		"page=", "page=0", "page=-1", "page=abc", "page=01", "page=+1", "page=1.0", "page=1e2",
		"page=%201", "page=1%20", "page=99999999999999999999",
		"page=1&page=1", "page=1&page=2",
		// Above the cap for the received limit: 10 -> 100, 20 -> 50, 50 -> 20.
		"limit=10&page=101", "page=101&limit=10", "limit=20&page=51", "page=51", "limit=50&page=21",
		"limit=7&page=144", "limit=3&page=335", "limit=1&page=1001",
	} {
		if _, err := ParseQuery(raw); !errors.Is(err, ErrInvalidRequest) {
			t.Fatalf("%q accepted: %v", raw, err)
		}
	}
	// The cap uses the received limit, not the default 20: page 21 is valid
	// with the default limit and rejected with limit=50.
	if _, err := ParseQuery("page=21"); err != nil {
		t.Fatal(err)
	}
	if _, err := ParseQuery("page=21&limit=50"); !errors.Is(err, ErrInvalidRequest) {
		t.Fatal("cap computed from the default limit")
	}
}

func TestParseQueryPageExclusiveWithCursor(t *testing.T) {
	q, _ := ParseQuery("q=Go")
	token, err := encodeCursor(q, Position{PublishedAt: time.Date(2026, 11, 24, 10, 0, 0, 0, time.UTC), Source: "vacancy", ID: uuid.New()})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := ParseQuery("q=Go&cursor=" + url.QueryEscape(token)); err != nil {
		t.Fatalf("valid cursor rejected: %v", err)
	}
	for _, raw := range []string{"q=Go&page=1&cursor=" + url.QueryEscape(token), "q=Go&cursor=" + url.QueryEscape(token) + "&page=2", "q=Go&page=1&cursor="} {
		if _, err := ParseQuery(raw); !errors.Is(err, ErrInvalidRequest) {
			t.Fatalf("%q accepted: %v", raw, err)
		}
	}
}

func TestCatalogPageOffset(t *testing.T) {
	at := time.Date(2026, 11, 24, 10, 0, 0, 0, time.UTC)
	rows := []Row{}
	for i := range 11 {
		rows = append(rows, Row{Detail: Detail{Item: Item{ID: uuid.UUID{15: byte(i + 1)}, Source: "vacancy", PublishedAt: at}}})
	}
	stub := &countingReaderStub{catalogReaderStub: catalogReaderStub{rows: rows}, count: 45}
	for _, tc := range []struct {
		raw           string
		offset, limit int
	}{
		{"limit=10", 0, 11},
		{"limit=10&page=1", 0, 11},
		{"limit=10&page=2", 10, 11},
		{"limit=10&page=100", 990, 11},
		{"limit=20&page=50", 980, 21},
		{"limit=50&page=20", 950, 51},
		{"page=3", 40, 21},
	} {
		q, err := ParseQuery(tc.raw)
		if err != nil {
			t.Fatal(err)
		}
		page, err := NewCatalog(stub).List(context.Background(), q)
		if err != nil || stub.query.Offset != tc.offset || stub.query.Limit != tc.limit || page.Total != (Total{Count: 45}) {
			t.Fatalf("%s: offset=%d limit=%d total=%+v err=%v", tc.raw, stub.query.Offset, stub.query.Limit, page.Total, err)
		}
	}
	// next_cursor still comes from the last visible row of the page.
	q, _ := ParseQuery("limit=10&page=2")
	page, err := NewCatalog(stub).List(context.Background(), q)
	if err != nil || page.NextCursor == nil || len(page.Items) != 10 {
		t.Fatalf("page=%+v err=%v", page, err)
	}
	next, err := ParseQuery("limit=10&cursor=" + url.QueryEscape(*page.NextCursor))
	if err != nil || next.After == nil || next.After.ID != rows[9].Detail.ID {
		t.Fatalf("anchor=%+v %v", next.After, err)
	}
	// A caller-supplied Offset is never trusted: List derives it from Page.
	if _, err := NewCatalog(stub).List(context.Background(), Query{Limit: 10, Offset: 30}); err != nil || stub.query.Offset != 0 {
		t.Fatalf("offset=%d err=%v", stub.query.Offset, err)
	}
	// List re-validates directly constructed queries.
	after := &Position{PublishedAt: at, Source: "vacancy", ID: uuid.New()}
	for name, bad := range map[string]Query{
		"negative":      {Limit: 10, Page: -1},
		"above cap":     {Limit: 10, Page: 101},
		"above cap 50":  {Limit: 50, Page: 21},
		"with a cursor": {Limit: 10, Page: 2, After: after},
	} {
		if _, err := NewCatalog(stub).List(context.Background(), bad); !errors.Is(err, ErrInvalidRequest) {
			t.Fatalf("%s accepted: %v", name, err)
		}
	}
	// The cap follows the catalog's total cap.
	small := NewCatalog(stub)
	small.totalCap = 25
	if _, err := small.List(context.Background(), Query{Limit: 10, Page: 3}); err != nil {
		t.Fatal(err)
	}
	if _, err := small.List(context.Background(), Query{Limit: 10, Page: 4}); !errors.Is(err, ErrInvalidRequest) {
		t.Fatal("page above the injected cap accepted")
	}
}

// Readers without SearchTotal count without offset; the page read keeps it.
func TestCatalogPageFallbackCountIgnoresOffset(t *testing.T) {
	stub := &offsetRecordingStub{}
	if _, err := NewCatalog(stub).List(context.Background(), Query{Limit: 10, Page: 3}); err != nil {
		t.Fatal(err)
	}
	if len(stub.offsets) != 2 || stub.offsets[0] != 0 || stub.offsets[1] != 20 {
		t.Fatalf("offsets=%v", stub.offsets)
	}
}

type offsetRecordingStub struct {
	catalogReaderStub
	offsets []int
}

func (s *offsetRecordingStub) Search(ctx context.Context, q Query) ([]Row, error) {
	s.offsets = append(s.offsets, q.Offset)
	return s.catalogReaderStub.Search(ctx, q)
}
