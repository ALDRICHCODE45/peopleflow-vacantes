# Pre-AWS polish: sticky toast, «ya te postulaste», application flow redesign

Problems the user found while testing the production preview, to fix before the AWS phase. Branch
`fix/pre-aws-polish` (from main).

## Specs

- **S1** Sticky toast, verbatim (L1): «en la parte inferior derecha, aparece una notificacion: "La vacante esta
  publicada" y te lo paso porque esa notificaicon NUNCA se quito, llevaba esa notificacion mas de 10 minutos y no se
  quitaba, hay que revisar eso porque ahora que recuerdo, ese error ya tiene bastante» → toasts dismiss on their own
  (and can be closed); find why this one never does.
- **S2** Already applied, verbatim (L1): «estando en el perfil del candidato, yo ya estoy postulado a esta vacante, y el
  estado es "En proceso" y cuando entro de nuevo al detalle de la vacante, me sigue apareciendo "Postularme" pero
  realmente ya me postule, deberia decirme que ya me postule, me sigues (la mejor manera de ponerlo, no lo se pero hay
  que ponerlo)» → the vacancy detail shows that the candidate already applied (and its status) instead of
  «Postularme», with a way to see the application.
- **S3** Application flow UI, verbatim (L1): «la UI del proceso de postulacion se me hace malisimaa, parece que la hicimos
  al apuro, hay que hacerla bien hermano..» → redesign of /vacantes/[jobId]/postular (Datos → CV → Preguntas →
  Resumen), design directions first.

- **S4** Industry field, verbatim (L3): «en el paso 3 de 3 para crear la empresa, me pide la industria, pero hay dos
  cosas que no me gustan: ?por que el select es el select nativo del navegador y no el que usamos de shadcn?? y hay que
  poner muchas mas industrias hermano.» → the company step uses the design-system select (searchable combobox, since
  the list grows) and the backend industry catalog gets many more entries.

- **S5** Pagination, verbatim (L14): «el candidato ve todas las vacantes en el apartado de "/vacantes"??? o solo ve
  algunas?? o hay infinit scroll?? o hay paginacion?? yo creo que deberia de haber paginacion, solo es duda.» → today a
  forward-only «Ver más vacantes» link replaces the list via a cursor; build real pagination (previous/next, current
  page and total, «Mostrando a–b de N», page in the URL); decided «Sí, antes de AWS (recomendado)».

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| P1 | S1 | Diagnose and fix the sticky toast | b9ea808b (rebased) |
| P2 | S2 | «Ya te postulaste» state on the vacancy detail (and wherever «Postularme» shows) | 53d8c954 (rebased) |
| P3 | S3 | Application flow design directions (`design/application-flow/`), then implementation | 28a870f6 (designs), 5d141d89 |
| P5 | S5 | Real pagination on the candidate /vacantes list (branch feat/jobs-pagination) | fc867524 |
| P5c | S5 | Classic numbered pager (frontend; needs backend `page` on GET /v2/jobs) | |
| P4 | S4 | «Tu empresa» industry: the system's Select/Combobox instead of the native select, and a much larger industry catalog (backend) | frontend 208ce9ad; backend 3c6b21a2 |

## Log

- **L1** (2026-11-28) User, verbatim: «Bien hermano, todo funciona muy bien, lo probe todo y la verdad es que muy bien,
  felicidades. ahora, antes de pasar a AWS, quisiera atacar ciertas problematicas que he encontrado en el sistema y
  que quisiera tener arregladas antes de pasar a AWs. la primera: si te fijas en la imagen, en la parte inferior
  derecha, aparece una notificacion: "La vacante esta publicada" y te lo paso porque esa notificaicon NUNCA se quito,
  llevaba esa notificacion mas de 10 minutos y no se quitaba, hay que revisar eso porque ahora que recuerdo, ese error
  ya tiene bastante, solamente que no te lo habia comentado. otra cosa: estando en el perfil del candidato, yo ya
  estoy postulado a esta vacante, y el estado es "En proceso" y cuando entro de nuevo al detalle de la vacante, me
  sigue apareciendo "Postularme" pero realmente ya me postule, deberia decirme que ya me postule, me sigues (la mejor
  manera de ponerlo, no lo se pero hay que ponerlo). y otra cosa: la UI del proceso de postulacion se me hace
  malisimaa, parece que la hicimos al apuro, hay que hacerla bien hermano..» Screenshots: /empresa/equipo with a red
  «La vacante está publicada» toast bottom-right; candidate on /vacantes/01a13ce2…/ (Software Developer, Trust People
  Company) still showing «Postularme»; /vacantes/01a13ce2…/postular with a plain «Postularme» header, «Datos → CV →
  Preguntas → Resumen» text stepper, a thin progress bar and a «Datos» card with name and email.
- **L2** (2026-11-28) Diagnosis (explorer). P1: every error toast is created with `duration: null`
  (components/feedback/notify.ts:46) and Sileo 0.1.5 schedules no timer for null; its only dismiss is an
  undiscoverable vertical swipe; the single AppToaster lives in the root layout with a module-singleton store, so the
  toast survives navigation (raised on Entrega/Solicitud/draft save as 422 publication_incomplete, then seen on
  /empresa/equipo). No re-emit loop. notify.ts never passes an id, so every toast shares «sileo-default» and the
  per-key dismiss map is ineffective. P2: PublicApplyLink (detail aside, mobile bar, dashboard viewer, careers-site
  visits) always shows «Postularme» for candidates; /v2/me/applications items carry vacancy.id and status;
  applicationBadge and applicationHref exist; /postular has no pre-check (409 already_applied only at submit).
  Agent decisions: P1 — errors get a long finite duration (12 s), toasts get their key as id, a visible close button
  if Sileo supports it, and toasts clear on route change; update the rules doc (design rules :752). P2 — inside
  PublicApplyLink, signed-in candidates look up their application for the job (paged loadApplicationsAction, by
  vacancy id); found → «Ya te postulaste» badge with the status + «Ver mi postulación»; visitors, recruiters, loading
  and lookup failures keep «Postularme»; /postular shows the already-applied result before step 1 too.
- **L3** (2026-11-28) User, verbatim: «Una ultima cosa: en el paso 3 de 3 para crear la empresa, me pide la industria,
  pero hay dos cosas que no me gustan: ?por que el select es el select nativo del navegador y no el que usamos de
  shadcn?? y hay que poner muchas mas industrias hermano.» Screenshot: «Tu empresa» step with RFC and a native
  «Selecciona una industria» select. embedded-auth merged to local main (3adeeec4) with the user's approval; this
  branch must be rebased on it before P4 (the company step lives there).

- **L4** (2026-11-28) Backend industry intake: table `industries` (00001), id slug + label_es/label_en + sort_order +
  active; GET /industries lists active ordered by sort_order; companies.industry_id FK, not editable after creation;
  adding/reordering is safe, ids never change. Agent approved the backend's 47-entry catalog (38 new, 4 relabels:
  retail «Comercio al por menor», hospitality «Hotelería y turismo», finance «Servicios financieros», technology
  «Tecnologías de la información»; alphabetical, «Otro» last) as additive migration 00070. Dev has 4 leftover test
  industries active (integration-test-industry etc.): untouched until the user decides. Application flow: three
  directions committed 28a870f6 (01 one page + sticky summary, 02 stepper + vacancy card, 03 one question at a time);
  the user dismissed the choice questionnaire — pending their pick.
- **L5** (2026-11-28) User, verbatim: «No tienes razon, te mande por el canvan que implementes la opcion 1, pero si, vamos
  a probar mejor por la opcion 2.» → I had missed the canvas handoff for 01; the user now chooses
  `design/application-flow/02-pasos-con-tarjeta-de-vacante.html` (stepper + vacancy card). Handoff in progress; P3
  implementation starts after the P1/P2 worker finishes (same wizard files).
- **L6** (2026-11-28) A late canvas handoff for 01 arrived after the user chose 02; asked, the user confirmed «02 · Pasos
  con tarjeta de vacante». 01 is not implemented.
- **L7** (2026-11-28) Verification of local main after the embedded-auth merge (3adeeec4, temp worktree): typecheck
  ok, lint 0 errors, suite 13534 passed / 3 failed — all in features/jobs/requestPath.test.ts, which embedded-auth A4.3
  broke (it removed the hosted sign-up fetch from CandidateAuthControls and the guard test still pins it; the test was
  outside the scoped runs). Build failed only because the temp worktree has no env files (PEOPLEFLOW_API_BASE_URL
  evaluated while collecting /api/auth page data); to re-check in this worktree, which has them. Plan: after the P1/P2
  worker finishes, rebase this branch on main, fix requestPath.test.ts (drop CandidateAuthControls from the fetch
  allowlist; the «Crear cuenta» test becomes «sign-up goes through server actions, no client fetch») and the two toast
  tests outside the P1 worker's surfaces, then run the full suite and build here. main must not be pushed until then.
- **L8** (2026-11-28) Backend industries migration 00070 ready on feat/industries-catalog (12d06a2a + review test fix;
  review passed; not in main): GET /industries returns the 47 approved entries in order, «Otro» last; up/down/re-up
  tested, down blocked atomically if a company uses a new industry; 136 packages, vet clean. Dev DB still at 69; the
  backend applies 00070 once the user approves the merge. Frontend P4 (combobox) can proceed against the larger list.
- **L9** (2026-11-28) Backend merged feat/industries-catalog to local main (3c6b21a2, user-approved) and applied 00070
  on dev (version 70). Dev GET /industries returns 51: the 47 plus 4 leftover test industries with sort_order 0 that
  appear FIRST («B», «WS2DB», «T9», «Test»; 38 test companies use three of them); the backend recommended
  deactivating them to the user. P4 unblocked.
- **L10** (2026-11-28) Fix branch rebased on main (embedded-auth) and verified in this worktree (env present):
  typecheck 0 errors, lint 0 errors (13 known warnings), full Vitest 13580 passed / 2 skipped, production build ok.
  Contents ready to merge: P1 toast fix, P2 «Ya te postulaste», requestPath guard fix for embedded auth.
- **L11** (2026-11-28) P4 frontend 208ce9ad: IndustryCombobox (shared, accent/case-insensitive search via Base UI, server
  order, keyboard, aria wiring, 44 px options on phone) replaces the native select in «Tu empresa»; industry_unavailable
  clears the selection, remounts the field and reloads the catalog. The Configuración company form already used the
  shadcn Select (not native), left unchanged; switching it to the searchable combobox is a possible follow-up.
- **L12** (2026-11-28) P3 5d141d89: application flow per design 02 — sticky vacancy card (desktop) / strip (phone),
  stepper Datos · CV · Preguntas · Resumen with states and back navigation (aria-current="step"), one card per step,
  CV preview panel, «Obligatoria» + counter, Resumen with «Editar» returning to the summary, result states (sent with
  «Qué sigue» and «Ver mi postulación» deep link, closed, already applied), focus to step/result headings, success
  toast removed; wizard logic and API body unchanged; shell header keeps only «Postularme» (title/company duplicates
  removed). Deviations: no fixed phone action bar, no «Sugerido» CV / preselection, no «volverás con tus avances»
  (progress isn't saved), phone/location not shown (not sent). Not yet checked in a browser.
- **L13** (2026-11-28) User reviewed the preview: «todo esta bien», merge approved. fix/pre-aws-polish merged to local
  main (b749f022, frontend identical to the verified branch: suite 13597 pass, build ok). P1–P4 done.
- **L14** (2026-11-28) User, verbatim: «Bien hermano, si, todo esta bien. mere por favor. Otra duda, el candidato ve todas
  las vacantes en el apartado de "/vacantes"??? o solo ve algunas?? o hay infinit scroll?? o hay paginacion?? yo creo que
  deberia de haber paginacion, solo es duda.» Finding: JobsResults shows one page and a «Ver más vacantes» link to the
  next cursor, which replaces the list (no previous, no position, no total shown). Decision: «Sí, antes de AWS
  (recomendado)».

- **L15** (2026-11-28) Backend intake (no backend change needed): GET /v2/jobs keyset pagination, limit 1–50, opaque
  cursor bound to the chosen sort (recent | salary_desc | salary_asc), response {items, next_cursor, total{count,
  capped}}; total exact with all filters up to 1000 (capped=true beyond), computed in the same query; no prev_cursor;
  page/offset discouraged (scans, shifting items). Agent decision: frontend-only pagination — «Anterior / Siguiente»,
  «Página X de Y» (Y = ceil(count/limit), «de N+» when capped), «Mostrando a–b de N» («1,000+» when capped), cursor
  stack carried in the URL so links and back/forward work; any filter or sort change resets to page 1; no jump to an
  arbitrary page.
- **L16** (2026-11-28) P5 fc867524: server-rendered pagination on /vacantes — «Anterior»/«Siguiente» with rel prev/next,
  «Página X de Y» («de Y+» when capped), «Mostrando a–b de N vacantes» (es-MX, «1,000+» when capped), position line
  above the list that takes focus after a page change; URL `pagina=N&previo=…&cursor=…` (≤ 9 previous cursors, beyond
  that «Primera página»); filters/sort reset to page 1; stale cursor (backend 400 invalid_request) → page 1 with a
  notice; old `cursor`-only links redirect to pagina=2; page keys never reach /v2/jobs (found and fixed in
  listRelatedJobs). Unit 3527 pass; vacantes-a11y e2e 24/24; vacantes.spec 26 pass / 8 fail in non-pagination tests
  expecting old copy (empty state, «Quitar filtros», quick chip, timeout alert) — baseline run on main to classify.
- **L17** (2026-11-28) Baseline: the same 8 vacantes.spec.ts tests fail on main (b749f022) without the pagination
  change → pre-existing, recorded in frontend-backlog «Known failing e2e»; not caused by P5.
- **L18** (2026-11-29) User checked /vacantes in the preview: nothing showed (dev has 14 published vacancies, under one
  page of 20, and the pager was hidden on a single page). User, verbatim: «ninguna de las opciones que me das aqui es
  como funciona normalmente una paginacion cuando no hay siguiente pagina, me parece que el estandar es otra cosa..»
  → e7b497d3: the pager is always shown with results («Página 1 de 1», «Mostrando 1–14 de 14 vacantes», Anterior and
  Siguiente disabled). Demo preview built with 5 per page (temporary source edit, reverted right after the build,
  never committed) so the user can walk 3 pages. Also raised: /vacantes needs broader polish — to discuss after P5.
- **L19** (2026-11-29) User, verbatim: «Pero sigue sin gustarme mucho.. me refiero a una paginacion de toda la vida:
  [Image#13] algo asi pero que solo muestre cierto numero de paginas, despues "..." y despues otras mas, pero no todas,
  me sigues?? y las flechas tambien.» Image: «Mostrando 1-20 de 76», «20 por página» select, «« ‹ 1 2 3 4 › »».
  Answers: per-page selector «Sí: 10 / 20 / 50»; numbers «Más números» (1 2 … 4 5 6 7 8 … 11 12: two around the
  current page, two at each end). Backend agreed: GET /v2/jobs `page` ≥ 1, exclusive with cursor (both → 400
  invalid_request), OFFSET over the existing total order (ORDER BY ends in source, id), page ≤ ceil(1000/limit) else
  400 invalid_request; in-range page past the last real page → 200 items [] + total (frontend goes to the last
  page); response unchanged; branch fix/public-jobs-page-pagination. Replaces the cursor-stack pager in the UI.

- **L20** (2026-11-29) Backend ready (not merged): fix/public-jobs-page-pagination 315036ec (code+tests), 0ee0fa65
  (docs), e863d52f (odd) on main b749f022; contract docs/contracts/public-jobs-page-pagination-v1.md. Verified
  responses: limit=10&page=2 → 10 items; page past the end within the cap → 200 items [] + total; 400
  invalid_request for page over ceil(1000/limit), page 0/-1/abc/repeated, page+cursor; no page → byte-identical to
  before. Integration 11/11, go vet and sqlc diff clean; native assess medium (no review due).
- **L21** (2026-11-29) P5c frontend f6ece33b: numbered pager — «Mostrando a–b de N vacantes» + «N por
  página» (10/20/50, URL por_pagina), arrows « ‹ › » (disabled when not applicable), numbers = first two, last two,
  two around the current page, «…» only for gaps of 2+ (so 6 of 12 reads 1 2 3 4 5 6 7 8 … 11 12; agent decision:
  a one-page «…» hides nothing), phone «Página X de Y»; URL pagina/por_pagina (cursor/previo removed, old links →
  page 1); page past the end → last page; 400 → page 1 with notice. Jobs+vacantes unit 3563 pass, related 408,
  a11y e2e 24/24, vacantes.spec 31 pass / 8 known failures only.
- **L22** (2026-11-29) User: «Bien, me gusta no me desagrada, merge por favor. yo hago push». Full verify on
  feat/jobs-pagination: typecheck 0, lint 0 errors (13 known warnings), 13654 tests pass, build ok. Backend merged
  fix/public-jobs-page-pagination to local main (531eac30); feat/jobs-pagination merged on top. P5c done.
