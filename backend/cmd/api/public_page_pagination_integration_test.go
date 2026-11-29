//go:build integration

package main

import (
	"context"
	"fmt"
	"net/url"
	"reflect"
	"testing"
)

// TestPublicJobsPagePagination pins public-jobs-page-pagination S1-S3 through
// the production router and the real UNION query: page N is exactly the
// matching slice of the keyset walk for every sort and with a filter.
func TestPublicJobsPagePagination(t *testing.T) {
	h := newDraftFlowHarness(t)
	company, ownerID, sub := draftFlowNewPrincipal(t, h.pool, "active")
	owner := h.actor(t, ownerID, sub)
	ctx := context.Background()
	t.Cleanup(func() {
		if _, err := h.pool.Exec(ctx, `DELETE FROM jobs WHERE company_id=$1`, company.companyID); err != nil {
			t.Errorf("cleanup page fixture: %v", err)
		}
	})
	// Vacancies cross the two sources and the salary tiers.
	for _, amount := range []string{"38000", "45000", "38000"} {
		id := publicationFlowReady(t, h, owner)
		publicFlowPatch(t, h, id, owner, map[string]any{"compensation": map[string]any{
			"mode": "fixed", "amount": amount, "min": nil, "max": nil,
			"currency": "MXN", "pay_period": "monthly", "basis": "gross", "public_visible": true,
		}})
		publicFlowPublish(t, h, id, owner)
	}
	// 44 legacy rows with repeated salaries and repeated published_at, so
	// order ties resolve only by the source/id tie-break.
	if _, err := h.pool.Exec(ctx, `INSERT INTO jobs(id,company_id,title,description,location,work_mode,employment_type,seniority,status,published_at,salary_min,salary_currency)
		SELECT gen_random_uuid(),$1,'Page fixture '||g,'Page fixture','',
		       (ARRAY['onsite','remote','hybrid'])[1+g%3],'contract','senior','published',
		       date_trunc('second',now())-make_interval(hours=>g%4),
		       (ARRAY[NULL,10000,20000,20000,30000])[1+g%5],'MXN'
		FROM generate_series(1,44) g`, company.companyID); err != nil {
		t.Fatal(err)
	}
	const all = 47
	base := "/v2/jobs?company_id=" + company.companyID.String()

	for _, tc := range []struct{ name, query string }{
		{"recent", ""}, {"salary_desc", "&sort=salary_desc"}, {"salary_asc", "&sort=salary_asc"},
		{"recent with filter", "&work_mode=onsite"}, {"salary_desc with filter", "&work_mode=onsite&sort=salary_desc"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			// Reference: the full keyset walk at a limit unrelated to the pages.
			walk := publicSortPage(t, h, base+"&limit=7"+tc.query, func(string) {})
			total := len(walk)
			if tc.query == "" || tc.query[:5] == "&sort" {
				if total != all {
					t.Fatalf("walk=%d want %d", total, all)
				}
			} else if total < 11 || total >= all {
				t.Fatalf("filter walk=%d", total)
			}
			if single := publicSortIDs(publicFlowGet(t, h, base+"&limit=50"+tc.query, 200)); !reflect.DeepEqual(single, walk) {
				t.Fatal("keyset walk differs from a single page")
			}
			for _, limit := range []int{10, 20, 50} {
				pages := (total + limit - 1) / limit
				seen := []string{}
				for n := 1; n <= pages; n++ {
					path := fmt.Sprintf("%s&limit=%d&page=%d%s", base, limit, n, tc.query)
					body := publicFlowGet(t, h, path, 200)
					ids := publicSortIDs(body)
					want := walk[(n-1)*limit : min(n*limit, total)]
					if !reflect.DeepEqual(ids, want) {
						t.Fatalf("limit %d page %d\n got %v\nwant %v", limit, n, ids, want)
					}
					publicSortAssertTotal(t, body, total, false)
					next, _ := body["next_cursor"].(string)
					if n == pages {
						// Last (partial) page: no more rows, no cursor.
						if next != "" || len(ids) != total-(pages-1)*limit {
							t.Fatalf("last page size=%d cursor=%q", len(ids), next)
						}
					} else {
						if next == "" {
							t.Fatalf("page %d without next_cursor", n)
						}
						// next_cursor continues exactly at page n+1.
						cont := publicFlowGet(t, h, fmt.Sprintf("%s&limit=%d%s&cursor=%s", base, limit, tc.query, url.QueryEscape(next)), 200)
						if got, want := publicSortIDs(cont), walk[n*limit:min((n+1)*limit, total)]; !reflect.DeepEqual(got, want) {
							t.Fatalf("cursor after page %d\n got %v\nwant %v", n, got, want)
						}
					}
					seen = append(seen, ids...)
				}
				// Consecutive pages: no duplicates, no gaps.
				if !reflect.DeepEqual(seen, walk) {
					t.Fatalf("limit %d pages\n got %v\nwant %v", limit, seen, walk)
				}
				// Within the cap but after the last real page: 200, [] and the total.
				for _, n := range []int{pages + 1, 1000 / limit} {
					body := publicFlowGet(t, h, fmt.Sprintf("%s&limit=%d&page=%d%s", base, limit, n, tc.query), 200)
					if len(body) != 3 || len(body["items"].([]any)) != 0 || body["next_cursor"] != nil {
						t.Fatalf("limit %d page %d past the end: %v", limit, n, body)
					}
					publicSortAssertTotal(t, body, total, false)
				}
			}
			// Absent page and page=1 are the same response, byte for byte.
			absent := h.do(t, "GET", base+"&limit=10"+tc.query, "", "", nil)
			first := h.do(t, "GET", base+"&limit=10&page=1"+tc.query, "", "", nil)
			if absent.status != 200 || string(absent.body) != string(first.body) {
				t.Fatalf("absent=%s\npage1=%s", absent.body, first.body)
			}
		})
	}

	t.Run("invalid page", func(t *testing.T) {
		cursor := publicFlowGet(t, h, base+"&limit=10", 200)["next_cursor"].(string)
		for _, query := range []string{
			"page=0", "page=-1", "page=abc", "page=", "page=01", "page=1.0", "page=1&page=1", "page=1&page=2",
			"page=2&cursor=" + url.QueryEscape(cursor), "cursor=" + url.QueryEscape(cursor) + "&page=1",
			"limit=10&page=101", "limit=20&page=51", "limit=50&page=21", "page=51",
		} {
			r := h.do(t, "GET", base+"&"+query, "", "", nil)
			if r.status != 400 || string(r.body) != publicSortInvalidRequest {
				t.Fatalf("%s: %d %s", query, r.status, r.body)
			}
		}
		// The cap is the received limit's: page 21 is valid at the default 20.
		publicFlowGet(t, h, base+"&page=21", 200)
		publicFlowGet(t, h, base+"&limit=10&page=100", 200)
		publicFlowGet(t, h, base+"&limit=50&page=20", 200)
	})
}
