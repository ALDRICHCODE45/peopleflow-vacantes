# Careers site areas, «Nuevo» badges and the company logo UI

Three improvements asked together on staging: areas in the careers-site editor without depending on published
vacancies, no «Nuevo» badges on section variants, and a redesigned company-logo UI in Configuración, done with the full
quality process (design system, UX research, design directions, implementation, Playwright checks with edge cases).
Branch `feat/site-areas-and-logo-ui` from `main` (1456ea67).

## Specs

- **S1** (user, verbatim) «con el editor de creacion del sitio web, no me deja ingresar Areas de la empresa, me dice que
  tengo que tener vacantes publicadas, eso no me gusta y no tendria que ser asi, deberia existir la opcion de "tomar de
  las vacantes publicadas" o simplemente ingresar las areas que tienes en tu empresa». Editor message today: «Las áreas
  aparecen aquí cuando tengas vacantes publicadas con un área profesional.»
- **S2** (user, verbatim) «en algunas cosas o variantes de diseno de las secciones, hay una leyenda de "nuevo" eso no es
  necesario, quitalo por favor.»
- **S3** (user, verbatim) «la ui para subir el logo se ve horrible sin ofender hermano, hay que mejorarla demasiado»
  (screen: `/empresa/configuracion`, «Logo de la empresa» card).
- **S4** (user, verbatim, process) «revisas que todo siga tu sytem design, lo actualizas, investigas las mejores
  practicas de ux/ui para este caso, realizas opciones, implementamos y lo revisas todo con playwrite para asegurate de
  que todo se vea bien, haces cosas que un usuario podria hacer, edge cases, etc..»

## Tasks

| Task | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 Explore areas rendering (frontend vs backend), «Nuevo» badges, local Playwright setup | S1, S2, S4 | explorers | |
| T2 Sync `design/system.md` + `design/system.html` with the current sources | S4 | worker | (T2 commit) |
| T3 Design directions: logo card (and areas source choice) with UX research; user picks | S1, S3, S4 | parent design + canvas | |
| T4 Remove «Nuevo» badges | S2 | worker, test-first; related 1745 pass, typecheck, eslint green | (T4 commit) |
| T5 Areas: manual or from published vacancies — implements `careers-areas-source/01` | S1, L6, L7, L11 | worker, test-first; related 1838 pass, typecheck, eslint green | c7e1979a, f6bbd0dc |
| T6 Implement the chosen logo design — `company-logo-settings/02` + square logo tile | S3, L11 | worker, test-first; related 881 + 582 pass, typecheck, eslint green | 3a550821 (+ gaps follow-up) |
| T7 Playwright walkthrough with user actions and edge cases (desktop + mobile, light/dark) | S4 | worker (real API, disposable DB) | partial: 4 bugs (L14) |
| T7b Re-run the walkthrough on the fixed cases (logo reload, wide crop, photo cards, undo, wide logos) against a throwaway backend that merges feat/site-areas-manual + fix/me-company-logo-url | S4 | worker | |
| T8 Fix T7 findings (parent review of screenshots added: wide logos are unreadable in 40 px square tiles; saving a logo fires two toasts plus the inline status): logo crop min, photo-card layout, undo after source switch, wide logos in the header/row tiles, duplicate toasts, published-site checklist copy | S1, S3, S4 | worker, test-first; related 1652+2 pass, typecheck, eslint green; toast was one Sileo toast (guard test) | (T8 commit) |

## Log

- **L1** (user, 2026-12-13) S1–S4 with two screenshots: the editor «Áreas de trabajo» section showing the empty state
  while the right panel lists Producto, Recursos humanos, Tecnología y sistemas, Administración y finanzas; and the
  Configuración «Logo de la empresa» card (initials tile, «Sin logo», «Nuevo logo», plain dropzone).
- **L2** UX research (logo upload, 2026-12-13): never auto-crop a logo — show it whole (contain) and let the owner decide
  any crop (propellant.masschallenge.org/guidelines/images); say what asset the product needs and its constraints before
  the pick (saasframe.io appearance customization); anatomy = picker/dropzone + preview + validation guidance + progress
  + replace/remove (uxpatterns.dev image-upload); the filled state stays focusable with explicit Replace/Remove buttons,
  Enter/Space on the empty dropzone opens the picker, paste supported (image-drop-input a11y); a visible button is the
  dependable baseline next to the dropzone, label with the purpose «Sube el logo de tu empresa» (macmyths); show the
  final result before/while uploading with honest progress (filestack). Workspace-logo references: Linear, Vercel-style
  card (saltbo/zpan#335). Implication for PeopleFlow: preview the logo where candidates see it (careers-site header,
  vacancy card avatar) and on light and dark backgrounds, since transparent PNG/WebP is recommended.
- **L3** Exploration (areas, badges): areas render only from `deriveSiteAreas(jobs)` over PUBLISHED jobs
  (`frontend/src/features/company-site/public/site-areas.ts:21-28`, `site-blocks-v2.tsx:379-410`); editor items are
  only `overrides` `{key: PROFESSIONAL_AREAS enum, icon|photo}` (`model.ts:257-269`) that restyle areas already derived,
  so 4 overrides with no published vacancy render nothing. Filtering is frontend only; the backend stores/validates
  overrides and never filters (`backend/internal/features/companysites/application/sections.go:231-272`,
  `document.go:63,481`). No `source` field exists: two sources need a contract change (docs/contracts/
  company-careers-site-v1.md:202-257, backend document.go/sections.go + tests, frontend model/defaults/forms/public
  render/placeholder/validation). Area cards filter vacancies by catalog key (`site-area-filter.tsx`), so free-text
  areas could not filter. «Nuevo»: `editor/variant-picker.tsx:62` badge; «Nueva» `editor/section-library.tsx:101`;
  the library chip «Nuevas · N» (`section-library.tsx:21,26,65-66,81`); keep unrelated «Nueva» badges (invitations,
  vacancy header). `sections-v2-editor.test.tsx:147` clicks «Nuevas · 3».
- **L4** (user, 2026-12-13) decisions: manual areas → «Del catálogo + descripción (recomendado)» (catalog area with icon
  or photo and an optional description; clicking a card still filters vacancies); «Nuevas · 3» library chip → «Sí,
  quitalo también». So S2 covers the variant «Nuevo» badge, the library «Nueva» badge and the «Nuevas · N» chip.
- **L5** Local Playwright recipe (exploration): fixtures cannot cover the logo (no `/v2/me/company/logo`, fixture
  multipart refuses `logo`), so the walkthrough runs against the real Go API: `cd backend && make db-up && make
  db-migrate`; mock Cognito `COGNITO_MOCK_PORT=4599 node frontend/tests/fixtures/cognito-mock.mjs`; API with
  `APP_ENV=test IDENTITY_JWT_MODE=pem IDENTITY_JWT_ISSUER=https://e2e.peopleflow.test/identity
  IDENTITY_JWT_AUDIENCE=peopleflow-e2e IDENTITY_JWT_PUBLIC_KEY_PEM=<GET :4599/__cognito/public-key>
  IDENTITY_PROVIDER=cognito_getuser IDENTITY_COGNITO_REGION=us-east-1 IDENTITY_COGNITO_ENDPOINT=http://127.0.0.1:4599
  APP_BASE_URL=http://127.0.0.1:3100 CV_STORAGE_ROOT=<tmp>` (`make run`, disk storage → multipart fallback); frontend
  `next dev` on 127.0.0.1:3100 with the env of `playwright.config.ts:36-53` pointing at :8080; specs with
  `PLAYWRIGHT_APP_ORIGIN=http://127.0.0.1:3100`, seeding users via `POST :4599/__cognito/users`. Never `docker compose
  down -v` (user's real local data); prefer a disposable database. Port 3000 is the user's.
- **L6** (backend contract, their odd/tasks/site-areas-manual.md S2–S6, branch feat/site-areas-manual): `content.source`
  `"vacancies"|"manual"`, absent/null = vacancies, never added on save; other values → `content.source` `invalid`.
  Manual: `content.items[]` `{key (ProfessionalAreas, unique), description? (≤ 160 chars, same text rules), icon (enum)
  | photo (media kind gallery) — exactly one}`, max 16, absent/null → `[]`; errors at `content.items[i].<field>` with
  `required|invalid|duplicate|too_long|not_allowed`; non-empty `overrides` in manual → `content.overrides`
  `not_allowed`. Vacancies: `overrides` as today; non-empty `items` → `content.items` `not_allowed`. Publish: manual =
  title + ≥ 1 item; vacancies = title (unchanged), same incomplete-block issue code. Public read serves content as is
  (with source/items): the frontend public areas schema must accept them before any document has them.
- **L7** (backend final details, docs/contracts/company-careers-site-v1.md on feat/site-areas-manual): `source` strict
  `"vacancies"|"manual"|null` (`""`, `" manual"`, `"Manual"` → invalid); null kept, absent not added. Manual
  normalization: items/overrides absent|null → `[]`; each item → `{key, description, icon, photo}` with null for
  missing; description trimmed, empty → null. Vacancies: absent items stay absent, `items: null` → `[]`. Errors
  (p = blocks[i]): `p.content.source` invalid; `p.content.items` not_allowed (vacancies) | invalid (not a list) |
  too_long (> 16); `p.content.overrides` not_allowed (manual); item k null → required; unknown item field →
  unknown_key; item key field required|invalid|duplicate; item description too_long (> 160) | invalid; item photo
  not_allowed (icon and photo together); item icon required (neither) | invalid; item photo media_id invalid; item
  photo invalid (foreign or not kind `gallery`). Publish: `block_incomplete` at blocks[i] when manual lacks title or
  items. Description does not reject control characters (like other block texts).
- **L8** Design `design/careers-areas-source/`: 01-origen-en-propiedades.html (source list at the top of Propiedades +
  today's accordion; carries customized areas into manual, confirms going back), 02-catalogo-y-detalle.html (multi-pick
  from the catalog, compact list, per-area detail, immediate switch with «Deshacer»), 03-comparar-antes-de-cambiar.html
  (source cards with thumbnail and today's count, «Ahora»/«Después» comparison before switching, all fields visible).
  Rendered headless at 1440 (no page errors) and reviewed by the parent.
- **L9** (backend) manual areas committed on feat/site-areas-manual (full suite green except the known environment
  failure); contract = L6/L7 unchanged. Deploy order: backend → frontend.
- **L10** Design `design/company-logo-settings/`: 01-panel-con-vista-previa-en-vivo.html (controls left, «Así lo ven
  los candidatos» preview right, light/dark), 02-fila-compacta-y-hoja-para-revisar.html (one settings row + a sheet to
  pick, preview and «Guardar logo»), 03-escenario-del-sitio-como-zona-de-carga.html (the card is a careers-header mock;
  drop into the logo spot; light/dark/transparent background). Self-check: 74 runs, 0 a11y violations, 0 console
  errors; parent re-rendered all three headless (no errors) and reviewed them.
- **L11** (user, 2026-12-13) picks: logo → «02 · Fila compacta + hoja» (chosen artboard
  `design/company-logo-settings/02-fila-compacta-y-hoja-para-revisar.html`; 01 and 03 are alternatives); areas → «01 ·
  Origen arriba + acordeón» (chosen `design/careers-areas-source/01-origen-en-propiedades.html`; 02 and 03 are
  alternatives); logo shape → «Sí, cuadro con logo completo (recomendado)»: the company logo is shown whole in a
  square tile with a light background also in dark mode, everywhere candidates see it (careers header, vacancy cards,
  /vacantes list/detail, saved, editor) instead of the cropping round avatar. Handoffs sent for both artboards.
  Parent defaults for the logo designer's open questions: keep «Mínimo 64 px; se ve mejor desde 256 px»; read-only
  copy points to «la persona dueña de la cuenta» (existing wording); paste (Ctrl+V) and dropping on the sheet are in;
  crop stays optional (free crop as today, no presets); removing the logo asks for confirmation and, when the site is
  published, says the site stays online but cannot be published again until a logo is set (to confirm with backend).
- **L12** (backend) removing the logo keeps the site published; the public read builds `company` live and returns
  `"logo_url": null`; only republishing is blocked (`company_logo_missing`). Confirmation copy: «Tu sitio seguirá
  publicado sin logo, pero no podrás volver a publicar cambios hasta que subas uno nuevo.» Bug found: the public site
  schema `frontend/src/features/company-site/public/schema.ts:17` (and `api/company-profile.ts`) rejects null, so a
  published site would fail to render after removing the logo — fixed inside T5 (nullable + initials fallback).
- **L13** (talento session, owner's decision relayed) add a same-tab link «Deja tu CV en la base de talento» in the
  candidate footer «Tu perfil» column, the candidate dashboard visitor card (secondary link like «¿Eres empresa?
  Publica vacantes») and optionally the /candidatos navbar, URL from `NEXT_PUBLIC_TALENT_URL` (staging
  https://talento.staging.peopleflow.tech; prod undefined), hidden when unset. Separate task after this feature.
- **L14** T7 walkthrough (2026-12-13, frontend 8a8f6d67 + backend feat/site-areas-manual 6daf71a3, disposable Postgres
  16 `pf-e2e-walk` :55440 tmpfs, mock Cognito :4599, API :8090 disk storage, `next dev` :3100, Chromium 151, 1440/390,
  light/dark; screenshots in /tmp/pf-walk/shots). Pass: logo row/sheet, JPG/SVG/GIF/32 px/9.3 MB rejections, PNG and
  WebP review (503 → multipart), paste, square crop, discard prompts (Escape/✕), save, «Quitar» copy (unpublished and
  published), keyboard (opener → sheet → Escape returns focus), mobile bottom sheet, `#logo` opens step 1 (owner, not
  recruiter); areas empty state, «Ingresar áreas manualmente», catalog without duplicates, 160 limit, reorder (menu and
  keyboard), remove + «Deshacer», source switch confirm and carry-back, 16 limit, checklist, publish, public cards,
  square tile, initials after removing the logo with the site published; no «Nuevo/Nueva/Nuevas» in the library or
  any of 16 sections' variants. Bugs: (1) `GET /me/company` (backend `companySummaryResponse`, memberHandler.go) never
  returns `logo_url`, so after any reload Configuración shows «Necesario para publicar»/«Subir logo» (owner) or «Tu
  empresa aún no tiene logo» (recruiter) while `companies.logo_url` is set; the owner cannot reach «Cambiar logo» or
  «Quitar» without uploading again (contradicts company-logo-upload-ui L3). (2) Logo crop reuses `cropImage`'s 200 px
  minimum (`editor/media/crop-image.ts:8`): an 800 × 200 logo cannot be cropped at any zoom (logo minimum is 64 px).
  (3) «Tarjetas con foto» area cards (aspect-4/3) clip long descriptions mid-line and squash the icon tile (48 × 41 at
  1440 public, 48 × 29 in the editor preview). (4) «Deshacer» of a removed area after confirming «Tomar de las vacantes»
  restores stale content: the source flips back to manual with only that area. Minor: fast Tab (< ~50 ms) briefly
  leaves the sheet (Base UI guards); checklist says «aún no es público» on a published site; Portada row chip
  «Incompleta» clipped at 1440 (pre-existing).
- **L15** (backend) bug 1 fixed on `fix/me-company-logo-url` (from origin/main, separate from areas, not pushed):
  `GET /me/company` now always returns `company.logo_url` (null or absolute URL); exact-keys test RED→GREEN,
  `TestCompanyLogoFlow` checks GET after PUT and DELETE, 42 related integration tests pass. Deploy order with the
  frontend PR does not matter (schema accepts absent, null or string).
- **L16** T7b re-run (2026-12-13, frontend a11c76c0 + throwaway detached worktree feat/site-areas-manual 6daf71a3 with
  fix/me-company-logo-url e19368cb merged, no conflicts, `--no-commit`, then aborted and removed; disposable Postgres 16
  :55440 tmpfs, mock Cognito :4599, API :8090, `next dev` :3100, Chromium 151; screenshots *-v2 in /tmp/pf-walk2/shots).
  Pass: bug 1 (reload keeps the logo for the owner: row 192 × 64, strip 144 × 48; the recruiter sees «Solo lectura» + «Ver
  vista previa», a preview without owner actions; `#logo` with a logo highlights and focuses the row, no sheet), bug 2 (an
  800 × 200 crop saves as 616 × 154), bug 4 (the toast is gone after switching to vacancies; DB `source=vacancies`,
  0 items), a single Sileo toast on save, the published-site checklist copy «tu sitio sigue en línea con la versión
  publicada», a square WebP stays square (28/40/48/64 px), and smoke tests A1–A3, C3–C5 (no «Nuevo»), C20 public, recruiter.
  Bug 3 is partly fixed: the icon tiles are 48 × 48 and descriptions clamp to 4 whole lines, but the text column of
  «Tarjetas con foto» is wider than the card's content box, so descriptions are cut horizontally at the right edge.
  The overrun is 61 px in the editor preview (232 px cards: «nuest…», «del pa…») and 17 px on the public site at 1440
  (276 px cards; the text runs into the right padding). Mobile is fine. New: on the public mobile header (390), the
  wide-logo tile (96 × 40) pushes «Andamios del Norte» (right edge 300) under the menu button (left edge 278).
  Minor: with a wide logo, the row's inline status keeps the fixed `md:pl-20`, so it starts at 486 px under the
  192 px tile while the title starts at 590 px. Changing only the hash on the same page (`/empresa/configuracion` →
  `#logo`) neither highlights the row nor opens the sheet (from another page both work). Not exercised: vacancy-card or
  list tiles with a real published vacancy.
- **L17** Final check of L16 (2026-12-13, frontend 524851f0; same throwaway backend combination, clean merge, aborted
  and removed; disposable Postgres 16 :55440 tmpfs; :4599/:8090/:3100; screenshots *-v3 in /tmp/pf-walk3/shots).
  Company name «Andamios y Estructuras Metálicas del Norte de México», 800 × 200 logo. Pass: «Tarjetas con foto» text
  column = card content width (200/200 editor preview at 232 px cards, 244/244 public 1440, 310/310 public 390; light
  and dark), no horizontal cut, 4 whole lines, icon tiles 48 × 48. Public header at 390: tile 96 × 40, name 132–254
  clamped to 2 lines with an ellipsis and `title` = full name, ☰ at 278, 0 px overflow (light and dark). Desktop
  settings row: the status icon starts at 590 = title, with the wide logo loaded. Same-page `location.hash = '#logo'`:
  opens the sheet without a logo; with a logo it highlights and focuses the row, no sheet. Smoke: logo save (one
  toast) + reload, manual areas + photo + publish, public site 200. Open (phone 390, wide logo): the row keeps the
  192 px tile beside the text, so the text column is 122 px. «Listo para publicar» ends at 374, 16 px past the card
  content edge (358), and the inline status wraps to 4–5 lines.
- **L18** Independent verify of the branch (frontend diff, 56 files): S1 PASS (low path-mapping differences that follow
  existing collection rules: non-list items → blocks[i]; unknown item key → blocks[i]; photo media_id → items[k].photo;
  zod aborts list-level errors when an item fails), S2 PASS, S3 PASS, shared-code regressions PASS (logos collection
  crop minimum is now 64 px, matching the backend). Related 2601 pass, requestPath 46/46, typecheck 0, eslint 0.
- **L19** Logo row recheck (2026-12-13, frontend d26d2ca0 = 91b9a3b0 + docs; same throwaway backend combination,
  clean merge, aborted and removed; disposable Postgres 16 :55440 tmpfs; :4599/:8090/:3100; screenshots
  /tmp/pf-walk4/shots/L-row-*-v4). Phone 390, light and dark, for no logo, the 800 × 200 logo, the square logo, the
  wide logo after reload, and no logo with «Logo quitado»: the tile is stacked above the text (bottom 200 ≤ title
  top 212; wide 32–224, square/initials 32–96). Badge «Listo para publicar» 181–319 and «Necesario para publicar»
  181–352 sit inside the content box 32–358, as does the inline status (32–358), with 0 px overflow. Desktop 1440
  (same 5 states): one line (tile, title column, button vertically centred), badge and status inside the content box
  382–1334, title at 590 with the wide logo and 462 with square/initials. All PASS. Nit: on the phone the status's
  check icon sits on its own line above the wrapped text.
- **L20** Parent review of L19 screenshots: the inline status icon sat alone above wrapped text on phones. Fixed in the
  shared `components/feedback/action-status.tsx` (icon and text wrap together; RED→GREEN test); `pnpm test:related`
  on it: 200 files, 3236 tests pass; typecheck 0, eslint 0.
- **L21** Full suite (run started while the L20 RED test was in place): 738 files passed, 1 skipped, 1 failed — the only
  failure is that RED test, which passes after the fix (8/8; its 200 related files 3236/3236). Tests 14245 passed, 2
  skipped. `pnpm lint` 0 errors (13 pre-existing warnings). Design handoffs marked implemented. Deploy order: backend
  `fix/me-company-logo-url` and `feat/site-areas-manual` (bucket CORS already applied for uploads), then this branch.
