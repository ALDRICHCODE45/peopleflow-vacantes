# Public job board chrome, owner actions and apply gate

Replace the candidate sidebar on the public board (`/vacantes`, `/vacantes/[id]`) with the «Marca mínima» header, add owner
actions on vacancies the viewer can manage, and make «Postularme» never lose the vacancy through any auth branch.
Design: `design/public-board-chrome/03-marca-minima.html`; research: `design/public-board-chrome/research.md`,
`design/public-board-chrome/research-apply-gate.md`.

## Specs

- **S1 Header «Marca mínima»** (L1, L3). `/vacantes` and `/vacantes/[id]` have one top header for everyone and no sidebar. No
  «Vista de candidato», «Estás viendo las vacantes como las ve un candidato» or any mode label (L1: «algo que no me gusta nada es
  ese mensaje/badge, etc.. de "vista de candidato".. eso no me gusta para nada, no habria por que decir eso, es una vacante
  publica, todo el mundo lo ve igual»). A vacancy renders the same for every viewer; only the account control and owner actions
  change.
  - Visitor: logo → marketing site; one «Ingresar ▾» menu with Ingresar, Crear cuenta, Para empresas and the theme toggle.
  - Signed-in candidate: logo → `/vacantes`; «<iniciales> <nombre> ▾» menu: Mi panel, Mis postulaciones, Guardadas, Mi perfil,
    Mis CV, Cerrar sesión.
  - Signed-in recruiter: logo → `/vacantes`; menu: Mi panel, Vacantes de mi empresa, Publicar vacante, Cerrar sesión.
  - Mobile 390: same control; no overflow; menus close on Escape and return focus.
- **S2 Owner actions on the detail** (L4, L5). On `/vacantes/[id]`, when the viewer is a recruiter and the item is
  `source:"vacancy"`, the frontend calls `GET /v2/me/company/job-drafts/{id}/lifecycle`. On 200: title row shows «Editar vacante»
  and a «⋯» menu with «Pausar publicación» / «Reanudar publicación» (only when in `allowed_actions`) and «Abrir en mi panel»;
  «Ver postulantes» replaces «Postularme». Any other response, a legacy item, or a non-recruiter: nothing extra. No «Duplicar
  vacante» (does not exist, L5). The slot is reserved while it resolves (no layout shift).
- **S3 Owner action on list cards** (L6). On `/vacantes`, cards of vacancies the recruiter can manage show «Editar» (outlined,
  next to «Ver vacante», replacing the bookmark), using the new backend endpoint
  `GET /v2/me/company/vacancy-permissions?ids=…` (L5 recommendation, approved in L6). Others: unchanged.
- **S4 Recruiter on another company's vacancy** (L4, L5). No «Postularme» that ends in 403 `wrong_role`. In its place:
  «Tu sesión es de empresa» / «Para postularte necesitas una cuenta de candidato con otro correo. Una cuenta de empresa no puede
  postularse a vacantes.» / «Cerrar sesión y postularme como candidato» (logs out, then candidate login with the vacancy kept) /
  «Ir a mi panel de empresa».
- **S5 Apply gate, stage 1 only** (L4, L6: «Solo etapa 1»). The pending vacancy is never lost: from «Postularme» through login,
  sign-up, email verification, password recovery, Google (when enabled) and completing the account (no role), the person lands
  back on `/vacantes/<id>/postular`. Gate copy: «Crea tu perfil para postularte» / «Así sigues el estado de tu postulación y
  reutilizas tu CV en otras vacantes. Te traemos de vuelta aquí al terminar.» / «Crear perfil y continuar» (→ sign-up) / «Ya tengo
  perfil · Ingresar» (→ login). Verify screen eyebrow «Último paso para postularte a {puesto}». If the vacancy closed meanwhile:
  «Esta vacante cerró mientras creabas tu perfil. Tu cuenta ya está lista.» + «Ver vacantes similares». Candidate return paths are
  validated with the candidate validator (`features/identity/return-to.ts`), never the employer one.

## Tasks

| ID | Task | Specs | Route | Commit |
|---|---|---|---|---|
| T1 | Backend: `GET /v2/me/company/vacancy-permissions?ids=…` (recruiter, no-store, ≤50 ids, unknown/foreign/legacy omitted) | S3 | backend session | |
| T2 | Header «Marca mínima» replaces the sidebar on `/vacantes*`; remove the «Estás viendo…» card | S1 | frontend | |
| T3 | Detail owner actions via lifecycle | S2 | frontend | |
| T4 | Recruiter on another vacancy (S4) | S4 | frontend | |
| T5 | Apply gate return-to across all auth branches + copy | S5 | frontend | |
| T6 | List card «Editar» via T1 | S3 | frontend, after T1 | |

## Log

- **L1** (user, 2026-12-16) «Sinveramente no me convence ninguna.. haz una investigacion a profundidad sobre los temas
  relacionados con esto, tanto experiencia de usuario como en interfaz en si, quiero propuestas basadas en eso, como lo ve una
  persona que ya tiene cuenta y como lo ve una personas que no tiene cuenta, algo que no me gusta nada es ese mensaje/badge, etc..
  de "vista de candidato".. eso no me gusta para nada, no habria por que decir eso, es una vacante publica, todo el mundo lo ve
  igual, tal vez despues pongamos algunas cosas como "editar" si es que puedes editar esa vacante poruqe eres reclutador y tu
  puedes editarla, o yo que se.. pero creo que hay que mirarlo desde otra perspectiva..»
- **L2** (parent) research `design/public-board-chrome/research.md`; three directions 01 Barra de bolsa, 02 Búsqueda en la barra,
  03 Marca mínima.
- **L3** (user) «Me gusta la tercera opcion, si nadie tiene cuenta me gusta como se resuelve aqui.»
- **L4** (user) «2: depende de como esten los permisos hoy, me parece que eso ya esta resuelto, si el reclutador tiene permiso,
  adelante, preguntale al backend los detalles y pasale el contexto necesario para que entienda de que estas hablando. 3. Bueno,
  eso pasa seguido, y me parece que tambien amerita una investigacion sobre como se resuelve en plataformas de todo tipo de
  banguardia, el proceso tiene que hacer que el usuario quiera crear su cuenta o ingrsar a su cuenta en el caso de que ya la
  tenga, en mi experiencia, te lleva al proceso de postulacion, y te dice que para postular necesitas crear la cuetna, una vez
  creada, te regresa directamente al proceso que dejaste pendiente para continuar, me sigues? investiga eso de todos modos.»
- **L5** (backend session, code reading) permissions: panel routes `requireRecruiter`; store `authorized()` = owner or active
  `vacancy_assignments` tramo (responsible or collaborator); edit/lifecycle/board share it; stakeholders 403; «Duplicar» does not
  exist. `GET /v2/me/company/job-drafts/{id}/lifecycle` 200 ⇒ can edit, see board, run `allowed_actions`; 404/`team_access_ended`
  otherwise. Public `/v2/jobs` `items[].id` with `source:"vacancy"` = `job_drafts.id`; `source:"legacy"` has no panel. Do not
  personalise `/v2/jobs` (shared caching). Recommended list endpoint `GET /v2/me/company/vacancy-permissions?ids=…` (~6 files,
  ~350 lines). Applying as recruiter → 403 `wrong_role`; one role per email (`users.email` unique).
- **L6** (user, ask) list: «Endpoint nuevo + «Editar» en la tarjeta»; apply flow: «Solo etapa 1».
- **L7** (parent) apply-gate research `design/public-board-chrome/research-apply-gate.md` (today's gaps with path:line).
- **L8** (backend session) T1 committed 28545b17 on feat/vacancy-permissions (from 82dafbea, not pushed); independent verify
  PASS; contract docs/contracts/vacancy-permissions-v1.md. `GET /v2/me/company/vacancy-permissions?ids=<uuid>,…`: recruiter or
  owner; no-store on every answer; only key `ids`, once; lowercase canonical UUIDs (any uppercase rejects the request); comma or
  %2C; duplicates collapse; ≤50 distinct. 200 `{"items":[{"id","allowed_actions":[…]}]}` in first-appearance order, `{"items":[]}`
  when none; `allowed_actions` = the lifecycle one. Foreign, missing, legacy, schema-1 drafts and ended tramos omitted (no 404).
  400 `invalid_request` (missing/empty/repeated ids, other key, bad escape or `;`, malformed element); 400 `validation_error`
  fields ids/too_many (>50); 401 `unauthenticated`; 403 `forbidden` / `company_inactive` / `company_not_active`; 500. Wiring: only
  `source:"vacancy"` ids, lowercase, batches of ≤50, only when `/v2/me` role is recruiter; on 401/403 hide shortcuts. The backend
  PR merges before the frontend one.
- **L9** (parent) T5 on feat/apply-gate-return (a41376b2, 30f2f076, f47e5ed4, 7e92bc46): related 71 files / 1266 tests,
  typecheck 0, lint 0 errors, e2e apply-gate 1/1. Independent verify PASS (risk item 2: every candidate return path through
  `safeReturnTo`, malicious values rejected, employer validator byte-identical). Open: tests/e2e/vacante-postular.spec.ts fails
  2/2 (old gate copy from T5; «Datos» h2 already stale on main) → fix after merging T2-T4; markers in sessionStorage don't expire
  (one-shot, same-origin); closed-vacancy copy says «mientras creabas tu perfil» also for login.
- **L10** (parent) T2–T6 integrated on feat/public-board-chrome: 875ca6f9 (list «Editar», one company-session logout, stable
  title row), db9e642e (stale specs + manual test), 04c1008b (/vacante-no-encontrada crash fixed: board bar), 44786603 (outline
  links merged through cn; transport allowlist). Independent verify PASS S1–S4 + security (related 1355, e2e public-board-chrome
  6/6). Full suite 14364 passed / 2 skipped, typecheck 0. Open questions to the user: candidate one-time shift on the detail,
  empty slot for a recruiter on another vacancy at 390, «Configuración» in the menu, «Abrir en mi panel» target. Follow-up:
  older e2e failures not caused here (timeouts vs 8000 ms API timeout, empty-state copy before 3fabb4a5, filter «Todas»).
- **L11** (user, ask) «Salto candidato: Sí, eliminarlo» (role hint for layout only, never authorization); «Hueco 390: Achicarlo
  en celular» (no reserved owner slot for a recruiter on another company's vacancy at phone widths; desktop unchanged);
  «Menú cuenta: Sí, agregarla» («Configuración» in the account menu: candidate → their settings, recruiter → company settings);
  «Abrir en panel: Configuración de la vacante» («Abrir en mi panel» → the vacancy's configuration in the panel).
- **L12** (user, 2026-12-17, after seeing #43 live) «Bien.. se ve asi: [captura de /vacantes con Marca mínima] y sinceramente
  ahora que lo veo... siento que le faltan cosas.. es decir, mira gentonbard: [captura de getonbrd.com.mx/empleos] si te das
  cuenta, se ve muy vacia la pagina de vacantes, me parece que podemos mejorarlo, en getonbard aparece "quiero contratar" y otras
  cosas.. es como que esta "conectado" con todo lo demas.. me sigues?? y tambien me parece que en alguna de tus propuestas habia
  algo asi.. pues ahora creo que una version asi seria la mejor, me sigues?? jaja ya se que es un poco contradictorio, pero creo
  que decara al usuario es lo mejor, el usuario ya esta acostumbrado a algo asi, confundirlo lo menos posible seria lo ideal..»
  Direction: replace «Marca mínima» with a connected header (01 «Barra de bolsa» + the marketing site's nav), new artboard
  `design/public-board-chrome/04-barra-conectada.html` before implementing.
- **L13** (parent) artboard `design/public-board-chrome/04-barra-conectada.html`: 01's 64 px bar + the marketing nav (Para
  empresas · Busca empleo ▾ · Vacantes) + «Busco empleo | Quiero contratar» switch + Ingresar ▾ · theme · «Crear cuenta»
  (outlined) for visitors; candidate: Mis postulaciones · Guardadas · account menu; recruiter: Mi panel · account menu (switch
  «Quiero contratar» → panel); marketing footer under the board. Self-checks clean. Open: duplicate destinations (Para empresas /
  Quiero contratar), logo → marketing site for everyone, optional «Deja tu CV» in the empty state.
- **L14** (user, ask, 2026-12-17) Q1 (custom): «Nono, mira, me gusta mucho tu propuesta, el unico tema es que no me gusta que
  hayas copiado directamente las tabs "Busco empleo" y "quiero contratar"  tal cual de get on board, porque en nuestro caso de uso
  no tiene mucho sentido.. tampoco el boton "Crear Cuenta" eso no deberia estar alli.. ya existe el boton "Ingresar" y alli se
  despliegan los flujos, crear cuenta o iniciar sesion, dejaria todo excepto esos botones, el boton "vacantes" se qeuda y dentro
  estan las vacantes, hay que hacer el navbar lo mas parecido al navbar que se ocupa en las landing page de marketing, para que
  parezca todo un bloque, el tema aqui es que esto seria servido por amplify, y ya vimos que amplify tarda en prender los
  servidores y nos da un tiempo de respuesta de 7 seg aprox, segun como lo veo yo, tenemos dos opciones: o tener los servidores
  calientes todo el tiempo para mejorar el tiempo de respuesta (no creo que sea la mejor opcion, menos para staging) o hacer que
  ciertas partes del frontend (de la app, porque /vacantes ya esta en app no en marketing) se sirvan rapido y lo demas se sirva
  despues, pero no se si eso es posible, segun yo si, con next.js, pero de todos modos investigalo a fondo y dime lo que
  encuentres.» Q2: logo «Al sitio (staging.peopleflow.tech)» for everyone. Q3: empty state adds «Deja tu CV» (secondary).
- **S6 Connected header** (L12–L14, replaces S1's header contents; S1's no-sidebar / no-mode-label rules stay). On `/vacantes*`
  and `/vacante-no-encontrada`, the header mirrors the marketing site's header (marketing/src/components/Header.astro,
  MobileMenu.astro, marketing/src/lib/nav.ts): same logo (→ marketing site for everyone), same nav items, labels, order,
  dropdown contents and «Ingresar ▾» menu, same height/spacing/tokens, same mobile menu pattern, with «Vacantes» as the current
  item. No «Busco empleo | Quiero contratar» switch and no «Crear cuenta» button (sign-up lives inside «Ingresar ▾»'s flows).
  Signed-in candidates and recruiters replace «Ingresar ▾» with their account menu (S1 contents + L11 «Configuración»). The
  marketing footer (Footer.astro columns, links, legal row) renders under the board. Empty state: «Ir al inicio» + secondary
  «Deja tu CV» (→ Talento PeopleFlow upload URL).
- **L15** (parent) research `design/public-board-chrome/research-amplify-speed.md`. (user, ask) «Velocidad: Caché de Amplify para
  /vacantes (recomendado)»; «Frescura: Hasta 1 minuto».
- **S7 CDN cache for the public board** (L15). `/vacantes` (any query) and `/vacantes/<id>` HTML and RSC responses are cacheable
  at Amplify's CDN: `Cache-Control: public, s-maxage=60, stale-while-revalidate=86400` (a change shows within 1 minute while the
  page gets visits; after idle the first visitor may get the previous copy once while it refreshes in the background — no cold
  start on a hit). `/vacantes/<id>/postular`, auth and panel routes stay uncached. Cached HTML is identical for every viewer:
  no cookie, header or session read on the server for these pages (remove the `sidebar_state` cookie read from the path, move
  the L11 role hint to the client without reintroducing the title shift where possible, keep `/v2/jobs` calls anonymous). 404 /
  410 / errors are not cached for long. Verify on staging: `x-cache: Hit` and `age` on repeat, RSC navigations work.
- **L16** (parent) S7 on feat/board-cdn-cache (ba31569a, b1421440, 48af0251): next.config headers() give /vacantes (any query)
  and /vacantes/<uuid> documents and RSC payloads `public, s-maxage=60, stale-while-revalidate=86400`; /postular, malformed
  ids and /vacante-no-encontrada private. Production-build curl evidence; real visitor/candidate/recruiter sessions get
  byte-identical HTML; /v2/jobs anonymous; title row never moves (CLS ≤ 0.058, the L11 phone collapse). Amplify cacheConfig is
  already AMPLIFY_MANAGED_NO_COOKIES (no Terraform). Known: API 404 for a well-formed id and API errors are cached ≤ 60 s; the
  list's error card is a 200 that could replace a good copy (follow-up: make it a 500 so the CDN keeps the good copy). RSC
  forgery can only poison public payloads for 60 s.
- **L17** (parent) integration on feat/board-connected-header: S6 header/footer, S7 cache (merged), slow sign-in fix, list read
  failure → 500, owner column dropped before hydration, talento vars in Amplify Terraform, canonical-query 307 private
  (21a62e90, prod-build curl). Independent verify PASS 6/6 (no blockers; related 2058, prod-build cache e2e 7/7). Full suite
  14473 passed / 2 skipped (run before 21a62e90; middleware tests 80/80 after), typecheck 0, lint 0 errors. Accepted: RSC
  payload of a failed read is a 200 that may be shared ≤ 60 s (public content only).
- **L18** (user, 2026-12-17, after #44 live) «2 cosas: [captura staging.peopleflow.tech/vacantes → 404 del sitio] buena pagina
  404, 2. no aparece en ningun lado del navbar de las landing page el enlace /vacantes, y 3. [captura app /vacantes] me gustaria
  hacer el navbar mas "ancho" para que tenga la anchura del contenido, tanto en el sitio de marketing como en las vacantes
  publicas.. me sigues? mira: [captura home marketing] vez que la seccion hero es mas ancha que el navbar? eso me gustaria que
  fuera del mismo tamano, y en donde mas se nota es en la seccion de vacantes [captura app /vacantes] en dondehay menos espacio
  entre el encabezado de la seccion de vacantes y el navbar.»
- **S8 Navbar width and «Vacantes» on the marketing site** (L18).
  - The marketing header nav gains «Vacantes» (→ app `/vacantes`), in the same position and style as on the board header, in
    desktop and mobile menus, on every marketing page (the board marks it current; the marketing site never does).
  - The floating header capsule is exactly as wide as the page content below it (hero / sections) on both the marketing site
    and the public board, at every breakpoint: its outer left/right edges align with the content container's edges. Both sites
    use the same content width so the bar does not change size when moving between them.
  - The board's vertical gap between the header and the first content (hero card) matches the marketing site's rhythm (no
    cramped gap).
- **L19** (user, 2026-12-17, after #45 merged) «Perfecto hermano, ya lo mergee, y la verdad es uqe el resultado me gusta mucho,
  hay detallitos que yo noto porque soy un enfermo del detalle y muy picky, pero mira: [captura app /vacantes] [captura
  staging.peopleflow.tech] si te fijas en esas dos imagenes, los iconos para cambiar el tema del sitio, no son los mismos, son
  distintos, y otra cosa que no es menor pero tampoco es un error grave es la animacion al cambiar de tema, en app.staging la
  animacion es la que debe ser, pero en las paginas de marketing no lo es.. investiga como homologizar la animacion por favor.»
- **S9 Theme toggle parity** (L19). The marketing site's theme toggle uses the same icon(s), button style and theme-change
  animation as the app's (`frontend/src/components/theme/theme-toggle.tsx`, the reference), on every marketing page, with the
  same reduced-motion behaviour. The app is the reference; only marketing changes unless the board header's toggle differs
  from the app's own.
- **L20** (user, ask) «Tema inicial: Seguir el sistema, como la app»; «Anillo de foco: Dejar el violeta del sitio».
  S9 done on marketing: app's lucide icons, system → light ↔ dark states, `pf-theme`, 400 ms ease-in-out circular View
  Transitions reveal from the button (measured identical to the app), instant with reduced motion; marketing 202 tests,
  check 0, build OK.
- **L21** (user, 2026-12-18, after #46) «siento que a la pagina de vacantes le falta algo.. le falta ese estilo especial de
  peopleflow, pero algo puntual, recuerda que no queremos un arbol de navidad». Parent proposal: the PeopleFlow signature only at
  the top of the board (aurora + the site's display type), calm below. User: «Si, pero tengo dos cosas/estilos que quiero
  probar, son componentes de reactbits, uno es mas modesto y el otro es todo lo contrario, si quiero tus propuestas pero tambien
  agrega las mias: este es el componente modesto: https://www.reactbits.dev/backgrounds/side-rays que saldria del extremo
  superior derecho de la pantlla, [captura] obviamente con colores que se adecueen a nuestra marca, y esta es la version mas
  "llamativa" o arriesgada: [captura] un componente en medio de la pagina, de fondo, que reaccione con el mouse:
  https://www.reactbits.dev/backgrounds/web-threads quiero probar solo como se ven. me sigue?»
  Design only: `design/board-signature/` with 01 aurora behind an unboxed search hero, 02 aurora inside the hero card,
  03 typography only, 04 Side Rays from the top-right corner, 05 Web Threads mouse-reactive centre background.
- **L22** (user, 2026-12-18) «Probemos con el 04» (design/board-signature/04-side-rays.html).
- **S10 Board signature: Side Rays** (L21, L22). The public board's top (`/vacantes`, and the same treatment on the detail and
  /vacante-no-encontrada only if the artboard shows it — otherwise list only) follows artboard 04: the unboxed hero (mono
  eyebrow, the site's display headline with «trabajo.» in violet, search floating) with React Bits «Side Rays» from the
  top-right corner in brand violets (dark #B266FF/#9336EA; light #7B22C9/#5B1899 at 0.75), masked out before the filters.
  Production limits: client-only and viewer-independent (S7 cache), WebGL2 with a silent fallback (no effect) when unavailable,
  device-pixel-ratio capped at 1, ≤ 30 fps, paused when the hero is off-screen or the tab is hidden, a single static frame with
  prefers-reduced-motion (no running animation loop), no layout shift, text contrast AA over the rays (headline ≥ 3:1 large).
  React Bits license (MIT + Commons Clause) kept as a header comment with the source commit; the component is used inside the
  app, never redistributed.
- **L23** (user, after reviewing S10 on a local dev server) «Bien, si, me gusta la verdad.» Full suite 14493 passed / 2 skipped,
  typecheck 0, lint 0 errors; chrome e2e 15/15, cache e2e 7/7 (prod build). Open: the 30 fps cap is unit-proven only (no GPU in
  the e2e browser) — check on staging with a real GPU.
- **L24** (user, 2026-12-18, on a phone after #47) «La vdd me gusta el resultado, lo unico es que estoy viendo la version
  mobile.. y la vdd es que no me convence del todo, investiga los patrones de ux/ui mas utilizados para este tipo de
  situaciones, recuerda que al final de cuentas la mayoria ingresa desde un celular». Research
  `design/board-mobile/research.md`: at 390×844 the first result starts at y=508 (60 % of the viewport) vs 262–305 on Indeed,
  OCC, Computrabajo, Glassdoor; count shown twice; modality segment 40 px tall and overflowing with large text (115 %, 360 px);
  menu panel non-modal (page scrolls behind) with heavy cards; empty-state CTAs 40 px. Directions: 1 «Compacto con marca»
  (recommended), 2 «Utilidad pura», 3 «Búsqueda a pantalla completa». Desktop unchanged.
- **L25** (parent) artboards `design/board-mobile/` 01 «Compacto con marca» (first result y 284 at 390; 361 at 360 + 115 % text),
  02 «Utilidad pura» (270 / 315), 03 «Búsqueda a pantalla completa» (292 / 386); today 508 / 569. All targets ≥ 44 px, no
  overflow at 360 with 115 % text, axe 0. Open for the user: today's vacancy card is ~500 px tall on phones (a compact phone card
  is a possible follow-up); compact 56 px header only on the board vs marketing.
- **L26** (user) «Si, esta bien, la primera opcion, pero hay muy poco espacio entre el navbar y el texto "Encuentra tu proximo
  trabajo" hay que darle mas por favor, esta muy muy junto.»
- **S11 Mobile board «Compacto con marca»** (L24–L26). Below 768 px only (desktop unchanged), `/vacantes` follows
  `design/board-mobile/01-compacto-con-marca.html`: compact header; Side Rays as a ≈200 px backdrop; one-line h1 «Encuentra tu
  próximo trabajo.» (no eyebrow/subtitle on phones) with MORE space between the header and the h1 than the artboard (L26: clearly
  separated, not cramped); 48 px search capsule; horizontally scrolling 44 px chips «Filtros (n)» · Presencial · Híbrido · Remoto
  · Ubicación · Salario (no «Todas»; modality single-select chips); one line «N vacantes · Orden: Recientes»; first result ≤ ~320
  px at 390×844 after the added space; the sticky bar hides on scroll-down and only the search capsule + «Filtros» reappear on
  scroll-up; filters in a near-full sheet with applied-filter chips, «Ordenar», «Modalidad» and a fixed «Limpiar» + «Ver N
  vacantes»; menu full-screen with scroll lock, 48 px list (Vacantes · Deja tu CV · Para empresas), one row «Ingresar: Candidato /
  Empresa», theme inside the menu; empty catalog: «Aún no hay vacantes», one support line, «Deja tu CV» (primary) + «Ir al
  inicio», 44 px; no results with filters: «Limpiar filtros» + «Deja tu CV». One count only; every target ≥ 44 px; no horizontal
  overflow at 360 px with 115 % text; S7 cache rules (viewer-independent HTML) and S6/S8 rules stay.
- **L27** (user, ask) «Tarjeta móvil: Sí, compacta en celular» (title, company, location · modality, salary, «Ver vacante»; ~3
  per screen; desktop card unchanged). «Barra en sitio: Sí, en los dos» (the compact 56 px mobile header and the full-screen
  simple-list menu apply to the marketing site's phones too, so both stay identical).
- **L28** (user) «respondiendo a tu pregunta, si, hay que agregarll.» — the phone menu on both sites adds «Buscar empleo» («Con
  registro», → the site's /candidatos) between «Vacantes» and «Deja tu CV»; hidden for signed-in people like «Deja tu CV»;
  current on /candidatos on the marketing site.
- **L29** (parent) S11 integrated on feat/board-mobile (board + marketing phone header/menu, L28 «Buscar empleo», «Limpiar
  filtros» keeps the search, board e2e debt fixed: vacantes + a11y 64/64 four runs, phone menu closes on any link). Independent
  verify PASS 5/5. Full suite 14530 passed / 2 skipped, typecheck 0, lint 0 errors; marketing 232 tests, check 0; board chrome
  + mobile e2e 22/22. Follow-up to decide: a failed list read shows the route error page (500, keeps the CDN copy) instead of
  the search controls.
- **L30** (user, 2026-12-18, phone after #48) «la verdad es que no me gusta mucho, el efecto esta como "cortado" en cierto nivel
  [captura: los rayos terminan en un borde horizontal duro justo debajo del h1] eso por un lado, parece que no estas siguiendo
  todos los pasos de verificacion visual que debes seguir, no debes abrir pr hasta que tu lo hayas visto y validado con
  playwrite y yo lo haya visto y validado en el navegador dev server. y por otro lado, el navbar esta unificado en todos lados
  excepto en talento.staging, dile a la sesion de peopleflowDatabase que cambios se hicieron y que cambios debe hacer para
  unificar el navbar en todos lados por favor.» Process rule from now on: parent's own Playwright visual check + the user's
  approval on a local dev server before any PR. Talento session messaged with the unification spec.
- **S12 Side Rays never end in a hard edge** (L30). On every width (phones especially) the rays fade out smoothly to the page
  background (soft gradient mask over a tall band, no visible horizontal line, no clipping by a container edge); the effect may
  extend behind the search on phones as long as text contrast stays AA. Verified by looking at Playwright screenshots (390,
  360 @115 %, 768, 1440; light and dark) and by the user on a local dev server before any PR.
- **L31** (user, reviewing S12 on the dev server) «Los demas filtros no aparecen me imagino porque no hay vacantes no?? porque
  en la version anterior (antes de las modificaciones, esta: [captura S10 en celular: «BOLSA DE TRABAJO», título grande en 3
  líneas, subtítulo, buscador + Filtros, segmentado Todas/Presencial/Híbrido/Remoto]) si aparecian los filtros, y sinceramente
  me parece lo correcto, que los filtros esten visibles, hacerlo mejor, pero que esten visibles.. o no se que opines, pero
  sinceramente esta version no me encanta, el texto es muy pequeno, se quito "bolsa de trabajo" se quito el texto de abajo.. no
  se, siento que no me gusta..»
- **S13 Phone hero with presence, filters always visible** (L31; amends S11's phone hero and empty catalog). Below 768 px:
  the mono eyebrow «BOLSA DE TRABAJO» and the subtitle come back; the h1 is clearly larger than S11's 24 px (display size that
  wraps to 2 lines at 390, not S10's 3-line 40 px); the 48 px search capsule and the 44 px scrolling chips row («Filtros» ·
  Presencial · Híbrido · Remoto · …) are ALWAYS visible, including the empty catalog and no-results states; one count only. Keep
  from S11: compact header + full-screen menu, chips instead of the fixed segment, compact card, sticky behaviour, ≥ 44 px
  targets, no overflow at 360 @115 %. Keep S12's soft rays fade. Desktop unchanged. Verified by the parent's own screenshots and
  by the user on the dev server before any PR.
- **L32** (user, dev server) «mil veces mejor … estoy loco o hay menos margin a la derecha de la card del empty state que a la
  izquierda??? … tambien el "menu" el boton de menu no me gusta con ese borde, hay que ponerlo sin borde, hazlo y lo veo en
  dev.» Measured on a mobile viewport at 360/390/412: card, search and header capsule all sit 20 px from each edge (equal);
  the visible difference in the screenshot comes from the desktop browser's responsive frame/scrollbar. «≡ Menú» (and the
  menu's «Cerrar», which mirrors it) are borderless and unfilled at rest on the board and the marketing site, with a light
  hover tint.
