# Public job board chrome — research (2026-12-16)

User (verbatim): «Sinveramente no me convence ninguna.. haz una investigacion a profundidad sobre los temas relacionados con esto,
tanto experiencia de usuario como en interfaz en si, quiero propuestas basadas en eso, como lo ve una persona que ya tiene cuenta y
como lo ve una personas que no tiene cuenta, algo que no me gusta nada es ese mensaje/badge, etc.. de "vista de candidato".. eso no
me gusta para nada, no habria por que decir eso, es una vacante publica, todo el mundo lo ve igual, tal vez despues pongamos algunas
cosas como "editar" si es que puedes editar esa vacante poruqe eres reclutador y tu puedes editarla, o yo que se.. pero creo que hay
que mirarlo desde otra perspectiva..»

Rejected: design/public-board-header/ (marketing capsule, compact bar with «Vista de candidato» badge, preview strip).

## Q1 · Job board headers (Playwright, anonymous, 1440 and 390 px)

| Product | Desktop, anonymous | 390 px | Behaviour |
|---|---|---|---|
| OCC | Inicio · Sueldos · Blog · Regístrate · Inicia sesión · OCC Empresas | Inicio · Inicia sesión · menu | fixed |
| Computrabajo | Buscar ofertas · Evaluaciones · Salarios · Desarrollo · Crear CV · Empresas / Publicar vacante | logo · Buscar empresas | static |
| Bumeran | Buscar · Crear cuenta · Ingresar · Buscar empresas · … | menu + logo | fixed |
| Indeed MX | Inicio · Evaluaciones · Sueldos · Ingresar · País · Empresas / Publicar empleos | logo · Ingresar | static |
| LinkedIn Jobs (guest) | logo · Jobs · search field in the bar · Sign in · Join now | logo · search · Sign in | sticky |
| Glassdoor MX | Empleos · Empresas · Sueldos · Para empleadores · Buscar · Iniciar sesión | — | static |
| Welcome to the Jungle | Find a job · Explore companies · Resources · I'm a recruiter · Sign in | — | sticky |
| Get on Board | Jobs · Salaries · Community · Help · Find a job / Hire talent · Sign in | Find a job · Hire talent · Menu | static |
| Greenhouse / Ashby / Lever / Workable hosted | No global nav: company brand → company site, then the list | — | static |

- No public board uses a sidebar; always a top bar.
- One «Ingresar / Iniciar sesión» everywhere, never split by role; some add «Regístrate / Crear cuenta».
- Employers get one low-key text link («OCC Empresas», «Para empleadores», «I'm a recruiter»), never a mode or a badge.
- Computrabajo and Bumeran keep employers in a separate area/subdomain.
- Signed-in state from docs only: LinkedIn header search spans the product; Indeed employers enter through «Post a job».

## Q2 · Same public page for everyone, owner actions in place

- YouTube: owner sees «Edit video» on the public watch page (support.google.com/youtube/answer/57404).
- Medium: author uses ⋯ → «Edit story» on their own story (help.medium.com … Revision-history).
- WordPress: global admin toolbar with «Edit Page» (wordpress.org/documentation/article/toolbar/); WordPress reworked it for
  clutter (make.wordpress.org/meta/2022/09/01/…). Reads as a «mode» → avoid.
- GitHub: pencil on public files; without write access it forks (position constant, result depends on permission).
- Notion Sites: published page has no edit; owner edits in the workspace (full separation).

Pattern: content identical, a verb about the object next to the object. Nobody says «you are viewing as X».
Risks: layout shift when permissions resolve late (reserve slot / server render); leaking private data (owner extras = links,
not data); confusion with candidate actions (secondary style, explicit verb); a11y (real link with full label, after the h1).

## Q3 · Header UX for content-first discovery

- Utility nav (sign in, account) top-right (nngroup.com/articles/utility-navigation/).
- Hidden navigation cuts discoverability almost in half, worse on desktop (nngroup.com/articles/hamburger-menus/): show links on
  desktop; on mobile 1–2 key items + menu.
- Sticky headers: small, high contrast, minimal motion, reappear on scroll-up (nngroup.com/articles/sticky-headers/).
- No login wall for browsing; ask for an account at the moment of value (nngroup.com/articles/login-walls/;
  baymard.com/research-articles/delayed-account-creation).
- Account dropdown is a navigational anchor; separate primary and secondary paths
  (baymard.com/research-articles/account-drop-down-structure).
- Material 3: top app bar = title + 1–2 actions; bottom nav only for several primary destinations (m3.material.io app bars).

## Q4 · Marketing site → app public pages

- GOV.UK splits brand header from service navigation; together users feel «in the right place»
  (design-system.service.gov.uk/components/service-navigation/).
- Keep global navigation stable (nngroup.com/articles/top-10-ia-mistakes/); consistency across a family, not identical screens
  (nngroup.com/articles/consistency-and-standards/); WCAG 3.2.3 consistent navigation.
- Implication: share logo, wordmark, height, link labels and the right-side cluster with the static site; contents can be leaner;
  the logo leads visitors back to the apex site.

## Q5 · Mexico / LatAm

- 79% of Mexican job seekers use mobile apps to find jobs (OCC 2025 study, prensa.occ.com.mx).
- 97.2% of internet users in Mexico connect via smartphone (INEGI ENDUTIH 2024). 390 px is the primary layout.
- Trust: never pay to apply, verify on the company's page, distrust vague posts (gob.mx GN-CERT; OCC). Trust signals live on the
  vacancy (company, logo, company link, «Publicada hace…», salary), not in the chrome.
- Vocabulary: «Ingresar / Iniciar sesión», «Regístrate / Crear cuenta», «Empresas / Publicar vacante».

## Principles

1. The page belongs to the vacancy, not the viewer: same layout, copy and order for everyone; the viewer only changes the account
   cluster and object verbs they have permission for. No mode labels.
2. A board header, not an app shell: one top bar, no sidebar; brand left, ≤2 content links, utilities right; one «Ingresar»;
   employers get one text link; account asked for when applying/saving.
3. Mobile first, nothing important hidden: at 390 px logo + one key action + menu; sticky only if short (≤56 px) and reappearing
   on scroll-up; trust on the vacancy.

## Directions to explore

1. «Barra de bolsa» (A + D): shared-feel 56–64 px bar. Visitor: logo (→ apex) · Vacantes · Para empresas · Ingresar · Crear cuenta.
   Candidate: logo · Vacantes · Mis postulaciones · Guardadas · avatar menu. Recruiter: logo · Vacantes · Mi panel · avatar menu.
   Owner: detail «Editar vacante» + ⋯ (Ver postulantes, Pausar) in the title row; list card «Tu empresa» + «Editar»; apply replaced
   by «Ver postulantes» on own vacancies. Mobile: logo · Ingresar/avatar · Menú sheet; reappears on scroll-up.
2. «Búsqueda en la barra» (B + D): as 1, plus a compact search field in the sticky bar once the hero search scrolls away.
3. «Marca mínima» (C + D): logo (→ apex) left; right only Ingresar or avatar menu (first item = own space). No content links.

## Open

- Edit permission should come from the backend, not client ID matching (frontend/src/features/jobs/enrich.ts:136 compares
  company ids for another purpose); unknown whether the API exposes it.
- Viewer resolves on the client today («loading») → reserve the owner-action slot or render on the server.
