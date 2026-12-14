# Frontend backlog (open follow-ups)

Non-blocking items carried between units so none is lost. Each one moves into a feature document when it is
scheduled; remove it here when it ships. Shipped in `feat/employer-real-data` (see `employer-real-data.md`): CV stream
timeout, pagination history, table pinning invariant, team company lifetime, international dial split, employer
dashboard on real data, pipeline prototype fallback, legacy application phone, candidate «Crear cuenta», toasts over
Sheet footers, skills casing, outline links, candidate-edit advisories with a defect, draft-save-flow flake, bootstrap
panel voseo. Shipped in `fix/vacantes-lost-navigation` (see `next-16-upgrade.md`): lost client navigations
between `/vacantes` search variants. Retired in `fix/legacy-application-retired` (2026-10-26): the legacy
application wizard (prototype candidate «Ximena Barrera», no submission) and with it the legacy application phone
item — legacy catalog rows now say they take no online applications. Shipped in `chore/backlog-small-fixes`
(2026-10-28): root spec allowlist for the token-free `/api/auth/session` read, sidebar inside one «Navegación
principal» landmark (axe `region`), the three full-suite flaky tests made lighter (no raised timeouts). Shipped and
pushed 2026-11-02 (`saved-vacancies.md`, `vacancy-detail-explore.md`): saved vacancies with the visitor return, the
`?postulacion=` deep link, and the region below the vacancy detail with the careers-site link (`site_slug`).
Shipped 2026-11-19 in local main (`post-demo-polish.md`, `remove-birthdate-cover-letter.md`): post-demo Métricas and
candidate polish; the two partial 2 Oct agreements «Quitar fecha de nacimiento y edad» and «Quitar la carta de
presentación» (frontend `d348896b`, backend migration 00062 drops both columns). From the 2 Oct agreements, shipped
since (2026-12-03 cleanup): placement and vacancy documents (`vacancy-documents.md`, frontend merge `af244292`, backend
merge `b8964e32`), replacement processes linked to the original vacancy (`replacement-processes.md`, frontend merge
`629c08d8`, backend merge `df426cbc`), login on Cognito with our own screens (`embedded-auth.md`, merge `3adeeec4`) and the
AWS staging environment (`aws-phase-design.md`). Still open: prefill from CV/LinkedIn/OCC (postponed: feasibility and
terms), production on AWS.

## Pending after the pre-AWS sessions (left noted on 2026-11-29 — do not forget)

State at close: local main 4729ca4b (user pushes). Next sessions: AWS.

AWS phase (user does console steps; agents never touch AWS):
- [ ] Social IdPs (Google / Microsoft / LinkedIn) on Cognito and the PreSignUp account-linking Lambda.
- [ ] SES for transactional email (production sender, domain, DKIM); postal address for the email footer.
      Staging done (2026-12-03 cleanup): SES identity `staging.peopleflow.tech` with DKIM + `ses` mailer (PR #8,
      1157ef9d), postal address and send rate for the API (PR #17, 00ae1154; value set, `cognito-custom-message.md` T8),
      Cognito emails through SES in Spanish (PR #18, 100202d8) with the branded custom message Lambda (PRs #20–#22).
      Open: production sender/domain; bounce/complaint ingestion (infra/README §9e).
- [ ] Shared rate-limit store and trusted-proxy config for the auth BFF (in-memory today). The API side has
      `TRUSTED_PROXY_CIDRS` = VPC CIDR in staging (`infra/envs/staging/main.tf:263`); the BFF config and the shared store
      stay open.
- [ ] PreventUserExistenceErrors is already on — keep it.

Decisions waiting on the user:
- [x] 4 leftover test industries in dev (sort_order 0, shown first in the combobox) — recommend active=false (backend).
      Resolved: user chose active=false, done in the dev DB (`aws-phase-design.md` L2).
- [ ] Company verification (docs/propuestas/verificacion-de-empresas.md) — partners deciding.

Frontend follow-ups:
- [ ] tests/e2e/vacantes.spec.ts: 7 pre-existing failures (list below) — rewrite against the redesigned catalog.
- [ ] /vacantes phone sheet «Ver vacantes» shows no count: needs a count-only request on GET /v2/jobs if wanted.
- [ ] Live filtering was not timed against the real API (NN/g < ~1 s); measure on AWS.
- [ ] Brand purple ladder (design/system.md «Brand purple») adopted only on /vacantes; roll it to the other
      public/candidate screens where purple is missing.
- [ ] Configuración company form: searchable industry combobox (registration has it; settings keeps the Select).
- [ ] application flow: «Ver la vacante completa» back-link and the «edita tu perfil… volverás con tus avances» line
      need saved progress; 409 already_applied after submit links to the list (no application id in the response).
- [ ] Known advisories: e2e reuse of :3100 server, process.chdir in action tests, ForgotPassword LimitExceeded hint,
      takePendingVerification not validating email, role-null invitee sent to company step from the dashboard,
      flaky pipeline-movement/board.test.tsx and «announces pending page navigation…» e2e.
- [ ] tests/fixtures/jobs-server.test.ts is not run by any script; tests/fixtures/README.md still mentions `cursor`.
- [ ] User decision: feat/vacancy-team-production (bdcc5340, frontend only) removes the vacancy-team prototype flag
      so the vacancy team ships in production — prepared, not merged.
- [ ] Unmerged branches kept on purpose: feat/live-demo-data (9 commits) and feat/rich-demo-data (2) are dev-only
      demo seeds for reseeding dev data (never to main); chore/project-presentation (worktree
      peopleflow-vacantes-presentation — keep).

## Company onboarding, verification and embedded auth (decided to build; details pending — 2026-11-27)

Source: `odd/tasks/ui-fixes-email-design.md` S5/L2 and `docs/propuestas/verificacion-de-empresas.md`. The user: «de que
se va a hacer se va a hacer, eso es seguro». Decided: Cognito with our own screens (no AWS hosted UI), social login
with Google, Microsoft and LinkedIn (GitHub later, needs an adapter), self-service company sign-up. Pending with the
partners: the verification option (A dominio + constancia SAT + aprobación, B solo aprobación, C automática por
dominio, D por niveles), personas físicas (RFC 13) or only morales, the «Empresa verificada» badge, who reviews and in
what time. Needed whatever the option:

- [ ] Internal PeopleFlow back office: review, approve, ask for a correction, reject and suspend companies; support.
- [ ] Company verification state: drafts and team invitations from day one; publishing gated on verification.
- [ ] Owner emails: «recibimos tu solicitud», «tu empresa fue aprobada», «necesitamos un dato más» (03 Centrada design).
- [ ] Suspension rule on reports that unpublishes the company's vacancies.
- [ ] Define who at PeopleFlow reviews and the promised turnaround.
- [x] Own sign-in, sign-up, email code, forgot password (and later MFA) screens on the Cognito API. Shipped in
      `embedded-auth.md` A4.1–A4.7 (merge `3adeeec4`); MFA still later.
- [ ] «Continuar con Google / Microsoft / LinkedIn» straight to the provider, no Cognito hosted page.
- [x] Candidate self sign-up with email verification and profile completion. Shipped in `embedded-auth.md` A4.4
      (`fe5f4832`, `cac98023`; merge `3adeeec4`).
- [ ] Email footer postal address for `NOTIFICATIONS_EMAIL_POSTAL_ADDRESS` (none yet). Staging set (PR #17, 00ae1154;
      value «Ciudad de México, México», `cognito-custom-message.md` S11/T8); production still needs it.
- [ ] Real legal text for /terminos and /aviso-de-privacidad (provisional drafts ship with embedded auth, L23).
- [ ] Pre-existing bug: `vacancy-checklist/compare/ui.tsx:57` links `/empresa/login?next=…`, which the login ignores.

## Known failing e2e (pre-existing on main b749f022, 2026-11-28)

- [ ] tests/e2e/vacantes.spec.ts: 8 tests fail on main before the pagination change (same set after it) because they
  expect older copy/controls: «activates the empty-state reset…», «buffers each completed list response…», «C2:
  buffered list empty…», «C2: visibility mutations flip…», «keeps button-styled board navigation…», «recovers after
  timeout», «reflects request-time vacancy visibility…», «renders the approved hero and supported quick chips…».

## Product gaps

- **«Mantener sesión iniciada» does nothing** (login, `components/auth/LoginScreen.tsx:125`, 2026-11-24): user: «Por el
  momento dejalo sin efecto, pero anotalo en pendientes porque eso tenemos que hacerlo funcionar eventualmente». Needs a
  real long-session option (next-auth session maxAge / Cognito refresh) designed with the backend.

- **Replacement processes follow-ups** (`replacement-processes.md` L12–L13, 2026-11-20): «Retomado» mark on carried
  cards (needs `carried_from_participation_id` on board items; same optional-first deployment order); company dashboard
  participation charts still count carried participations (backend); carry rows do not show the discard reason; the
  dialog header has no icon tile or company name; the finished original has no «Acciones» button; the 390 breadcrumb
  ellipsis for long titles comes from the sidebar top bar; the publish dialog plural «1 candidato» is checked only by a
  unit test. **Shipped (2026-12-03 cleanup)** in `replacement-followups.md` (merged `aa93c739`): discard reason
  `a3d147fb`, dialog header `ed84ad60`, «Acciones» `c0a0cc1a`, 390 breadcrumb `2afa860c`, «Retomado» `42d3f674`;
  backend charts exclude carried rows (`replacement-followups-backend.md` T2, `61a9bbb1`). Still open: «1 candidato»
  plural not verified in the browser (`replacement-followups.md` L6).

- **«Ver todas sus vacantes» without a careers site** (`vacancy-detail-explore.md` L7): when a company has no published
  careers site, the «Sobre {Empresa}» block shows up to 3 other vacancies and no «see all» link, because `/vacantes` has
  no company filter. Adding `company` to the public search grammar is a separate decision.
- **Save control in the mobile sticky bar** (detail): the bar shows «Postularme» + salary; saving on mobile stays in the
  aside above. Consider a bookmark in the bar if users ask.
- **«Deshacer» after removing a saved vacancy** re-saves with a new `saved_at`, so the row moves to the top of its group
  (contract v1 behavior). Restoring the original order needs a backend change.
- **«Mi historial de vacantes»: total al pie** (2026-11-03, option A, not requested yet): show «Mostrando 20 de 34
  vacantes» next to «Cargar más», like the Base de talento table. Needs the backend to return a total.
- **Vacancy team notifications** (`docs/product/next-three-features.md`, Q12, 2026-11-02): no notice when a vacancy is
  reassigned or a member is added in v1. On the radar: in-app notices first, then email once SES exists.
- **Competitor AI opportunities** (`docs/research/competidores-ia-2026-10.md`): evidence-guided async interview,
  recruiter copilot, stage automations, WhatsApp first contact, shift/branch volume — on the radar, nothing decided.

- **Invite members by email** — no backend endpoint (AddMember takes an existing recruiter `user_id`). Deferred by the
  user (2026-10-23). Email decision recorded in `docs/decision-email-provider.md` (2026-10-24: Amazon SES, sending
  through EventBridge → SQS → Go worker, Terraform; no domain registered yet) — on the radar, not to be built yet.
- **«Invitar miembro» from Equipo** (empty states, `odd/tasks/empty-states.md` L6, 2026-10-30): the team first-run
  empty state offers only «Ver configuración» until the invite endpoint above exists; add the invite action there then.
- **Primary CV** (`odd/tasks/empty-states.md` L6): the candidate dashboard «Aún no hay un CV principal» offers only «Ver mis
  CVs» — `candidate-cvs/model.ts` has no primary field or write. Needs a backend field + endpoint, then «Marcar como
  principal».
- **More application statuses for candidates** (`odd/tasks/redesign-psychometrics-ux.md` L18): «Mis postulaciones» shows
  only the real API statuses (submitted / in process / closed). Ask the backend whether to expose «En revisión»,
  «Contratada», «Rechazada» before designing them (product decision, never infer internal stages).
- **Talento PeopleFlow** (global opt-in search, Boolean CV search) — needs privacy decisions (PRIV-2/10/12) and SRCH-9
  grammar. Deferred by the user (2026-10-23).

## Known issues

- **Full-suite timeout in `components/ui/combobox.test.tsx`** («mounts the portal popup …», 2026-11-03): times out
  under full-suite load with two vitest-worker RPC timeouts; passes 29/29 alone. Not caused by vacancy team (the file
  is untouched). Make it lighter like the 2026-10-28 flaky fixes (no raised timeouts).
- **Run frontend checks with Node 22** (2026-11-03): the shell defaults to Node 25, whose global `localStorage` breaks
  jsdom suites. Use `.nvmrc` (22) before vitest/build.
- **Vacancy team enabled in production on branch `feat/vacancy-team-production`, pending the user's decision**
  (`odd/tasks/vacancy-team.md` L37, L43): the flag now only opts into fixtures in development; not merged until the
  user decides, and it ships together with the backend vacancy-team-v1.

- **Next 16 upgrade** — blocked by hosting: Amplify Hosting supports Next 12–15 only (design D1). Next 16 also fixes
  the lost `/vacantes` navigations at the router level (`next-16-upgrade.md`); revisit when Amplify supports it. Known
  migration work: `middleware.ts` → `proxy.ts` (on 16 the old name answers a plain 500), flat `eslint-config-next`
  config, 67 errors from the React Compiler lint rules, production e2e to re-green.
- **company-careers E2E looks for a combobox «Estado»** — `tests/e2e/company-careers.spec.ts:52` times out; the public
  careers filter is labeled «Ubicación» (`features/company-site/public/company-jobs.tsx:28`). Fails identically on clean
  HEAD of `feat/vacancy-detail-explore` (`vacancy-detail-explore.md` L14): stale test, update the locator.
- **Loading feedback on other links into `/vacantes`** — the sidebar «Vacantes» link shows a spinner while pending
  (`useLinkStatus`, `next-16-upgrade.md` L9); the detail «Volver»/breadcrumb links into the list do not yet.

- **Amber/brown `review` tone across the product** — user (2026-10-29, psychometric design review): «en general, el uso
  de este color no me gusta nada». Removed from the psychometric UI only (`odd/tasks/psychometric-tests.md` L22–L23);
  `--status-review` still paints review badges, pipeline stage tints and other screens (9 source files). Changing it
  product-wide touches validated screens (§21), so it needs its own design pass and the user's review.

## Waiting on the backend

- **Assessment rate limit also blocks a valid token** (`odd/tasks/psychometric-tests.md` L44): after the unknown-token
  budget is exhausted, a validated public assessment token from the same IP also gets 429. Reported to the backend;
  re-check in the browser when their fix lands (backend tracks limiter work in `docs/ROADMAP.md` «Psicométricos —
  pendientes»).

- **Vacancy → company careers site** — SHIPPED 2026-11-02 («Sobre {Empresa}» → «Conoce la empresa» from `site_slug` on
  `GET /companies/{id}`). Kept here as a record per the user's rule (never delete pending or deferred items).

- **Legacy seed in production?** The six published legacy jobs and their companies (Acme SA, Globex Holdings,
  Initech LLC) come from `backend/db/migrations/00008_jobs_seed.sql`, described as dev-only but shipped as a goose
  migration, so it would also run in production. Backend to confirm; retiring legacy rows from the public catalog is
  their call. **Update (2026-12-03 cleanup)**: confirmed dev-only; idempotent soft-delete script
  `infra/ops/remove-dev-seed.sql` + runbook infra/README §10 (PR #12, `0b8c9676`). Run in staging on
  2026-12-01 (aws-phase-design L17); production still pending (after its first migrate).

## Waiting on the user

- **Local branches already merged** (2026-11-02): `feat/saved-jobs-backend`, `feat/company-site-slug`,
  `feat/vacancy-detail-explore`, `feat/saved-vacancies` remain locally (and the backend's `qa/saved-jobs-and-site-slug`
  plus worktree `.scratch/site-slug`). Delete them when the user decides.
- **Migration 00053 on every environment**: additive `saved_jobs` table; its Down refuses while rows exist. Make sure the
  deploy runs migrations before the frontend that calls `/v2/me/saved-jobs`.

- **Company profile data seen on the published careers site** (`careers-builder-polish.md` L15, parked by the user
  2026-10-28): the company `logo_url` (img.magnific.com) is stored with literal backslashes (`\?semt\=…`) and returns
  404, so the site header falls back to the initial «T»; the office item shows only «México» because its location has
  the country only. Data, not code — fix the profile values (and decide whether the profile form should reject such
  URLs).

- **End-to-end browser QA of the CV library + candidate dashboard redesign** (`candidate-cvs-dashboard-redesign.md`,
  `applications-message-read.md`; merged 2026-10-31 without it — user verbatim: «la prueba completa la hare en un
  determinado momento en el futuro cuando ciertas funcionalidades ya esten implementadas al 100»). Never exercised
  front + backend together: discard with a candidate message → «Nuevo mensaje» and «Por atender» count; open it →
  read survives a reload (PUT message-read); recover + new discard → unread again; «Actualizada hace…» moves on
  visible changes only (not on in_process→in_process moves); «¿Cuánto tardan en responder?» uses first_response_at.
  The local DB has no discarded-with-message application yet.

- **Browser checks without a recorded defect** — board Estado/Municipio filters with a new application from a located
  profile; candidate view of «Vacante cerrada» (closing the process vs closing only the publication).

## Review advisories and follow-ups (psychometrics, redesign, empty states — 2026-10-30)

Native review approved every slice; these advisories are non-blocking and were left for later. Fix one at a time with a
test, never as a reason to reopen the reviewed slice.

- **Candidate sheet focus restoration** — `features/pipeline-movement/candidate-sheet.tsx:52` (R2 review R3-001): focus
  should return to the opener after closing the expanded sheet.
- **Applications selection when an assessment expires** — `features/candidate/applications-workspace.tsx:42` (R6
  review R3-expiry-selection).
- **Checklist automatic-label heuristic readability** — `features/vacancy-checklist/editor/criterion-dialog.tsx:55-59`
  (R9 review R2-001): the rule deciding whether a label is still automatic is hard to read; extract and name it.
- **Checklist panel in the candidate sheet** — `features/vacancy-checklist/board/ui.tsx:106-107` (empty states E4-C review
  R3-001): the `!state.checklist` path still returns null silently; give it a loading/empty decision.
- **Competency help tests** — `features/pipeline-movement/candidate-sheet.psychometrics.test.tsx:153` (C3 review R2-001)
  and `features/psychometrics/profile/help.test.tsx:10-13` (C3 review R3-001): tests replace the popover shell because the
  Base UI positioner loops in jsdom on these screens; Escape/outside click/focus return are browser-verified only. Find
  a jsdom-safe way to exercise the real popup or add an e2e check.
- **Psychometrics F1 follow-ups** (`odd/tasks/psychometric-tests.md` L46): reload loses historical item timing
  (assessment flow); capture-session origin normalization; mounted workspace read retry/recovery; profile confirmation
  read-back after save (editor ~96-98); dropped board refresh and profile-read recovery in the sheet state (~32,
  ~56-57).
- **Next route types only checked after `next dev`/`next build`** (2026-11-02 merge): `tsc` missed a page whose props
  could be `undefined` until `.next/types` existed; `next build` caught it (fix 429380ae). Run `next build` before
  calling a branch with route changes merge-ready.
- **Full-suite flakes under load** — «sends +52 with ten national digits as E.164» and board «adds a manual card in place…»
  time out only under machine load (pass alone); vitest may exit 1 on `onTaskUpdate`/`snapshotSaved` worker RPC timeouts
  with zero failed tests. Lesson (2026-10-30 merge): run the FULL frontend suite before calling a branch merge-ready.
- **First-run empty states seen only in tests** (`odd/tasks/empty-states.md` L11): no vacancies / talent / team, checklist
  without criteria, empty education and CV picker, careers site without jobs. The user waived a fresh test account
  (2026-10-30); check them the next time an empty account is at hand.

## Older minor items

- **Review advisories without a defect** (candidate edits unit): `edit/edit-model.ts:35-37` transform/refine order
  (Zod skips refinements on failed input, no acceptance defect); `edit/candidate-edit-form.tsx:57-70` rebase
  readability; `cv/participation-cv.tsx:38-41` readability; extra session coverage in `detail/detail-sheet.test.tsx`,
  `detail/detail-edit-integration.test.tsx`, `detail/detail-cv.test.tsx`. Two effect-cleanup ref warnings
  (`detail-sheet.tsx:61`, `change-history.tsx:52`) are intentional sequence counters.
- **«Agregar candidato» from Base de talento** (v0 redesign, 2026-10-22): user chose «Sin botón por ahora». Options
  when revisited: open the manual intake asking for the vacancy first (no backend), or create a candidate without a
  process (needs backend).

- **Load-sensitive combobox test** (`odd/tasks/candidate-cvs-dashboard-redesign.md` L25, 2026-10-30):
  `components/ui/combobox.test.tsx` «mounts the portal popup with an accessible combobox and its empty state» takes
  ~18 s inside the full suite and exceeds the 5 s default (29/29 in isolation). Find what makes the portal mount slow
  under jsdom or give it an explicit timeout with a reason. Also: never wrap `pnpm vitest` in `timeout` — it orphans
  `node (vitest)` workers that keep the machine loaded.
- **Flaky under full-suite load** (2026-11-04, `talent-base-visibility.md` L7, L13): `delivery-config/editor.test.tsx`
  («keeps dialog data on commitment_note_required»), `combobox.test.tsx`, `manual-intake/sheet.test.tsx`,
  `draft-editor-shell.test.tsx` and `local-draft-form.test.tsx` time out only in the full run; each passes alone.
- **Configuración reads `/me/company` twice** (`talent-base-visibility.md` L5): `CompanySection` and the talent base
  card each call `loadCompanyStateAction`; fold into one read.
