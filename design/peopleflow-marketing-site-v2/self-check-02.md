# Self-check — 02 Busca empleo se divide (revision after L22)

Artboard: `design/peopleflow-marketing-site-v2/02-busca-empleo-se-divide.html` (1440 px board, ~168 KB, ~92 KB of it
the two embedded logo WebPs). Feature: `odd/tasks/static-marketing-site.md` T5 (L12, L14, L16–L20, L22).

**Tradeoff:** `/` speaks only to companies and keeps all of today's employer content in the v2 style. Job seekers enter
only through «Busca empleo ▾», a plain two-option panel. The cost: the difference between the two job paths is
explained on `/candidatos` and `/talento`, not on the home page.

## What changed in this revision (L22)

- **«Busca empleo ▾» panel.** The desktop panel and the 390 px menu now offer two options. Each option is a single link
  with a title and one line:
  - «Buscar empleo — Con tu cuenta: explora vacantes y postúlate.»
  - «Deja tu CV — Talento PeopleFlow, sin registro: te contactan cuando aparezca una vacante para tu perfil.»

  The panel has no badges, step dots, extra links or footer note, and it is 340 px wide. `Escape` closes it and returns
  focus to the button.
- **`/` is employer-only.** Removed:
  - the «¿Buscas empleo?» band with its two lanes;
  - the hero line «¿Buscas empleo?»;
  - the closing strip that pointed to the job paths;
  - the same items in the 390 px `/` frames.

  The only job-seeker entry left is the nav.
- **`/` now carries today's full employer content.** Sources: `origin/main` `EmployerLanding.tsx` and the vacantes
  inventory. Sections:
  - hero with the pipeline stage and the stats strip;
  - «Un ecosistema, dos sistemas»: Bolsa de trabajo / ATS · Pipeline cards with icon, Sistema A/B chip, corner glow and
    circle-check bullets, plus today's connector («fluye a» → glowing arrow orb → «en tiempo real»);
  - the «Todo el proceso, bajo tu control» bento: «Pipeline visible» with the mini kanban, «Screening con IA» with
    94 / 88 / 76 % rows, and «Tu equipo, coordinado» with the avatar stack;
  - the «Tu tablero, en acción» showcase: window bar «Vacante · Backend Developer (Senior)», Filtrar / + Candidato, and
    four columns with today's example cards;
  - the closing CTA.
- **Closing on `/`.** The bottom strip now stays on the employer topic: «¿Quieres verlo antes de empezar?» →
  «Cómo funciona» · «Ver el tablero».
- **`/candidatos` and `/talento`.** Unchanged apart from the simpler panel.

## Captures (Playwright, Chromium headless, `reducedMotion: reduce`)

Scripts and PNGs are in `/tmp/pf-v2b/`:
- `shot.mjs`: frames plus crops of hero, two systems, bento, showcase, CTAs and nav, in dark and light;
- `interact.mjs`: panel, focus return, theme, ids, a11y probes;
- `rm.mjs`: reduced motion.

The 390 px captures are the phone frames inside the board: open menu, the three heroes, and the `/` closing.

| Check | Result |
| --- | --- |
| Console / page errors | 0 (dark and light) |
| Requests other than `file:` / `data:` | 0 |
| Duplicate ids / unlabelled `role="img"` | 0 / 0 |
| Elements past a frame edge | 0. The scroll-width hits are only decorative glows clipped by `overflow:hidden` (hero, Sistema B corner glow, CTA shells) |
| Panel | open by default in the nav frame → click closes → open, focus an option, `Escape` → closed, `aria-expanded="false"`, focus back on the «Busca empleo» button |
| Job-seeker words in `/` content (nav excluded) | 0 matches for «Buscas empleo», `#busca-empleo`, «Talento», «sin registro», `#f-cand`, `#f-tal` |
| Reduced motion | 0 running animations with `reduce` (198 without it) |

Fixed after looking at the captures: the «Pipeline visible» card left a large empty area. Its kanban now fills the card
height, the same way `flex-1` does today.

## Design system — colours and fonts

Unchanged rules from the first pass:
- app tokens from `design/system.md` («Colors — dark / light»);
- marketing-landing channels from `origin/main` `reference-landing.css`.

New in this revision:
- `--pf-on-amber`: `#e0a83e` dark / `#92400e` light (reference-landing.css), for the 76 % screening pill;
- `#6d3fe0` (mini kanban avatar), from `EmployerLanding.tsx` `MINI_KANBAN`;
- window lights `#ff5f57` / `#febc2e` / `#28c840`, from `EmployerLanding.tsx` (showcase).

No colour without a source. Fonts are still the `"Geist"` / `"Geist Mono"` stacks with system fallbacks. There is no
remote font.

## gentle-design Hard Rules

- One self-contained file: inline CSS, JS and SVG, no external URL loaded.
- Realistic copy from the inventories. Example data is labelled «Vista de ejemplo» / «Ejemplo» / «Ilustrativa». The
  showcase names are today's prototype names.
- Landmarks, labelled sections, the single board `h1`, visible focus ring.
- AA contrast:
  - pill text uses the `--pf-on-*` tones, AA on their tints in both themes;
  - showcase meta text is today's 10.5–11 px muted, which still meets 4.5:1;
  - the rest is as in the first pass.
- Motion stays behind `prefers-reduced-motion: no-preference` (verified above).
- Only the allowed files were edited:
  - the artboard;
  - this self-check;
  - the 02 `tradeoff` in `design.json`. The file was rewritten with standard JSON indentation; the 01 entry's content
    is unchanged.

  No commit. The feature doc was not edited.

## Copy rules

- On `/`: employer copy only, word for word from today. The one exception is the closing strip «¿Quieres verlo antes de
  empezar? Recorre cómo fluye una postulación de la bolsa a tu pipeline.», which joins existing ideas and adds no new
  claim.
- Panel and mobile menu name what the person does: «Buscar empleo», «Deja tu CV». They do not say «para personas».
  Contact wording follows L16: «cuando aparezca una vacante para tu perfil». There is no matching claim and no claim of
  a shared account.
- `/candidatos` and `/talento` keep their L16 wording and their cross-links to each other.

## Known gaps

- The `/` bento and showcase have no 390 px frame. Today's mobile rules would apply: stacked cards and a snap-scrolling
  showcase row.
- Geist renders as the system font in the canvas.
- The aurora is a CSS stand-in (L18–L19 governs the real one).
