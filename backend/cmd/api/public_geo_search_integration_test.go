//go:build integration

package main

import (
	"context"
	"net/url"
	"reflect"
	"sort"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func TestPublicGeoSearchFilters(t *testing.T) {
	h := newDraftFlowHarness(t)
	ctx := context.Background()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := h.pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO geo_countries(code,name_es,name_en) VALUES('MX','México','Mexico'),('CO','Colombia','Colombia'),('US','Estados Unidos','United States') ON CONFLICT DO NOTHING`)
	exec(`INSERT INTO geo_states(country_code,code,name,abbreviation) VALUES('MX','09','Ciudad de México','CDMX'),('MX','14','Jalisco','Jal.') ON CONFLICT DO NOTHING`)
	exec(`INSERT INTO geo_municipalities(country_code,state_code,code,name) VALUES('MX','09','09002','Azcapotzalco'),('MX','14','14039','Guadalajara') ON CONFLICT DO NOTHING`)
	company, ownerID, sub := draftFlowNewPrincipal(t, h.pool, "active")
	owner := h.actor(t, ownerID, sub)
	marker := "geosearch" + strings.ReplaceAll(uuid.NewString(), "-", "")
	location := func(state, municipality string) any {
		return map[string]any{"country": "MX", "state": state, "municipality": municipality}
	}
	anywhere := map[string]any{"kind": "anywhere"}
	countries := func(country string) any { return map[string]any{"kind": "countries", "countries": []string{country}} }
	create := func(mode string, loc, scope any) string {
		t.Helper()
		id := publicationFlowReady(t, h, owner)
		publicFlowPatch(t, h, id, owner, map[string]any{"title": marker, "work_mode": mode, "location": loc, "remote_scope": scope})
		publicFlowPublish(t, h, id, owner)
		return id
	}
	onsite := create("onsite", location("14", "14039"), nil)
	hybrid := create("hybrid", location("09", "09002"), nil)
	remoteAnywhere := create("remote", nil, anywhere)
	remoteMX := create("remote", location("14", "14039"), countries("MX"))
	remoteCO := create("remote", location("09", "09002"), countries("CO"))
	migratedRemote := create("remote", nil, anywhere)
	exec(`UPDATE vacancy_public_projections SET remote_scope_kind=NULL,remote_countries=NULL WHERE id=$1`, migratedRemote)
	migratedOnsite := create("onsite", location("14", "14039"), nil)
	exec(`UPDATE vacancy_public_projections SET country_code=NULL,state_code=NULL,municipality_code=NULL WHERE id=$1`, migratedOnsite)
	legacyRemote := publicFlowLegacy(t, h, company.companyID, marker, "Legacy remote", "Guadalajara, Jalisco", time.Now().UTC(), nil)
	legacyOnsite := publicFlowLegacy(t, h, company.companyID, marker, "Legacy onsite", "Guadalajara, Jalisco", time.Now().UTC(), nil)
	exec(`UPDATE jobs SET work_mode='onsite' WHERE id=$1`, legacyOnsite)
	all := []string{onsite, hybrid, remoteAnywhere, remoteMX, remoteCO, migratedRemote, migratedOnsite, legacyRemote, legacyOnsite}
	// Equal title rank and publication timestamps deliberately exercise the
	// source/UUID tie-breakers, including the vacancy-to-legacy page boundary.
	publishedAt := time.Date(2026, 10, 16, 18, 0, 0, 123456000, time.UTC)
	exec(`UPDATE vacancy_public_projections SET published_at=$2 WHERE id=ANY($1::uuid[])`, all[:7], publishedAt)
	exec(`UPDATE jobs SET published_at=$2 WHERE id=ANY($1::uuid[])`, all[7:], publishedAt)
	for _, tc := range []struct {
		name, filter string
		want         []string
	}{
		{"unfiltered", "", all},
		{"state", "state=14", []string{onsite, remoteMX}},
		{"municipality alone", "municipality=09002", []string{hybrid, remoteCO}},
		{"OR states", "state=14&state=09", []string{onsite, hybrid, remoteMX, remoteCO}},
		{"OR municipalities", "municipality=14039&municipality=09002", []string{onsite, hybrid, remoteMX, remoteCO}},
		{"AND dimensions", "state=14&municipality=09002", []string{}},
		{"AND work modes", "state=14&work_mode=remote&work_mode=hybrid", []string{remoteMX}},
		{"applicant MX", "applicant_country=MX", []string{onsite, hybrid, remoteAnywhere, remoteMX, migratedOnsite, legacyOnsite}},
		{"applicant CO", "applicant_country=CO", []string{onsite, hybrid, remoteAnywhere, remoteCO, migratedOnsite, legacyOnsite}},
		{"applicant US", "applicant_country=US", []string{onsite, hybrid, remoteAnywhere, migratedOnsite, legacyOnsite}},
		{"all dimensions", "state=09&state=14&municipality=14039&work_mode=remote&applicant_country=CO", []string{}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			items := publicFlowGet(t, h, "/v2/jobs?q="+marker+"&limit=50&"+tc.filter, 200)["items"].([]any)
			got := []string{}
			for _, item := range items {
				got = append(got, item.(map[string]any)["id"].(string))
			}
			sort.Strings(got)
			want := append([]string{}, tc.want...)
			sort.Strings(want)
			if !reflect.DeepEqual(got, want) {
				t.Fatalf("got %v want %v", got, want)
			}
		})
	}
	for _, filter := range []string{"state=99", "municipality=99999", "applicant_country=ZZ", "state=9", "work_mode=none", "state=14&state=14", "applicant_country=MX&applicant_country=MX"} {
		t.Run("invalid "+filter, func(t *testing.T) {
			body := publicFlowGet(t, h, "/v2/jobs?q=nomatchingjobs&"+filter, 400)
			if len(body) != 2 || body["code"] != "invalid_filter" || body["error"] != "invalid filter" {
				t.Fatal(body)
			}
		})
	}
	for _, tc := range []struct {
		name, first, continuation, changed string
		limit                              int
		ids                                []string
	}{
		{"state", "state=14&state=09&work_mode=remote&work_mode=hybrid", "state=09&state=14&work_mode=hybrid&work_mode=remote", "state=14", 1, []string{hybrid, remoteMX, remoteCO}},
		{"municipality", "municipality=14039&municipality=09002", "municipality=09002&municipality=14039", "municipality=14039", 2, []string{onsite, hybrid, remoteMX, remoteCO}},
		{"applicant_country", "applicant_country=MX", "applicant_country=MX", "applicant_country=CO", 2, []string{onsite, hybrid, remoteAnywhere, remoteMX, migratedOnsite, legacyOnsite}},
	} {
		t.Run("paging "+tc.name, func(t *testing.T) {
			// Derive expected order from known fixtures, not another API read.
			want := append([]string{}, tc.ids...)
			sort.Slice(want, func(i, j int) bool {
				iLegacy := want[i] == legacyRemote || want[i] == legacyOnsite
				jLegacy := want[j] == legacyRemote || want[j] == legacyOnsite
				if iLegacy != jLegacy {
					return !iLegacy
				} // source DESC: vacancy, legacy
				return want[i] > want[j] // canonical UUID strings preserve UUID order
			})
			seen := []string{}
			seenIDs := map[string]bool{}
			seenCursors := map[string]bool{}
			cursor := ""
			for offset := 0; offset < len(want); offset += tc.limit {
				filter := tc.first
				if offset > 0 {
					filter = tc.continuation
				}
				path := "/v2/jobs?q=" + marker + "&" + filter + "&limit=" + strconv.Itoa(tc.limit)
				if cursor != "" {
					path += "&cursor=" + url.QueryEscape(cursor)
				}
				page := publicFlowGet(t, h, path, 200)
				got := []string{}
				for _, item := range page["items"].([]any) {
					id := item.(map[string]any)["id"].(string)
					if seenIDs[id] {
						t.Fatalf("repeated id across pages: %s", id)
					}
					seenIDs[id] = true
					got = append(got, id)
				}
				end := min(offset+tc.limit, len(want))
				if !reflect.DeepEqual(got, want[offset:end]) {
					t.Fatalf("page at %d: got %v want %v", offset, got, want[offset:end])
				}
				seen = append(seen, got...)
				if end == len(want) {
					if page["next_cursor"] != nil {
						t.Fatalf("last page has continuation: %v", page)
					}
					continue
				}
				next, ok := page["next_cursor"].(string)
				if !ok || next == "" || seenCursors[next] {
					t.Fatalf("missing/repeated cursor before last page: %v", page)
				}
				seenCursors[next] = true
				cursor = next
				if offset == 0 {
					bad := publicFlowGet(t, h, "/v2/jobs?q="+marker+"&"+tc.changed+"&cursor="+url.QueryEscape(cursor), 400)
					if bad["code"] != "invalid_request" {
						t.Fatal(bad)
					}
				}
			}
			if !reflect.DeepEqual(seen, want) {
				t.Fatalf("all pages: got %v want %v", seen, want)
			}
		})
	}
}

// Capture the actual sqlc query rather than maintaining a second search query.
type publicSearchCapture struct {
	db.DBTX
	sql  string
	args []any
}

func (c *publicSearchCapture) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	c.sql, c.args = sql, args
	return c.DBTX.Query(ctx, sql, args...)
}
func TestPublicGeoSearchIndexCapability(t *testing.T) {
	h := newDraftFlowHarness(t)
	ctx := context.Background()
	tx, err := h.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	// Capability, not cost: keep projection-first join order and plan for the
	// supplied values even if earlier calls warmed a generic prepared plan.
	for _, setting := range []string{`SET LOCAL enable_seqscan=off`, `SET LOCAL join_collapse_limit=1`, `SET LOCAL plan_cache_mode=force_custom_plan`} {
		if _, err := tx.Exec(ctx, setting); err != nil {
			t.Fatal(err)
		}
	}
	seedPublicSearchPlanStats(t, ctx, tx)
	for _, tc := range []struct {
		name, index string
		params      db.SearchPublicJobsParams
	}{
		{"state", "vacancy_public_state_idx", db.SearchPublicJobsParams{States: []string{"14"}, PageLimit: 21}},
		{"municipality", "vacancy_public_municipality_idx", db.SearchPublicJobsParams{Municipalities: []string{"14039"}, PageLimit: 21}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			capture := &publicSearchCapture{DBTX: tx}
			if _, err := db.New(capture).SearchPublicJobs(ctx, tc.params); err != nil {
				t.Fatal(err)
			}
			assertPublicSearchPlan(t, ctx, tx, "EXPLAIN "+capture.sql, capture.args, tc.index)
		})
	}
	// applicant_country also admits non-remote/anywhere branches, so the full
	// OR's cost-based plan need not use GIN. Protect index capability of its
	// containment arm (the exact operator/type used by the generated query).
	assertPublicSearchPlan(t, ctx, tx, `EXPLAIN SELECT id FROM vacancy_public_projections WHERE remote_scope_kind='countries' AND remote_countries @> ARRAY[$1::text::char(2)]`, []any{"MX"}, "vacancy_public_remote_countries_idx")
}

// seedPublicSearchPlanStats gives the planner representative statistics inside
// the test's rolled-back transaction. On an empty (or analyzed-while-empty)
// projection table every scan is clamped to rows=1, so a filter-only full scan
// of the smallest index (vacancy_public_company_idx) ties with — and on some
// autoanalyze timings beats — the state/municipality index, making the plan
// assertion flaky. With 256 projections spread over 32 states x 4
// municipalities of one company, `state_code = ANY('{14}')` selects ~3% and
// `municipality_code = ANY('{14039}')` ~0.8% of the table, so the selective
// predicate index is the clear choice while the assertion stays exact.
// Both join inputs are analyzed so every branch of the plan (page and
// bounded total) costs against the same representative sizes.
// ANALYZE runs inside the transaction (it sees its own uncommitted rows); its
// pg_statistic rows roll back with it. Only the in-place pg_class estimates
// (relpages/reltuples) outlive the rollback, exactly as after any autoanalyze.
func seedPublicSearchPlanStats(t *testing.T, ctx context.Context, tx pgx.Tx) {
	t.Helper()
	companyID, userID := uuid.Must(uuid.NewV7()), uuid.Must(uuid.NewV7())
	sub := "plan-stats-" + userID.String()
	for _, step := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO companies (id, name, rfc, industry_id, status) VALUES ($1, $2, $3, 'technology', 'active')`,
			[]any{companyID, "Plan Stats " + companyID.String(), strings.ToUpper(strings.ReplaceAll(companyID.String(), "-", ""))}},
		{`INSERT INTO users (id, cognito_sub, email, full_name, user_type) VALUES ($1, $2, $3, 'Plan Stats', 'recruiter')`,
			[]any{userID, sub, sub + "@example.test"}},
		{`INSERT INTO geo_countries(code,name_es,name_en) VALUES('MX','México','Mexico') ON CONFLICT DO NOTHING`, nil},
		// States 01..32, municipalities sss036..sss039 (includes 14 / 14039).
		{`INSERT INTO geo_states(country_code,code,name,abbreviation)
		  SELECT 'MX', lpad(s::text,2,'0'), 'Plan State '||s, 'PS'||s FROM generate_series(1,32) s ON CONFLICT DO NOTHING`, nil},
		{`INSERT INTO geo_municipalities(country_code,state_code,code,name)
		  SELECT 'MX', lpad(s::text,2,'0'), lpad(s::text,2,'0')||lpad(m::text,3,'0'), 'Plan Municipality '||s||'-'||m
		  FROM generate_series(1,32) s, generate_series(36,39) m ON CONFLICT DO NOTHING`, nil},
		// Two published vacancies per municipality, through the real FK chain
		// (job_drafts -> vacancy_processes -> vacancy_public_projections).
		{`WITH g AS MATERIALIZED (
		    SELECT gen_random_uuid() AS id, lpad(s::text,2,'0') AS st, lpad(s::text,2,'0')||lpad(m::text,3,'0') AS mu
		    FROM generate_series(1,32) s, generate_series(36,39) m, generate_series(1,2) k),
		  d AS (INSERT INTO job_drafts (id, company_id, created_by, fields) SELECT id, $1, $2, '\x'::bytea FROM g),
		  v AS (INSERT INTO vacancy_processes (id, company_id, status, published_at, published_by) SELECT id, $1, 'published', now(), $2 FROM g)
		  INSERT INTO vacancy_public_projections (id, company_id, title, description_plain, work_mode, work_schedule, contract_type,
		    professional_area, benefits, published_at, source_draft_version, skills, screening_questions, requirements_profile,
		    country_code, state_code, municipality_code)
		  SELECT id, $1, 'Plan stats', 'Plan stats', 'onsite', 'full_time', 'indefinite', 'technology',
		    '{"predefined":[],"custom":[]}'::jsonb, now(), 1, '{}'::text[], 0,
		    '{"languages":[],"min_years_of_experience":null,"min_education_level":null,"accepts_in_progress_education":false}'::jsonb,
		    'MX', st, mu
		  FROM g`, []any{companyID, userID}},
		{`ANALYZE vacancy_public_projections, vacancy_processes`, nil},
	} {
		if _, err := tx.Exec(ctx, step.sql, step.args...); err != nil {
			t.Fatalf("seed plan statistics: %v\n%s", err, step.sql)
		}
	}
}

func assertPublicSearchPlan(t *testing.T, ctx context.Context, tx pgx.Tx, sql string, args []any, index string) {
	t.Helper()
	rows, err := tx.Query(ctx, sql, args...)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var plan strings.Builder
	for rows.Next() {
		var line string
		if err := rows.Scan(&line); err != nil {
			t.Fatal(err)
		}
		plan.WriteString(line + "\n")
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(plan.String(), index) {
		t.Fatalf("plan must permit %s:\n%s", index, plan.String())
	}
}
