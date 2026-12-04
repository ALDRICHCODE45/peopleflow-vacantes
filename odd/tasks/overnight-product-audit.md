# Overnight product audit (design and functionality)

Enterprise-buyer audit of PeopleFlow in the browser (production build on :3000 against dev :8080), every role and the
whole vacancy lifecycle; fix gaps, implement minor missing features, extend the design system where needed. Local
merges to `main` allowed (no push).

## Specs

- **S1** User, verbatim: «quiero que aproveches el tiempo para hacer una auditoria de diseño/funcionalidad al sistema,
  usa el navegador para probar TODO lo que un reclutador haria, todo lo que un candidato haria, en todos los roles
  posibles, todo el flujo de vida de la vacante, vacantes con equipos, con encargados, sin encargads, como sw crean, etc..»
- **S2** «imagina que le estas vendiendo el software a una empresa muy grande e importante, navegues por cada una de las
  funcionalidades en DETALLE en busca de huecos de disponibilidad, accesibilidad, etc..» with buyer questions such as
  «1. ? como sw crea una vacante con encargado? 2¿como se cambia al encaegado (responsable creo que era)? 3. ¿puedo
  compartir la vacante solo con el enlace o el sistema me da la opcion de "compartir en whatssapp o compartie por
  correo?» → the report answers each buyer question with the real path and its gaps.
- **S3** «si encuentras huecos, arreglalos, y si llegas a la conclucion de que fata alguna funcionalidad menor (como esa
  de compartir la vacante etc.. ) implemwntala».
- **S4** «debera ser igualmwnte una auditoria comparando lo que ves en el navwgador con lo que tienes en tu system design
  y si llegas a la comclusion de qje hay que extender el system design, adelante».
- **S5** «busca errores, cosas que podria hacer el ususario, que feedback le daria el sistema».
- **S6** Decisions: «Mergear a main local (Recomendado)» (each fix with tests, green suite and browser check; never push);
  data «Libre en Grupo Altavista» (names starting «Auditoría …»; never delete data not created here); candidate account
  «Busco una existente» (if none, candidate flows are reported as pending); backend gaps «Coordinar con la sesión
  backend».

## Tasks

| ID | Specs | Task | Commit |
| --- | --- | --- | --- |
| T0 | — | Finish modern-choice-controls (browser check, merge) | done (L6): merged 1dbb4350 |
| T1 | S1, S2, S4, S5 | Audit A: vacancy creation, team/responsible, lifecycle, replacement — owner vs recruiter | done (L4): 92513392 |
| T2 | S1, S2, S4, S5 | Audit B: pipeline, candidates, checklist, psychometrics, talent base, documents | done (fixes L8): c9c2ab10 |
| T3 | S1, S2, S4, S5 | Audit C: candidate and public side (listing, detail, share, apply, workspace) and careers site | done (L2): edad29f2 |
| T4 | S1, S2, S4, S5 | Audit D: company admin (settings, team, invitations, site editor, metrics, dashboard, audit log, stakeholder) | done (L3): 934ce17f |
| T5 | S3, S4 | Triage findings; fix gaps and implement minor features in slices (each: tests, suite, browser, merge) | done (L6–L14): merged 1dbb4350, de0f914b, 0f29b921 |
| T6 | S2 | Morning report: buyer Q&A, fixed, pending, backend requests | done (L14): d9d2b8f2 (`odd/discovery/overnight-audit-report.md`) |

## Log

- **L1** (2026-11-24) User request verbatim (S1–S5 above, full message): «Mira hermano, me tengo que ir a dormir, mientras
  este dormido quiero que aproveches el tiempo para hacer una auditoria de diseño/funcionalidad al sistema, usa el
  navegador para probar TODO lo que un reclutador haria, todo lo que un candidato haria, en todos los roles posibles,
  todo el flujo de vida de la vacante, vacantes con equipos, con encargados, sin encargads, como sw crean, etc.. quiero
  que imagines que le estas vendiendo el software a una empresa muy grande e importante, navegues por cada una de las
  funcionalidades en DETALLE en busca de huecos de disponibilidad, accesibilidad, etc.. imagina que la empresa te hace
  preguntas como ppr ejemplo, 1. ? como sw crea una vacante con encargado? 2¿como se cambia al encaegado (responsable
  creo que era)? 3. ¿puedo compartir la vacante solo con el enlace o el sistema me da la opcion de "compartir en
  whatssapp o compartie por correo? etc.. me explico?? y si encuentras huecos, arreglalos, y si llegas a la conclucion de
  que fata alguna funcionalidad menor (como esa de compartir la vacante etc.. ) implemwntala, no importa, debera ser
  igualmwnte una auditoria comparando lo que ves en el navwgador con lo que tienes en tu system design y si llegas a la
  comclusion de qje hay que extender el system design, adelante, busca errores, cosas que podria hacer el ususario, que
  feedback le daria el sistema, me sigues?? asi que si tienes alfuna pregunta que hacerle antes de irmw a doemor,
  adelante, hazla ya». Answers: S6.
- **L2** Audit C done (`odd/discovery/overnight-audit-C.md`, 18 findings); fixes delegated on `feat/audit-public-fixes`
  (based on `feat/modern-choice-controls`). Backend F3 agreed (`feat/public-jobs-sort-total`, in progress): public listing
  `?sort=recent|salary_desc|salary_asc` (`recent` default = today's order; invalid → 400 list validation error; cursor bound
  to its sort) and response `total: {count, capped}` (same filters, cap 1000 → «1000+ vacantes»); salary sorts use only the
  salary the listing already shows, hidden salaries go last in both directions by recency. No candidate test account
  exists (F18): candidate logged-in flows wait for the user.
- **L3** Audit D done (`odd/discovery/overnight-audit-D.md`, 21 findings); frontend fixes delegated in the linked worktree
  `/tmp/pf-wt-admin` (`feat/audit-admin-fixes`). Backend takes tonight on `feat/admin-audit-gaps-backend`: D5 team
  `workload: {active_vacancies}` per member (same for every viewer); D20 `counts_by_status` on the first stakeholder
  vacancies page; D11 optional invitation `note` (≤80, migration 00065, shown from the invitations list, not in audit
  metadata). Left for the user's decision: D2 recruiter invitations (security), D3 company edit + logo (backend proposes
  PNG/JPG/WebP only, no SVG), D15 audit CSV headers (changes a downloaded format).
- **L4** Audit A done (`odd/discovery/overnight-audit-A.md`, 23 findings). F1 (team page dev-only) is a pending user
  decision since `vacancy-team.md` L37 («Production ships nothing new until NEXT_PUBLIC_VACANCY_TEAM_PROTOTYPE handling is
  removed (user decision pending)») → prepare on its own branch, do not merge; morning decision. Backend asked about the
  team API completeness (F1), responsible at creation (F2), salary basis rule (F5), duplicate/history (F21/F22).
  Backend F3 committed (`e30e9183`, contract `docs/contracts/public-jobs-sort-total-v1.md`): salary sorts by blocks
  (MXN·mensual·bruto first, other units in a fixed order, legacy salaries, then hidden/no salary). Asked to hold its merge
  until the frontend accepts the always-present `total` (deployment order).
- **L5** Backend answers (audit A): F1 team backend complete and merged (vacancy-team-v1: GET team, team/history, POST
  team/members, POST team/members/{user_id}/remove, POST team/leave, PATCH team/members/{user_id}, owner-only POST
  team/reassign-responsible and PUT team/mode; commitment, placement credits, assignment history, offboarding); the only
  production gate is the frontend `teamDataSource`. F2 create body is exactly `{"fields":{...}}`; the creator becomes the
  responsible; choosing another needs PUT team/mode and/or POST team/reassign-responsible after create. F5 backend rule:
  public salary needs public_visible + mode, currency, pay_period and basis (gross|net) (`publicjobs/projection.go:119-124`)
  → basis required in the form when the switch is on. F21 no duplicate (replacement clone is reusable backend work, S–M).
  F22 exists for owners: GET /v2/me/company/audit-events?vacancy_id=… (+ …/audit-events/vacancies); recruiters would need
  a new piece.
- **L6** Merged to local main `1dbb4350` (`feat/audit-public-fixes` at `134e2352`: modern choice/file controls + public
  fixes). Evidence: full suite at `16df9591` 629 files / 11552 passed, 2 failed → `button-variants-merge` real (fixed in
  `134e2352`: «Crear cuenta» through `cn`), `delivery-config` focus test passes in isolation (load flake); tsc 0, lint 0
  errors. Browser (prod build of `16df9591`): focus ring, Quitar focus, «Ya vinculado» description, single «Sigue en
  Placement», share menu (copy/WhatsApp/Correo/LinkedIn + origen=compartido), OG + JobPosting JSON-LD, anonymous apply
  card, dark link contrast 6.61:1, listing chips/titles/card, closed-vacancy company link — pass; minor: stages popover at
  390 clips 17 px when opened low, skip link 5th stop on desktop, `/candidatos` title doubled, employer share not
  reachable (fixed in the A tranche). Native review (escalate item 3, shared Button link variant) approved, lineage
  `review-4157357d02f219f6`, 11 advisories (status slot live region, closed-page read timeout, JSON-LD null bounds, share
  helpers, publish share gate, choice-question validation test) → follow-up sent to the A-tranche worker.
- **L7** Backend F0 fix merged (`102be62c`: pipeline impact joined users, so manual candidates were dropped and their
  history panicked → 500 without log; apply had the same bug). Browser retest on :3000: add column, save, reorder and the
  demo preview (cancelled) pass; impact lists both manual candidates. New findings: the impact list also flags earlier
  stages a candidate never reached (`pipelineconfig/impact.go:138`; 34 rows on the demo for one new column) and writes
  «No aplica» marks for them → product/backend decision; dialog says «Ningún candidato cambia de columna» but lists
  «Nombre → Columna» rows; toast overlaps the inline success; board header truncates long column names. Admin branch:
  backend admin fields accepted as optional (`6e2b23c5`).
- **L8** Admin/pipeline branch `feat/audit-admin-fixes` at `9da444a9` (B fixes + non-public A fixes; related 173 files /
  2707 tests, tsc clean). Not done: «No encontramos este borrador» heading (description now mentions missing access; the
  heading is asserted in 6 other suites), «Abrir tablero» hiding (no access flag in the ficha data), A-F16 starter listed
  twice (needs a viewer id from the backend), inline CV preview in the sheet (no reusable preview for participation CVs),
  board search by email (board payload has no email). Merges cleanly into main; integration (with the A tranche) gets the
  full suite and a browser check before merging.
- **L9** Integration `e013f5ff` (public + sort/editor `ff17270c` + admin/pipeline `9da444a9`; conflicts in vacancy-frame
  imports and vacancy-portfolio responsible line resolved by hand): full suite 638 files / 11673 passed, tsc 0, lint 0
  errors. Native review of `9da444a9` (escalate item 3, shared ItemGroup roles) approved, lineage
  `review-9c2864f028aca702`, 12 advisories; two are likely regressions and are fixed before merging (ItemGroup listitem on
  nested/interactive Items; never-saved checklist defaults shown as saved), plus invalid_id copy, dead settings toggle
  path, orphan help id. Remaining advisories go to the report (audit entity regex, intake FileField coupling, lifecycle
  message equality, psychometrics label source, documents read unmocked in other sheet tests).
- **L10** Browser check of `e013f5ff` (prod :3000, owner/recruiter/stakeholder): A, B (except one), D pass. Failures:
  (1) shared `item.tsx` — presentational ItemSeparator keeps aria-orientation (axe aria-allowed-attr critical ×8) and Items
  inside native <li> get role=listitem (aria-required-parent ×10 on Configuración) → sent to the running fix worker;
  (2) sheet «Documentos (n)» link: `?candidato=` ignored on client navigation (works on reload);
  (3) sort control shows without `total` (condition `total?.count !== 0`), and «Mayor salario» shows «No se pudieron
  aplicar los filtros» until the backend sort merges. Also: close dialog from the list row menu lacks coverage («Cubierta»
  enabled); step tabs don't announce ✓/error; board tooltip spans aria-prohibited-attr ×3 and contrast ×7; vacancy list
  secondary badges 4.32:1 (light). Data: one stakeholder invitation «Auditoría Verif» (revoked).
- **L11** Fix rounds: `b4f6a258` (ItemGroup roles/separator, checklist first save, invalid_id copy, dead settings path)
  and `57b30aea` (documents link on client navigation, sort control only with `total`, close from list knows coverage,
  step tab names, board tooltip roles, list count contrast 6.75:1). Targeted browser re-check on prod `57b30aea`: item.tsx
  axe criticals gone on all six screens, documents link, no sort control without total, «Cubierta» disabled from the
  list, step tab names, count contrast — pass. Remaining (pre-existing, small): «No se sostuvo» card meta text 4.49:1,
  substates sheet Card aria-labelledby without role, draft title error red 4.19:1 → one small round.
- **L12** Full suite at `57b30aea`: 639 files / 11693 passed, tsc 0, lint 0 errors. Merged to local main `de0f914b`
  (not pushed). Backend told to merge `feat/public-jobs-sort-total` and `feat/admin-audit-gaps-backend` (00065) and
  restart :8080; small a11y round in progress.
- **L13** Backend merged sort/total (`cfaf90c7`) and admin fields (`44c15189`, DB v65). Browser on prod `57b30aea`:
  «14 vacantes», sort by salary both ways (matches /v2/jobs; MXN·monthly·gross block first, so «MXN Mensual · Neto» cards
  come after it — product question), filter keeps sort and drops the cursor; team «Carga» identical for owner and recruiter
  and equal to the DB; stakeholder tabs exact (58/4/22/2/30) across pages; invitation note shown, 81 chars rejected inline,
  test invitation `01a20d2c-…` created and revoked. «Ver más vacantes» not reachable with 14 public vacancies (cursor URL
  checked directly). Axe: TabsList inactive count badges 4.32:1 and invalid Field text 4.19:1 (shared components) → fixed
  at the shared level next. A11y round `a701d2ed` committed.
- **L14** A11y round `a701d2ed` (suite 640 / 11697) and shared contrast `4f1702b3` (TabsList badges, invalid Field
  text). Full suite at `4f1702b3`: 641 files / 11699 passed, tsc 0, lint 0 errors. Axe on the production build of
  `4f1702b3` (1440 light/dark, 390 light): 0 violations on the «No se sostuvo» card, substates sheet, draft errors,
  stakeholder tabs, invitation note error, vacancy list and Base de talento tabs. Morning report:
  `odd/discovery/overnight-audit-report.md`. Merged to local main.
