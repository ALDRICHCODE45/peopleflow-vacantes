# Company logo upload — frontend

Frontend half of `odd/tasks/company-logo-upload.md` (backend session, branch `feat/company-logo-upload`). Owners upload
the company logo in Configuración de la empresa; publishing the careers site requires it (`company_logo_missing`).
Branch `feat/company-logo-upload-ui` from `main` (c8e4d1e1).

## Specs

- **S1** (user, verbatim, via backend) «en que parte de la ui subo mi logo par poder publicar mi sitio web?»; decision
  «Construir la subida del logo (back + front)».
- **S2** Contract (backend, verbatim summary): upload with the existing direct upload `kind:"logo"` (uploads + complete)
  → `media_id`. `PUT /v2/me/company/logo` owner only, `no-store`, strict body `{"media_id":"<uuid>"}`; 200
  `{"logo_url":"https://app.staging.peopleflow.tech/media/sitios/<id>","logo_media_id":"<uuid>","updated_at":"<RFC3339>"}`,
  idempotent for the same media; media not of the company or not kind logo → 400 `validation_error`
  `fields:[{field:"media_id",code:"invalid"}]`; malformed → 400 `invalid_request`; non-owner → 403; no `APP_BASE_URL`
  → 503. `DELETE /v2/me/company/logo` owner only, 204, idempotent. `logo_url` stored absolute (APP_BASE_URL +
  `/media/sitios/<id>`); public responses gain no fields. Media is public by id even if the site is unpublished. No
  If-Unmodified-Since.
- **S3** Uploader in Configuración de la empresa (`/empresa/configuracion`), owner only, where the company initials are
  shown today (`features/employer-company/company-section.tsx:92`), reusing `editor/media/ImageField` with `kind="logo"`
  (PNG/WebP, min 64 px, 5 MB, crop). Shows the current logo, lets the owner replace and remove it; non-owners see it
  read-only.
- **S4** The editor's publication checklist link for `company_logo_missing` (`editor/publication.tsx:190`) lands on the
  uploader (anchor/highlight).
- **S5** The logo upload must not depend on `SECTIONS_V2_ENABLED` (create relay accepts `logo` only with v2 on today,
  `app/api/company/site/media/uploads/route.ts:31`).

## Tasks

| Task | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 Company logo client/actions (PUT/DELETE), settings uploader, checklist anchor, logo kind without v2 — Risk: item 3 (shared upload relay gate) | S1–S5 | worker + parent (multipart fallback gate), test-first; related 1569 + 57, requestPath 46/46, typecheck, eslint green | (this commit) |

## Log

- **L1** (user via backend, 2026-12-12) S1. Backend contract S2 (their S4–S7).
- **L2** Exploration: logo rendered as plain `<img>` (Avatar) everywhere, no next/image config or CSP;
  `features/jobs/schemas.ts:70-79` requires absolute https inside a `.strict()` company; employer-company schemas
  (`features/employer-company/api/company-client.ts:6,11-15`) are non-strict and have no `logo_url`; pattern to copy:
  `company-location-dialog.tsx` + `updateCompanyLocationAction` (without the 409 handling).
- **L3** (backend) Current logo comes from `GET /me/company` (no `/v2`; `GetMyMembership`) as `logo_url` inside the
  company view, `omitempty`: absent when there is no logo (never null). No `logo_media_id` there. After PUT use its
  `logo_url`/`updated_at`; after DELETE treat `logo_url` as absent. Backend `/uploads` accepts `kind:"logo"` with no
  flag: decoupling the frontend relay gate is enough.
- **L4** (backend final) PUT body exactly `{"media_id":"<36-char uuid>"}`; other shapes → 400 `invalid_request`; > 4 KiB
  → 413 `payload_too_large`; no APP_BASE_URL → 503 `service_unavailable`; not a company logo → 400 `validation_error`
  (media_id); 200 `{logo_url, logo_media_id, updated_at}` (RFC3339Nano UTC), idempotent; DELETE 204 idempotent;
  recruiter/stakeholder 403, no session 401; all no-store. A logo PUT/DELETE advances `companies.updated_at`: the
  location dialog (PATCH with If-Unmodified-Since) must use the refreshed value or it gets 409.
- **L5** T1 done: `features/employer-company/api/logo-client.ts`, `logo-actions.ts`, `company-logo-section.tsx` (`#logo`,
  owner only, ImageField kind logo), company strip shows the logo; after PUT the returned `updated_at` is adopted, after
  DELETE GET /me/company is re-read (tests prove the next location save uses the new token); checklist link
  `/empresa/configuracion#logo`; `logo` accepted with sections v2 off in both the direct-upload create relay and (parent)
  the multipart fallback route. Gaps: the non-owner note in settings does not mention the logo.
- **L6** (backend) committed 65e5a386 on feat/company-logo-upload (verify PASS S2–S7). Precedence: invalid body 400
  `invalid_request` → > 4 KiB 413 → non-UUID media_id 400 `validation_error` (before the base URL) → no APP_BASE_URL 503
  → foreign / non-logo media 400 `validation_error` → 200. UUID accepted in any case, stored lowercase. Deploy: backend
  first (migration 00074), then the frontend PR.
- **L7** Independent verify of 17df0fe1: S1–S5 PASS; related 1672/1672, requestPath 46/46, typecheck 0, eslint 0. Lows:
  413/503 show the generic «No pudimos confirmar el cambio…» copy; a non-owner landing on `#logo` gets no explanation.
- **L8** Full suite on 17df0fe1: 735 files passed, 1 skipped; 14139 tests passed, 2 skipped; `pnpm lint` 0 errors (13
  pre-existing warnings). Ready for PR after the backend PR (migration 00074).
