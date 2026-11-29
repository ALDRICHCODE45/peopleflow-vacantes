# /vacantes redesign (candidate catalog)

Redesign of the public/candidate job catalog `/vacantes`: brand purple, modality filter, filter panel, page length.
Design first (directions on the canvas, design/vacantes-redesign/), implementation only after the user picks one.
Vacancy cards stay (the only part the user likes).

## Specs

- **S1 Brand purple** — «en general, color morado de peopleflow caracteriztico, no se usa casi nunca, solo se usa en
  ciertos botones, mira esto: [Image#17] notas ls diferencia??? se utilizan y se aprovechan diferentes tonos de
  morados, diferentes degradados, etc.. tambien como referencia esta la tabla de "candidatos" en una empresa, que,
  aunque no hay "degradados" o cosas asi, el morado se nota, y no esta cargada la interfaz, no se si me explico??»
  (Image#17 = candidate dashboard /candidato/dashboard: lavender «Siguiente paso» banner, dark card with purple glow,
  purple accents in stat cards.)
- **S2 Modality filter** — «no me gusta nada como se muestran los filtros de modalidad, en este caso "todas"
  "presencial" "hibrido" y "remoto", cuando los clicko solo se pone un badge mal puesto y se ve pesimoo»
- **S3 Filter panel** — «siento que el sidebar de filtros, es tan "largo" verticalmente que tengo que hacer scoll HASTA
  ABAJOO de toda la pagin para poder ver todos los filtros disponibles, y en general ese sidebar de filtros se ve
  horrible  la verdad, los filtros no se activan automaticamente, tengo que presionar "aplicar filtros", etc..»
- **S4 Page length** — «aqui, las vacantes ya se acabaron en la pagina actual, y aun asi tengo que seguir haciendo
  scroll.. esto no me gusta nada..»
- **S5 Keep the cards** — «lo unico que me gusta, son las cards de las vacantes..»
- **S6 Process** — «hay que tener un rediseno hermano, pero necesitas analizarlo todo a fondo, investigar sobre
  estrategias de ux/ui en eststos casos, revisalo TU en el navegador, con playwhrite, comparalo con lo que
  investigaste, revisa disenos en paginas como dribble, etc.. y realiza las propuestas en condiciones, si es necesario
  actualiza tu system design, etc.. me sigues?»

## Tasks

| ID | Specs | Route | Commit |
|----|-------|-------|--------|
| T1 | S6 | explore: UX research → design/vacantes-redesign/research.md | done |
| T2 | S1–S4, S6 | worker: Playwright audit → design/vacantes-redesign/audit/audit.md | done |
| T3 | S1–S6 | worker: 3 directions + system.md brand purple; canvas | done |
| T4a | S1 | brand purple ladder tokens in globals.css (light, dark, prefers-color-scheme) + system.md «proposed» → adopted | a4afe816 |
| T4b | S1–S5 | /vacantes per artboard 03: brand header, modality segmented, 4 group popovers (live), applied chips, phone sheet with group tabs; page ends at the pager | 644c3f10 |

## Log

- **L1** (2026-11-29) User, verbatim: «Bien hermano, te cuento: [Image#14] [Image#15] [Image#16] en las imagnes
  sinceramente se ven varios errores y aun se sienten peor cuando estas usando la interfaz, encuentro varias cosas
  problematicas, en general, color morado de peopleflow caracteriztico, no se usa casi nunca, solo se usa en ciertos
  botones, mira esto: [Image#17] notas ls diferencia??? se utilizan y se aprovechan diferentes tonos de morados,
  diferentes degradados, etc.. tambien como referencia esta la tabla de "candidatos" en una empresa, que, aunque no hay
  "degradados" o cosas asi, el morado se nota, y no esta cargada la interfaz, no se si me explico?? eso primero,
  despues, no me gusta nada como se muestran los filtros de modalidad, en este caso "todas" "presencial" "hibrido" y
  "remoto", cuando los clicko solo se pone un badge mal puesto y se ve pesimoo, despues, siento que el sidebar de
  filtros, es tan "largo" verticalmente que tengo que hacer scoll HASTA ABAJOO de toda la pagin para poder ver todos
  los filtros disponibles, y en general ese sidebar de filtros se ve horrible  la verdad, los filtros no se activan
  automaticamente, tengo que presionar "aplicar filtros", etc.. mira: [Image#18]  aqui, las vacantes ya se acabaron en
  la pagina actual, y aun asi tengo que seguir haciendo scroll.. esto no me gusta nada.. lo unico que me gusta, son las
  cards de las vacantes.. hay que tener un rediseno hermano, pero necesitas analizarlo todo a fondo, investigar sobre
  estrategias de ux/ui en eststos casos, revisalo TU en el navegador, con playwhrite, comparalo con lo que
  investigaste, revisa disenos en paginas como dribble, etc.. y realiza las propuestas en condiciones, si es necesario
  actualiza tu system design, etc.. me sigues?»
  Screenshots: Image#14 /vacantes?pagina=2&por_pagina=10 top (grey hero, white search card, pill chips Todas/
  Presencial/Híbrido/Remoto with no selected styling, «Filtros» card with stacked selects and helper text, segmented
  sort); Image#15 the filter column continues far below; Image#16 work_mode=hybrid: chip barely changes, a separate
  «Modalidad: Híbrido ×» badge appears under the chips; Image#18 list ends with the pager but the filter column keeps
  the page scrolling (salary, profile filters, «Aplicar filtros»).
- **L2** Constraints known from the code: filters are URL-owned and server-rendered (JobsNavigationIsland draft +
  «Aplicar filtros»), keyset/page API GET /v2/jobs with filters q, state, municipality, work_mode, applicant_country,
  work_schedule, contract_type, professional_area, salary_min/max + currency/period/basis, language, seniority,
  years_of_experience, education_level, sort; numbered pager (pagina, por_pagina) just shipped (822c8520).
- **L3** (2026-11-29) T3 done: three directions in design/vacantes-redesign/ (01 barra y panel de filtros, 02 columna
  fija plegable, 03 filtros por grupo en el encabezado; desktop 1440 + phone 390, light/dark, card unchanged), check
  script 0 problems; design/system.md gets proposed «Brand purple» ladder + «Catalog filters» pattern, system.html
  shows the ladder. Worker recommendation: 01 (+ live «N vacantes» in popover footers from 03). Open points: «Ver N
  vacantes» needs an extra count request (no count-only endpoint/facet counts); live filtering assumes < ~1 s
  navigations; modality becomes single-choice (old multi work_mode URLs need a rule).
- **L4** (2026-11-29) User picked direction 03 via the canvas handoff: «Implement the design artboard
  design/vacantes-redesign/03-filtros-por-grupo-en-el-encabezado.html … Implement it in the project's real stack. Use
  the artboard as the visual spec: map its parts to the project's existing components and styles, and do not copy the
  artboard HTML verbatim. Take colors, typography, spacing, radius and shadows from design/system.md». Agent
  decisions: every desktop group panel applies live (URL navigation, pagina reset, por_pagina kept), salary commits on
  Enter/blur; the «N vacantes» line uses the current result total after each live apply (no count-only request);
  phone sheet stays batch («Ver vacantes» applies the draft; no preview count since there is no count endpoint);
  modality single-choice — a URL with several work_mode values canonicalizes to the first in canonical order.
- **L5** (2026-11-29) T4 committed (a4afe816 tokens, 644c3f10 page). Full verify: typecheck 0, lint 0 errors (13 known
  warnings), 13668 tests pass, build ok; jobs/vacantes unit 3577, vacantes-a11y e2e 24/24, vacantes.spec 32 pass /
  7 known failures (backlog). Native assess unavailable (local binary missing) → medium, no verifier. Parent visual
  check on the preview (1440 light/dark with the Salario panel open, 390 sheet with group tabs) matches artboard 03.
  Deviations: phone sheet «Ver vacantes» without count; «Filtros (n)» counts the four groups only; header location
  lists states + municipalities of chosen states; «Búsqueda» chip removed (search box shows it); «Todas» clears only
  the modality.

- **L6** (2026-11-29) User: «si hermano, merge a main y yo pusheo». design/vacantes-redesign merged to local main.
