# Self-check — 02 Busca empleo se divide

Artboard: `design/peopleflow-marketing-site-v2/02-busca-empleo-se-divide.html` (1440 px board, ~166 KB, ~92 KB of it
the two embedded logo WebPs). Feature: `odd/tasks/static-marketing-site.md` T5 (L12, L14, L16–L20).

**Tradeoff:** the employer home stays clean, with one entry for job seekers (the «¿Buscas empleo?» fork plus the
«Busca empleo ▾» panel), so the difference between the two paths is taught at the point of choice. The cost: on `/` the
two job paths sit below the employer story, one scroll or one menu click away. They are not equal top-level nav items.

## Captures (Playwright, Chromium headless, 1440×900, `reducedMotion: reduce`)

Scripts and PNGs are in `/tmp/pf-v2b/`: `shot.mjs` (frames + section crops, dark and light), `interact.mjs`
(dropdown, theme, ids, a11y probes), `rm.mjs` (reduced motion).

| Check | Result |
| --- | --- |
| Console / page errors | 0 (dark and light) |
| Requests other than `file:` / `data:` | 0 |
| Duplicate ids | 0 |
| `role="img"` without a label | 0 |
| Elements past a frame edge | 0. The only scroll-width hits are decorative layers (aurora, lane corner glow) clipped by `overflow:hidden` on hero, lane and CTA shells |
| «Busca empleo ▾» panel | open in the nav frame → click closes → click opens → `Escape` closes and returns focus; `aria-expanded` stays in sync |
| Theme toggle | dark ↔ light. Label and `aria-pressed` update. The 390 px frames follow the board theme |
| Reduced motion | 0 running animations with `reduce` (212 without it). Every keyframe and hover lift sits inside `prefers-reduced-motion: no-preference` |

Fixed after looking at the captures:
- Pipeline nodes: «Nueva vacante» wrapped and the talento titles overflowed the 170 px node. Fixes: `nowrap` titles,
  tighter stage padding, and shorter talento node titles («Leemos tu CV», «Revisas»).
- Fork lanes: the mini-stages did not line up. Fixes: titles now sit under the dot, and each lane uses a row template
  that aligns its stage.
- The «$0» tile rendered at body size because of a specificity bug (`.tile .big0`).
- The `/talento` closing button wrapped onto two lines. Fix: a wider final track column and a tighter button.
- The illustrative avatars used colours with no source and weak white-text contrast. They now use `#9336ea`,
  `#7c4dff`, `#155e75` and `#166534`.

## Design system (design/system.md) — colours and fonts used

- App tokens, from system.md «Colors — dark / light»: `--background`, `--foreground`, `--card`, `--popover`, `--muted`,
  `--muted-foreground`, `--border`, `--primary`, `--primary-foreground`, `--brand-decorative-strong`,
  `--status-success`, with exact values for both themes.
- Marketing-landing channels, from `origin/main` `frontend/src/components/marketing/reference-landing.css` (system.md
  «Superficie oscura»: the marketing landing keeps its own art direction):
  - base, surface, surface2, elevated, line, ink, muted and overlay, which equal the system values;
  - brand `#9336ea`, glow `#b266ff` / `#7b22c9`, cyan `#22d3ee`, grass `#22c55e`, magenta `#d946ef`;
  - text tones `rgb(192 132 252)`, `rgb(14 116 144)`, `#155e75`, `#166534`, `#34d07a`;
  - avatar and node accents `#7c4dff`, `#9b6bff`, `#1fc4de`, `#e879f9`, and connector gradient `#8b5cf6 → #22d3ee`;
  - glow, top-glow, grid, pulse and shadow alphas.
- Not in either source: none. The `#000` values are mask stops and Tailwind `shadow-xl` shadows, not visible colour.
- Fonts: `"Geist"` stack for display and body, and `"Geist Mono"` for eyebrows, chips and counts (L17 experiment).
  Both fall back to the system stacks the canvas renders. No `@font-face`, no remote font.
- Type: display 650 weight, −0.035em; h1 68/1.0, h2 46/1.05; eyebrows 12 px mono, uppercase, 0.28em. This matches the
  brief, not the Clash Display 700 used today.

## gentle-design Hard Rules

- One self-contained file. CSS, JS and SVG are inline; the logos are inline `data:` WebP from `01-tres-puertas.html`.
  No external URL is loaded. The `https://talento…` and `#` hrefs are destination links only.
- Realistic content: copy comes from the two inventories. Sample jobs and people are marked «Datos de ejemplo» /
  «Ejemplo» / «Ilustrativa».
- Landmarks: `main`, `header`/`nav` with labels, `footer`. Each frame is a labelled `section`. Page headings are `h2`
  because the board title is the single `h1`, the same convention as v1.
- Visible focus: 2 px brand ring, glow tone in dark.
- AA contrast, worst pairs computed by hand:
  - muted `#6B6480` on `#F7F5FB`: ≈5.6:1;
  - brand text `#9336ea` on light base: ≈4.9:1;
  - cyan text `rgb(14 116 144)` on white: ≈5.4:1;
  - white on `#9336ea`: ≈5.3:1;
  - dark muted `#A79FBF` on `#0C0912`: ≈8:1.

  The gradient headline stops are each at least 4.5:1 on their theme.
- Motion: every motion rule is behind `prefers-reduced-motion: no-preference`, verified above. The aurora stand-in
  animates only `transform`.
- No question asked; v1 artboards untouched. No `design.json` written, canvas not opened, feature doc not edited, no
  commit (as instructed).

## Copy rules (L14, L16, L12)

- Audience labels name the action: «Para empresas», «Busca empleo», «Buscar empleo · Con tu cuenta», «Deja tu CV · Sin
  registro». «Para personas» does not appear anywhere.
- Who contacts candidates: «reclutadores de PeopleFlow y de empresas que trabajan con nosotros». The trigger is «cuando
  aparezca una vacante para tu perfil». The artboard never says «cualquier empresa», implies automatic matching, or
  uses «el algoritmo».
- Two separate account worlds: «Son dos caminos independientes: dejar tu CV no crea una cuenta», in the panel, the fork
  band and the `/talento` closing. Nothing implies a shared profile.
- Product name: «Talento PeopleFlow». «la base de talento de PeopleFlow» appears only inside the `/talento` context.
  «Mereces ser encontrado» is kept.
- Each page leads with its own promise and offers the other path as a labelled alternative: the hero alt line plus the
  closing «Otro camino» strip.
- «Vacantes abiertas» is built at build time and hidden at 0. It is flagged in the frame and in the note.

## Closing CTA (L20)

Built around the pipeline stage: the page's own sequence of nodes ends in a glowing cyan node, and that node is the
primary action. Each closing also has:
- the aurora and glow stage;
- a compact product card (board, applications, or talent profile);
- three proof points taken from the inventories;
- a primary and a secondary action;
- a dashed «otro camino» strip with a fork icon that points to the other audience or path.

The three versions:
- `/`: Publica → Recibe → Contrata → «Empezar gratis», with «Ingresar como empresa» as the secondary action.
- `/candidatos`: Explora → Postúlate → Sigue tu proceso → «Explorar vacantes», with «Ingresar a mi perfil».
- `/talento`: Sube tu CV → Revisas → Te contactan → «Sí, quiero que me encuentren», with «Cómo funciona».

No new claims: every line is inventory copy or a recombination of it.

## UX self-check

- Hierarchy: one primary button per view, and the job-seeker fork is visually distinct from the employer story.
  Equal-weight ghost buttons in the two lanes keep either path from reading as the default.
- Narrow screens:
  - 390 px frames: open menu, the three heroes, and the `/` closing;
  - the stage becomes today's vertical stepper;
  - buttons are full width at 52 px, menu targets are 44–64 px, and stats use clamp sizes.
- Known gaps / risks:
  - the Geist experiment renders as the system font in the canvas;
  - the aurora is a CSS stand-in, labelled in the artboard. The real build uses the L18–L19 WebGL plan;
  - the `/` bento and showcase are unchanged and left out, as noted in the frame;
  - a `/talento` 390 px closing frame is not drawn; it follows the `/` one.
