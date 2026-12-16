# Self-check: `design/peopleflow-marketing-site/`

Feature: `odd/tasks/static-marketing-site.md` (T5; S1–S4, L4, L12). Date: 2026-12-14.
System: `design/system.md` (synced 2026-12-13). The `gentle_design` tool was not available in this session, so the
`list` gate and `open` were not run. `open` was also excluded by the brief.

## How the checks were run

- **Visual:** each artboard was served on `127.0.0.1` (python `http.server`, read-only) and captured with Playwright
  Chromium at 1440 px, one capture per frame. The captures are in `.screenshots/` (`01-*.jpg`, `02-*.jpg`, `03-*.jpg`).
  Gaps found in those captures were fixed and the frames captured again (list below).
- **Tokens:** a script stripped the two theme token blocks and searched the rest of each file for raw colour literals
  (hex, `oklch()`, `rgb()`, `hsl()`). It found **0** in every artboard. It also listed every `var()` and font-family
  declaration, which are reported below.
- **Contrast:** the WCAG ratios below were computed from the token values (oklch → sRGB, `color-mix` in oklab) with a
  short Node script. They are computed, not measured with a screen tool.
- **Markup:** a tag-balance and duplicate-id parse found 0 problems. `node --check` passed on every inline script.
  No `src`, `<link>` or `@import` points outside the file. The only external URLs are navigation links (the talento
  CTA `https://talento.staging.peopleflow.tech/sube-tu-cv/` and, in 03, the search form `action`). The browser does not
  load them.

## System token self-check (all three artboards)

**Colours used.** Every colour comes from `design/system.md`. Each file declares the tokens in both
`:root,[data-theme="light"]` and `[data-theme="dark"]`. The two mobile rows use a nested `data-theme` and need the
derived tokens to recompute, which is the rule in «Brand purple» («declare every ladder token in both theme blocks»).

| Group | Tokens | Source section |
|---|---|---|
| Surfaces and ink | `--background`, `--foreground`, `--card`, `--popover` (02 menu), `--muted`, `--secondary`, `--muted-foreground`, `--border`, `--input` (03 fields) | Colors — light / dark |
| Brand | `--primary`, `--primary-foreground`, `--brand-decorative-strong`, `--primary-text` | Colors — light / dark, dashboard tokens |
| Brand purple ladder | `--brand-wash`, `--brand-selected-bg`, `--brand-selected-fg`, `--brand-selected-edge`, `--brand-ring`, `--brand-ring-halo`, `--brand-accent`, `--brand-solid`, `--brand-solid-fg`, `--brand-hero`, `--brand-glow`, `--brand-header-shadow` | Brand purple → Role ladder, Shadows |
| Status | `--status-success` (checks only, always next to text) | Colors — light / dark |
| Radius | 8 / 10 / 14 / 18 / 22 / 24 px (`--radius-md` … `--radius-card`); vacancy card 18 px | Radius |

**Deviations, all deliberate and from tokens:**
- Card shadows are `color-mix(var(--foreground) 5–10 %, transparent)` rings, which re-express `shadow-sm ring-foreground/5`
  (dark `/10`) from «Shadows» in CSS. Hover on the primary button is `color-mix(--primary 85 %, --foreground)`, the
  `--pf-hero-cta-hover-bg` recipe.
- In dark mode the primary CTA, the 03 audience switch and the 03 current mode get a 1 px `--brand-selected-edge` ring.
  This is «Brand purple» rule 4, because the dark solid is only 2.16:1 against the page.
- Buttons are 40–52 px tall at 14–16 px / 600, against the product's 14 / 500. This is a marketing CTA size. The 18 px
  radius is kept.
- The artboard chrome (frame labels, notes, top bar) is annotation, not site, and uses `ui-monospace` for the route
  chips in 01.
- Not used: `--destructive`, the charts, sidebar, toast and `--site-*` tokens, and «Superficie oscura (hero)», which
  this rule leaves to marketing art direction.

**Fonts per direction.** The canvas shows each family's system fallback unless the font is installed.

| Artboard | Display | Eyebrows / numbers | Body / UI | Why |
|---|---|---|---|---|
| 01 | Inter 650 | Inter 600 caps | Inter 400/500/600 | The app's only face (`--font-sans`), so the site and the app read as one company. One file covers the whole budget. Tradeoff: no display voice. |
| 02 | Clash Display 600 | JetBrains Mono 500 | Inter | Keeps the vacantes landing's voice (Clash is already in `frontend/public/fonts/`, scoped to marketing per `app/layout.tsx`). The talento headline «Mereces ser encontrado» gets the weight it had in Geist. Needs extra `word-spacing` because Clash sets tight word gaps. |
| 03 | Inter 650 | JetBrains Mono 500 (step numbers, counts, eyebrows) | Inter | The voice of a tool. Mono marks the "data" (steps 1–3, stage counts) without a second display face. |

Geist (talento) is replaced in every direction: S1 asks for one type system, and the system has no Geist token.

**Logo.** The real wordmark `frontend/public/brand/peopleflow-{light,dark}.webp` is embedded as a data URI (`--logo`
per theme, so nested frames swap correctly). It is not a recreation.

**Computed contrast (key pairs)**

| Pair | Light | Dark |
|---|---|---|
| `--foreground` on `--background` | 16.36 | 17.93 |
| `--muted-foreground` on `--background` / `--card` | 5.16 / 5.59 | 7.86 / 7.34 |
| `--muted-foreground` on the top of the hero band | **4.51** (marginal pass) | 7.29 |
| `--muted-foreground` on `--muted` (neutral badge) | 4.87 | 7.26 |
| `--primary-text` on the top of the hero band (eyebrow, accent headline) | 5.89 | 6.57 |
| `--brand-selected-fg` on `--brand-selected-bg` (current nav, brand badge) | 6.25 | 5.85 |
| `--brand-solid-fg` on `--brand-solid` (primary CTA) | 6.64 | 8.35 |
| `--brand-solid` against the page (non-text) | 6.74 | 2.16 → ring added |
| `--status-success` check on `--card` (non-text) | 6.64 | 9.75 |

Risk: the hero lead text in light mode sits at 4.5:1 only at the very top of `--brand-hero`. It passes because the band
lightens downwards and the lead sits below the headline. If T6 moves the lead higher or adds a stronger glow, re-check.

## UX self-check (gentle-ui-design: task-and-content, composition-and-feedback, adaptive-interfaces, motion-and-spatial)

### Shared across the three

- **Job per page (task-and-content).** `/`: Decide, for employers («Empezar gratis»). `/candidatos`: Find/Act (explore
  and apply with an account). `/talento`: Act (leave your CV without registering). Each hero has one primary action, and
  the other job path is a clearly labelled secondary action (L12).
- **Truthful content.** The copy is quoted from the two inventories. Pipeline figures are labelled «Ejemplo ilustrativo»
  or «ejemplo», and the candidate stepper keeps «Vista ilustrativa de las etapas, no son postulaciones reales.» The
  vacancy cards are badged «Datos de ejemplo» with «Empresa de ejemplo». The landing's «−68 %» claim was **dropped**
  because it has no source (open question). No testimonials or logos were invented.
- **States.** «Vacantes abiertas» is annotated as a build-time section that is not generated with 0 jobs or an API
  failure (staging today: 0), and no page depends on it. A missing public salary hides the salary line.
- **Narrow screens.** 390 px frames are given for the menu, `/candidatos` and `/talento`. The menu becomes a full list
  with one-line descriptions (01, 02) or the audience switch (03). Targets are ≥ 44 px (menu rows 56 px, CTAs 52 px).
  CTAs wrap instead of truncating (`white-space: normal`).
- **Input access.** Links are used for navigation and buttons for toggles. The 02 menu is a disclosure (button +
  `aria-expanded` + Esc returns focus). Current pages carry `aria-current`. Focus is a 2 px `--brand-ring` outline with
  a halo, separate from selection (tint + weight + check). Decorative SVGs are `aria-hidden`. The 01 comparison is a real
  `<table>` with `scope` and a caption.
- **Motion and speed (L4, brief).** No WebGL, canvas or JS animation; the 7.3 s cold SSR and the 851 KB JS of today are
  gone by construction. Only colour and shadow transitions of 150 ms, a 100 ms menu pop (02) and a 3 px arrow nudge
  (01), all inside `prefers-reduced-motion: no-preference`. With reduced motion nothing moves and every state stays.
  The hero wash is the static `--brand-hero` + `--brand-glow`, the one gradient per screen allowed by «Brand purple»
  rule 5.

### 01 · Tres puertas

- Hierarchy: one H1 per hero and one primary per page. The doors on `/` are equal cards, so the badges carry the
  difference rather than colour.
- Cross-link: a line under each hero (one sentence + link), then the shared table with «Estás aquí». The two columns
  stay in a fixed order on both pages.
- Fixed after the visual pass: the `$0` figure was rendered at body size (selector specificity); the orphan «Todos los
  perfiles cuentan» tile is now a full-width strip; the lock rows were cramped (secondary text removed); the table
  caption was clipped by the rounded corner (the wrapper now holds the radius and the caption is for screen readers,
  with a visible intro line); the dark primary CTA had no ring.
- Remaining: the table makes `/talento` longer. Consider showing it only below «Cómo funciona» (as drawn) and never
  above the fold.

### 02 · Tú buscas · Te encuentran

- Hierarchy: display type carries the promise and the mono eyebrows carry the context. The «Otra forma» card sits
  beside each hero on desktop and below it on phones, with a badge that names the difference («Con tu cuenta» /
  «Sin registro»).
- Cross-link: the «Otra forma» card in both heroes; the `/` fork band «Tú buscas. o Te encuentran.»; footer columns
  named by who takes the step.
- Fixed after the visual pass: Clash word gaps collapsed («Túbuscas», now `word-spacing: .1em` and letter-spacing −0.01em);
  the open menu item inherited the nav underline; the fork question rendered muted (it was a `<p>`).
- Remaining: on desktop the two job paths sit behind one click («Busco empleo ▾»). The menu shows both with
  descriptions, but people who don't open it see only «Vacantes». Validate with a quick 5-second test.

### 03 · Modo empleo

- Hierarchy: the mode bar is the first thing on both job pages. The current mode has a border, a check and
  `aria-current`; the other mode shows a «→» so it reads as a link, not a disabled tab.
- `/candidatos` hero is a labelled GET search form (no JS), with modality chips as plain links and «Ingresar a mi
  perfil» as a secondary link. `/talento` hero has a start card with the 3 steps and «Nada se guarda hasta que lo
  confirmes».
- «Tu contacto, protegido» is a definition list (Correo, Teléfono, Tus datos, Borrado), so who sees what is
  scannable.
- Fixed after the visual pass: step titles inherited the muted colour; the privacy heading inherited a 1.6 line height;
  the inactive mode had no link affordance.
- Remaining: «Cualquier puesto y cualquier experiencia tienen lugar en la base» expands «Del almacén a la dirección
  general» and needs talento's OK. The search parameter names need to match `/vacantes`.

## Audience naming rule (user feedback, 2026-12-14)

The user rejected «Para personas» («¿las empresas no van a entrar personas?»). Audiences are named by what they do,
never by a label that implies the other side is not people. Renamed in 03: header switch «Para personas» → «Busca
empleo», footer column «Para personas» → «Busca empleo», and «Dejar mi CV» now reads «Sin registro · base de talento».
Annotations in 01 and 02 no longer say «personas». All nav labels, eyebrows and footers were re-checked: 01 «Para
empresas / Buscar empleo / Deja tu CV · Sin registro»; 02 «Empresas / Busco empleo ▾ (Tú buscas · Te encuentran) /
Vacantes»; 03 «Para empresas / Busca empleo» + modes «Buscar vacantes · con cuenta» / «Dejar mi CV · base de
talento». The eyebrow «PeopleFlow para candidatos» stays (a role, not an audience), and so does talento's «Para quien
quiere un empleo mejor». `grep -i persona` returns 0 in the three artboards and in `design.json` (this file quotes the old label only in this section).

## Estimated page weight per direction (first visit, transferred, compressed)

The estimates use real file sizes where the repo has them: `clash-display-600.woff2` 15.3 KB,
`jetbrains-mono-latin.woff2` 31.4 KB, logo webp 20.5 KB (light) / 28.8 KB (dark) at 1584×396. Inter is not in the repo
(`next/font`), so its size is an estimate: Inter variable latin subset ≈ 48 KB. Today (L4, mobile): 1 431 KB
transferred, 851 KB JS, 92 KB fonts on vacantes; 904 KB and 458 KB fonts on talento.

| Direction | Fonts | Images | JS | HTML + CSS | **Total** |
|---|---|---|---|---|---|
| 01 | Inter var ≈ 48 KB (1 file) | logo ≈ 4 KB* | ≈ 1 KB inline (theme toggle, menu) | ≈ 15 KB | **≈ 70 KB** |
| 02 | Inter ≈ 48 + Clash 600 15.3 + JetBrains Mono 31.4 ≈ 95 KB (≈ 74 KB if Mono is subset to caps + digits) | logo ≈ 4 KB* | ≈ 1.5 KB (theme, menu, disclosure) | ≈ 16 KB | **≈ 115 KB** (≈ 95 KB subset) |
| 03 | Inter ≈ 48 + JetBrains Mono 31.4 ≈ 79 KB (≈ 58 KB subset) | logo ≈ 4 KB* | ≈ 1 KB (theme, menu); search is a plain GET | ≈ 17 KB | **≈ 100 KB** (≈ 80 KB subset) |

\* Re-export the wordmark at 2× its display size (≈ 256×64) or as SVG. The 1584×396 webp costs 20–29 KB for a 32 px
logo, and only one theme's file is fetched (`--logo` background swap).

Budget rules for T6 in every direction: self-host fonts with `font-display: swap`; preload only the body face, plus
Clash 600 in 02; no hero image; «Vacantes abiertas» as HTML generated at build time with no client fetch; no cookies
(L2). The theme toggle is the only script that must run before paint (≈ 0.3 KB inline, so the theme does not flash).

## Open questions

1. **Naming** (the core of L12): choose a pair. «Buscar empleo / Deja tu CV · Sin registro» (01), «Tú buscas / Te
   encuentran» (02), or «Buscar vacantes · con cuenta / Dejar mi CV · sin registro · base de talento» under «Busca empleo» (03). The
   explicit «con cuenta» / «sin registro» qualifier appears in all three and is what separates the two paths.
2. Is the talent base searched by the same recruiters who use the vacantes ATS? «te tomamos en cuenta para vacantes
   actuales y futuras» needs to be true for the people behind PeopleFlow vacantes, not only for the talento panel.
3. Can one person use both paths (an account plus the talent base)? 01 could add «Puedes usar las dos» only if this is
   true.
4. Source for the «−68 %» claim, or drop it for good.
5. 03 only: the `/vacantes` query parameter names for keyword, location and modality.
6. Footer legal links until the unified privacy notice exists: vacantes' `/aviso-de-privacidad` or talento's
   `/privacidad` on `/talento` (L6, L8).
7. Default theme: follow the system (01, 03 drawn light) or dark-first (02, like both current landings).
8. «Mereces ser encontrado» uses the masculine generic. Keep it as talento's brand line, or test an inclusive variant?
