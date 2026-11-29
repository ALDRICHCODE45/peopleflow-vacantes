# Public jobs v2 (P2a + listing enrichment)

Anonymous, additive routes over legacy published `jobs` **and** published vacancy
projections. The agreed authority is `docs/pipeline-customization-design.md`
§10.2–§10.4 and §14, including their agreed clarifications. `/jobs*` and
legacy applications remain unchanged. Applying to a vacancy is P2b, not this cut.

## Browse/search

`GET /v2/jobs` → `200 {"items": [...], "next_cursor": string | null, "total": {"count": int, "capped": bool}}`.
All three keys are always present; empty items is `[]`, never null. See
[Sort and total](#sort-and-total-public-jobs-sort-total) and
[Page numbers](#page-numbers-public-jobs-page-pagination).

Every query key is optional. Only `state`, `municipality`, `work_mode`, `language`, and `seniority` may
repeat (one exact value per parameter, not comma-separated):

| Key | Accepted value |
| --- | --- |
| `q` | Spanish full-text over title (weight A) and plain description (B) |
| `state` | Repeatable known MX state codes, e.g. `09`, `14` |
| `municipality` | Repeatable known MX municipality codes, e.g. `09002`, `14039`; state selection is not required |
| `work_mode` | Repeatable `onsite`, `remote`, `hybrid`; existing single-value requests still work |
| `applicant_country` | Exactly one known uppercase ISO country code, e.g. `MX`: “I can apply from here” |
| `work_schedule` | `full_time`, `part_time` |
| `contract_type` | `project`, `indefinite`, `professional_services`, `temporary`, `internship` |
| `professional_area` | One of the same 16 exact draft catalog codes |
| `salary_min` | Amount, `^(0\|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$`; “from X”, inclusive |
| `salary_max` | Same grammar; “up to Y”, inclusive |
| `salary_currency` | `MXN`, `USD` |
| `salary_period` | `hourly`, `weekly`, `semimonthly`, `monthly`, `yearly` |
| `salary_basis` | `gross`, `net` |
| `language` | Repeatable distinct catalog codes (see [language catalog](language-catalog.md)), e.g. `en`, `nah` |
| `seniority` | Repeatable distinct `intern`, `junior`, `semi_senior`, `senior`, `lead`, `manager`, `director` |
| `years_of_experience` | One decimal string, `^(0\|[1-9][0-9]?)(\.[0-9])?$`, inclusive 0–60; “what I have” |
| `education_level` | One of `secondary`, `high_school`, `technical`, `tsu`, `bachelor`, `specialty`, `master`, `phd`; “what I have” |
| `sort` | `recent` (default), `salary_desc`, `salary_asc`; single-valued |
| `limit` | Decimal integer 1–50, default 20 |
| `cursor` | Opaque `next_cursor` from the previous page; excludes `page` |
| `page` | Decimal integer ≥ 1, at most `ceil(1000 / limit)`; single-valued; excludes `cursor` |

The old `location` substring parameter is removed (now `400 invalid_request`).
Unknown keys, repeated single-valued keys (except the filters documented below), invalid
`q`/enum/limit/sort/cursor/page encoding or values, and `page` together with
`cursor`, return `400 invalid_request`. Invalid
`state`, `municipality`, `work_mode`, or `applicant_country` values/encoding return
`400 invalid_filter`, including unknown catalog codes, blanks, duplicate selected
values, and repeated `applicant_country` (even identical). Codes/enums are exact:
no whitespace trimming, case folding, comma splitting or coercion. `none` is
reserved by §18 and is not an offered public-search option (400). Blank `q` means
no text filter; omit an unselected dimension rather than sending a blank value.
Catalog lookup failures return generic 500, never `invalid_filter` or empty 200.

### Profile filters (H5)

```text
GET /v2/jobs?language=en&language=fr&seniority=junior&seniority=semi_senior&years_of_experience=1.5&education_level=bachelor
```

Language and seniority selections combine with OR within their dimension; all
four dimensions combine with AND with each other and every existing filter.
Language matches any required code at any `min_level`, excluding legacy rows and
vacancies without languages. Seniority matches the exact selected literals;
legacy `mid` matches `semi_senior`, and null seniority is excluded.

Years and education mean **what I have**, not a requested vacancy minimum:
`min_years_of_experience` must be null or ≤ the supplied years;
`min_education_level` must be null or ≤ the supplied level in this order:
`secondary < high_school < technical < tsu < bachelor < specialty < master < phd`.
Equality matches. Legacy rows match both dimensions because their minima are
absent. `accepts_in_progress_education` does not participate in public search.

All four keys return `400 invalid_filter` for blank or unknown values, malformed
encoding, duplicate repeatable selections, or repeated single-valued keys (even
identical). Values are exact, never trimmed or case-folded. Years reject signs,
leading zeroes, exponents, more than one decimal digit and values above 60
(`01`, `1.50`, `60.1` are invalid).

Selections are sorted before cursor binding; `2` and `2.0` normalize to `2` and
continue the same cursor. Profile dimensions enter the hash only when present,
so pre-H5 cursors, including salary-filter cursors, keep their binding.

### Salary filter (SAL-5..SAL-8)

The five `salary_*` keys are single-valued. The filter is active when at least
one amount is present; then `salary_currency`, `salary_period` and `salary_basis`
are all required. Each of these returns `400 invalid_filter`: a blank or repeated
key (even identical), an amount outside the grammar (no sign, exponent,
separators, whitespace or more than two decimals), an enum outside the exact
literals, `salary_min` greater than `salary_max`, a missing unit with an amount,
and units without any amount. `salary_min` equal to `salary_max` is valid.

While active, only vacancy rows whose **published** compensation has the same
currency, pay period and basis are compared; there is no currency, period or
gross/net conversion. The published compensation is the projection value, which
is null whenever the salary is hidden or incomplete (a range always has both
bounds), so a filter never reads internal compensation. An offer `[lo, hi]`
(fixed amount: `lo = hi = amount`) matches when `hi >= salary_min` and
`lo <= salary_max`; an omitted bound is open. Example: `30000–40000` matches
offers `35000–45000`, `40000–50000`, fixed `38000` and fixed `30000`. Legacy rows,
hidden salaries and vacancies without a salary are excluded only while the filter
is active; without salary keys they remain listed as before.

Amounts are normalized to two decimals before cursor binding, so `30000`,
`30000.0` and `30000.00` continue the same cursor. A query without salary keys
binds exactly as before this filter existed, so earlier cursors stay valid.

Repeated values combine with **OR** within each dimension; dimensions combine with
**AND**. A municipality outside the selected states is valid but produces no
matches, not a hierarchy validation error. Geographic values must exist in the
imported G1 catalog, even if no jobs match. `state`/`municipality` exclude legacy
rows and vacancies with no location. `applicant_country` includes non-remote
vacancies (with or without location), remote `anywhere`, and remote `countries`
containing that country. It does not filter by the vacancy's location country.
Legacy onsite/hybrid rows match; legacy remote rows and migrated remote vacancies
without a scope conservatively do **not** match, because eligibility is unknown.
This is discovery only; the transactional apply gate remains authoritative.

Cursors are version 2 and SHA256-bound to normalized filters, with repeated values
sorted independently per dimension (parameter/value order does not matter).
Changing any filter requires starting without a cursor; limit may change. Every
pre-G5 version-1 cursor is rejected with `400 invalid_request`, including those
with the removed `location` filter. Ordering and keyset anchors are unchanged.
See [G5 test/plan checklist](geo-search.md).

With `q`, order is rank descending; ties (and browse mode) use `published_at`
descending, source descending in C collation, then UUID descending. The keyset
anchors the last visible row across **both** sources; a newer insertion does not
shift the next page. Rank is round-tripped at the same float8 precision as SQL.
This is the `recent` sort. Numbered pages (`page`, an offset over the same order)
and the bounded total are below.

### Sort and total (public-jobs-sort-total)

`sort` is optional and single-valued: `recent` (default), `salary_desc` or
`salary_asc`. Absent and `sort=recent` are byte-for-byte the order, pages and
cursors described above. Any other value (blank, case variants, unknown, or a
repeated key, even identical) returns `400 invalid_request`, never
`invalid_filter`.

Salary sorts order only by the salary the public card already shows:

1. **Tier**, always ascending, in both directions:
   - `0` published `compensation` in MXN · monthly · gross;
   - `1–20` published `compensation` in any other unit combination, one tier per
     combination: `1 + 10·currency + 2·period + basis`, with the indexes
     `MXN=0, USD=1`; `hourly=0, weekly=1, semimonthly=2, monthly=3, yearly=4`;
     `gross=0, net=1` (an unexpected unit would be `99`);
   - `100` legacy rows with a `legacy_salary` (it has no pay period or basis);
   - `1000` hidden, incomplete or absent salaries: projection `compensation` and
     legacy salary both null.
   Amounts are compared only within one tier, never across currencies, periods
   or bases (no conversion, as SAL-6). Tier 0 is the UI's default units.
2. **Amount** within the tier, using the same figures as the salary filters:
   `salary_desc` orders by the offer's top, `max` (fixed: `amount`; legacy:
   `max`, else `min`) descending — the figure `salary_min` compares;
   `salary_asc` orders by the offer's bottom, `min` (fixed: `amount`; legacy:
   `min`, else `max`) ascending — the figure `salary_max` compares. So a
   `30000–38000` range sorts as 38000 descending and 30000 ascending.
3. **The `recent` order** (rank when `q` is set, `published_at`, source, id)
   breaks ties and orders the whole hidden tier.

A hidden salary is null in the projection, so it never reaches the sort key: a
hidden vacancy sorts after every public salary, in both directions, keyed 0,
and its position reveals nothing about its amount. Filters combine with any sort;
with an active salary filter every row is in tier 0 and the amount alone orders.

Cursors stay opaque, version 2. A salary sort binds its cursor to the sort (a
keyed `["sort", value]` hash suffix) and adds its tier and signed amount to the
anchor; `recent` adds nothing, so historical cursors stay valid. A cursor used
with a different sort, including `recent` ↔ salary, returns
`400 invalid_request`.

`total` is `{"count": int, "capped": bool}`, always present. It counts the
rows matching the same filters as the page, independently of `sort`, `cursor`
and `limit`; a page past the end still reports it. The count is bounded: it
stops after 1001 rows, and more than 1000 matches return
`{"count": 1000, "capped": true}` (exactly 1000 is `capped: false`). The total is
read in the same statement as the page (a `LEFT JOIN` keeps it on an empty page)
from the same inlined `ranked` CTE; the counting branch builds no card bodies.

### Page numbers (public-jobs-page-pagination)

`page` is optional and single-valued: a decimal integer ≥ 1 with no sign,
leading zero, whitespace, decimal point or exponent. It selects rows
`(page−1)·limit + 1 … page·limit` of the same order as the keyset (any `sort`,
rank with `q`, then `published_at`, source in C collation and id, all
descending); the trailing source/id pair makes the order total, so consecutive
pages never repeat or skip rows with equal sort values. Absent `page` and
`page=1` return byte-for-byte the same response; requests without `page` read
exactly as before (offset 0).

- **Exclusive with `cursor`**: both keys present (even a blank `cursor`) →
  `400 invalid_request`. Use one paging style per request.
- **Cap**: `page ≤ ceil(1000 / limit)`, computed with the **received** `limit`
  (default 20 when absent). With `limit` 10, 20 or 50 the last allowed page is
  100, 50 or 20. Above it → `400 invalid_request`, like an invalid `limit`.
  The cap matches the bounded total: no page beyond the 1000th row exists.
- **Past the end**: a page within the cap but after the last real page →
  `200 {"items": [], "next_cursor": null, "total": {…}}` with the filtered total.
- The envelope is unchanged. `total` ignores `page`, as it ignores `cursor`.
  `next_cursor` is still computed from the page's last row (null when no row
  follows), so `cursor=<next_cursor>` without `page` continues at `page+1`.
- Offset pages are a snapshot per request: an insertion or removal between two
  requests shifts later pages by that row, unlike the keyset cursor.

```text
GET /v2/jobs?limit=10&page=2                → items 11–20, total, next_cursor
GET /v2/jobs?limit=10&page=100              → 200 (cap); [] when total ≤ 990
GET /v2/jobs?limit=10&page=101              → 400 invalid_request (cap 100)
GET /v2/jobs?limit=50&page=21               → 400 invalid_request (cap 20)
GET /v2/jobs?page=51                        → 400 invalid_request (default limit 20, cap 50)
GET /v2/jobs?page=0 | page=-1 | page=abc    → 400 invalid_request
GET /v2/jobs?page=1&page=2                  → 400 invalid_request
GET /v2/jobs?page=2&cursor=…                → 400 invalid_request
```

The statement applies `OFFSET (page−1)·limit` after the page's `LIMIT limit+1`,
so the extra row still decides `next_cursor`; the total is read from the same
statement and is unaffected.

Schedule/contract/area filters exclude legacy rows, whose values are null.
Legacy `employment_type` is never mapped to a schedule or contract type.
Both sources require a published record and an active, non-deleted company;
legacy jobs also require `deleted_at IS NULL`.

## Exact shared item

List items contain exactly these 25 keys. Detail includes them unchanged:

```json
{
  "id": "0192a000-0000-7000-8000-000000000003",
  "source": "vacancy",
  "title": "Backend Go",
  "company": {"id": "0192a000-0000-7000-8000-000000000004", "name": "Acme", "logo_url": "https://example.test/logo.png"},
  "location": {"country":{"id":"MX","name":"México"},"state":{"id":"09","name":"Ciudad de México"},"municipality":{"id":"09002","name":"Azcapotzalco"},"postal_code":null,"label":"Azcapotzalco, Ciudad de México"},
  "location_label": "Azcapotzalco, Ciudad de México",
  "remote_scope": null,
  "work_mode": "hybrid",
  "work_schedule": "full_time",
  "contract_type": "indefinite",
  "professional_area": "technology_systems",
  "seniority": "semi_senior",
  "requirements_profile": {"languages":[{"code":"en","min_level":"B2"}],"min_years_of_experience":"1.5","min_education_level":"bachelor","accepts_in_progress_education":true},
  "legacy_employment_type": null,
  "compensation": {"mode":"range","amount":null,"min":"30000.00","max":"40000.00","currency":"MXN","pay_period":"monthly","basis":"gross"},
  "legacy_salary": null,
  "published_at": "2026-10-16T18:00:00.000000Z",
  "excerpt": "Construye servicios con Go.",
  "excerpt_truncated": false,
  "benefits_preview": {"predefined": ["health_insurance"], "custom": ["Café"]},
  "benefits_total": 2,
  "skills_preview": ["Go", "SQL"],
  "skills_total": 2,
  "applicants": "under_10",
  "screening_questions": 0
}
```

- `source`: `legacy | vacancy`. Every key is present, including nulls.
- `company`: exactly `{id,name,logo_url}`. Logo is an absolute `https:` URL
  with a host and no credentials, otherwise null (including relative, `http:`,
  `data:` and malformed values). Both sources use the current company value;
  sanitization never rewrites company data.
- `location`: expanded catalog object or null; references are `{id,name}`, never
  writable display names. `location_label`: municipality + state, state, or country
  name; legacy free text is retained here while legacy `location` is null.
- `remote_scope`: null unless a remote vacancy; `{kind:"anywhere"}` or
  `{kind:"countries",countries:[{id,name}]}` in submitted order. Legacy is null.
  See [geo-vacancy.md](geo-vacancy.md) for G2's exact contract and migration.
- `seniority`: `intern | junior | semi_senior | senior | lead | manager | director`,
  nullable for vacancies (optional at publication). Legacy `mid` maps to
  `semi_senior`; every other legacy literal is unchanged.
- `requirements_profile`: always an object with exactly `languages`,
  `min_years_of_experience`, `min_education_level`, `accepts_in_progress_education`.
  Languages are an ordered array (never null) of exactly `{code,min_level}`;
  codes come from the language catalog and levels are `A1|A2|B1|B2|C1|C2|native`.
  Minimum years is a canonical decimal string in 0–60 or null (e.g. `"1.5"`,
  `"2"`). Minimum education is `secondary|high_school|technical|tsu|bachelor|specialty|master|phd`
  or null; accepting ongoing education is boolean. Legacy always returns
  `{"languages":[],"min_years_of_experience":null,"min_education_level":null,"accepts_in_progress_education":false}`.
  Vacancy values come only from the published projection. These requirements
  inform; they do not reject applications. Public profile filters use the H5 semantics above.
- Legacy: `work_schedule`, `contract_type`, `professional_area`, `compensation`
  are null. `legacy_employment_type` preserves the original value.
- Vacancy: `legacy_employment_type` and `legacy_salary` are null.
- `published_at`: non-null RFC 3339 UTC; legacy uses its first `jobs.published_at`,
  never creation time; vacancy uses the process clock start, never last edit.
- `compensation`: exactly `{mode,amount,min,max,currency,pay_period,basis}`.
  Non-null only if `public_visible=true` **and** mode, currency, pay period, basis
  and the applicable amount(s) are set. Fixed uses `amount` and null `min/max`;
  range uses `min/max` and null `amount`. Hidden/incomplete is null and is never
  stored in the projection. Amounts are canonical two-decimal strings, currency
  `MXN | USD`, pay period `hourly | weekly | semimonthly | monthly | yearly`,
  basis `gross | net`. `public_visible` itself is not public.
- `legacy_salary`: exactly `{min,max,currency}`, nullable decimal-string bounds,
  `MXN | USD`. Null when both bounds are null; no period/basis is invented.

### Card enrichment (§14)

All enrichment keys are always present, on both list and detail:

| Key | Vacancy | Legacy |
| --- | --- | --- |
| `excerpt` | Normalized plain description excerpt, or null | Same over legacy description |
| `excerpt_truncated` | Boolean | Same |
| `benefits_preview` | First 3 combined benefits, predefined first, stored order within each array | `{predefined:[],custom:[]}` |
| `benefits_total` | Predefined + custom count | 0 |
| `skills_preview` | First 6 skills, entered order | `[]` |
| `skills_total` | Full skill count | 0 |
| `applicants` | `under_10` (0–9), `10_plus` (10–24), `25_plus` (25–49), `50_plus` (50+); participations carried into a replacement (`carried_from_participation_id`) are not counted | null |
| `screening_questions` | Current published questionnaire's question count, including zero | null |

Before excerpt measurement, collapse every run of Unicode `White_Space` (including
newlines) to one ASCII space and trim. Empty becomes null with `false`. Keep at
most 240 Unicode code points (not bytes or graphemes), cutting at the last ASCII
space inside that prefix or hard-cutting if none. No ellipsis is appended.
`excerpt_truncated` compares against the normalized text, not the original bytes.

Preview arrays are never null. Skills/custom benefits retain their validated
trimmed, non-empty text (≤200 code points each); skills are at most 100 and retain
entered order, including case, interior whitespace and combining characters.
Predefined benefits use the existing draft catalog codes, never display labels.
Applicant ranges are computed at read time over **all** process participations,
including discarded ones. Neither an exact count nor any candidate identity,
state, discard reason or answer is serialized.

## Detail

`GET /v2/jobs/{id}` → `200` with the shared shape plus exactly five keys (30 total):

| Key | Vacancy | Legacy |
| --- | --- | --- |
| `description` | Validated rich envelope `{schema_version,document}` | null |
| `description_plain` | Shared draftrich derivation | Legacy description |
| `requirements` | `{required,preferred}`, each string or null | Both null |
| `benefits` | Full `{predefined:[codes],custom:[strings]}` (not the preview) | Both empty arrays |
| `skills` | Full skill array, entered order | `[]` |

Unknown, never-published, malformed or inactive-company ids return `404 not_found`.
Paused/closed vacancy detail and `/screening` return **410 `vacancy_unavailable`**:

```json
{"error":"vacancy unavailable","code":"vacancy_unavailable","data":{"id":"…","title":"Backend Go","company":{"id":"…","name":"Acme"},"availability":"paused"}}
```

`availability` is exactly `paused|closed`. These are the only four data keys;
company has only `id,name` (no logo). No description, compensation or screening
content is returned. List/search still exclude these vacancies. The frontend can
render the unavailable page with `noindex`; see [lifecycle effects](vacancy-lifecycle.md).
The id remains the draft/process UUID, preserving existing public page links.
No requester, hiring headcount, request date, delivery, pipeline, screening
question content, answer keys or hidden salary enters either public response.
Only the screening question count is added to these routes; the separate safe
`/screening` endpoint is unchanged.

Public errors have exactly `{error,code}`: `400 invalid_request` / `invalid_filter`,
`404 not_found`, or unexpected `500 internal_error`; only `410 vacancy_unavailable`
adds the exact tombstone `data` above. No public response has
an ETag or `Cache-Control: no-store`; no new caching policy is introduced.

## Projection and published-write guard

Migration `00020_create_vacancy_public_projections.sql` is additive, with a
cascade FK to the process, typed filter columns, JSONB rich content/benefits/
compensation, source draft version, generated Spanish tsvector and GIN index.
It rewrites no existing rows. Its down drops only the derived projection and
is **not data-preserving**. Keep it in its own migration commit.

Publishing writes the projection inside the process/audit/idempotency transaction.
Every published v2 draft save refreshes it in the draft/audit transaction, with
its exact source version and original publication time. This includes a no-op
save: existing P1 processes become discoverable after their next draft save,
without bumping draft version or adding a no-op audit. There is no
eventual-consistency worker.

Migration `00025_public_listing_enrichment.sql` adds ordered `skills TEXT[]` and
`screening_questions INTEGER` to existing projections. It backfills both from
UTF-8 canonical JSON in the source draft in the same transaction. Invalid JSON,
Unicode, duplicate keys, missing/wrong collections or invalid collection entries
fail loudly without echoing private source content; no guessed zero/default is
used. It leaves original projection/source columns unchanged. Down drops **only**
these two derived columns (their values are reconstructible). Keep 00025 and its
sqlc model update in their own migration commit. Publish and every published save
(including no-op saves) write both new values in the existing transaction.

While published, draft PATCH, delivery PUT and management PUT cannot leave any
§9.3 requirement missing. Rejection is the existing
`422 {error,code:"publication_incomplete",missing:[codes]}` in readiness table
order, with **no committed draft/config/projection/version/audit changes**.
Only `commitment_date_past` is exempt: clock passage does not undo publication.
Changing complete values remains allowed; other preconditions/validation stay
in their existing order. Pipeline/substate editability remains unchanged.

Migration `00031_vacancy_geography.sql` replaces projection free text with catalog
FKs/postal code and remote scope columns/indexes. Existing published test rows
remain visible with null geography; edits must satisfy mode-dependent readiness.
Draft string locations are cleared, remote scope defaults to null, and draft
versions advance. See [G2 migration and test map](geo-vacancy.md).

Migration `00042_public_requirements_profile.sql` adds checked, NOT NULL JSONB
without a default. It backfills every projection from its canonical BYTEA draft,
rejecting corrupt or ambiguous sources atomically. Historical objects preserved
by 00031/00041 (bare objects, schema markers, schema-1 and partial envelopes)
remain supported: missing requirement keys or old-shape languages produce the
entire empty profile, rather than inferred partial minima. Complete modern
requirements are validated and copied regardless of the historical schema marker.
Only selected requirement values become JSONB, so escaped NUL and literal
NUL-marker text in unrelated draft fields remain valid.
Publish and published saves update the profile in the existing transaction.
Down removes only the derived column and its validation function; source drafts
remain untouched, and dependency guards prevent cascading removal.

## Test-to-contract map

Paths below are relative to `backend/`.

| Test | §10 rules/effects |
| --- | --- |
| `application/publicjobs/projection_test.go` | §10.2 VAC-4 allowlist; shared plain derivation; §10.3 fixed/range/hidden/incomplete compensation and canonical decimals; rejects invalid persisted source |
| `application/publicjobs/projection_test.go` — `TestBuildProjectionRequirementsProfile` | H3b exact requirement keys, populated/default values and new seniority vocabulary |
| `cmd/api/public_requirements_profile_integration_test.go` — `TestPublicRequirementsProfileListDetailAndPublishedSave` | H3b exact list/detail shape per source; legacy defaults and mid mapping, other literals unchanged; published saves clear and restore requirements with source-version sync |
| `db/migrations/public_requirements_historical_integration_test.go` — `TestMigration00042PublicRequirementsHistoricalFixtureDatabase` | H3b compatibility with 00025/00031/00041 fixture shapes after actual 00041 rewrite; bare/schema-1/partial envelopes, each missing requirement key, old languages, NUL/marker strings; all projections backfilled without source mutation |
| `db/migrations/public_requirements_profile*_test.go` — `TestMigration00042PublicRequirementsDefinition`, `TestMigration00042PublicRequirementsBackfillChecksAndDown` | H3b populated/empty backfill, escaped NUL outside requirements, validation checks, source preservation, clean Down, corrupt/duplicate source atomic rollback |
| `application/publication/published_write_test.go` | §10.2 stable missing-code order, only past-date exemption, input unchanged |
| `application/publicjobs/catalog_test.go` | §10.3 strict params/default/boundaries; last-visible cursor across sources, exact rank/time, filter binding, limit+1; exact 25/30-key shape and nulls |
| `infrastructure/http/publicJobsHandler_test.go` | §10.3 anonymous 200/400/404/500; exact envelopes; no ETag/no-store; invalid params do not reach reader; no raw internal error |
| `application/publicjobs/profile_filter_test.go` — `TestParseQueryProfileFilters`, `TestProfileCursorBindingIsCanonicalAndBackwardCompatible` | H5 accepted vocabularies/decimals, strict invalid_filter cases, canonical selection/year cursor binding, changed/dropped dimensions rejected, frozen pre-H5 hashes with and without salary |
| `cmd/api/public_profile_search_integration_test.go` — `TestPublicProfileSearchFilters` | H5 real-router/SQL per-dimension matches, OR/AND, legacy mapping and minima, nulls, inclusive year/education boundaries, education ordering and ongoing exclusion, invalid_filter bodies, equivalent-years paging |
| `application/publicjobs/salary_filter_test.go` | SAL-8 salary keys: accepted one-sided/two-sided/zero/max amounts and every unit, each `invalid_filter` case, normalized cursor binding, unchanged binding without salary keys |
| `application/publicjobs/sort_total_test.go` | public-jobs-sort-total: `sort` values and `invalid_request` cases; recent hash/bytes unchanged; cursor bound to its sort; forged anchors rejected; total via one read, bounded at cap+1, capped, injectable cap, fallback count and 3-key envelope |
| `cmd/api/public_sort_total_integration_test.go` — `TestPublicJobsSortAndTotal`, `TestPublicJobsTotalCap` | public-jobs-sort-total over the production router and real SQL: recent byte-for-byte, salary desc/asc with ties, unit tiers, legacy and hidden last in both directions, paging at limits 1/2/4 without duplicates per sort, no hidden amount in cursors, cross-sort cursors and invalid sort 400, total with filters, cursor, empty page and past the end; 1000 → `capped:false`, 1001 → `capped:true` for every sort |
| `application/publicjobs/page_test.go` — `TestParseQueryPage`, `TestParseQueryPageExclusiveWithCursor`, `TestCatalogPageOffset`, `TestCatalogPageFallbackCountIgnoresOffset` | public-jobs-page-pagination: strict `page` grammar, single key, cap from the received limit at 1/3/7/10/20/50 and default, exclusivity with a valid cursor, offset `(page−1)·limit`, re-validation of direct queries, injected cap, next_cursor from the last visible row, fallback count without offset |
| `infrastructure/http/publicJobsHandler_test.go` — `TestPublicJobsHTTPPageParameter` | public-jobs-page-pagination: valid pages keep the 3-key envelope; every invalid page, page+cursor and above-cap case is the exact `invalid_request` body and never reaches the reader |
| `cmd/api/public_page_pagination_integration_test.go` — `TestPublicJobsPagePagination` | public-jobs-page-pagination over the production router and real SQL with 47 rows across sources, salary ties and equal `published_at`: for recent, salary desc/asc and with a filter, at limits 10/20/50 every page equals its slice of the keyset walk, pages concatenate without duplicates or gaps, last partial page has no cursor, next_cursor continues at page+1, pages past the end up to the cap return `[]` with the total, absent page = page 1 byte-for-byte; HTTP 400 cases |
| `cmd/api/public_salary_search_integration_test.go` | SAL-5..SAL-8 over real SQL: the SAL-7 example, inclusive bounds, one-sided bounds, exact cents, identical units, hidden/absent/legacy excluded only while active, HTTP `invalid_filter`, paging with equivalent amounts and rejected changed or dropped filters |
| `application/publicjobs/filters_test.go` | G5 imported-catalog membership, independent dimensions, fail-closed catalog outages |
| `cmd/api/public_geo_search_integration_test.go` | G5 state/municipality/work-mode OR and dimension AND, applicant-country eligibility and conservative legacy/migrated behavior, invalid filters on empty results, canonical cursor continuation, actual generated SQL state/municipality index capability and GIN containment-arm capability |
| `cmd/api/public_jobs_routes_test.go` | §10.3 real-router anonymous routes, strict error and public headers |
| `cmd/api/published_write_routes_test.go` | §10.2 existing 422 list envelope reused on all three writes, wrapped error, no success ETag, private no-store retained |
| `draftstore/public_projection_integration_test.go` | §10.2 projection absent before publication; publish creation; source-version refresh; guard rejection snapshots of all resources/audit/projection; past-date exemption; audit failure rolls back both draft and projection; P1 no-op materialization without version/audit change |
| `cmd/api/public_jobs_flow_integration_test.go` | §10.3 real SQL UNION: time/source/id and rank ordering, cross-source pagination, newer insertion stability, all filters and no employment mapping, strict source nulls and extras, hidden/incomplete/complete salary, privacy, inactive/deleted company visibility, 404 before publication, legacy route regression; §10.2 all three real guard rejections leave state unchanged |
| `application/publicjobs/catalog_test.go` — `TestCatalogEnrichmentExcerptAndLogo`, `TestCatalogEnrichmentPreviews` | §14.1/14.5 excerpts at 239/240/241, multibyte and combining code points, hard/word cuts, whitespace/empty, list/detail parity; both-source HTTPS/relative/HTTP/data/credential/malformed logo handling; preview 0/under/at/over limits, predefined-first and entered ordering, totals |
| `application/publicjobs/projection_test.go` — `TestBuildProjectionSkillsAndScreeningCount` | §14.3/14.5 validated trimming/order, full skills and questionnaire count, empty arrays/zero |
| `cmd/api/public_listing_enrichment_integration_test.go` | §14.1–14.5 real-router list/detail exact key sets and parity per source; public logos without source rewrites; full/preview benefits/skills and totals; applicant boundaries 0/9/10/24/25/49/50 with every fixture discarded; published questionnaire edits 2→1→0 with source-version sync; exact-count/candidate/private-content exclusion and legacy defaults |
| `draftstore/public_projection_integration_test.go` | §14.3 skills/count refresh on published save and atomic audit-failure rollback |
| `db/migrations/public_listing_enrichment*_test.go` | §14.3 existing-row ordered backfill, empty/zero, no original-state changes, down scope, malformed/UTF-8/duplicate/surrogate/wrong-shape source rejection with schema/data/version rollback |
| `db/migrations/vacancy_public_projection*_test.go` | §10.4 additive definition, typed/JSONB/version columns, generated weighted Spanish search and GIN, cascade FK, isolated up/down scope |

`application` and `infrastructure` refer to `internal/features/jobs/`;
`draftstore` means `internal/features/jobs/infrastructure/postgres/draftstore/`.
Existing P1 replay/race tests now use complete post-publication edits and expect
the guard when delivery clearing loses a race to publication. Existing legacy
handler/use-case/query tests and implementation remain unchanged.

## Validation

From `backend/`:

```sh
go tool sqlc generate
make test PKG='./internal/features/jobs/application/publicjobs ./internal/features/jobs/application/publication ./internal/features/jobs/infrastructure/postgres/draftstore ./internal/features/jobs/infrastructure/postgres/publicjobs ./internal/features/jobs/infrastructure/http ./cmd/api ./db/migrations'
make test-integration PKG='./internal/features/jobs/infrastructure/postgres/draftstore ./cmd/api' RUN='TestPublicProjection|TestPublicJobsFlow|TestPublication'
make test-integration PKG=./cmd/api RUN='TestPublicRequirementsProfile|TestPublicListingEnrichment'
make test-integration PKG=./db/migrations RUN='TestMigration00042'
make test-integration PKG=./cmd/api RUN='TestPublicSalarySearchFilters|TestPublicProfileSearchFilters'
make test-integration PKG=./cmd/api RUN='TestPublicJobsPagePagination|TestPublicJobsSortAndTotal|TestPublicJobsTotalCap'
make test-integration PKG=./db/migrations RUN='TestMigration00020|TestMigration00025'
make test
go vet ./...
go vet -tags=integration ./...
```

DB tests explicitly skip without `DRAFT_TEST_DATABASE_URL` pointing to a loopback
DB named `draft_test`. Do not create databases. The parent owns isolated-DB
execution, review, staging/commits and browser acceptance. Unit passes do not
prove transaction, real ranking or migration correctness.
