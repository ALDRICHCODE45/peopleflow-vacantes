# Unified static marketing site (Astro + S3 + CloudFront)

One fast, static PeopleFlow marketing site on the root domain (staging: the staging root), with the apps on their
subdomains: peopleflow-vacantes (Next, SSR) and the peopleflow-repository talent panel. Replaces the two separate
landings. Coordinated with the backend session (architecture/infra) and the peopleflow-repository (talento) session.

## Specs

- **S1** (user, verbatim, problem) «hoy en dia tenemos dos landing pages distintas […] de cara al usuario […] lo que veo
  son dos sitios completamente distintos, con ui distinta, paleta de colores distinta, tipografia distinta, logo
  distinto (el logo que usa la landing page de peopleflow-repository no es un log, es texto) y aparte, la landing page
  de peopleflow-repository carga demasiado rapido, mientras que la landing page de peopleflow-vacantes realmente es
  lenta, entonces, eso me causa desconfianza y no es una experiencia buena».
- **S2** (user, verbatim, direction) «creo que deben ser super ligeras, super rapidas, en un s3 o algo asi que responda
  rapido con un claudfront o algo, al final es contenido estatico, tenerlas en la misma landing page, separadas con
  rutas nada mas, unificar todo, y lo unico que se sirve distinto son las dos aplicaciones, tanto el panel de
  peopleflow-repository como todo lo que sea a demanda o ssr (o lo que sea) dentro de peopleflow-vacantes».
- **S3** (user, verbatim, decisions) «1. Si, quiero eso [dominio raíz para marketing, apps en subdominios], pero recuerda
  que estamos en staging, todo en estaging con el subdominio staging» · «3. No, primero velocidad, lo unico lento ahora
  es la landing page de peopleflow-vacantes.» · «4. Si, me parece bien [medir primero]» · stack: «de hecho astro».
- **S4** (user, verbatim) «algo importante es que le comuniques lo que estamos haciendo al agente de peopleflowDatabase
  por favor, debe estar enterado».

## Tasks

| Task | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 Measure both staging landings (TTFB, LCP, transferred bytes, JS) — read-only | S1, S3 | parent | |
| T2 Architecture facts from the backend session (domains, DNS, certs, CloudFront/Amplify, talento hosting) | S3 | intercom | |
| T3 Inform the talento session | S4 | intercom | |
| T4 Decide the route boundary (static vs apps) and the staging domain map with the user | S2, S3 | ask | |
| T5 Design the unified landing (shared system, directions, user picks) | S1 | design | |
| T6a Astro project `marketing/` scaffold: Geist fonts, tokens from design/system.md, base layout, header («Para empresas · Busca empleo ▾» simple panel, Ingresar, theme toggle, mobile menu), footer, env config (app/talento URLs), pages `/`, `/candidatos`, `/talento` skeletons; unit tests + build | S1–S3, L21–L25 | worker, test-first where logic | |
| T6b Page content per `design/peopleflow-marketing-site-v2/02-busca-empleo-se-divide.html`: `/` employer-only full content, `/candidatos`, `/talento` (bento L25), closing CTAs | S1, L20–L25 | worker | |
| T6c Hero aurora per L18–L19 (vanilla WebGL, 2 noise layers, 0.35× render, still WebP first, pauses, weak-GPU fallback) | L17–L19 | worker | |
| T6d «Vacantes abiertas» build-time fetch of `GET /v2/jobs` (hidden when 0 or on failure) + scheduled rebuild plan | L4, L16 | worker | |
| T6e Real-browser check (Playwright) + performance budget vs L4/L18 acceptance | S3, L18 | verify | |
| T7 Infra: bucket + CloudFront (OAC) + apex alias + deploy role/workflow, after the social-idps plan is clean | S2, S3, L2, L13 | backend coordination + user apply | |
| T8 Remove the old landings (no redirects, L46): delete the app's landing `/` and `/candidatos`; app `/` → `/login` without a session, the user's panel with one; links to the old landing (logo, «Ir al inicio») → marketing site; talento deletes its `/` landing (their side) | S2, L8, L46 | after T7 | |

## Log

- **L1** (user, 2026-12-14) S1–S4. The talent-link task (`odd/tasks/talent-link.md`) is paused: the cross-link becomes
  part of the shared navigation; only the candidate dashboard visitor-card link stays app-specific.
- **L2** (backend session, infra facts) Route 53 zone `peopleflow.tech` (`infra/bootstrap/dns.tf:11-19`), subzone
  `staging.peopleflow.tech` in `infra/envs/staging`. Records: `app.staging` → Amplify CloudFront; `api.staging` → ALB;
  `auth.staging` → Cognito; `talento.staging` → talento's own CloudFront (their own Terraform root, state
  `talento/staging/terraform.tfstate`, same account, origin our ALB via host rule `talento-origin.staging`). Apex
  `staging.peopleflow.tech` has A 198.51.100.1, a placeholder Cognito needs for `auth.staging`, created by unmerged
  branch `feat/social-idps` (`aws_route53_record.cognito_parent_a`): a full plan from main wants to delete it and the
  Cognito domain (user applied with `-target`); bring that infra to main before adding the static site, then replace
  the placeholder with an alias to the site's CloudFront in the same state. ACM us-east-1 cert for
  `staging.peopleflow.tech` + `*.staging.peopleflow.tech` (`infra/modules/dns-cert/main.tf:14-17`) works for
  CloudFront. No CloudFront of ours in Terraform; reusable `infra/modules/s3-bucket` (private, SSE, versioned, TLS-only)
  for an OAC origin. Remote state in S3 with lockfile; the user applies by hand; CI only fmt/validate/tflint; deploy of
  the site needs `aws s3 sync` + invalidation with an OIDC role (new or extend `gha-deploy-staging`). Amplify has no
  custom rules; Next routes the landing. Prod domains undefined. NextAuth cookies are host-only on `app.staging`: keep
  the static site cookie-free, never `Domain=.staging…`. No CSP. The API has no CORS (default deny): featured vacancies
  via build-time fetch + scheduled/triggered rebuild (recommended), or CORS for GET /v2/jobs, or a CloudFront `/api/jobs*`
  behavior. Staging has 0 public vacancies today.
- **L3** (talento session) Their landing `/` contains the full CV upload flow (`#carga`: PDF upload, extraction worker,
  long review form, consent, save) calling their same-origin `/api/*` behind CloudFront; panel `/panel/`, legal
  `/privacidad/`, `/terminos/`; hosted as static Astro on S3 + CloudFront with `/api/*` to the shared ALB. Proposal: the
  unified site takes only marketing (home, «Cómo funciona», «Vacantes abiertas», CTAs); candidate CTAs («Sube tu CV»)
  go to the upload flow kept on `talento.staging` under its own route (no origin, cookie or CORS change). They will send
  their section/copy inventory and the exact marketing vs app route list.
- **L4** T1 measurement (2026-12-14, Playwright Chromium, 3 cold contexts per case, median; mobile = 390 px, 150 ms
  latency, 1.6 Mbps, CPU ×4):
  | Page | TTFB | FCP | LCP | load | transferred | JS | fonts | requests |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | app.staging `/` desktop | 89 ms (first run 7 326 ms) | 304 ms | 304 ms | 580 ms | 1 492 KB | 851 KB | 92 KB | 33 |
  | app.staging `/` mobile | 33 ms | 2 580 ms | 2 580 ms | 2 961 ms | 1 431 KB | 851 KB | 92 KB | 31 |
  | app.staging `/candidatos` mobile | 33 ms | 2 584 ms | 2 584 ms | 2 954 ms | 1 431 KB | 851 KB | 92 KB | 31 |
  | talento.staging `/` desktop | 157 ms | 372 ms | 1 296 ms | 386 ms | 904 KB | 345 KB | 458 KB | 20 |
  | talento.staging `/` mobile | 172 ms | 904 ms | 916 ms | 3 529 ms | 904 KB | 345 KB | 458 KB | 20 |
  Reading: vacantes is slow for two reasons — a cold Amplify SSR start (7.3 s TTFB on the first request) and 851 KB of
  JavaScript that delays first paint on phones to ~2.6 s (vs 0.9 s on talento). Talento's weight is fonts (458 KB).
- **L5** (user, 2026-12-14) domain: «coordinate con el agente de la sesion de peopleflowDatabase creo que su
  recomendacion y tu propuesta es la misma, coordinense, platiquenlo y me dicen las propouestas finales ordenadas de mas
  recomendadas a menos recomendas»; repo: «En este monorepo, carpeta marketing/ (recomendado)»; featured vacancies: «Al
  construir + reconstrucción periódica (recomendado)»; infra first: «que tiene esa rama y por que es "para no romper
  coginito"??» (asked to the backend session).
- **L6** (talento) preference A > B > C (A = marketing at the staging apex, each app on its subdomain). Adjustments:
  `talento.staging/` 301 → `staging.peopleflow.tech/candidatos` (or `/`) via their CloudFront Function, excluding
  `/api/*`, `/panel/*`, the upload route and `/_astro/*`; «Vacantes abiertas» moves to the marketing site (build-time);
  CTAs as env vars: «Sube tu CV» → `https://talento.staging.peopleflow.tech/sube-tu-cv/`, «Acceso a la base de talento» →
  `https://talento.staging.peopleflow.tech/panel/`; they need our tokens, logo and header/footer markup (ideally a file
  in `marketing/` they sync from). Upload flow moves to `/sube-tu-cv/` (their work). Legal: theirs differ (CV data,
  commercial-search consent, retention, ARCO) and are drafts with placeholders; proposal: one unified privacy notice with
  a talent-base section approved by a lawyer; until then theirs stay. A breaks nothing for them (staging, 301s).
- **L7** (backend) `feat/social-idps` = social login foundation (Google first; LinkedIn/Microsoft later): commits
  8d8b6ec3 (Cognito custom OAuth domain), 4384170f + 76e44e66 (PreSignUp Lambda linking a social login to the verified
  native account of the same email), 4d743ac3, 2f55f991; ~2,200 lines (mostly tests), backend + infra, flags
  `cognito_custom_domain_enabled` / `cognito_pre_sign_up_enabled` default false; it also carries 6 docs commits of PR #24
  (conflicting). Applied in staging (with -target): `auth.staging` Cognito custom domain, its Route 53 alias, the apex
  placeholder A 198.51.100.1 (Cognito requires the parent domain to resolve), and `COGNITO_DOMAIN` in Amplify; the
  Lambda is not applied. Risk: a full plan/apply from main destroys those three resources and changes `COGNITO_DOMAIN`
  to the prefix domain — embedded password login keeps working (inferred), hosted UI / Cognito logout / future social
  login break until rebuilt, and every apply needs -target. Recommendation: new PR from main cherry-picking only the 5
  feature commits (flags stay false), user runs a full `terraform plan` expecting «No changes»; ~30–60 min. Apex: an
  alias A to CloudFront satisfies Cognito; change `cognito_parent_a` from records to alias in the same root/state, in one
  apply. Order: 1) social-idps infra to main, 2) bucket + CloudFront, 3) switch the apex record.
- **L8** (owner's approval relayed by talento, 2026-12-14) option A as proposed: marketing at `staging.peopleflow.tech`,
  vacantes at `app.staging…`, talento `/sube-tu-cv/` and `/panel/` at `talento.staging…`, each app's `/` redirects to the
  marketing. Legal pages pending the lawyers; talento keeps its `/terminos` and `/privacidad` meanwhile. Talento plan: now
  move the upload flow to `/sube-tu-cv/`; when our marketing is live, 301 their `/` and adopt our header, footer and
  tokens. Env URLs staging: `https://talento.staging.peopleflow.tech/sube-tu-cv/`, `…/panel/`.
- **L9** (talento) landing inventory received and stored verbatim-structured in
  `odd/tasks/static-marketing-site.talento-inventory.md` (sections, copy, CTAs, palette, Geist typography, brand
  messages). Brand conflict to settle in design: vacantes uses Inter + oklch violet tokens and the real PeopleFlow logo;
  talento uses Geist + #9336ea/#b266ff and a text wordmark; user's S1 names the text wordmark as the problem.
- **L10** (user, 2026-12-14) social login: «Si, esta bien, adelatne con la recomendacion, login con google casi seguro
  que si, pero pausada por el momento, la opcion 1 esta bien.» → backend opens a PR from main cherry-picking only the 5
  social-idps feature commits (flags stay false, feature paused); the user's full `terraform plan` must show «No
  changes». Prerequisite for the apex alias (T6).
- **L11** Vacantes marketing inventory stored in `odd/tasks/static-marketing-site.vacantes-inventory.md` (routes `/`
  employer, `/candidatos`, legal drafts at `/terminos` and `/aviso-de-privacidad`; sections, copy, nav, brand assets,
  fonts, and the weight sources: ogl WebGL hero, client navbar/theme toggle, next-auth session lookup per visit).
- **L12** (user, 2026-12-14, verbatim) root: «vacantes principalmente, pero ojo, estas diciendo /candidatos y no es asi,
  prefiero manejarlo como /talento porque hoy ya tenemos una vista para candidatos sobre que ofrece el sistema de
  publicacion de vacantes a los candidatos que quieran buscar y postularse a dichas vacantes.. el tema es que a nivel de
  marketing, no se muy bien como "conectar" estas dos cosas o como comunicar esa conxion sin que haya confucion en la
  gente porque facilmente se puede confundir /candidatos con /talento y viseversa, el punto es "no quieres registrarte?,
  deja tus datos para que te tomemos en cuenta en vacantes existentes actuales o futuras, sin registro, peroo quiero que
  este lo mas claro posible, y claro, que venda. me sigues?»; candidate message: «Depende de la pagina en la uqe este».
  Parent reading (IA for the designs): `/` = PeopleFlow vacantes, employers first (today's root); `/candidatos` = search
  and apply to vacancies (with an account), today's candidate page; `/talento` = leave your CV without registering to be
  considered for current or future vacancies (talento's message, CTA to `talento…/sube-tu-cv/`). Each page leads with its
  own promise and offers the other as a clearly labelled alternative; the designs must make the difference between
  /candidatos and /talento obvious and sell it.
- **L13** (backend) `feat/social-idps-foundation` from fa55189e: the 5 cherry-picks applied cleanly + a docs commit;
  make build/vet, make test (144 packages), terraform fmt/validate pass. Not pushed; the user gets the PR and runs the
  full plan; bucket + CloudFront + apex alias start after a clean plan.
- **L14** (user, 2026-12-14, on the work-in-progress artboards) «veo en el canvas algo que dice: "para personas" no me
  gusta pero nadaa eso, para personas?? y las empresas no van a entrar personas? eso me confunde hasta a mi.» → audience
  labels must name what people do (empresas/reclutadores vs buscar empleo vs dejar tu CV), never «para personas».
- **L15** Design `design/peopleflow-marketing-site/`: 01-tres-puertas.html (three equal nav destinations «Para empresas ·
  Buscar empleo · Deja tu CV [Sin registro]», shared comparison table on both job pages, Inter only, ~70 KB),
  02-tu-buscas-te-encuentran.html (paths named «Tú buscas» / «Te encuentran», «Busco empleo ▾» menu, «Otra forma» cards,
  Clash Display + JetBrains Mono + Inter, dark-first, ~115 KB), 03-modo-empleo.html («Para empresas / Busca empleo» switch,
  a fixed mode bar «Buscar vacantes · Con tu cuenta» / «Dejar mi CV · Sin registro», search-form hero, ~100 KB). «Para
  personas» removed (L14). Parent rendered all three headless (no errors) and reviewed them.
- **L16** (talento, owner decisions) who searches the talent base: today only the PeopleFlow recruiting team (`/panel/`);
  candidate message chosen by the owner: «reclutadores de PeopleFlow y de empresas que trabajan con nosotros» — never
  «cualquier empresa del sistema de vacantes»; no automatic matching: say «cuando aparezca una vacante para tu perfil,
  podrán contactarte». Accounts: two separate worlds (no shared identity, no dedup); never imply a single profile.
  Product name for candidates: «Talento PeopleFlow» (avoids the employer-panel «Base de talento»); «la base de talento de
  PeopleFlow» only where context is clear. «Mereces ser encontrado» stays (partners' approved line).
- **L17** (user, 2026-12-14, verbatim) «Si, me convence mas la primera, pero algo que debes tener en cuenta siempre es que
  el estilo visual de todo el sitio: [screenshot of today's app.staging landing: dark, aurora glow, Clash Display hero,
  pipeline node stage, mono eyebrows] debe mantenerse, la animacion (investigar a fondo como optimizarla para que no
  genere tirones o problemas de rendimiento), el diseno actual me gusta mucho, el diseno de peopleflow, la estructura del
  canvas (la primera opcion) me gusta, pero no como diseno, como ESTRUCTURA, como presentarle al usuario los dos
  "productos" sin necesidad de que los sienta como productos separados, me sigues? y algo que tambien me gustaria hacer,
  me gusta mas la tipografia de peopleflow-database usa en su landing que la que usamos nosotros, solamente quiero
  probarla, cambia la tipografia que usamos en este pryecto por la tipografia que usa peopleflow-database para ver como
  queda, subela en dev, quiero verla.» → structure of 01-tres-puertas, visual language of the current vacantes landing;
  research and optimize the hero animation; typography experiment with Geist.
- **L18** Hero aurora measured cost and plan (2026-12-14; headless Chromium 151, RTX 3050 and SwiftShader as a weak-GPU
  proxy; raw data /tmp/pf-anim/). Today's code already caps DPR ≤ 1 and 400 000 px, 30 fps, pauses off-screen / hidden /
  during theme transitions, `alpha:false`, static fallback under reduced motion. Capable GPU: +0.7–3 points of main
  thread, no idle long tasks, 60 fps. Weak/software GPU: main thread ~100 %, 25–58 long tasks per 10 s, page at 10–22 fps
  (worse at 2×). CSS `filter` + `mix-blend-mode` on the canvas cost ~5 points at 2×. The aurora starts inside hydration
  (+30–160 ms TBT) but is not the slow-first-paint cause on phones (that is the 851 KB of JS). Shader per frame at the
  shipped size: 0.5 ms RTX / 46–73 ms SwiftShader; at 0.35× 0.3 ms / 31.5 ms (max diff 5/255); at 0.25× 0.2 ms / 8 ms
  (max 7/255); 2 noise layers instead of 3: max diff 2/255; 1 layer: 13/255 (visible); `mediump`: no gain. Ranked plan:
  (1) render at 0.25–0.35× and upscale with CSS; (2) `failIfMajorPerformanceCaveat: true` → still image, adaptive step
  down (0.25×, then freeze) when frames > 40 ms for ~2 s; (3) bake `contrast(1.06) saturate(1.25)` into the shader, drop
  the CSS filter, keep the blend; (4) 2 noise layers; (5) still WebP first (2–4 KB per palette/theme), start after load +
  idle when visible, fade in; (6) port the pause logic; (7) cache the hero rect via ResizeObserver, passive pointer.
  Rejected: `mediump`, OffscreenCanvas worker, CSS-gradient replacement (only as fallback), dropping `alpha:false`. Astro:
  hand-written WebGL (~2 KB gz, no ogl) in a plain script; context `{alpha:false, antialias:false, depth:false,
  stencil:false, preserveDrawingBuffer:false, powerPreference:'low-power', failIfMajorPerformanceCaveat:true}`; render
  CSS size × min(DPR,1) × 0.35, ≤ 150 000 px; 30 fps time-based. Acceptance: idle main thread within 1 point of the
  WebGL-blocked run, no idle long tasks, SwiftShader ≥ 50 fps at 1× and 2×, then a real Retina Mac + Safari check.
  Sources: MDN WebGL best practices, getContext, requestIdleCallback, Intersection Observer, Page Visibility,
  requestAnimationFrame, addEventListener; webglfundamentals resizing; Astro directives; caniuse requestidlecallback;
  web.dev offscreen-canvas, compositor-only properties, animations guide.
- **L19** (user, 2026-12-14) on 2 noise layers instead of 3, after «como lo recomiendas?» and the recommendation: «Bien,
  adelante.» → the Astro aurora uses 2 layers, validated side by side with today's look before sign-off.
- **L20** (user, 2026-12-14, screenshot of today's closing section «Empieza a ver todo tu proceso») «aprovechamos para
  mejrorar el cta, no me gusta, muy muy simple.» → the v2 directions redesign the closing CTA of `/`, `/candidatos` and
  `/talento` (rich, persuasive, PeopleFlow style, no new claims).
- **L21** Design `design/peopleflow-marketing-site-v2/` (structure of 01, today's PeopleFlow look, Geist, richer CTA):
  01-tres-puertas-estilo-peopleflow.html (three doors in the capsule nav with «con tu cuenta» / «Sin registro»,
  per-page heroes and cross-link cards; closing = glass section with still aurora, 2×2 proof points, primary + secondary
  action, the other path, and a per-page product preview) and 02-busca-empleo-se-divide.html («Para empresas · Busca
  empleo ▾» with a two-option panel, a band on `/` that splits into two node lanes; closing built around each page's
  node sequence ending in the primary button). Both self-checked with Playwright; the parent re-rendered them (no errors)
  and reviewed the top of each.
- **L22** (user, canvas comment g00dfbs1 on 02-busca-empleo-se-divide.html, verbatim) «Me convence mas este tipo de
  diseno, el navbar esta muy bien, pero las opciones que aparecen al presionar "Busca empleo" no me gustan, tienen
  badges, ocupan mucho espacio, tienen enlaces, tienen un diagrama, eso parece un espectaculo de querer llamar la
  atencion" lo puedes ver? lo haria mucho mas simple, tal vez solo con el titulo y una breve descripcion. Y tambien algo
  importante, no me gusta que en la pagina /para empresas o la pagina raiz que es para empresas, hagas referencia a
  encontrar empleo para candidatos, no los juntes, no juntes las explicaciones, lo cual, dejaria a la ruta para empresas
  un poco muy pobre de contenido, como esta ahora en el diseno real me gusta (el contenido, el diseno que propones aqui
  me gusta), me sigues?» → direction 02 chosen; the «Busca empleo ▾» panel = two options with title + short
  description only; `/` (para empresas) has no job-seeker content and carries today's full employer content (hero, two
  systems, bento, showcase, closing) in the v2 visual design.
- **L23** Comment g00dfbs1 applied to 02: the «Busca empleo ▾» panel is two links with a title and one line each;
  `/` has no job-seeker content and carries today's full employer content (hero + stage + stats, «Un ecosistema, dos
  sistemas», «Todo el proceso, bajo tu control» bento, «Tu tablero, en acción» board, closing). Re-captured dark/light;
  the parent reviewed the panel. Comment resolved.
- **L24** (user, 2026-12-14, screenshot of the `/talento` «Cómo funciona» bento in 02) «toda esta seccion esta muy
  apagada.. no me gusta la vdd, muy seca.. haz que se vea peopleflow, lo demas me gusta.» → restyle that bento in the
  PeopleFlow landing language (glow, gradient borders, node palette, connectors, real mini visual per card).
- **L25** L24 applied in 02: `/talento` «Cómo funciona» rebuilt with aurora glow, glassy cards with accent gradient
  borders, and a mini visual per card (glowing «$0», filling bars + «Unos minutos» chip, CV mock with the «Tú» cursor,
  upload card → 4 connected nodes, shield + locked toggles, 5 icon nodes on a cyan wave); 390 px frame added; dark and
  light re-captured; the parent reviewed the dark section.
- **L26** (user, 2026-12-14) «Si, implementalo pero igualmente es muy seguro que haya correcciones en el sitio ya
  implementado.» → direction 02 (`design/peopleflow-marketing-site-v2/02-busca-empleo-se-divide.html`) is the chosen
  artboard; 01 is an alternative. Corrections on the implemented site are expected.
- **L27** T6a done (b4d5f4f6): Astro 7.5.1 static site in `marketing/` (Geist + Geist Mono self-hosted, tokens, dark
  default + persisted toggle, header/panel/mobile menu/footer, validated PUBLIC_ URLs, three skeleton pages, logo
  re-exported to ~5.7 KB, favicon); tests 53/53, astro check 0, build OK (dist 248 KB). Needs Node ≥ 22.23.4.
  `.env.example` blocked by the harness policy: variables documented in marketing/README.md. Parent decisions on the
  worker's open questions: staging gets `noindex` (derived from a PUBLIC_NOINDEX flag defaulting to true unless the site
  URL is the production root); a production build (`astro build`) fails when a URL variable is unset — staging fallbacks
  only in `astro dev`; `/talento` keeps talento's own legal pages (L8), the other pages link the app's legal drafts.
- **L28** T6b (a5a3fa07) pages; T6d (26a6b6df) build-time «Vacantes abiertas» from `GET /v2/jobs?limit=10` (shape from
  `frontend/src/features/jobs/schemas.ts` publicJobsListSchema; failure or 0 → hidden; one fetch per build); T6c
  (92bf8cc8, 2d2044e4) hand-written WebGL aurora (4.5 KB gz) with a startup probe (5 frames + 1-px readPixels, median
  > 4 ms → still), hero box matching today's landing, 12 stills (desktop + ≤767px). Acceptance (1440×900, median of 3,
  10 s idle): RTX 1×/2× live, idle main thread within noise of WebGL-blocked, 0 idle long tasks, 60 fps; SwiftShader
  1×/2× stays on the still, +0.36/+0.22 points. Tests 155/155, astro check 0, staging build OK. Local preview for the
  user at http://127.0.0.1:4321 (static copy of dist).
- **L29** (user, 2026-12-14, on the implemented /talento) «no me gusta esa animacion del numero 0 y tambien el mismo numero
  esta cortado, se ve un poco... antinatural, se mueve como a tirones, no se ve bien.» and on the bento «y esto es
  DEMASIADO, parece arbol de navidad.» → static, unclipped «$0»; one accent (violet, cyan only for meaning), one neutral
  border, no per-card glows, no decorative loops (balance between L24 «muy seca» and this). Parent also saw the sticky
  header capsule letting the heading show through: make it near-opaque.
- **L30** T6e independent verify (b4d5f4f6..2d2044e4): spec fidelity PASS (L12, L14, L16 with a wording note, L22,
  L20/L25, L26 side by side), links PASS (all targets 200, noindex, canonical), keyboard and reduced motion PASS,
  performance vs L4 PASS (mobile FCP ~630–670 ms vs 2 580 ms; JS 10.8 KB vs 851 KB; ~175 KB gzip). Failures: (high) at
  390 px SwiftShader passes the startup probe (small buffer) and the aurora runs live, idle main thread 2.05 → 14.6 %
  (25 % with CPU ×4); (medium) unprefixed backdrop-filter dropped — already fixed in f6f4ec1e; (medium) hero fine print
  over the aurora fails contrast (dark /talento 390: 1.06–1.37; light leads 1440: 3.3–3.7); (medium) light brand text
  #9336ea at 10–11 px 4.38–4.46 (chip-brand, Header .here, .ext). Lows: OpenJobs CSS and Geist Mono on every page, no
  og:image, theme-color fixed dark, no 404.html, Ingresar panel stays open on focus-out, aria-label on a role-less span,
  «te contactan cuando aparezca…» firmer than the L16 line «podrán contactarte».
- **L31** L30 findings fixed (d3da356f): probe on a fixed 504×266 buffer (SwiftShader 390 DPR3 now off, within 0.1–0.4
  point; RTX stays live), hero copy contrast ≥ 4.84 body / ≥ 3.12 large on all pages and themes (muted ink token, faded
  backdrop, glass chips on /talento fine print), light small brand text via `--pf-text-brand-small` (axe 0 violations
  in 16 combos), focus-out closes panels, pill label fixed, OpenJobs CSS only with jobs, og:image 1200×630, per-theme
  theme-color, branded 404, «podrán contactarte» wording with tests. Tests 167/167, check 0, build 4 pages. Preview
  refreshed at :4321.
- **L32** (user, 2026-12-15, verbatim, comparing talento's /sube-tu-cv/ with our /talento hero and closing) «a la
  primera le falta un pocooo de color, no mucho, le falta algo de color, solo un poco, inteligentemente posicionado..
  pero esto: [closing] esto parece AI SLOP, con mucho respeto.. esta tann saturado de morado, verde, azul, demasiado uso
  de esos colores en TODOOS lados, que realmente parece ai slop. Me gustaria encontrar un equilibrio.. investiga por
  favor a fondo que podemos hacer, dime que pienas.» Parent research: purple-blue gradient headlines, glow borders and
  rainbow status dots are the documented «AI slop» tells (strictthemes.com/guides/ai-slop-ui-tells,
  communicode.com AI web design, YC «How to avoid AI design slop»); Stripe/Linear/Vercel use a monochrome base with one
  accent used sparingly; 60-30-10 with one accent, a second color only for a distinct job (skills.sh taste-color,
  vetd.dev one-accent-color). Count in marketing/src: cyan 67 hits/14 files, gradients 57, glows 41, green and magenta
  in 16 files. Proposed color budget (accepted to try): neutrals for almost everything (checks, node dots, labels,
  product mocks in grayscale); violet = brand + the one primary action per view + at most one solid (no gradient)
  highlighted phrase per page; the hero aurora is the only light source and the only gradient (no card/button/border
  glows); cyan only for «current/live» on one element per mock, or none; green only for real success inside a mock;
  no magenta; per viewport at most two colored focal points (aurora + primary CTA). Decision: «Aplicalo en /talento y
  mostrame antes/después» → rules into design/system.md, applied to /talento first, before/after shown, then / and
  /candidatos if approved.
- **L33** Color budget applied (057824ba): rules section «Presupuesto de color (sitio de marketing)» in design/system.md;
  `/talento` opts in via `data-palette="quiet"` on <main> (styles/palette-quiet.css); `/`, `/candidatos`, `/404`
  pixel-identical to before. Kept on /talento: aurora, violet primary buttons, solid violet H1 phrase, one violet mark in
  the CV mock, one cyan «current» mark in «Así de simple». axe 0 violations; hero contrast ≥ 5.19 body; tests 170/170;
  check 0; build OK. Before/after side by sides: /tmp/pf-quiet/sbs/ (20 files). Open point (rule 7): the hero shows 3
  colored focal points (aurora, violet phrase, button) and the shared header keeps the violet «Subir mi CV» and «SIN
  REGISTRO» tag. Preview :4321 refreshed with the quiet /talento.
- **L34** (user, 2026-12-15, screenshots of the quiet /talento) «Si y no: me gusta pero literalmente dejaste algunas
  partes en blanco y negro.. y eso tampoco se ve bien..» → refine the budget: no pure grayscale; neutrals tinted toward
  the brand violet; color returns where it encodes something — brand/action (violet), state in product mocks (done =
  violet solid or green for a real success, current = cyan, pending = violet tonal), list checks and icons in violet
  tonal (soft violet fill + violet glyph), «on/protected» toggles violet; a soft, low aurora corner may return in the
  closing; still no gradient text except none, no glows on cards/buttons/borders, no magenta.
- **L35** L34 applied on /talento: `--pf-tint` tinted neutrals, state code in mocks (done violet, current cyan, pending
  soft violet, success green for «Listo»/done checks in the preview), soft-violet icons/checks, violet progress bars,
  toggles and «$0», static violet corner glow in the closing, CTA box border violet 35%. design/system.md budget now 8
  rules incl. «neutrales teñidos (nunca gris puro)». axe 0, hero contrast ≥ 5.04, tests 171/171, check 0, build OK,
  `/`, `/candidatos`, `/404` pixel-identical. Side by sides: /tmp/pf-quiet/sbs2/. Preview :4321 refreshed.
- **L36** (user, 2026-12-15) «Si hermano, me convence, lo que no me convence del todo son algunos textos, en la vista
  ilustrativa tiene dos textos hasta arriba y hata abajo, el de arriba dice "vista ilustrativa" y el de abajo dice
  "vista ilustrativa del camino de tu cv" esos dos textos creo que estan de mas, lo demas bien, me gusta.» → the tinted
  palette is approved for rollout to `/` and `/candidatos`; the /talento hero stage drops its corner tag and caption
  (PipelineStage `tag` now optional); the accessible label stays. Similar labels remain on `/` («Vista de ejemplo») and
  `/candidatos» («Vista ilustrativa» + «…no son postulaciones reales.»), pending the user's call.
- **L37** (user, 2026-12-15) on the other pages' illustrative labels → «Sacarlas también»: no visible illustrative
  tags/captions on any mock (accessible labels stay). Next: roll out the tinted palette to `/` and `/candidatos` and the
  shared header, same budget (design/system.md «Presupuesto de color»).
- **L38** L37 applied: tinted budget is the site default (tokens `--pf-tint`, `--pf-tonal-*`, `--pf-pending`,
  `--pf-avatar*`; `STATE` in lib/stage.ts; no per-page opt-in; palette-quiet.css removed); `/` stage Nueva vacante done,
  Screening current cyan, Contratado green; board: one cyan current card, green only for «Oferta aceptada»;
  `/candidatos` Explora done, Postúlate current; header path tag neutral; all visible illustrative labels removed.
  palette.test.ts enforces the budget site-wide. axe 0 on 4 pages, hero contrast ≥ 4.86, tests 174/174, check 0, build
  OK. Side by sides /tmp/pf-quiet/sbs3/ (52). Watch: the `/` board and value-props mocks read mostly tinted gray
  (avatars), pending dots dim in dark. Preview :4321 refreshed.
- **L39** (user, 2026-12-15, verbatim) «el unico problema es esa palabra "Con tu cuenta".. imagina que eres un usuario que
  nunca ha escuchado de peopleflow y no sabe nada, cuando ve ese "Con tu cuenta", se pregunta: ?Con mi cuenta de que?...
  creo que se puede poner algo mucho mejor, algo como "registrate" o algo asi.. que lo deje mas claro.. y del otro lado
  solo "sin registro" o algo asi.. que opinas?» → chosen «Con registro / Sin registro (recomendado)»: tags and eyebrows
  «Con registro»; long copy uses «Regístrate y postúlate…»; «tu cuenta» removed site-wide, guarded by copy tests; no
  «gratis» added for candidates (not an approved claim).
- **L40** (user, 2026-12-15) asked to improve talento's /sube-tu-cv/ to match the approved UI, owned by the talento
  session. Sent them the full UX/UI guidelines (shell with the real logo and the shared header/footer, dark default,
  Geist rules, the color budget and state code, the talent aurora still, the upload card/dropzone/stepper states, violet
  «Continuar», copy rules L16/L39, AA/keyboard/reduced motion) pointing to design/system.md and marketing/ sources.
- **L41** (user, 2026-12-15) «Ya mergee, paso el test fallido» → PR #37 (social-idps foundation, flags off) merged into
  main 21377873 after the user's full plan showed 0 destroy (only a custom-message Lambda hash drift, same code; not
  applied). The CI failure was the flaky `draft-pipeline-state.test.tsx` «Publicada el 16 oct 2026» race (unrelated;
  passed on re-run) — follow-up recorded. T7 starts on branch `feat/marketing-site-infra` from origin/main (worktree
  /tmp/pf-infra): bucket + CloudFront (OAC, directory-index function, 404, security headers) + apex/www records +
  deploy role, planned and applied by the user; the deploy workflow ships with the marketing site PR.
- **L42** T7a infra on feat/marketing-site-infra (11fcfa08 + fix): modules/static-site (private bucket via
  modules/s3-bucket with new optional `policy_documents`, CloudFront OAC sigv4, viewer-request function: slashes
  collapsed, `/x` → `/x/index.html`, `/x/` → 301 https://apex/x, www → apex; 404 page; html 300 s / `_astro` 1 year;
  security headers + CSP with 'unsafe-inline' scripts/styles, img-src https:); `cognito_parent_a` → alias to the
  distribution (same address, UPSERT in-place per provider v6.74 record.go) + AAAA; bootstrap deploy role gains
  ListBucket/Put/Delete on the site bucket and Create/GetInvalidation on the distribution, gated on
  `staging_marketing_distribution_id`. Independent verify: all checks PASS; Medium open redirect via `//host/`
  fixed (absolute apex Location, slash collapse, re-tested in node); README wording fixed. fmt/validate pass; tflint
  not installed (CI runs it). Expected staging plan: 15 add, 1 change (cognito_parent_a in place), 0 destroy (+ known
  Lambda hash drift); bootstrap: 1 change. Decisions (parent): www off; HSTS without includeSubDomains (talento is
  another team's subdomain); scheduled rebuilds rely on s-maxage, invalidate only on deploys; deploy workflow ships
  with the marketing PR.
- **L43** (user, 2026-12-15) staging plan 15 add / 2 change (cognito_parent_a in place + the known custom-message Lambda
  hash drift) / 0 destroy, applied: «Apply complete! Resources: 15 added, 2 changed, 0 destroyed.» Distribution
  E2HR912E3WQ5NR (d220h5sk8gsigm.cloudfront.net), bucket peopleflow-staging-marketing-site-471112545308. Parent check:
  apex A/AAAA resolve to CloudFront, the empty bucket answers 403 until the first deploy, auth.staging still answers 200.
- **L44** (user, 2026-12-15) first manual deploy done. Parent live check of https://staging.peopleflow.tech: `/`,
  `/candidatos`, `/talento` 200 text/html; `/candidatos/` 301 → `/candidatos`; unknown path 404 with the branded page;
  `_astro` CSS/JS/fonts/webp with correct content types and `max-age=31536000, immutable`; pages `s-maxage=300`;
  security headers present (CSP, HSTS, nosniff, DENY, referrer, permissions); brotli; robots noindex. Live perf (median
  of 3, same profile as L4): `/` mobile 4G TTFB 34 ms (first cold 34 ms; never the 7.3 s Amplify cold start), FCP/LCP
  708 ms, 243 KB, 11 KB JS, 10 requests; desktop FCP 204 ms. vs L4 app.staging `/` mobile: FCP 2 580 ms, 1 431 KB,
  851 KB JS, 31 requests.
- **L45** (parent, 2026-12-15) T7d: `.github/workflows/deploy-marketing.yml` (push main marketing/**, dispatch, cron
  */15; test/check/build, credentials after build, scheduled run skips publishing when the jobs fetch failed, /_astro
  then pages, invalidation only on push/dispatch, smoke test), `marketing` job in ci.yml, README «Deploy». Independent
  verify PASS (role has ListBucket/Put/Delete + Create/GetInvalidation; actionlint clean). Fixed inline: README sync
  wording (every run re-uploads the build), credentials comment (job holds id-token: write like deploy-staging),
  timeout-minutes 20. Repo is public: Actions minutes for the cron are free. CI-profile build (loopback API) passes and
  logs the «hidden» warning the gate greps. Prerequisites before merge: bootstrap §12b apply and the three
  MARKETING_SITE_* environment variables.
- **L46** (user, 2026-12-15) «No pero no debe de haber redirecciones, por que redirecciones??? app.staging.../ simplemente
  no existe no?? y tambien talento.staging.../ tampoco existe, es decir, recuerda que no hay nadie que ocupe ahora el
  sistema, estamos en staging, nadie lo ocupa, solo yo y mis socios por ahora». Decision (ask): app root → «Login o
  panel»: without a session `/login`, with one the user's panel. The old landings are deleted, not redirected.
- **L47** (parent, 2026-12-15, on L46) the app has no `/login`: the logins are `/empresa/login` and `/candidato/login`,
  each linking the other. App root `/` without a session → `/empresa/login` (employers first, L12); with a session →
  candidate `/candidato/dashboard`, recruiter `/empresa/dashboard` (its guards route onboarding and stakeholders); a
  session without a role or an unreadable `/v2/me` → `/empresa/login` too. No new chooser page.
- **L48** (user, 2026-12-27) to the proposal «sin sesión, a la página pública, que ya tiene las dos puertas; quien ya tenga sesión, directo a su panel»: «Si, asi esta bien.» Changes L46 and L47:
  app `/` without a session → the marketing site; with one → their panel; a session whose role could not be read → `/empresa/login`, which knows them. Without a configured marketing site → `/empresa/login`, never a loop.
