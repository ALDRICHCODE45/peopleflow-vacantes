# Jobs and careers-site review fixture

Start from `frontend/`: `node tests/fixtures/jobs-server.mjs` (default `127.0.0.1:4010`).

## Current public API

- `GET /v2/jobs`: strict public list items; `next_cursor` is always a string or null.
- `GET /v2/jobs?company_id=<uuid>`: company-isolated published vacancies, composed with the existing filters, visibility and pagination. Invalid/empty UUID → 400 `invalid_filter`; unknown company → empty list. Requests without `company_id` retain their original pools and behavior.
- `GET /v2/company-sites/nexo-labs`: rich published Nexo Labs snapshot with all 13 visible block types, varied layouts, Spanish copy, SEO, theme, company profile and media refs. Uses the existing vacancy fixture's valid rich-description document/envelope for the story. `Cache-Control: public, max-age=60`.
- `GET /v2/company-sites/nexo-equipo`: old slug; same body with current `slug: "nexo-labs"` (the frontend issues the 308). Unknown slugs → 404 `{error, code: "site_not_found"}` with `no-store`.
- `GET /v2/company-sites/media/{id}`: real WebP bytes, `public, max-age=31536000, immutable`, `nosniff`, sandbox CSP. Unknown IDs → 404 with `no-store`.
- `GET /v2/jobs/{id}`: strict vacancy detail with rich description, requirements profile, compensation, benefits, skills, applicant bucket and screening count.
- `GET /v2/catalogs/languages`
- `GET /v2/geo/countries`
- `GET /v2/geo/countries/MX/states`
- `GET /v2/geo/countries/MX/states/{state}/municipalities` (`19`, `14`)
- `GET /v2/geo/countries/MX/postal-codes/{cp}` (`64000`; other codes return `postal_code_not_found`)

Catalogs are deliberately small, deterministic test data, not a complete Mexican geography database. Unknown states return `state_not_found`.

The URL keys come from `src/features/jobs/url.ts`: repeated work modes, seniorities, states, municipalities and languages; single q, applicant_country, work_schedule, contract_type, professional_area, salary_min/max/currency/period/basis, years_of_experience, education_level and cursor. Repeated dimensions are OR, distinct dimensions AND. Search matches title/description tokens; title matches rank before description-only matches, retaining fixture order on ties.

### Pagination contract (approved fixture semantics)

The first page contains at most **2** filtered rows. It includes `next_cursor: "opaque a+b/c="` **only** if more filtered rows remain; empty and one-page results decode with `next_cursor: null`.

A cursor request models the **final page**, always without another cursor. When further rows exist, it returns all rows remaining after the first page, distinct from the first-page rows. When a cursor is supplied directly on a pool that fits in one page, it returns that single page (or an empty page for an empty pool). This direct-cursor behavior is intentional: the six-filter e2e starts at a nonempty final page without first visiting page one. Do not replace it with unconditional offset slicing, which would empty that direct singleton link. The final page decodes with `next_cursor: null`.

`pending-search` matches a dedicated vacancy and retains the legacy 300 ms response delay. The main vacancy now mentions React in its description; two React-titled vacancies rank ahead of it, so the six-filter React search has two distinct first-page rows and the main vacancy on the final page. All rows still pass the real AND predicates; no search term bypasses matching. The USD contract decoy has an explicit v2 `part_time` schedule, so it fails the active `full_time` predicate rather than leaking through the v1 contract-to-schedule mapping.

Public company careers sites (`src/app/(public)/empresas/[slug]/page.tsx`) can render `/empresas/nexo-labs` against this fixture without the backend. Nexo's company ID is `b478fb93-71b8-47bf-8eaa-b726d63e01a0`; it has **7 published vacancies** across Remoto/Presencial/Híbrido and Nuevo León/Jalisco, all with working detail endpoints. The existing two-row first-page/final-page pagination also applies here (2 + 5); the public renderer follows the continuation to read all seven.

Media IDs `b478fb93-71b8-47bf-8eaa-b726d63e03a0` through `…03a4` represent cover, gallery (two), portrait and story. They intentionally reuse `frontend/public/company/acme-cover.webp` (1600×900), with the original public-domain provenance/credit in `acme-cover.PROVENANCE.txt`. No download or image dependency is needed. This is a warehouse reference photo, **not actual Nexo staff/offices or a portrait**; gallery captions identify reference imagery, and the testimonial/company identities and addresses are fictional review data. The logo also uses this local fixture image. The video is a clearly labeled demonstration embed and is not fetched by the fixture.

Visitor application identity is handled locally by the product's session boundary; screening and CV reads are candidate-only. No authenticated submission API is simulated here.

## Pages opened from an email

`client-portal.mjs` answers `/v2/portal/*` (Laura, contact of a client, with two candidates and an interview) and `/v2/interview/*` (Renata, invited to one), for `tests/e2e/client-link.spec.ts`. Their links are `PORTAL_LINK` and `INTERVIEW_LINK`. `/__client-portal/move` moves both interviews one day, as a recruiter would; `/__reset` starts again.

## Authenticated careers editor API

This is an **in-memory review API**, not an authentication service. Like the employer dashboard fixture, private routes require an `authorization` header starting with `Bearer `; any fixture-only value works. No tokens or sessions are minted. The application's real session/company gate still applies when reviewing through Next.

- `GET /v2/me/company/site`: draft, `draft_version`, nullable `published` metadata, `has_unpublished_changes`, referenced `media`, and `updated_at`. Starts at version 1 with the published Nexo content, not a separate demo model. Responses use `Cache-Control: no-store` and `ETag: "<draft_version>"`.
- `PUT /v2/me/company/site/draft`: full document with `If-Match: "<draft_version>"`. Reuses the **product's `siteDraftSchema`** (including block limits, normalization and rich text), loaded from TypeScript in memory by `site-product-model.cjs`; requires the existing frontend dev dependencies, no build/output files. Canonically identical saves are no-ops; changes increment the version. Missing/malformed preconditions → 428/400; stale version → 412 `version_conflict` with `current` and current ETag. Invalid content → 400 `validation_error`; malformed JSON → 400 `invalid_request`; bodies over 1 MiB → 413.
- `POST /v2/me/company/site/publish`: owner only, with `If-Match`. Product `publishIssues` → 422 `publish_blocked`; success copies the draft and makes it visible on `GET /v2/company-sites/{slug}`. Later draft edits do not alter that snapshot. Public reads omit hidden blocks and unreferenced media. Republished old slugs return the current snapshot/slug.
- `POST /v2/me/company/site/unpublish`: owner only, no precondition; idempotently clears publication. Current and historical public URLs then return 404.
- `GET /v2/me/company/site/slug-availability?slug=...`: own/current and unused valid slugs are available; reserved/invalid slugs return their reason. `otra-empresa` is the deterministic other-company reservation (`taken`, PUT → 409 `slug_taken`). Reserved PUT slugs → 422 `slug_reserved`.
- `POST /v2/me/company/site/media`: multipart **exactly `kind` + `file`**, kinds `cover|gallery|portrait|story`. Returns 201 `{id, kind, url, width, height, content_type}`. Uploaded bytes live in memory and are anonymously readable at the returned `/v2/company-sites/media/{id}` with the same immutable/security headers as seeded media. Save a returned `media_id` to reference it; draft reads list referenced media only. Unknown media refs are rejected. Limits: 5 MiB/file, 200–6000 px/side, 300 uploads; PNG/JPEG/WebP signatures and dimensions are inspected rather than trusting the MIME label.

**Media fixture limitation:** the lightweight header reader is not a full image decoder or production sanitizer; uploads retain their bytes (no EXIF stripping, re-encoding, cropping, S3 or persistence). Use non-sensitive, well-formed test images only. Full malformed-image/security/storage behavior belongs to backend integration tests.

## Compatibility and controls

`/jobs` and `/jobs/{id}` remain because the current e2e suite still directly exercises the old fixture route (`vacantes.spec.ts`, fixture-health test). Employer dashboard routes continue to be delegated to `employer-dashboard.mjs`.

### Careers review controls

- `/__site?brand=orange&font=modern`: default orange `#EA580C` + Moderna.
- `/__site?brand=green&font=editorial`: green `#15803D` + Editorial.
- `/__site?jobs=empty`: empty Nexo jobs state (other companies and the unfiltered pool are unchanged).
- `/__site?jobs=default`: restore Nexo jobs without changing the theme.
- `font=classic` also works. Parameters are optional and composable; omitted values retain their state. Invalid values return 400 without partially applying changes.
- `/__site-draft?role=owner|recruiter`: default owner. Recruiters can read/save/upload but publish/unpublish return 403 `forbidden`.
- `/__site-draft?conflict=next`: the next authenticated PUT simulates another editor's SEO change, increments the server version and returns 412 with the newer `current`. Reads do not consume it; the following PUT behaves normally.
- `/__site-draft?offline=next`: the next authenticated PUT drops its connection without writing. Consumed once; following requests work normally.
- `/__site-draft?mode=new`: replace the draft with product defaults (hero + jobs, null slug/SEO, classic font, `#7835DB`, version 1), clear publication/history and uploads. Public Nexo URL becomes 404 until a valid draft is published.
- `/__site-draft?gate=forbidden|company_inactive|none`: simulate the shared 403 gates on every private site endpoint; `none` clears the gate. Missing Bearer headers still return 401 first.
- Draft-control parameters are optional/composable; invalid values return 400 atomically. If both fault controls are armed, offline is consumed first, conflict on the next PUT. `/__site` remains a visual-review override: it changes draft/published theme together without changing versions; ordinary API saves never do this.
- `/__reset`: restore the original published Nexo snapshot/draft/version, owner role, no gates or one-shot faults, orange/modern, Nexo vacancies and all existing jobs-control defaults; uploaded media URLs become 404. Site/media/control reads are not logged as jobs requests and do not inherit jobs failure/delay.

All existing controls remain: `/__health`, `/__reset`, `/__requests`, `/__failure?kind=5xx|schema|timeout`, `/__recover`, `/__visibility?id=...&visible=true|false`, `/__visibility?hidden=0|1`, `/__delay?ms=0..5000`. Failures remain armed until recovery/reset; recovery retains history; reset clears history, visibility, failure and delay. Controls/catalogs do not enter the jobs request log or inherit jobs failure/delay. List logs remain query-only (`""` on the canonical unfiltered v2 list), detail logs record the exact pathname including `/v2`.

Existing detail IDs retained (prefix `0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c`): `7d8e`, `7d90`, `7d92`, `7d94`, `7d96`. Added `7db0` (Pending Search), `7db1` and `7db2` (React roles), with matching detail endpoints. Existing sentinel pools and company IDs are retained. The default v2 pool includes the main, rich-detail, USD, React and Pending Search vacancies; the first page contains the main and rich-detail vacancies.

## Validation

From `frontend/`:

```sh
pnpm exec vitest run --config tests/fixtures/vitest.config.ts
node tests/fixtures/public-pages-smoke.mjs
PLAYWRIGHT_FIXTURE_ORIGIN=http://127.0.0.1:4010 pnpm exec playwright test tests/e2e/vacantes.spec.ts tests/e2e/vacantes-a11y.spec.ts --reporter=line --output tests/fixtures/playwright-results
PLAYWRIGHT_FIXTURE_ORIGIN=http://127.0.0.1:4010 pnpm exec playwright test tests/e2e/vacantes.spec.ts -g "recovers after timeout" --repeat-each=3 --reporter=line --output tests/fixtures/playwright-timeout-results
```

The isolated Vitest fixture binds an ephemeral port and uses the product's own public careers-site decoder, publish validator, strict list, detail, language and geography validators on HTTP responses. Careers tests cover the exact response keys, old/unknown slugs, all visible block types, branding/reset/empty controls, media bytes and headers, seven company-isolated jobs, filter conjunction, pagination, UUID errors and working job details. It also covers logging, filtering, hidden vacancies, persistent failure/recovery, timeout, delay and reset. The browser smoke needs the production app on `:3100` and fixture on `:4010`; it verifies real list content, the rich detail article/benefits and the visitor gate. Playwright output is confined to this fixture directory.

Draft extension test-first validation: **RED 6 failed / 11 passed → GREEN 17/17 passed**; delayed-writer CAS regression **RED 1 failed / 17 passed → GREEN 18/18 passed (exit 0)**. HTTP tests decode draft/error/availability/upload responses with the product schemas and cover CAS/no-op (including an overlapping streamed PUT), validation, snapshot isolation, publish/unpublish, old slugs, role/company gates, fresh defaults, one-shot faults, real media bytes and reset. The original eleven public/jobs tests remain green.

T6a test-first validation: **RED 4 failed / 7 passed → GREEN 11/11 passed (exit 0)**.

Prior browser results after the pagination/sentinel corrections (not rerun for T6a): Both unchanged list specs: **54 passed / 7 failed (exit 1)**; the requested pending-search, six-filter React pagination and USD conjunction cases pass, as does canonicalization. Timeout recovery separately: **3/3 repetitions pass (exit 0)**, also passing in the full run.

Remaining full-run failures:

- `vacantes-a11y.spec.ts:140`: keyboard-focus coverage expects a next-page link for singleton `q=frontend` results. With honest pagination no such link exists.
- `vacantes.spec.ts:219`: hero/layout test expects no desktop header login link, but one renders.
- `vacantes.spec.ts:422`: obsolete featured prototype status bubble.
- `vacantes.spec.ts:492`: obsolete disclosed prototype card (also expects only one default row).
- `vacantes.spec.ts:841`: pending-next test expects a next link for singleton `q=frontend` results. As above, advertising it would violate the approved no-phantom-pagination rule.
- `vacantes.spec.ts:968`: browser Back reaches `/vacantes` but the search control still contains `frontend`.
- `vacantes.spec.ts:1389`: obsolete dual-login menu.

Do not grow the `frontend` result pool merely to force the two next-link assertions green: unchanged visibility tests deliberately require that query to contain only the mutable main vacancy. These remaining assertions/product behaviors are outside fixture-only ownership.

### Local photos for visual reviews

`COMPANY_SITE_FIXTURE_IMAGES=/path/a.png:/path/b.jpg node tests/fixtures/jobs-server.mjs` serves those local files
(assigned to the site's media in order, round-robin; `.png`, `.webp`, otherwise JPEG) instead of the committed reference
image. Use it only to judge composition with realistic photos; never commit the photos.

### Employer identity for editor reviews

`GET /v2/me` (identity, role `recruiter` user type) and `GET /me/company` (membership: Nexo Labs, `role` following
`/__site-draft?role=`) answer any `Bearer` token so the `(empresa)` layout and the careers editor load against the
fixture with a real browser session. They never validate or mint tokens.

## Mock Cognito (embedded auth)

`node tests/fixtures/cognito-mock.mjs` (default `127.0.0.1:4599`, `COGNITO_MOCK_PORT=0` for an ephemeral port; prints
`cognito mock listening on <port>`). In-memory, test-only mock of the Cognito user pools API (awsJson1_1: `POST /`,
`Content-Type: application/x-amz-json-1.1`, `X-Amz-Target: AWSCognitoIdentityProviderService.<Op>`, no
`Authorization` header — anything else is `400 SerializationException`). It backs the frontend Cognito client
(`src/lib/auth/cognito/`, via `COGNITO_IDP_ENDPOINT`, never accepted when `NODE_ENV=production` — not even with
`PEOPLEFLOW_LOCAL_PREVIEW=true` — otherwise only with `NODE_ENV=test` or `PEOPLEFLOW_LOCAL_PREVIEW=true` and a loopback
origin; so the Next side of the e2e runs with `NODE_ENV=test`) and the backend's GetUser provider
(`IDENTITY_COGNITO_ENDPOINT`). It never logs passwords, codes or tokens.

Defaults (env overrides): client id `peopleflow-e2e` (`COGNITO_MOCK_CLIENT_ID`), client secret `peopleflow-e2e-secret`
(`COGNITO_MOCK_CLIENT_SECRET`), issuer `https://e2e.peopleflow.test/identity` (`COGNITO_MOCK_ISSUER`), audience
`peopleflow-e2e` (`COGNITO_MOCK_AUDIENCE`) — the backend contract's §e2e values.

Operations (PreventUserExistenceErrors=ENABLED behavior; SECRET_HASH verified on every call except GetUser).
Usernames are matched **exactly** (no trimming or case folding, unlike real Cognito's case-insensitive pools) so a
client that forgets to normalize the email (`trim().toLowerCase()`, done by `createCognitoClient`) fails here:

- `InitiateAuth` `USER_PASSWORD_AUTH` (hash of the username) → tokens; unknown user and wrong password give the same
  `NotAuthorizedException`; correct password on an unconfirmed user → `UserNotConfirmedException`.
  `REFRESH_TOKEN_AUTH` (hash of the **sub**, as real Cognito) → new access/ID tokens, no new refresh token. Other flows →
  `InvalidParameterException`.
- `SignUp` (policy: 8+ chars, lower, upper, number, symbol → else `InvalidPasswordException`; duplicate →
  `UsernameExistsException`; the `name` attribute is required, as in the real pool (L20) → else
  `InvalidParameterException` «Attributes did not conform to the schema: name: The attribute is required»), `ConfirmSignUp`, `ResendConfirmationCode`, `ForgotPassword`, `ConfirmForgotPassword`.
  Codes are 6 random digits; 5 wrong attempts → `TooManyFailedAttemptsException` until a new code. Unknown users get a
  delivery answer on resend/forgot and `CodeMismatchException` on confirm. `ForgotPassword` for an existing user without a
  verified email — every UNCONFIRMED sign-up, or a user seeded with `confirmed: false` / `emailVerified: false` — answers
  `InvalidParameterException` «Cannot reset password for the user as there is no registered/verified email or
  phone_number» and issues **no** reset code, as real Cognito does (L14 advisory 2); the frontend client maps it to the
  same silent ok an unknown email gets.
- `GetUser` (contract §GetUser stub): body exactly `{"AccessToken": "<token>"}`; verifies the RS256 signature, `iss`,
  `token_use=access` and `exp`; `200` success (`email_verified` `"true"`), `200` unverified (`"false"` for users seeded
  with `emailVerified: false`), `NotAuthorizedException` for an invalid, tampered, expired or orphaned token.
  `email_verified` always carries a `Value`.

Access tokens: header `{"alg":"RS256","typ":"JWT","kid":"e2e"}`, claims `iss`, `aud`, `sub`, `iat`, `exp` (`iat + 3600`),
`token_use=access`, `client_id`, `username=sub`, `scope=aws.cognito.signin.user.admin` (backend PEM mode, contract D12).

**Keys:** no private key is committed. Each start generates an ephemeral RSA-2048 pair, unless the e2e orchestrator
passes `COGNITO_MOCK_PRIVATE_KEY_FILE=<path to a PKCS#8 PEM>`. Only the SPKI public key is exposed.
**Startup order for e2e:** start the mock first → `GET /__cognito/public-key` → start the backend with that PEM in
`IDENTITY_JWT_PUBLIC_KEY_PEM` (real newlines), `IDENTITY_JWT_MODE=pem`, `APP_ENV=test`, issuer/audience above,
`IDENTITY_PROVIDER=cognito_getuser`, `IDENTITY_COGNITO_REGION=us-east-1`, `IDENTITY_COGNITO_ENDPOINT=http://127.0.0.1:<port>`
→ start Next with `COGNITO_IDP_ENDPOINT=http://127.0.0.1:<port>`, `COGNITO_CLIENT_ID`/`COGNITO_CLIENT_SECRET` = the
mock's values.

Test-only controls (loopback, never in production):

- `GET /__cognito/public-key` — SPKI PEM (`-----BEGIN PUBLIC KEY-----`).
- `GET /__cognito/codes?email=<email>` → `{"confirmation": "123456" | null, "reset": "123456" | null}` (last unused codes).
- `POST /__cognito/users` `{"email","password","name"?,"sub"?,"confirmed"?: true,"emailVerified"?: true}` → `201 {"sub"}`
  (seeds a confirmed user; `409` on duplicates).
- `POST /__cognito/expire-code` `{"email","kind": "confirmation" | "reset"}` → the code answers `ExpiredCodeException`.
- `POST /__cognito/fault` `{"operation": "<Op>","error": "<Name>Exception" | "ServiceUnavailable"}` → the next call of
  that operation answers that error (`500` for `InternalErrorException`/`ServiceUnavailable`, else `400`), once.
- `POST /__cognito/reset` — clears users, codes, refresh tokens and faults (the key pair stays).

Validation: `pnpm test --config tests/fixtures/vitest.config.ts tests/fixtures/cognito-mock.test.ts` (raw HTTP contract,
SECRET_HASH, existence hiding, RS256 verification with the published key, GetUser shapes, controls) and
`pnpm test src/lib/auth/cognito` (includes the real client against this mock).

## Embedded-auth accounts (A4.7)

`embedded-auth-accounts.mjs`, mounted first in `jobs-server.mjs`, answers the identity and company routes of the sign-up →
onboarding flows **only for access tokens minted by the mock Cognito** (unverified `iss` equal to the mock issuer, then
verified by calling the mock's own `GetUser`, exactly as the backend's `cognito_getuser` provider does: signature, issuer,
`token_use`, expiry, existing user). Any other `Bearer` falls through to the older fixtures above, which keep answering
it as the Nexo Labs recruiter. In memory, per process; `/__reset` (or `POST /__embedded-auth/reset`) clears it. Set
`COGNITO_MOCK_ORIGIN` (default `http://127.0.0.1:4599`) when the mock runs elsewhere. Never logs tokens, emails or names.

- `GET /v2/me` → `{role, user}`, or `{role: null, user: null}` before onboarding.
- `POST /v2/me/candidate-account` / `POST /v2/me/employer-account` `{full_name}` (2–120, strict body) → 201 created,
  200 already that role, 409 `account_exists` (other role), 409 `email_in_use`, 422 `email_not_verified`, 400
  `validation_error`; an unknown or tampered token → 401, the mock unreachable → 503 `identity_unavailable`.
- `GET /me/company` → membership (`owner`), 404 `not_found` for a recruiter without a company, 401 without an account,
  403 for a candidate.
- `POST /companies` `{name, rfc, industry_id, website?}` → 201 company (`location: null`), 409 `already_exists` (own
  company or RFC taken), 409 `industry_unavailable`, 400 `validation_error`, 401 / 403 as above.
- `POST /v2/me/session/start|end` → 204 (session audit acknowledged, nothing recorded).
- `GET /industries` (anonymous, any caller): `tecnologia`, `manufactura`, `servicios`.

## E2e stack (A4.7)

`playwright.config.ts` starts the stack itself unless `PLAYWRIGHT_APP_ORIGIN` is set (then nothing is started, the old
hand-started workflow). Order: the mock Cognito on `:4599`, this fixture API on `:4010` (with `COGNITO_MOCK_ORIGIN`),
then `next dev` on `127.0.0.1:3100` with `NODE_ENV=test` (the Cognito endpoint override is refused under
`NODE_ENV=production`), `COGNITO_IDP_ENDPOINT=http://127.0.0.1:4599`, the mock's client id / secret, fixture-only
`NEXTAUTH_*`, `PEOPLEFLOW_API_BASE_URL=http://127.0.0.1:4010` and every social flag `off`. With `NODE_ENV=test` Next
reads `.env` but never `.env.local`; the keys the auth flows depend on are pinned in the config. Outside CI an already
listening server on those ports is reused, so a hand-started stack (or a server without the mock) is used as is.
`next dev` writes its output into `frontend/.next`, replacing a previous production build there.

From `frontend/`: `pnpm test:e2e tests/e2e/embedded-auth.spec.ts` (sign-up → code → onboarding for both audiences,
generic sign-in error, unconfirmed → verify with auto-resend, password reset, logout, rate limit; no password or code
ever in a URL), `pnpm test:e2e tests/e2e/login-acceptance.spec.ts`, `pnpm test:a11y tests/e2e/login-acceptance.spec.ts`.
Each run starts a fresh Next (fresh in-memory rate-limit counters). Next fills `X-Forwarded-For` with the loopback
socket address, so the per-IP budgets apply: one spec run spends about 19 of the 50 sign-ins per 15 min and 2 of the
10 sign-ups per hour. Re-running several times against a reused, still-running server can hit them; restart it.

The fixture server loads product TypeScript through `site-product-model.cjs`, which maps the `@/` alias to `src/`
while loading (a product import through `@/features/candidate/model` used to stop the server at startup, L13).
Validation: `pnpm test --config tests/fixtures/vitest.config.ts tests/fixtures/embedded-auth-accounts.test.ts`.
