# Company logo upload

Owners need to upload the company logo: publishing the careers site requires `companies.logo_url`
(`backend/internal/features/companysites/infrastructure/postgres/store.go:57`, issue `company_logo_missing`), but no UI
or upload endpoint sets it. Backend here (branch `feat/company-logo-upload` from `origin/main` `c8e4d1e1`); frontend in
the peopleflow-vacantes-frontend session.

## Specs

- **S1** (user, verbatim) «en que parte de la ui subo mi logo par poder publicar mi sitio web?» — decision: «Construir
  la subida del logo (back + front)».
- **S2** An owner can upload a company logo (PNG or WebP, same rules as the site `logo` kind: ≥ 64 px a side, ≤ 6000 px,
  ≤ 5 MiB, metadata stripped) and replace or remove it; the stored logo makes `company_logo_missing` disappear from the
  publish checklist. Uploads must work on staging (Amplify body cap: direct S3 upload).
- **S3** Everywhere `logo_url` is rendered today (careers site, public jobs, saved jobs, settings) keeps working with
  the new value.
- **S4** Upload reuses the existing direct upload with `kind:"logo"` (`POST /v2/me/company/site/media/uploads` + `/complete`);
  no new storage path.
- **S5** `PUT /v2/me/company/logo`, owner only, `no-store`, strict body `{"media_id":"<uuid>"}`.
  - The media must belong to the caller's company and have `kind = 'logo'`; otherwise 400
    `{"error":"validation failed","code":"validation_error","fields":[{"field":"media_id","code":"invalid"}]}`, nothing
    written.
  - Sets `companies.logo_media_id` and `companies.logo_url = APP_BASE_URL + "/media/sitios/" + media_id` (absolute) in one
    update and records the existing company-updated audit event (no profile values in metadata).
  - 200 `{"logo_url":"<absolute url>","logo_media_id":"<uuid>","updated_at":"<RFC3339>"}`. Re-setting the same media
    is idempotent.
  - Malformed body 400 `invalid_request`; non-owner 403 (existing gate); `APP_BASE_URL` unset or not absolute http(s)
    → 503, fail closed.
- **S6** `DELETE /v2/me/company/logo`, owner only: clears `logo_media_id` and `logo_url`; 204, idempotent; audit as S5.
- **S7** Migration: `companies.logo_media_id uuid NULL REFERENCES company_site_media(id) ON DELETE SET NULL`. Existing
  `logo_url` values are untouched, and every reader keeps reading `logo_url` unchanged (S3). Media stay public by id
  whether or not the site is published (existing behaviour, by design).

## Tasks

| Task | Specs | Route | Commit |
| --- | --- | --- | --- |
| T0 Explore current `logo_url` consumers and the company update path; propose contract | S1–S3 | explore | |
| T1 Backend endpoint(s) + storage + tests — Risk: item 2 | S2, S3 | worker + independent verify | see next commit |
| T2 Frontend uploader (frontend session) | S2, S3 | frontend session | |

## Log

- **L1** (user, 2026-12-12) S1. Parent findings: `UpdateCompany` sqlc query has `set_logo_url` (text) but no route or
  screen uses it; `site-settings.tsx:147` only displays `company.logo_url`; the editor's «Logo» field belongs to the
  Logos section (clients/awards), not the company.
- **L2** Exploration (backend explore + frontend session): every reader needs an absolute URL. Public jobs keep only
  https (`publicjobs/enrichment.go:11-15`, `jobs/schemas.ts:70-79`); careers site and company profile need absolute
  http(s); OG/JSON-LD use it as is. Site media are public by id and unpublished-safe (`FindMedia` has no publication
  gate). There is no media delete path. Staging sets `APP_BASE_URL = local.app_url` (`infra/envs/staging/main.tf:277`).
  The frontend public company schema is strict, so no fields are added to public responses. Option A chosen (S4-S7).
  Out of scope, noted: `PATCH /me/company` still accepts any `logo_url` string unvalidated (pre-existing gap).
- **L3** (T1 backend worker, 2026-12-12, uncommitted on `feat/company-logo-upload`) S5–S7 implemented. Migration
  `00074_companies_logo_media` (Down refuses while any company references a media). `PUT`/`DELETE /v2/me/company/logo`
  in a NoStore + requireAuth + requireOwner group (`cmd/api/router.go`); handler `companies/infrastructure/http/
  companyLogoHandler.go` (token-walk strict body: unknown/duplicate/cased keys → `invalid_request`; non-canonical UUID →
  `validation_error` media_id invalid), use case `usecases/companyLogo.go`, port `CompanyLogoWriter`, adapter
  `postgres/companyLogoRepository.go` (row lock, SQL kind+ownership check on `company_site_media`, one UPDATE, audit
  `CompanyUpdated` `{}` in the same tx; unchanged PUT and already-clear DELETE write nothing and add no audit row).
  `APP_BASE_URL` via `runtimeconfig.LoadAppBaseURL`, optional at startup (warn log, PUT → 503). Tests: config, use case,
  handler, route gates (unit), `TestCompanyLogoFlow` + stakeholder gate table (cmd/api integration),
  `TestMigration00074CompanyLogoMedia`. Docs: `backend/docs/company-profile.md` «Company logo», `site-media.md`,
  contract `docs/contracts/company-careers-site-v1.md` §3.6.
- **L4** Independent verify: PASS S2-S7, no blockers. Note 1 fixed: docs precedence (UUID shape is checked before the
  base URL, so a malformed id is 400 even without `APP_BASE_URL`). Other notes kept as known limits: no logo-specific
  tombstone integration test (shared gate + `deleted_at` lock cover it); `logo_url` keeps the old URL if a media row is
  ever deleted (only metricsdemo deletes media). Full suite: `make test` 140 ok; `make test-integration` 142 ok + the
  known `TestRun_StartsOnlyWithValidExplicitMode` environment failure.
- **L5** (frontend session, Playwright against a disposable API, 2026-12-13) Bug: `GET /me/company` did not return
  `logo_url` (`companySummaryResponse`, `memberHandler.go`), so after a reload settings showed «Subir logo» although the
  logo was stored. The parent had pointed the frontend at the wrong DTO (`companyEditorViewDto`). Fix test-first: the
  key-set test `TestMembershipCompanyLocationAndTokenAllMembers` now requires `logo_url` (null or the URL), RED → GREEN.
  `TestCompanyLogoFlow` also checks `GET /me/company` after PUT and DELETE. 42 related integration tests pass.
