# Careers site areas: manual mode (backend)

Backend half of the frontend session's `odd/tasks/site-areas-and-logo-ui.md` (worktree
`/home/aldrich_coder45/Desktop/workspace/peopleflow-vacantes-frontend`, branch `feat/site-areas-and-logo-ui`). Branch
`feat/site-areas-manual` from `origin/main` `1456ea67`.

## Specs

- **S1** (user, verbatim, relayed by the frontend session) «no me deja ingresar Areas de la empresa, me dice que tengo
  que tener vacantes publicadas […] debería existir la opción de "tomar de las vacantes publicadas" o simplemente
  ingresar las áreas que tienes en tu empresa». User decision for manual mode: «Del catálogo + descripción».
- **S2** `areas.content.source`: `"vacancies"` | `"manual"`.
  - Absent or `null` means `"vacancies"`, so every stored document stays valid.
  - A missing `source` is **not** added on save, so stored documents and old clients are unchanged.
  - Any other value fails with `content.source` `invalid`.
- **S3** Manual mode: `content.items[]`.
  - Each item is exactly `{key, description?, icon | photo}`.
  - `key` is in `ProfessionalAreas` and unique within the block.
  - `description` is optional text of at most 160 characters, under the same text rules as other block strings.
  - Exactly one of `icon` (enum `icons`) or `photo` (media of kind `gallery`), as in overrides today.
  - At most 16 items; an absent or `null` list is normalized to `[]`.
  - Error codes are the existing ones on `content.items[i].<field>`: `required`, `invalid`, `duplicate`, `too_long`,
    `not_allowed`.
  - A non-empty `overrides` in manual mode → `content.overrides` `not_allowed`.
- **S4** Vacancies mode (and absent `source`) keeps today's `overrides` rules exactly. A non-empty `items` in this mode →
  `content.items` `not_allowed`.
- **S5** Publishing:
  - Manual: complete when `title` is set and there is at least one item.
  - Vacancies: unchanged, title only.
  - The issue code for an incomplete block is the one used today for incomplete blocks.
- **S6** Contract `docs/contracts/company-careers-site-v1.md` (areas section) and backend docs updated. Public read:
  the stored `content` (with `source` and `items`) is served as is.

## Tasks

| Task | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 Validator + publish rule + tests + contract | S2–S6 | worker | see next commit |

## Log

- **L1** (2026-12-13) Request relayed by the frontend session with the user's decision (S1). Current validation:
  `application/sections.go:231-272` (`areaOverrides`), `document.go:63` (areas rule, special `overrides`),
  `document.go:481` (areas complete = title only). Decision (parent): keep `overrides` for vacancies mode, and add
  `items` for manual mode only. Not unified, to avoid touching stored documents or old frontend schemas.
- **L2** (2026-12-13) T1 implemented (worker, uncommitted). `areas` rule special = `source`, `overrides`, `items`
  (so both become allowed content keys for areas only); `sections.go` `areaContent` dispatches by `source`:
  vacancies/absent/null → `areaOverrides` (unchanged) + `items` must be empty (absent stays absent, null → `[]`);
  manual → new `areaItems` (keys `key`, `description` ≤ 160 via `v.text`, `icon` enum, `photo` gallery) + `overrides`
  must be empty (absent/null → `[]`). `source` is checked strictly (no trim; `""`, `"Manual"`, non-string →
  `content.source` `invalid`), never inserted, `null` kept. Publish: areas manual needs title + ≥1 item
  (`block_incomplete`). Text rule note: companysites block strings do not reject control characters (only trim +
  length), so `description` follows that same rule; a parity test pins description = intro behavior. Tests:
  `application/document_areas_manual_test.go`, cases in `document_sections_v2_test.go` (`areas items` now
  `not_allowed`), `cmd/api/company_site_sections_v2_routes_test.go`, integration `TestCompanySiteAreasManualFlow`.
  Contract §2.3 areas + `backend/docs/site-media.md` updated.
- **L3** Full suite: `make test` 140 ok; `make test-integration` 142 ok + the known `TestRun_StartsOnlyWithValidExplicitMode`
  environment failure. No high-risk item (additive validation; stored documents unchanged), so no independent verifier.
  Risk: none.
