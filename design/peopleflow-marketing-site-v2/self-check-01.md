# Self-check — 01-tres-puertas-estilo-peopleflow.html

Artboard: `design/peopleflow-marketing-site-v2/01-tres-puertas-estilo-peopleflow.html` (1440 px wide, ~158 KB, of which
~66 KB are the two inlined PeopleFlow wordmarks from `frontend/public/brand/peopleflow-{dark,light}.webp`).
Feature: `odd/tasks/static-marketing-site.md` T5 (L12, L14, L16–L20). Direction A: the structure of
`design/peopleflow-marketing-site/01-tres-puertas.html` with the visual language of today's landing.

Checked with Playwright Chromium (`@playwright/test` from the vacantes frontend), scripts in `/tmp/pf-v2a/`
(`capture.cjs`, `contrast.cjs`, `motion.cjs`), screenshots in `/tmp/pf-v2a/shots/` (dark and light, every frame).

## Frames

| Frame | Contents |
| --- | --- |
| `header` | Floating capsule ×3 (on `/`, `/candidatos`, `/talento`): logo · «Para empresas» · «Buscar empleo · con tu cuenta» · «Deja tu CV [Sin registro]» · Ingresar · theme toggle · per-page CTA |
| `/` | Aurora hero «Publica. Recibe. Contrata.», pipeline node stage with cyan connectors, stats strip, one-line «¿Buscas empleo?» exit, band «Dos formas de encontrar empleo con PeopleFlow» with two equal doors |
| `/candidatos` | Cyan aurora, «Explora. Postúlate. Avanza.», candidate stage (illustrative), stats, cross-link card to `/talento` |
| `/talento` | Violet aurora, «Mereces un gran empleo. / Mereces ser encontrado.», CV stage (PDF → datos → revisas → guardas), stats, 6-card bento with the featured «Tu contacto, protegido», cross-link card to `/candidatos` |
| `#vacantes-abiertas` | Shared build-time section, rule box: hidden when 0 jobs or the API fails |
| `#empezar` | Three closing CTAs (`/`, `/candidatos`, `/talento`) |
| `footer` | One column per door, legal row |
| `390 px` | First screen of the three heroes (390×844), the open menu, the `/talento` and `/` closings |

## Closing CTA (L20)

Each closing is one glass stage (28 px radius) with the hero aurora held still behind a canvas grid, split in two:

- Left: eyebrow, 52 px Geist display heading, body, a 2×2 proof grid with green checks, primary + secondary action,
  and a divider with the alternate path (labelled with its badge «Sin registro» / «Con tu cuenta»).
- Right: a compact product visual with a violet glow: `/` a three-column board (Mateo Gómez 92 %, Andrés Vega
  «Mié · 15:00», Javier Solís «Oferta aceptada») and a «Nueva postulación» toast; `/candidatos` a vacancy card with
  the stage tracker at «En revisión» («Vista ilustrativa, no es una postulación real»); `/talento` the upload card
  «Subiste tu CV · PDF máximo 5 MB», «Paso 1 de 3» and the checklist.
- Proof points come only from the inventories: «Sin tarjeta, sin fricción», «Publicación de vacantes en minutos»,
  «Screening con IA; la decisión final es tuya», «Todo tu equipo en un solo lugar» (reworded from «Coordinación y
  decisiones del equipo» / «un solo lugar para todo el equipo»); «Filtros para enfocar tu búsqueda», «Modalidad y
  requisitos a primera vista», «Conoce a cada empresa antes de postularte», «La etapa de cada proceso, en tu perfil»;
  «Gratis, sin crear cuenta», «Te toma unos minutos», «Nada se guarda hasta que lo confirmes», «Puedes pedir que
  borremos tus datos». «Agendar demo» from the old reference is dropped (no demo flow exists).

## UX checks (gentle-ui-design: composition and feedback, adaptive interfaces)

| Check | Result |
| --- | --- |
| One primary action per view | Pass: each hero and each closing has one filled button; the secondary is ghost; the cross-path is a text link or a card |
| /candidatos vs /talento difference readable without clicking | Pass: nav qualifier «con tu cuenta» vs badge «Sin registro»; same badges on the doors, cross-link cards, footer and mobile menu; the talento cross-link says «Es otra cuenta, aparte de tu CV en Talento PeopleFlow» (L16: two separate worlds) |
| Copy rules L14 / L16 | Pass: no «para personas»; who finds you is «reclutadores de PeopleFlow y de empresas que trabajan con nosotros»; «cuando aparezca una vacante para tu perfil, podrán contactarte»; no «algoritmo» or automatic matching; product name «Talento PeopleFlow»; «la base de talento de PeopleFlow» only inside /talento context; «Mereces ser encontrado» kept |
| Hierarchy | Pass: eyebrow → 68 px display (650, −0.035em) → 17 px lead → actions; stats and cards sit one level lower |
| Density | Pass: 32 px page gutters, 88–104 px section rhythm, 20–24 px card gaps; bento keeps 2/2/2 · 2/4 · 6 |
| Feedback / states | Hover lift on cards and buttons (only with `hover: hover`), current page marked in the nav (`aria-current` + tint + edge), menu button `aria-expanded`; build-time jobs have no visible empty state by design (section not generated) |
| Narrow screens (390 px) | Pass: no element crosses the phone frame (scripted check: 0 overflows), solid 60 px bar, 44 px icon buttons, 52 px stacked CTAs, mobile menu rows ≥ 72 px with one helper line per door, cross-link card above the fold on both job pages |
| Clipped text | Pass: 0 buttons, badges, nav items, stats or proof items with `scrollWidth > clientWidth` |
| Fixes made after the first capture | Stage card padding (right nodes touched the edge); `$0` tile rendered at 14 px (selector specificity); CTA aurora was in the grid flow (`.cta>*` overrode `position:absolute`), so the closing had no glow and an empty top band; fine-print links broke into columns on 390 px (`inline-flex` → `inline`); talento node 4 renamed «Guardas tu perfil»; shortened the `/candidatos` alternate link; dropped an off-token magenta (`#a21caf`) from the light heading gradient |

## Accessibility (hard rules)

| Check | Result |
| --- | --- |
| Self-contained | Pass: inline CSS, SVG and JS; logos as `data:` URIs; 0 network requests in Playwright (only `file:` / `data:`); no `http(s)://` in the file |
| Landmarks / headings | One `h1` (artboard title), `main`, labelled `nav`s and `header`s, every frame `section` labelled; no duplicate ids; decorative layers `aria-hidden`; node stages are `figure`s with a text `aria-label` |
| Contrast (measured, WCAG AA) | Dark: lead 7.86, muted on card 7.34, eyebrow/link 7.06, primary button 8.36, `Sin registro` badge 5.85, cyan count 10.21, green check 9.18. Light: lead 5.16, muted on card 5.59, eyebrow/link 6.74, primary button 6.65, badge 6.24, cyan count 7.27, green check 7.13, idle nav 5.59 |
| Focus | Global `:focus-visible` 2 px `--primary-text` outline, offset 2 px (system «Brand purple» rule 6) |
| Reduced motion | Pass: with `reduce`, 0 running animations, SMIL traveller hidden and paused; with `no-preference`, 27 running (aurora drift, dash flow, cyan pulse, float). Only `transform`, `opacity`, `stroke-dashoffset` and the pulse `box-shadow` animate; loops pause when the tab is hidden |
| Console | 0 errors in dark and light |

## Token checks (design/system.md)

| Group | Used | Source |
| --- | --- | --- |
| Neutrals | `#0C0912` `#15121F` `#1A1626` `#171226` `#262233` `#F6F2FF` `#A79FBF` (dark); `#F7F5FB` `#FFFFFF` `#F1EEF7` `#E4DFF0` `#1A1626` `#6B6480` (light) | system.md «Colors — dark / light» (identical to the landing channels) |
| Primary | `--primary` `oklch(0.432 0.232 292.759)` / `oklch(0.491 0.27 292.581)`, `--primary-foreground`, `--brand-decorative-strong` as `--primary-text`; `--brand-selected-bg` / `--brand-selected-edge` for the current page and `Sin registro` | system.md «Brand purple» ladder (dark solid gets the 1 px edge ring, rule 4) |
| Landing accents | `#9336EA` glow, `#B266FF`, `#22D3EE`, `#D946EF`, `#22C55E`, connector `#8B5CF6`, avatar shades `#7C4DFF` `#9B6BFF` `#1FC4DE` `#E879F9`; accent text `#22d3ee`/`#155e75`, `#34d07a`/`#166534`, `#0e7490` | `reference-landing.css` and `EmployerLanding.tsx` on `origin/main`; system.md: «the marketing landing keeps its own art direction». Documented deviation, not new hues |
| Fonts | `"Geist", ui-sans-serif, system-ui…` for display and body; `"JetBrains Mono", ui-monospace…` for eyebrows/labels | Geist = talento inventory + L17 experiment (system.md records Inter for the app); the artboard renders the system stack, no font file loaded |
| Radius | 8 badge, 10–14 tiles/rows, 18 buttons and job cards, 22 capsule, 24 cards, 28 closing stage, 36 phone frame | system.md «Radius» (28 / 36 are artboard frames; 28 px closing is a one-off stage) |
| Shadows / motion | Landing recipes (cast shadow, card hover glow, pulse 2.6 s, dash 1.6 s, float 7 s); reduced-motion block mirrors `globals.css` | `reference-landing.css`, system.md «Motion» |

## Open items

- The aurora here is a CSS stand-in; the production hero is the hand-written WebGL of L18–L19 (2 noise layers, 0.35×).
- Geist is shown with the system stack; the real look needs `geist-variable.woff2` self-hosted.
- Job cards use illustrative companies (staging has 0 public vacancies, so the section would not render today).
- The theme toggle in the canvas switches the whole board; in production it is per page.
