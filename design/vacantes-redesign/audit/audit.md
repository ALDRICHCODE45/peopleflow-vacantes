# /vacantes audit (T2, S1–S4, S6)

Date: 2026-11-29. Branch `design/vacantes-redesign`. Visitor: anonymous. Production preview at `http://localhost:3000`
using the dev API on :8081 (14 published vacancies). Tool: Playwright chromium (`frontend/node_modules/@playwright/test`),
a throwaway script in `/tmp`. Viewports 1440×900 and 390×844 at DPR 1. Theme forced through `localStorage["pf-theme"]`
(`frontend/src/components/theme/theme-preferences.ts:22`), which sets `<html class="dark" data-theme>` before first paint.

**Screenshot notes:** `*--fold.png` = first viewport at native size. `*--full.png` = full page. **Desktop full-page
PNGs are at 50 % scale (720 px wide)**, so multiply their coordinates by 2. Every PNG is quantized to 256 colours to
keep its size down. All coordinates below are page-absolute CSS px, measured at native scale.

Default page size is **20 per page** (the pager shows «20 por página»), so `/vacantes` shows all 14 cards.
`/para-candidatos` returns 308 → `/candidatos`, which is the page captured as «candidatos».

---

## S3 + S4: filter panel and page length

### Heights at 1440 (light; dark is pixel-identical in geometry)

| Route | Cards | Page `scrollHeight` | Results column (top→bottom, height) | Filter column (top→bottom, height) | Scroll past the end of the list |
|---|---|---|---|---|---|
| `/vacantes` | 14 | 7181 | 463→7145 (6681) | 463→2864 (**2401**) | 0 (the list is longer) |
| `/vacantes?por_pagina=10&pagina=2` | 4 | 2900 | 463→2575 (2112) | 463→2864 (2401) | **289 px** |
| `/vacantes?work_mode=hybrid` | 2 | 2956 | 519→1621 (1102) | 519→2920 (2401) | **1299 px** (page = 2.7× the list) |
| `/vacantes?work_mode=hybrid&state=09` | 1 | 2956 | 519→1181 (661) | 519→2920 (2401) | **1739 px** (filters = 3.6× the list) |

- The filter column is a fixed **2401 px** (2.7 desktop viewports) no matter the result count. The page height is
  `max(list, 2401) + header`, so any result set under ~5 cards leaves the page scrolling past the pager. This matches the
  user's Image#18. See `vacantes-hybrid-cdmx--desktop-light--full.png`, `vacantes-hybrid--desktop-light--full.png` and
  `vacantes-p2--desktop-light--full.png`.
- The column has `md:sticky md:top-24` (`JobsNavigationIsland.tsx:152`), but a 2401 px element in a 900 px viewport can't
  stick in a useful way. It just scrolls.
- «Aplicar filtros» sits at **y = 2756–2796** (`/vacantes`), or 2812 when a chip row is present, which is **3.1 viewports
  down**. The user has to scroll to the bottom of the filters to commit any change made at the top.
- An applied filter (badge row) pushes the whole two-column block down 56 px (463 → 519).

### Filter controls and helper text (desktop column; the phone sheet renders the same `filterFields`)

- **16 fields** in 4 fieldsets: *Ubicación y modalidad* (Estado, Municipio [disabled until a state], Modalidad, Postulo
  desde [combobox + «Mostrar opciones» button]), *Condiciones* (Jornada, Tipo de contrato, Área profesional), *Salario*
  (desde, hasta, Moneda, Periodo de pago, Base salarial), *Tu perfil* (Idiomas, Seniority, Tus años de experiencia, Tu
  nivel de estudios). There are also «Aplicar filtros» and «Limpiar filtros» → **19 interactive elements**, 17 Tab stops.
- **4 legends + 16 labels + 7 helper paragraphs**: «Elige uno o más estados primero.», «Muestra vacantes presenciales,
  híbridas y remotas que aceptan postulantes de este país.», «Puedes indicar uno o ambos montos. Los límites están
  incluidos.», «Vacantes que piden alguno de estos idiomas.», «Vacantes cuyo mínimo de experiencia cumples…», «Vacantes
  cuyo mínimo de estudios cumples…», and the footnote «Las opciones de un mismo filtro se suman…». In a 240 px column
  each helper wraps to 2–4 lines. The phone sheet adds a SheetDescription and a status line.
- **Modalidad appears twice**: as the quick chips above the layout and as a multi-select inside the column
  (`desktop-sidebar-modalidad-open--light.png`).
- Every field is a full-width select or input on a `#F1EEF7` fill (52 elements share that background on `/vacantes`).
  Nothing tells the user which fields have values: there's no count per section and no collapsed state.

### Clicks to apply one filter (measured)

| Path | Steps | Clicks | Auto-applies? |
|---|---|---|---|
| Quick chip «Híbrido» | click | **1** | yes (navigates). Modality only |
| Desktop column, single select (Jornada) | open trigger → pick «Tiempo completo» → **scroll ~1.9k px** → «Aplicar filtros» | **3 + scroll** | **no**: the URL stayed `/vacantes` after picking (`desktop-after-select-before-apply--light.png`) |
| Desktop column, Modalidad (multi) | open → pick Híbrido → close the popup (it stays open) → scroll → «Aplicar filtros» | **4 + scroll** | no |
| Phone sheet (Jornada) | «Filtros» → scroll the sheet → open trigger → pick → «Aplicar filtros» | **4 + scroll** | no (`phone-sheet-after-select-before-apply--light.png`) |

### Phone (390×844)

- Filters open as a **right-side Sheet**, 293 px wide × 828 px tall (`phone-filter-sheet-open--light.png`). The sticky
  footer (status line «0 valores seleccionados. Aplica los filtros…», Aplicar, Limpiar, «Cerrar filtros») is
  **213 px**, so only **464 px** of the 2132 px of fields is visible at a time (4.6 screens of scrolling inside a sheet)
  (`phone-filter-sheet-mid-scroll--light.png`, `phone-filter-sheet-bottom--light.png`).
- The «Filtros» trigger isn't next to search. It sits to the right of «Vacantes disponibles» at y≈617, below the hero,
  the search card and the chips.
- Above the fold: hero + search + chips take ~740 px of 844. The first card only shows its header
  (`vacantes--phone-light--fold.png`). `/vacantes` is 10 893 px tall on the phone with 14 cards.
- Footer actions are stacked: three full-width buttons, two of which are «Limpiar» and «Cerrar».

---

## S2: modality quick chips

Source: `ToggleGroup multiple variant="outline"` (`JobsNavigationIsland.tsx:141-143`), `toggleVariants`
(`components/ui/toggle.tsx:8`), item `data-[state=on]:bg-muted` (`toggle-group.tsx`).

**Computed styles (1440, light)**

| State | `aria-pressed` | background | text | border | weight |
|---|---|---|---|---|---|
| Rest | `false` | transparent | `#1A1626` | `#E4DFF0` 1px | 500 |
| **Pressed** («Híbrido» on `?work_mode=hybrid`) | `true` (+ `data-pressed`) | `#F1EEF7` | `#1A1626` | `#E4DFF0` | 500 |
| **Hover** («Remoto», not pressed) | `false` | `#F1EEF7` | `#1A1626` | `#E4DFF0` | 500 |

Dark: pressed and hover are both `#171226` on a `#0C0912` page.

- **Selected looks exactly like hover.** The only difference from rest is a `#F1EEF7` fill, which is **1.06:1** against
  the `#F7F5FB` page (dark: 1.08:1). There's no purple, no weight change, no check, no border change
  (`chips-hover-remoto-vs-pressed-hibrido--desktop-light.png`, `…-dark.png`, `click-hibrido-chip--desktop-light--fold.png`).
- `aria-pressed` is set correctly. `aria-current` isn't used, and doesn't need to be.
- Semantics mismatch: the group is `multiple` (checkbox semantics), but each chip *replaces* `work_mode`, so it behaves
  as single-select. Clicking the pressed chip again does nothing: it builds the same URL, and `startNavigation` returns
  early (`JobsNavigationIsland.tsx:56`). The only way to clear it is the separate badge «×» or «Todas». «Todas» also
  wipes every other filter (`QUICK_FILTERS[0].patch`), not just the modality. *(The last two points come from reading
  the code; I didn't click through them.)*
- **Badge position** (`click-hibrido-chip--*.png`, `vacantes-hybrid--desktop-light--fold.png`): chip row y = 399–439.
  The «Modalidad: Híbrido ×» badge gets **its own row at y = 463** (24 px gap), left-aligned at x = 305, h 32 px against
  40 px chips, outline style with a `#F7F5FB` fill (the page colour) and a **MapPin icon** (the location icon reused for
  modality). It isn't attached to the chip that produced it, it repeats the chip's information, and it pushes the
  layout down 56 px. With two filters (`…hybrid-cdmx…`) the badges sit side by side (x 305 and 561), and there's no
  «Limpiar filtros» next to them.
- On the phone the same row is at y = 557, between the chips (493) and «Vacantes disponibles» (613).

### Focus-visible

- Ring: `focus-visible:ring-[3px] ring-ring/30`, and `--ring` is **neutral grey** (`oklch(0.708 0 0)` light,
  `oklch(0.556 0 0)` dark: `globals.css:216`, `:260`). The result is a faint grey halo, not brand purple
  (`focus-chip-crop--desktop-light-dark.png`, `focus-chip--desktop-*--fold.png`).
- The chips are one roving Tab stop, but Tab lands on **«Todas» even when «Híbrido» is the pressed one** (measured:
  stop 11 = «Todas» on `?work_mode=hybrid`).
- Tab order at 1440 from the top: 10 shell/search stops → chips (1) → badge (1) → **17 stops through the filter column**
  → «Aplicar filtros» = **Tab #29**, before the first vacancy card. A keyboard user crosses the whole filter form
  before reaching any result (`focus-filter--desktop-light--fold.png`).
- Phone: the sheet trigger «Filtros (1)» is Tab #5, and the first card title is Tab #7.

---

## S1: brand purple usage (computed)

Element walk on visible nodes. Purple = hue 250–315 with chroma ≥ 90/255. Tint = hue in range with lower chroma.

| Page (1440) | Elements | Solid purple fills | Purple text | Purple borders | Purple tints (`primary/x`) | Purple gradients |
|---|---|---|---|---|---|---|
| `/vacantes` light | 1170 | **18**: «Crear cuenta», «Buscar», «Aplicar filtros», 14× «Ver vacante», active page «1» | **8**: all «y N beneficios más» links | **0** | **0** | **0** |
| `/vacantes?work_mode=hybrid` light | 418 | 6 (same roles) | 2 | 0 | 0 | 0 |
| `/vacantes` dark | 1174 | 18 (same, on the deeper dark `--primary`) | 8 | 0 | 0 | 0 |
| `/` (home) light | 440 | 30 | 4 (eyebrows/headings) | 2 | glows and tinted panels | **5** |
| `/candidatos` light | 422 | 30 | 4 («PeopleFlow para candidatos», etc.) | 2 | glows and tinted panels | **5** |

- On `/vacantes`, purple is **only the fill of buttons**. Every other surface is a near-neutral lavender-grey:
  page `#F7F5FB`, inputs/chips/selects `#F1EEF7` (52 elements), cards `#FFFFFF` (17), borders `#E4DFF0`. The
  eyebrow «BOLSA DE TRABAJO» is `text-muted-foreground`, while the marketing pages and the dashboard use purple for it.
  The anonymous shell sidebar is neutral grey `oklch(0.985 0 0)` / dark `oklch(0.205 0 0)`, which reads as *grey*
  next to the violet-black page in dark mode (`vacantes--desktop-dark--fold.png`).
- `system.md` documents `.pf-top-glow` / `.pf-dot-grid` as «/vacantes» decoration (`system.md:46-47`), but **no TSX uses
  them**. The only glow is in `components/marketing/reference-landing.css:79,113,308`, so `/vacantes` has 0 gradients.
- **Card styles**: 3 shell cards (search, «Filtros», «Guarda tu búsqueda») with radius **24 px**, and 14 vacancy cards
  with radius **18 px**. Both are `#FFF` (dark `#15121F`), `ring-1 ring-foreground/5` + `shadow-sm`. The vacancy card
  hover is `hover:border-primary/50 hover:shadow-primary/5` (`VacancyCard.tsx:39,43`), the only purple edge on the page,
  and only on hover.
- Purple use inside `/vacantes` code: `button.tsx:10` (`bg-primary hover:bg-primary/80 text-primary-foreground`),
  `button.tsx:19` (link → `text-primary-text`), `PublicVacancyCard.tsx:40` (`text-primary-text`),
  `PublicCompanyAvatar.tsx:11` (`text-primary`), `VacancyCard.tsx:39,43`.

---

## Problems (numbered)

1. **The filter column sets the page height.** It's a fixed 2401 px, so a short list leaves up to 1739 px of empty
   scroll past the pager. → `vacantes-hybrid-cdmx--desktop-light--full.png`, `vacantes-hybrid--desktop-light--full.png`,
   `vacantes-p2--desktop-light--full.png`.
2. **Commit button 3 viewports down; nothing auto-applies.** Picking a value doesn't change the URL. You scroll ~1.9k px
   to «Aplicar filtros». → `desktop-after-select-before-apply--light.png`, `vacantes--desktop-light--full.png`.
3. **Too many always-open fields.** 16 fields, 7 helper paragraphs and 4 sections are all expanded at once in a 240 px
   column. Salary alone has 5 controls. → `vacantes-p2--desktop-light--full.png`, `phone-filter-sheet-mid-scroll--light.png`.
4. **Modality appears twice** (chips + column select), and the two can disagree while a draft is pending.
   → `desktop-sidebar-modalidad-open--light.png`, `vacantes-hybrid--desktop-light--fold.png`.
5. **The selected chip isn't visibly selected.** Pressed = hover = `#F1EEF7` at 1.06:1 on the page, with no purple and
   no weight change. → `chips-hover-remoto-vs-pressed-hibrido--desktop-light.png`, `…-dark.png`, `click-hibrido-chip--desktop-light--fold.png`.
6. **A detached duplicate badge.** «Modalidad: Híbrido ×» sits on its own row, 24 px under the chips, with a location
   icon, and pushes the layout down 56 px. → `vacantes-hybrid--desktop-light--fold.png`, `click-hibrido-chip--phone-light--fold.png`.
7. **Chip semantics.** The group is a multi-select toggle that acts as single-select. The pressed chip can't be
   un-pressed, and «Todas» clears unrelated filters. → code `JobsNavigationIsland.tsx:141-143, 223-228`.
8. **Grey focus ring** (`--ring` neutral at 30 %). Roving focus lands on «Todas» instead of the pressed chip.
   → `focus-chip-crop--desktop-light-dark.png`.
9. **Keyboard cost.** 17 filter Tab stops before the first result (Tab #29 = «Aplicar filtros»).
   → `focus-filter--desktop-light--fold.png`.
10. **Phone sheet is mostly chrome.** A 213 px footer leaves 464 px of a 2132 px form visible. It has three stacked
    full-width actions and a «0 valores seleccionados» status line. → `phone-filter-sheet-open--light.png`, `phone-filter-sheet-bottom--light.png`.
11. **Phone fold shows no vacancy.** The hero, search card and chips use ~740 of 844 px. The filter trigger is far from
    search. → `vacantes--phone-light--fold.png`, `vacantes-hybrid--phone-light--fold.png`.
12. **Purple appears only as button fills** (18 fills, 8 links, 0 tints, 0 gradients, 0 purple borders), compared with
    5 gradients and purple eyebrows on `/` and `/candidatos`. → `vacantes--desktop-light--fold.png` vs
    `compare-candidatos--desktop-light--fold.png`, `compare-home--desktop-light--fold.png`.
13. **Grey shell in dark mode.** The anonymous sidebar is neutral `oklch(0.205 0 0)` next to the `#0C0912` violet-black
    page. Dark `--primary` is deep (`oklch(0.432 0.232 292.8)`), so the buttons get dimmer too. → `vacantes--desktop-dark--fold.png`.
14. **Two card radii** (24 px shell cards vs 18 px vacancy cards), and white search and filter cards stacked on the
    page. The hero is plain text on a grey canvas, so the page reads as forms on grey. → `vacantes--desktop-light--fold.png`.
15. **Default 20 per page with no compact card.** `/vacantes` is 7181 px (desktop) and 10 893 px (phone) for 14 vacancies.
    → `vacantes--desktop-light--full.png`, `vacantes--phone-light--full.png`.

---

## Purple token inventory (reference surfaces, read from code)

### Global tokens (`frontend/src/app/globals.css`)

| Token | Light | Dark | Line |
|---|---|---|---|
| `--primary` | `oklch(0.491 0.27 292.581)` | `oklch(0.432 0.232 292.759)` | 205 / 249, 312 |
| `--primary-foreground` | `oklch(0.969 0.016 293.756)` | same | 206 / 250 |
| `--brand-decorative-strong` | `oklch(0.54 0.15 292.581)` | `oklch(0.70 0.14 292.759)` | 193 / 237, 300 |
| `--primary-text` | `var(--primary)` | `var(--brand-decorative-strong)` | 593 / 600, 608 |
| `--pf-tone-late` | `color-mix(oklab, primary 45%, --pf-tint-base)` | `color-mix(brand-decorative-strong 70%, card)` | 587 / 598 |
| `--sidebar-primary` | `oklch(0.541 0.281 293.009)` | `oklch(0.606 0.25 292.717)` | 227 / 270 |
| `--ring` | `oklch(0.708 0 0)` (**grey**) | `oklch(0.556 0 0)` | 216 / 260 |
| `.pf-kpi-hero` (dark) | — | `--foreground: color-mix(oklab, primary 30%, card)` | 635-643 |

### Candidate dashboard (`/candidato/dashboard`, the user's Image#17)

| Where | Classes / CSS | Path:line |
|---|---|---|
| «Siguiente paso» tinted card (light) | `background: color-mix(in oklab, var(--primary) 6%, var(--card))`; `box-shadow: 0 0 0 1px color-mix(in srgb, var(--primary) 16%, var(--border)), 0 10px 24px -18px color-mix(in srgb, var(--primary) 55%, transparent)` | `features/candidate/dashboard/dashboard.module.css:7-11` |
| same, dark | `color-mix(… primary 11%, card)`; ring `primary 34%` | `dashboard.module.css:12-15` |
| same, glow layer | `radial-gradient(38% 160% at 100% 0%, color-mix(primary-text 13%), transparent 72%)` + `radial-gradient(30% 120% at 0% 100%, primary-text 5%)` | `dashboard.module.css:16-24` |
| applied to | `cn(FRAME, motion.next)` | `features/candidate/dashboard/next-step.tsx:62, 82` |
| eyebrow «Siguiente paso» | `text-xs font-semibold tracking-[0.04em] text-primary-text uppercase` + dot `size-1.5 rounded-full bg-primary-text` | `next-step.tsx:84` |
| icon tile | `rounded-2xl text-primary-text bg-[color-mix(in_srgb,var(--primary)_10%,var(--card))] ring-1 ring-primary/20` | `next-step.tsx:102` |
| secondary action / «más» link | `buttonVariants({variant:"ghost"}) text-primary-text`; `font-medium text-primary-text hover:underline` | `next-step.tsx:19, 20` |
| dark «Este mes» hero card | `pf-kpi-hero … bg-foreground text-background` + `motion.hero` | `features/candidate/dashboard/charts.tsx:124` |
| hero accent + glow | `--hero-accent: oklch(0.70 0.14 292.759)`; `box-shadow: 0 12px 32px -12px color-mix(primary 45%)`; dark ring `primary 40%`; `::before radial-gradient(60% 70% at 100% 0%, hero-accent 34%) + radial-gradient(50% 60% at 0% 100%, hero-accent 14%)` | `dashboard.module.css:27-43` |
| hero sparkline | `fill-[color-mix(in_srgb,var(--hero-accent)_18%,transparent)]`, `stroke-(--hero-accent)`, `fill-(--hero-accent)`, `<em className="text-(--hero-accent)">` | `charts.tsx:69-71, 137` |
| stat cards: links, icons | `text-primary-text` (inline + foot link), card-title icon `text-primary-text` | `charts.tsx:32, 33, 109` |
| progress ring | `stroke-primary-text` | `charts.tsx:45` |
| weekly streak dots | `bg-(--pf-tone-late)`, `bg-[color-mix(in_oklab,var(--primary-text)_75%,var(--pf-tint-base))]`, `bg-primary-text`; current `outline-primary-text outline-dashed` | `charts.tsx:53, 56` |
| response-time bars | `bg-primary-text` (max), `bg-(--pf-tone-late)` | `charts.tsx:98` |
| profile completeness | check `text-primary-text`; done chips `bg-[color-mix(in_oklab,var(--primary)_8%,var(--card))] ring-1 ring-primary/15` | `components/candidate-dashboard/candidate-dashboard-overview.tsx:100, 107, 108` |
| unread dot | `size-2 rounded-full bg-primary-text` | `candidate-dashboard-overview.tsx:64` |
| destination bullets | `size-1.5 rounded-full bg-primary` | `components/candidate-dashboard/candidate-destination-shell.tsx:33` |
| shell inset panel | `md:ring-1 md:ring-primary/15 … shadow-md rounded-3xl` | `components/dashboard-frame/frame-classes.ts:6` |

### Company candidates table (`/empresa/candidatos`)

| Where | Classes | Path:line |
|---|---|---|
| shared accents | `darkPrimaryText = dark:text-[color-mix(in_oklch,var(--primary),white_45%)]`; `accentAvatar` / `accentIconTile` = `bg-primary/10 text-primary dark:bg-primary/25` + dark text; `accentIcon = text-primary`; `accentTab = data-active:text-primary dark:data-active:text-foreground after:bg-primary`; `accentTabCount = [[data-active]_&]:bg-primary/10 text-primary dark:bg-primary/30` | `frontend/src/lib/accent.ts:2-7` (re-exported by `features/org-candidates/accent.ts:2`) |
| row avatar (table) | `AvatarFallback className={accentAvatar}` | `features/org-candidates/list/candidate-columns.tsx:54` |
| name link | `text-foreground hover:text-primary` | `candidate-columns.tsx:56` |
| select-all mixed checkbox | `border-primary bg-primary`, glyph `text-primary-foreground` | `candidate-columns.tsx:106-107` |
| card view avatar / name / focus | `accentAvatar`; `hover:text-primary`; card `focus-within:ring-2 focus-within:ring-ring hover:bg-muted/40` | `features/org-candidates/list/candidate-results.tsx:41, 43, 37` |
| origin tabs above the table | `accentTab` + count `accentTabCount` | `features/org-candidates/summary/origin-tabs.tsx:15, 27, 31` |
| summary band | marker `size-1.5 rounded-xs bg-primary`; KPI icon tiles `size-11 rounded-xl ${accentIconTile}` | `features/org-candidates/summary/summary-band.tsx:31, 45` |
| detail sheet | `accentAvatar`, `accentTab`/`accentTabCount`, `accentIcon` | `features/org-candidates/detail/detail-sheet.tsx:111, 129-132, 169, 181` |

The table's recipe has no gradients. **`primary/10` tiles + `text-primary` icons + a `bg-primary` active-tab underline +
`primary/10` count pills** make purple visible without weight. `/vacantes` uses none of these four.

---

## What `design/system.md` lacks (for this redesign)

1. **No tint scale for the primary.** Tints show up ad hoc as `primary/7` (selected row, `:344, :579`), `primary/10`
   (icon tiles, tab counts, `:322, :373`), `primary/12` (accent badge, `:279`), `primary/15` (inset ring, `:80, :260`),
   `color-mix 6 %/8 %/10 %/11 %` (dashboard CSS) and `primary 45 %` (`--pf-tone-late`). There's no named ladder (e.g.
   `--primary-50…900` or `--primary-tint-{subtle,soft,strong}`), and no rule for which step goes on which surface, in
   light and in dark.
2. **No gradient or glow token.** The «Siguiente paso» and hero glows are documented only as raw `color-mix`/
   `radial-gradient` in a CSS module (`:261-263`, `:639+`). There's no reusable `--pf-glow-*`/gradient recipe, and no
   rule for where gradients may appear (marketing vs app vs catalog).
3. **Rule 9 (`:484`) contradicts the request.** «`--primary` only for the primary action, the selected control and
   the one series that matters» is written for dashboards, but it's being applied to the public catalog as a global
   austerity rule. S1 needs a documented «catalog / candidate-facing» exception or a broader accent policy.
4. **Stale /vacantes entries.** `--pf-glow-alpha` / `.pf-top-glow` / `.pf-dot-grid` are described as /vacantes
   decoration (`:46-47`, `:115`), but /vacantes doesn't use them.
5. **No quick-filter / chip selected state.** The toggle and outline ToggleGroup selected state is `bg-muted` (=
   hover). There's no rule saying a selected filter chip must differ from hover (fill, purple border/text, check icon).
6. **No catalog filter pattern.** The only filter recipe is the audit-log «Filter bar with chips» (`:424-440`: toolbar
   of outline buttons with a primary count pill, popover panels, chips with «Limpiar filtros»). Nothing covers a
   long-form public catalog: live vs «Aplicar», where active chips go, a sidebar height limit or sticky behaviour, mobile
   sheet vs bottom drawer, or progressive disclosure for salary/profile groups.
7. **No focus-ring colour rule.** `--ring` is neutral grey. Only the ChoiceList documents a purple focus (`:349`, 2 px
   `--primary-text`), so most controls get a grey 30 % halo.
8. **No page-length or empty-space rule.** Nothing says a secondary column may not extend the page past the primary
   content.
9. **Shell sidebar colours** (`--sidebar*`, `:86-89`) are neutral greys with no violet cast, unlike `--background`/
   `--muted`. The mismatch in dark mode isn't addressed.
10. **No public-catalog section** (hero, search, card radii). Vacancy cards (18 px) vs shell cards (24 px) isn't listed
    under Radius (`:230`).
