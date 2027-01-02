# PeopleFlow design system (synced)

Synced read-only from the project sources on 2026-10-28; re-synced on 2026-11-22 and again on **2026-12-13**
(`odd/tasks/site-areas-and-logo-ui.md` T2, S4) from exactly these sources:

| Source | What it gave |
|---|---|
| `frontend/src/app/globals.css` | every colour, radius, font and ambient token; the selection tokens (2026-11-23); the «Brand purple» ladder (2026-11-29); scheme blocks `:root`, `.dark`, `@media (prefers-color-scheme: dark)`; dashboard tokens, `.pf-hero`, pipeline `--stage`, how far up toasts sit; public-page helpers (`.pf-public-accent`, `.pf-job-section-nav`, `.pf-job-description`), wordmark and theme-toggle swaps, the theme reveal, keyframes and the reduced-motion rule |
| `frontend/src/features/company-site/public/theme-tokens.ts` | the public careers-site surfaces, the generated `--site-*` token roles and the `--site-tint-*` «Tinte suave» roles |
| `docs/design/v0/reference-ckk9xqMLQUp/app/globals.css` | v0 reference of the vacancy form redesign (`odd/tasks/vacancy-form-redesign-ui.md`): reference-only tokens, see «v0 reference prototypes» |
| `docs/design/v0/reference-lqiGtbQJqJc/app/globals.css` | v0 reference of the pipeline board polish (`odd/tasks/ui-polish.md`): reference-only tokens |
| `docs/design/v0/reference-qqPqctX1XRU/app/globals.css` | v0 reference of the pipeline filter bar (`odd/tasks/pipeline-filter-bar-ui.md`): reference-only tokens |
| `frontend/components.json` | shadcn style `base-rhea`, base colour `neutral`, `cssVariables: true`, icon library `lucide`, aliases (`@/components/ui`); no Tailwind config file (Tailwind v4, CSS-first). Not re-read on 2026-12-13 |
| `frontend/src/components/ui/**` | component rules (badge, button, card, dialog, alert-dialog, sheet, drawer, popover, tooltip, dropdown-menu, select, input, textarea, input-group, field, choice-list, file-field, tabs, toggle-group, table, progress, switch, checkbox, avatar, item, empty, skeleton, spinner, separator, label); primitives come from `@base-ui/react`. Re-read on 2026-12-13: button, card, badge, avatar, empty, field, choice-list, file-field, input, tabs, toggle-group, switch, checkbox, sheet, drawer, dialog, alert-dialog, popover, dropdown-menu, select (motion) |
| `frontend/src/components/feedback/action-status.tsx`, `state-card.tsx` | action status line and bar; `StateCard` / `SectionEmpty` recipes (2026-12-13) |

**2026-12-13 re-sync (T2, `odd/tasks/site-areas-and-logo-ui.md`).** No token **value** in `globals.css` changed since the
2026-11-29 ladder commit (`a4afe816`); this sync records what the earlier syncs had left out: the `--site-tint-*` roles
(`ea5b6c28`, 2026-11-25), `--brand-header-shadow`, the public-page helpers, the theme chrome, `--pf-toast-lift`,
the board helpers, a separate «Motion» section, the three v0 reference stylesheets, the action status, and component
corrections (Field invalid text is `--status-danger` since `4f1702b3`; tab count badges; ChoiceList / FileField /
Avatar / Card / Empty details). Combined token rows (`--card` / `--popover`) were split so every row names one token.

Values are copied as authored; nothing here is invented. The token **values** of `globals.css` did not change since the
2026-11-18 sync; what this sync added is the public-site tokens, the careers hero and toast tokens, the `@theme`
mapping, spacing, and the full component recipes from `components/ui`. The sections «Dashboards and metrics», «Espacio
del candidato» and «Superficie oscura (hero)» record product rules from earlier reviews of the implemented screens and
the design research; they were **carried over unchanged** and not re-read against product code in this sync.
Product rules (composition, density, states) live in `docs/frontend-ui-design-rules.md`; this file only records tokens
and the component recipes the canvas needs.

**2026-11-29 (T3, `odd/tasks/vacantes-redesign.md`):** added the *proposed* sections «Brand purple» and «Catalog
filters» (derived from existing tokens, not yet in code), the 18 px public vacancy card under Radius, the scope note
on dashboard rule 9, the segmented filter variant, and audit corrections for `--pf-glow-alpha` / `--pf-grid-dot-alpha`
and the neutral sidebar. Source of the gaps: `design/vacantes-redesign/audit/audit.md`.

**2026-11-29 (T4, `odd/tasks/vacantes-redesign.md`, artboard 03):** «Brand purple» and «Catalog filters» are
**adopted**: the ladder is declared in the three scheme blocks of `globals.css` and mapped in `@theme inline`, and
`/vacantes` implements direction 03 (brand header, modality segmented control, four live group panels, applied chips,
phone sheet with group tabs).

## Colors — light (`frontend/src/app/globals.css` `:root`)

| Token | Value | Usage |
|---|---|---|
| `--background` | `#F7F5FB` | page foundation |
| `--foreground` | `#1A1626` | body text, `*-foreground` roles |
| `--card-foreground` | `#1A1626` | text on cards |
| `--popover-foreground` | `#1A1626` | text on popovers |
| `--card` | `#FFFFFF` | cards |
| `--popover` | `#FFFFFF` | popovers, dialogs, sheets |
| `--primary` | `#9336EA` | the one brand violet (same in dark and on the marketing site, «Brand violet»): primary buttons |
| `--primary-foreground` | `#FFFFFF` | text on primary (5.31:1) |
| `--secondary` | `#F1EEF7` | quiet surfaces |
| `--muted` | `#F1EEF7` | quiet surfaces, avatar fill, skeleton |
| `--accent` | `#F1EEF7` | menu item focus |
| `--secondary-foreground` | `#1A1626` | text on quiet surfaces |
| `--accent-foreground` | `#1A1626` | text on quiet surfaces |
| `--muted-foreground` | `#6B6480` | metadata text |
| `--border` | `#E4DFF0` | borders, separators |
| `--input` | `#E4DFF0` | field fill (`bg-input/50`), switch off |
| `--destructive` | `oklch(0.577 0.245 27.325)` | destructive actions |
| `--ring` | `oklch(0.708 0 0)` | focus ring |
| `--brand-decorative-strong` | `oklch(0.54 0.15 292.581)` | accent text |
| `--status-info` | `oklch(0.45 0.16 250)` | info tone (badge text/border) |
| `--status-review` | `oklch(0.47 0.12 70)` | review/warning tone |
| `--status-success` | `oklch(0.46 0.13 152)` | success tone |
| `--status-danger` | `oklch(0.45 0.2 25)` | danger tone |
| `--chart-1` | `oklch(0.87 0 0)` | neutral chart preset (unused by dashboards, rule 8) |
| `--chart-2` | `oklch(0.556 0 0)` | neutral chart preset |
| `--chart-3` | `oklch(0.439 0 0)` | neutral chart preset |
| `--chart-4` | `oklch(0.371 0 0)` | neutral chart preset |
| `--chart-5` | `oklch(0.269 0 0)` | neutral chart preset |
| `--pf-glow-alpha` | `0.12` | glow intensity of `.pf-top-glow`; **no TSX uses `.pf-top-glow`** (audit 2026-11-29, `design/vacantes-redesign/audit/audit.md`), so `/vacantes` has no glow today. The «Brand purple» hero glow reuses this intensity (12 % light, 22 % dark) |
| `--pf-grid-dot-alpha` | `0.07` | dot grid intensity of `.pf-dot-grid`; **no TSX uses `.pf-dot-grid`** (same audit). Not part of the catalog redesign |

## Colors — dashboard tokens (`frontend/src/app/globals.css`, «Dashboards» block)

Derived tokens for rules 6 and 9 and for violet text. Light values below; dark values in the dark table.

| Token | Value | Usage |
|---|---|---|
| `--primary-text` | `#7B22C9` | violet text (`text-primary-text`): links, breadcrumbs, selected tab or period (deep brand step: 6.66:1 on the page, ≥ 6.0:1 on the 10–12 % brand tints, where `--primary` is 4.45–4.64:1) |
| `--pf-tint-base` | `var(--card)` | base that light tints mix toward |
| `--pf-tone-on-time` | `var(--primary)` | «A tiempo» segment and dot (rule 9) |
| `--pf-tone-late` | `color-mix(in oklab, var(--primary) 45%, var(--pf-tint-base))` | «Tarde» segment and dot (rule 9) |
| `--pf-tone-none` | `var(--border)` | «Sin meta» / «Por cubrir» segment (rule 9) |

## Colors — selection tokens (`frontend/src/app/globals.css`, «Selection tokens» block; artboard `design/choice-and-file-controls/03-lista-con-palomita-y-tarjeta.html`)

Added 2026-11-23 for the choice and file controls («Component rules» → Choice controls). They are derived from existing
tokens, so no earlier token changed value. Tailwind utilities: `bg-selection`, `text-selection-foreground`,
`shadow-[inset_0_0_0_1.5px_var(--control-edge)]` (colours `selection`, `selection-foreground`, `control-edge` in `@theme inline`).

| Token | Light | Dark | Usage |
|---|---|---|---|
| `--selection` | `var(--primary)` | `var(--primary-text)` | 3 px selection bar, filled trailing mark, checked table checkbox, drag-over ring; dark `--primary` is 3.5:1 on the card, so dark takes the violet text tone |
| `--selection-foreground` | `var(--primary-foreground)` | `var(--card)` | check glyph on `--selection` |
| `--control-edge` | `color-mix(in oklab, var(--foreground) 50%, var(--card))` | same expression | 1.5 px outline of an empty trailing mark and of an empty table checkbox (≥ 3:1 on the card) |

`.pf-kpi-hero` (inverted hero KPI tile, `bg-foreground text-background`) swaps its tokens in dark mode:
`--foreground: color-mix(in oklab, var(--primary) 30%, var(--card))`, `--background: var(--card-foreground)`.
Where it may be used is ruled by «Superficie oscura (hero)» at the end of this file.

## Colors — sidebar (`frontend/src/app/globals.css` `:root` / `.dark`)

The candidate and employer shells use the shadcn `inset` sidebar on `--sidebar`; the inset panel is `--background`
with `rounded-3xl`, `ring-1 ring-primary/15`, `shadow-md` (`components/dashboard-frame/frame-classes.ts`).

| Token | Value | Dark value |
|---|---|---|
| `--sidebar` | `oklch(0.985 0 0)` | `oklch(0.205 0 0)` |
| `--sidebar-foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` |
| `--sidebar-primary` | `var(--primary)` | `var(--primary)` |
| `--sidebar-primary-foreground` | `var(--primary-foreground)` | `var(--primary-foreground)` |
| `--sidebar-accent` | `oklch(0.97 0 0)` | `oklch(0.269 0 0)` |
| `--sidebar-accent-foreground` | `oklch(0.205 0 0)` | `oklch(0.985 0 0)` |
| `--sidebar-border` | `oklch(0.922 0 0)` | `oklch(1 0 0 / 10%)` |
| `--sidebar-ring` | `oklch(0.708 0 0)` | `oklch(0.556 0 0)` |

**Known drift (audit 2026-11-29, problem 13).** The sidebar tokens are pure neutrals (chroma 0) while `--background`,
`--muted` and `--border` carry a violet cast, so in dark mode the anonymous shell reads grey next to the `#0C0912` page.
Not changed here; a violet-cast `--sidebar` needs its own review because it touches every shell.

## Colors — dark (`frontend/src/app/globals.css` `.dark`)

| Token | Value |
|---|---|
| `--background` | `#0C0912` |
| `--foreground` | `#F6F2FF` |
| `--card-foreground` | `#F6F2FF` |
| `--popover-foreground` | `#F6F2FF` |
| `--card` | `#15121F` |
| `--popover` | `#1A1626` |
| `--primary` | `#9336EA` (same as light: never a deeper, dimmer fill; 3.72:1 on the page, 3.48:1 on the card) |
| `--primary-foreground` | `#FFFFFF` |
| `--secondary` | `#171226` |
| `--muted` | `#171226` |
| `--accent` | `#171226` |
| `--secondary-foreground` | `#F6F2FF` |
| `--accent-foreground` | `#F6F2FF` |
| `--muted-foreground` | `#A79FBF` |
| `--border` | `#262233` |
| `--input` | `#262233` |
| `--destructive` | `oklch(0.704 0.191 22.216)` |
| `--ring` | `oklch(0.556 0 0)` |
| `--brand-decorative-strong` | `oklch(0.70 0.14 292.759)` |
| `--status-info` | `oklch(0.78 0.12 245)` |
| `--status-review` | `oklch(0.82 0.12 78)` |
| `--status-success` | `oklch(0.78 0.14 155)` |
| `--status-danger` | `oklch(0.75 0.15 22)` |
| `--pf-glow-alpha` | `0.22` |
| `--pf-grid-dot-alpha` | `0.11` |
| `--primary-text` | `var(--brand-decorative-strong)` |
| `--pf-tint-base` | `color-mix(in oklab, var(--foreground) 40%, var(--card))` |
| `--pf-tone-on-time` | `var(--brand-decorative-strong)` (≥ 3:1 on the dark card) |
| `--pf-tone-late` | `color-mix(in oklab, var(--brand-decorative-strong) 70%, var(--card))` |
| `--pf-tone-none` | `color-mix(in oklab, var(--muted-foreground) 28%, var(--card))` |
| `--selection` | `var(--primary-text)` |
| `--selection-foreground` | `var(--card)` |
| `--control-edge` | `color-mix(in oklab, var(--foreground) 50%, var(--card))` |

The same dark values also apply under `@media (prefers-color-scheme: dark)` with `:root:not([data-theme])`. The
`--chart-*` tokens are identical in both themes. Pipeline `.stage-process` uses
`color-mix(in oklch, var(--primary) 60%, var(--foreground))` in dark mode.

## Tailwind theme mapping (`frontend/src/app/globals.css` `@theme inline`)

The `@theme inline` block (58 entries: 48 colours, 7 radii, 3 fonts — `--font-mono` added with Geist, 2026-12-19; it was 48 before the 2026-11-29 ladder added 9 colours) only aliases the semantic tokens to Tailwind
utilities: `--color-<name>: var(--<name>)` for `background`, `foreground`, `card`, `card-foreground`, `popover`,
`popover-foreground`, `primary`, `primary-foreground`, `primary-text`, `selection`, `selection-foreground`, `control-edge`, `secondary`, `secondary-foreground`, `muted`,
`muted-foreground`, `accent`, `accent-foreground`, `destructive`, `border`, `input`, `ring`, `chart-1…5`, the eight
`sidebar*` tokens and the four `status-info|review|success|danger` tones. Since 2026-11-29 it also maps the «Brand
purple» ladder: `brand-wash`, `brand-selected` (`--brand-selected-bg`), `brand-selected-foreground`
(`--brand-selected-fg`), `brand-selected-edge`, `brand-ring`, `brand-ring-halo`, `brand-accent`, `brand-solid` and
`brand-solid-foreground` (`--brand-solid-fg`). Product code uses the utilities
(`bg-card`, `text-muted-foreground`, `border-status-info/40`), never raw colours.

## Fonts (`frontend/src/app/globals.css` `@theme inline`)

| Token | Value |
|---|---|
| `--font-sans` | `var(--font-sans)` (Geist variable, set by `next/font/local` in `app/layout.tsx`) |
| `--font-heading` | `var(--font-sans)` |
| `--font-mono` | `var(--font-geist-mono), ui-monospace, SFMono-Regular, Menlo, monospace` (Geist Mono variable, `next/font/local`, not preloaded) |

## Colors — careers hero (`frontend/src/app/globals.css` `.pf-hero`)

The company careers hero paints from hero-scoped slots. Without a cover they follow the page tokens; with a cover
(`data-pf-hero-cover="true"`) a fixed dark scrim and light copy, identical in light and dark.

| Token | Value (no cover) | Value (cover) |
|---|---|---|
| `--pf-hero-fg` | `var(--foreground)` | `oklch(0.99 0 0)` |
| `--pf-hero-muted` | `var(--muted-foreground)` | `oklch(0.99 0 0 / 0.88)` |
| `--pf-hero-scrim` | `transparent` | `oklch(0.14 0.02 292 / 0.66)` |
| `--pf-hero-cta-bg` | `var(--primary)` | `oklch(0.99 0 0)` |
| `--pf-hero-cta-fg` | `var(--primary-foreground)` | `oklch(0.2 0.03 292)` |
| `--pf-hero-cta-hover-bg` | `color-mix(in oklab, var(--primary) 85%, var(--foreground))` | `oklch(0.93 0.01 292)` |
| `--pf-hero-outline-fg` | `var(--foreground)` | `oklch(0.99 0 0)` |
| `--pf-hero-outline-border` | `var(--border)` | `oklch(0.99 0 0 / 0.75)` |
| `--pf-hero-outline-hover-bg` | `var(--muted)` | `oklch(0.99 0 0 / 0.1)` |

## Colors — public careers site (`frontend/src/features/company-site/public/theme-tokens.ts`)

`SITE_THEME_SURFACES` mirrors the app surfaces (a test pins the drift): light page `#F7F5FB`, card `#FFFFFF`; dark page
`#0C0912`, card `#15121F`. `siteBrandTokens(brand, accent, background)` generates, per theme (`light`, `dark`), the
roles below as `--site-<role>-<theme>`; brand, accent and page colours come from the company, so only the fixed
literals are values here, the rest are computed to keep AA contrast.

| Token | Value | Usage |
|---|---|---|
| `--site-page-light` | `#F7F5FB` | default page (`SITE_THEME_SURFACES.light.page`); a custom page colour replaces it |
| `--site-page-dark` | `#0C0912` | default dark page; a custom page colour becomes `darkBackground(background)` |
| `--site-card-light` | `#FFFFFF` | card; swaps to `#15121F` when the custom page's ink would fall under 4.5:1 on white |
| `--site-card-dark` | `#15121F` | dark card; same swap rule (to `#FFFFFF`) |
| `--site-muted-light` | `#F1EEF7` | quiet surface; equals the card when a custom page colour is set |
| `--site-muted-dark` | `#171226` | dark quiet surface; same rule |
| `--site-foreground-light` | `adjustedColorOn("#1A1626", surfaces)` | body ink, AA on page, card, band and muted |
| `--site-foreground-dark` | `adjustedColorOn("#F6F2FF", surfaces)` | dark body ink |
| `--site-secondary-light` | `adjustedColorOn("#6B6480", surfaces)` | metadata ink |
| `--site-secondary-dark` | `adjustedColorOn("#A79FBF", surfaces)` | dark metadata ink |
| `--site-brand-<theme>` | `adjustedBrandColor(brand, "#FFFFFF" \| "#000000").color` | brand fill (with a custom page: `adjustedColorOn(brand, surfaces)`) |
| `--site-on-brand-<theme>` | `readableOn(fill)` | ink on the brand fill |
| `--site-brand-text-<theme>` | `adjustedBrandColor(…)` over page, band and card | small brand text |
| `--site-band-<theme>` | `brandMix(fill, page, .07)` | the 7 % brand band the sections alternate with, materialised as sRGB |
| `--site-accent-<theme>` | `adjustedColorOn(accent, surfaces)` (default: the brand fill) | accent fill |
| `--site-on-accent-<theme>` | `readableOn(accentFill)` | ink on the accent |
| `--site-banner-accent-<theme>` | `adjustedBrandColor(accent, brandFill)` (default `readableOn(brandFill)`) | accent on a brand banner |
| `--site-on-banner-accent-<theme>` | `readableOn(bannerAccent)` (default: the brand fill) | ink on the banner accent |
| `--site-ring-<theme>` | `adjustedColorOn(brandFill, surfaces, 3)` | focus ring, 3:1 |

14 roles × 2 themes = 28 generated tokens (the base set without accent or page is 4 roles × 2 = 8: brand, on-brand,
brand-text, band). The accent, page, card, muted, foreground, secondary and ring roles are emitted only once an accent
or a page colour is set; the base object stays byte-identical for existing sites.

**«Tinte suave» section tokens** (`siteTintTokens(brand, accent, background)`, same file, added 2026-11-25 in
`ea5b6c28`). Only tinted sections carry them; the four section backgrounds (normal, tint, brand, image) must never look
alike, even where the normal surface is already the band.

| Token | Value | Usage |
|---|---|---|
| `--site-tint-<theme>` | `brandMix(fill, page, .16)`, raised in `.02` steps up to `.6` until tint/page ≥ 1.1, tint/band ≥ 1.06 and tint/fill ≥ 1.5 | tinted section surface |
| `--site-tint-foreground-<theme>` | `adjustedColorOn(foreground, [tint, card], 4.5)` | body ink on the tint (also AA on cards) |
| `--site-tint-secondary-<theme>` | `adjustedColorOn(secondary, [tint, card], 4.5)` | metadata ink on the tint |
| `--site-tint-brand-text-<theme>` | `adjustedColorOn(brand-text, [tint, card], 4.5)` | brand text on the tint |
| `--site-tint-ring-<theme>` | `adjustedColorOn(ring \|\| fill, [tint], 3)` | focus ring on the tint, 3:1 |

5 roles × 2 themes = 10 tint tokens. Default inks when the base set has no foreground/secondary: `#1A1626` / `#6B6480`
(light), `#F6F2FF` / `#A79FBF` (dark) (`SITE_DEFAULT_INK`).

## Colors — toasts (`frontend/src/components/feedback/app-toaster.module.css`)

Own card on the `Toast` of Base UI (2026-12-27; it was Sileo): `--popover` surface, radius `calc(var(--radius) * 1.8)`,
a hairline of `--foreground` at 9 % and a soft shadow, 23.5 rem wide or the screen less 2 rem.

| Token | Value |
|---|---|
| `--tone` | `--status-success`, `--status-danger` (error), `--status-review` (warning) or `--status-info`; the icon takes it, over a circle of 12 % of it on `--popover` |
| `--pf-toast-lift` | `1rem`; `6.5rem` over the vacancy editor's save bar, `5rem` or `6.75rem` over the apply bar of a vacancy below `lg`, `9.5rem` over the candidate profile's save bar on a phone |
| `--pf-toast-bottom`, `--pf-toast-right` | set only while a side panel is open (`use-toast-placement.ts`): beside it, or over its foot |

About a person: their initials (`bg-primary/10`, `text-primary-text`) with the type as a solid badge of `--tone`. Toasts
use `z-index: 100` (above modal backdrops, `z-50`), sit at the bottom right, newest at the bottom, up to three, all open.

## Colors — public pages and theme chrome (`frontend/src/app/globals.css`)

Recipes over existing tokens (no new hue) for the public vacancy detail, the wordmark and the theme control.

| Token | Value | Usage |
|---|---|---|
| `--pf-fade-start` | `0px` | `@property` (`<length>`, not inherited): left edge fade of `.pf-job-section-nav`, animated to `48px` by scroll |
| `--pf-fade-end` | `0px` | `@property`: right edge fade; `48px` with padding-inline-end `48px` where scroll timelines are unsupported |

- `.pf-public-accent` and `.pf-public-title:hover`: text in `--brand-decorative-strong` (`--primary` is a fill,
  3.72:1 on the dark page, not a text colour).
- `.pf-job-section-nav` (public vacancy detail anchors, not tabs): flex, `gap: 28px`, sideways scroll, 1 px `--border`
  base rule kept unfaded by a second mask layer; links 14/500 `--muted-foreground`, min height 40 px,
  `padding-bottom: 18px`, 2 px transparent bottom border; hover and the `:target` section in `--brand-decorative-strong`
  with a `--primary` underline; focus `outline: 2px solid var(--ring)`, offset `-2px`.
- `.pf-job-description`: blocks 20 px apart, bullets replaced by a muted «✓» with `padding-left: 28px`, list gap 12 px.
- Wordmark: `.brand-mark-light` / `.brand-mark-dark`, swapped by `.dark` or, with no `data-theme`, by
  `prefers-color-scheme: dark`.
- Theme toggle `[data-pf-theme-toggle]`: icons `.pf-icon-sun` (shown when `data-theme="dark"`), `.pf-icon-moon`
  (`data-theme="light"`), `.pf-icon-system` (no `data-theme`); CSS, not React state, picks the icon.
- Ambient helpers: `.pf-top-glow` = `radial-gradient(56% 44% at 50% -6%, --primary at --pf-glow-alpha×100 %, …×23 % at
  46 %, transparent 72 %)`; `.pf-dot-grid` = 1 px `--primary` dots at `--pf-grid-dot-alpha`, `34px` grid, masked by
  `radial-gradient(74% 56% at 50% 0%, … 28%, transparent 78%)`. Both static.

## Presupuesto de color (sitio de marketing)

Adopted 2026-12-15 (`odd/tasks/static-marketing-site.md` L32: the user found the `/talento` closing «saturado de morado,
verde, azul […] en TODOOS lados» and asked for balance). Refined 2026-12-15 (L34: the first pass left mocks and icons
«en blanco y negro»): colour is placed with intent, never pure grayscale. Approved on `/talento` (L36) and rolled out
as the site default (L37): every page, the shared header, footer and mobile menu; no per-page opt-in. Implementation:
`marketing/src/styles/tokens.css` (`--pf-tint`, `--pf-tonal-fill`, `--pf-tonal-glyph`, `--pf-pending`,
`--pf-avatar`, `--pf-avatar-success`; `--pf-cyan` and `--pf-grass` keep their hue for «current» and «success» only),
`primitives.css`, the components, and `STATE` in `marketing/src/lib/stage.ts` for node dots and mock people; guarded
site-wide by `marketing/src/lib/palette.test.ts`. The header's current-path tag («SIN REGISTRO» / «CON TU CUENTA») is
a tinted neutral; its primary CTA stays violet. Mocks carry no visible illustrative tag or caption (L36–L37); their
accessible labels say they are examples.

1. **Neutrales teñidos (nunca gris puro).** Text, labels and eyebrows, counts, connectors, rails, borders and chips use
   neutrals that lean toward the brand violet at low chroma (`--pf-tint`, `--pf-muted`, `--pf-line`); no pure gray or
   white-alpha gray in mocks and icons.
2. **Violet** (`--pf-brand`, `--pf-text-brand`) for: the brand (logo); the one primary action per view (`.btn-primary`);
   at most one highlighted phrase per page (the hero H1), in solid violet; meaningful values and states: progress bars,
   «on / protected» toggles, the «$0» value (solid, no gradient, no glow). **Violet tonal** (soft violet fill + violet
   glyph, `--pf-tonal-fill` / `--pf-tonal-glyph`) for list checks (hero fine print, closing proofs), the
   alternative-path icon, the shield, PDF badges, small chip icons and the network icons.
3. **State in product mocks**, the same on every mock (hero stage, «Así de simple», closing step track): done = violet
   solid; current = cyan (one element per mock: border, dot and count, no glow); pending = violet tonal (low-alpha
   violet); a real completed / success item may be green (the preview's done checks and «Listo» chip).
4. **The hero aurora is the main light source.** The only other gradient allowed is one soft, static, low-intensity
   violet wash in a corner of the closing card. No glows or coloured shadows on cards, buttons, nodes or borders; no
   gradient borders, gradient rails or gradient text; no second aurora layer (`.aurora-still`, `.glow-purple` off). The
   closing CTA box keeps a low-alpha violet border.
5. **Cyan only for «current / live»** (rule 3), never as decoration (icons, labels, connectors, dashes).
6. **Green only for real success inside a mock**, never for marketing checks or proof points (those are violet tonal).
7. **No magenta. No decorative loops** (no pulsing dashes or glows).
8. **Per viewport, few coloured focal points**: the aurora and the primary CTA lead; mock states and tonal icons stay
   small and low-alpha so they read as information, not decoration.

Contrast stays WCAG AA (text ≥ 4.5:1, large ≥ 3:1, axe clean in both themes). Sources: strictthemes.com
(`/guides/ai-slop-ui-tells`: purple-blue gradient headlines, glow borders and rainbow status dots as «AI slop» tells),
communicode.com on AI web design, Y Combinator «How to avoid AI design slop»; Stripe / Linear / Vercel (monochrome base,
one accent used sparingly); 60-30-10 with one accent and a second colour only for a distinct job (skills.sh
`taste-color`, vetd.dev «one accent color»).

## Typography (`frontend/src/app/globals.css` `@theme inline`, `frontend/src/components/ui/**`)

- Family: Geist (variable, weights 100–900, OFL) through `--font-sans`, self-hosted from
  `frontend/src/app/fonts/geist-variable.woff2` by `next/font/local` in `app/layout.tsx` (license
  `frontend/src/app/fonts/Geist-OFL.txt`); it is the only app face and `--font-heading` resolves to it too. Adopted
  2026-12-19 (`odd/tasks/ui-audit-fixes.md` S3, ported from the unpushed `feat/geist-typography`). Canvas fallback: system
  UI stack.
- One typeface for site and app: the marketing site (`marketing/src/styles/fonts.css`) registers the **same files**
  (`marketing/src/assets/fonts/geist-variable.woff2`, `geist-mono-variable.woff2`, byte-identical, guarded by
  `frontend/src/app/layout.test.tsx`) with the same `font-weight: 100 900` axis; neither side sets
  `font-feature-settings`, so both render Geist's defaults.
- Mono: Geist Mono (variable, same release and license) through `--font-mono`, from
  `frontend/src/app/fonts/geist-mono-variable.woff2`, not preloaded (it downloads only where `font-mono` renders); used for
  eyebrows (public board hero, board footer headings, phone menu groups, `AuthHeading`), IPs, event codes, ids and metadata
  keys (audit log), the verification `CodeInput` and chart tooltip values. System monospace is the fallback.
- Roles in `components/ui` (Tailwind sizes): `Card`, `Dialog`, `Sheet`, `Popover` titles `text-base` (16) 500; `AlertDialog`
  and `Empty` titles `text-lg` (18) 500 (`Empty`: `tracking-tight`); body `text-sm` (14); `Label`, `Button`, `Tabs`
  trigger, `Progress` label `text-sm` 500; `Badge` and `Tooltip` `text-xs` (12) (badge 500); `Input` `text-base` (16) below
  `md`, `md:text-sm` (14) from `md`; `Progress` value `text-sm` muted `tabular-nums`; dropdown group labels `text-xs`
  muted; `Table` text `text-sm`, header 500.
- Feedback and choice roles (2026-12-13): `StateCard` title 20/600 (`text-xl font-semibold`), `SectionEmpty` title
  16/600, `Empty` description `text-sm/relaxed`; `ChoiceList` legend and row title 14/500 (20 px line), description and
  meta 12/16 muted; `FileField` label 14/500, chosen file name 14/600, meta and hint 12 muted, extension tile 12/600;
  `ActionStatus` 14 with a 16 px icon; public section nav 14/500 (`.pf-job-section-nav a`).
- Pipeline scale (`docs/frontend-ui-design-rules.md` §14.3): page title 20/600, card name 14/500 (2 lines),
  card metadata 12/400 muted, column counters 11.
- Company overview scale: «Dashboards and metrics» rule 10 (page title 24/600, `text-2xl`).
- Candidate workspace scale: «Espacio del candidato» below (page title 24/32, 28/36 from `sm`).

## Spacing (`frontend/src/app/globals.css`, `frontend/src/components/ui/**`)

`globals.css` declares no spacing token: spacing is Tailwind's 4 px step (`--spacing(n)` = n × 4 px). Recipes found in
`components/ui`:

| Where | Value | Source |
|---|---|---|
| Card inner spacing (`--card-spacing`) | 20 px (`size="sm"`: 16 px); vertical padding and gap between card parts | `card.tsx` |
| Dialog / AlertDialog | `p-6` (24), `gap-6` (24); footer `gap-2`, stacked reverse below `sm` | `dialog.tsx`, `alert-dialog.tsx` |
| Sheet | header `p-6`, `gap-1.5`; footer `px-6 py-3`, `gap-2`; floating inset `--sheet-inset` 8 px (16 px from `md`) | `sheet.tsx` |
| Popover | `p-4` (16), `gap-4`, width `w-72` (288 px) | `popover.tsx` |
| Dropdown menu | content `p-1`; item `px-2 py-1.5`, `gap-2`, min height 28 px | `dropdown-menu.tsx` |
| Item | default `px-4 py-3.5` `gap-3.5`; `sm` `px-3.5 py-3`; `xs` `px-2.5 py-2` `gap-2` | `item.tsx` |
| Field | field `gap-3`, field group `gap-6` (checkbox group `gap-3`), content `gap-1` | `field.tsx` |
| Empty | `p-12`, `gap-4`; header `gap-2`, `max-w-sm` | `empty.tsx` |
| Table | header cell `h-10 px-2`; body cell `p-2` | `table.tsx` |
| Chart / dashboard rhythm | see «Dashboards and metrics» rule 3 (card 24 px, gaps 24 / 40 px) | carried over |

## Radius (`frontend/src/app/globals.css`)

`--radius: 0.625rem`; sm ×0.6, md ×0.8, lg ×1, xl ×1.4, 2xl ×1.8, 3xl ×2.2, 4xl ×2.6
(6 · 8 · 10 · 14 · 18 · 22 · 26 px).

| Token | Value | px |
|---|---|---|
| `--radius` | `0.625rem` | 10 (`:root`) |
| `--radius-sm` | `calc(var(--radius) * 0.6)` | 6 |
| `--radius-md` | `calc(var(--radius) * 0.8)` | 8 |
| `--radius-lg` | `var(--radius)` | 10 |
| `--radius-xl` | `calc(var(--radius) * 1.4)` | 14 |
| `--radius-2xl` | `calc(var(--radius) * 1.8)` | 18 |
| `--radius-3xl` | `calc(var(--radius) * 2.2)` | 22 |
| `--radius-4xl` | `calc(var(--radius) * 2.6)` | 26 |

| Element | Radius | Source |
|---|---|---|
| Card (shared, every product card, tile, section card and the dark hero) | `rounded-[min(var(--radius-4xl),24px)]` = **24 px** | `components/ui/card.tsx`, `features/company-metrics/sections/summary-strip.tsx` `CARD`, `features/candidate/saved/queue.tsx` `CARD` |
| Dashboard inset panel | `rounded-3xl` = 22 px | `components/dashboard-frame/frame-classes.ts` |
| Button, input, input group | `rounded-2xl` = 18 px | `components/ui/button.tsx`, `input.tsx`, `input-group.tsx` |
| Segmented control, list row, company logo tile 48 px, empty-state icon tile | `rounded-xl` = 14 px | `toggle-group.tsx`, `saved/queue.tsx`, `PublicCompanyAvatar.tsx`, `empty.tsx` |
| Pipeline candidate card (`.pf-candidate-card`) | `var(--radius-xl)` = 14 px | `globals.css` |
| Public vacancy card, public detail and action cards (`/vacantes`, `/vacantes/[id]`) | `rounded-[18px]` = **18 px**, `--card-spacing` 24 px, footer rail `bg-muted/40` with `border-t` | `features/jobs/components/public-vacancy-layout.ts` |
| Badge | `rounded-md` = 8 px | `components/ui/badge.tsx` |
| Chip (reason, section, salary) | `rounded-full` | `saved/queue.tsx`, `candidate-dashboard-overview.tsx` |
| Removable filter chip (may wrap over several lines) | `rounded-xl` = 14 px, 40 px high at least | `features/audit-log/audit-filters.tsx` `FilterChip` |
| Dialog, AlertDialog | `rounded-[min(var(--radius-4xl),24px)]` = 24 px | `dialog.tsx`, `alert-dialog.tsx` |
| Popover | `rounded-3xl` = 22 px | `popover.tsx` |
| Dropdown / select content, sheet (floating) | `rounded-2xl` = 18 px | `dropdown-menu.tsx`, `select.tsx`, `sheet.tsx` |
| Dropdown item, tooltip | `rounded-xl` = 14 px | `dropdown-menu.tsx`, `tooltip.tsx` |
| Select trigger, textarea, item, progress track, skeleton | `rounded-2xl` = 18 px | `select.tsx`, `textarea.tsx`, `item.tsx`, `progress.tsx`, `skeleton.tsx` |
| Tabs list | `rounded-xl` = 14 px; trigger `rounded-lg` = 10 px | `tabs.tsx` |
| Empty (dashed frame) | `rounded-3xl` = 22 px; icon tile `rounded-xl` | `empty.tsx` |
| Checkbox | 5 px; switch, avatar `rounded-full` | `checkbox.tsx`, `switch.tsx`, `avatar.tsx` |
| Choice list frame, file field zone and chosen-file card | `rounded-2xl` = 18 px | `choice-list.tsx`, `file-field.tsx` |
| Choice mark | single `rounded-full`; multiple `rounded-[7px]` = 7 px | `choice-list.tsx` |
| File glyph tile 40 px, file extension tile 48 px | `rounded-xl` = 14 px | `file-field.tsx` |

The 14 px card corner in older artboards (`calc(var(--radius)*1.4)`) is the pipeline card, not the shared card. The
public catalog deliberately keeps 18 px vacancy cards (S5 of `odd/tasks/vacantes-redesign.md`: «lo único que me gusta,
son las cards»); the 24 px shell cards that sat next to them on `/vacantes` (search card, «Filtros» card) disappear in
the redesign, so the page no longer mixes the two radii (audit problem 14).

## Shadows

- Shared card (`components/ui/card.tsx`): Tailwind `shadow-sm` plus `ring-1 ring-foreground/5`
  (`dark:ring-foreground/10`). Tiles, section cards and list cards use the same pair.
- Dashboard inset panel: `shadow-md` plus `ring-1 ring-primary/15`.
- Tinted cards («Siguiente paso», first-use empty state): `0 0 0 1px color-mix(in srgb, var(--primary) 14–16%,
  var(--border))` plus the glow `0 10px 24px -18px color-mix(in srgb, var(--primary) 55%, transparent)`
  (`features/candidate/dashboard/dashboard.module.css` `.next`, `features/candidate/saved/saved.module.css` `.empty`).
- Dialog / AlertDialog: `shadow-xl` plus `ring-1 ring-foreground/5` (`dark:ring-foreground/10`) on `--popover`; scrim
  `bg-black/30` with `backdrop-blur-sm` (`dialog.tsx`, `alert-dialog.tsx`).
- Popover, dropdown and select content: `shadow-lg` plus `ring-1 ring-foreground/5` on `--popover`; tooltip has none
  (`popover.tsx`, `dropdown-menu.tsx`, `select.tsx`, `tooltip.tsx`).
- Sheet: floating presentation `shadow-lg` with `border border-border/60`; edge presentation `shadow-xl`
  (`sheet.tsx`).
- Dark surface: see «Superficie oscura (hero)».
- Pipeline candidate card (`globals.css` `.pf-candidate-card`): `0 2px 3px color-mix(in srgb, var(--foreground) 4%, transparent), 0 0 0 1px color-mix(in srgb, var(--border) 50%, transparent)`;
  hover (only with `hover: hover`) `0 4px 8px … 8%`, ring `… 70%`.
- Choice list frame and file field (`choice-list.tsx`, `file-field.tsx`): no shadow, a 1 px ring `0 0 0 1px var(--border)`;
  error `0 0 0 1.5px var(--destructive)`; file drag-over `0 0 0 2px var(--selection)`; empty choice mark
  `inset 0 0 0 1.5px var(--control-edge)` (disabled `var(--border)`).
- Toast: `0 0 0 1px` of `--foreground` at 9 %, `0 1px 2px` and `0 14px 36px -10px` of `#1A1626` at 8 % and 26 % (`app-toaster.module.css`).

| Token | Value | Usage |
|---|---|---|
| `--brand-header-shadow` | `0 0 0 1px color-mix(in srgb, var(--primary) 16%, var(--border)), 0 10px 24px -18px color-mix(in srgb, var(--primary) 55%, transparent)` | light: the tinted-card ring + glow of `pf-brand-surface` (`globals.css` «Brand purple role ladder») |
| `--brand-header-shadow` (dark) | `0 0 0 1px color-mix(in srgb, var(--primary) 34%, var(--border))` | dark: a stronger ring, no glow (`.dark` and the `prefers-color-scheme: dark` block) |

## Motion

Sources: `frontend/src/app/globals.css` and `frontend/src/components/ui/**`; the candidate entrance is carried over from
«Espacio del candidato» rule 10 (`features/candidate/dashboard/dashboard.module.css`, `saved.module.css`).

| Where | Duration | Easing | Source |
|---|---|---|---|
| Dialog, AlertDialog, Popover, Dropdown, Select content | `duration-100`, `fade-in-0` + `zoom-in-95` (popover and menus also `slide-in-from-<side>-2`) | Tailwind default | `dialog.tsx`, `alert-dialog.tsx`, `popover.tsx`, `dropdown-menu.tsx`, `select.tsx` |
| Sheet panel | 200 ms, slide 2.5 rem + fade | `ease-in-out` | `sheet.tsx` |
| Sheet scrim | 150 ms opacity | default | `sheet.tsx` |
| Drawer scrim | 450 ms (ending: `calc(var(--drawer-swipe-strength)*400ms)`) | `cubic-bezier(0.32,0.72,0,1)` | `drawer.tsx` |
| Drawer content | 300 ms opacity | `cubic-bezier(0.45,1.005,0,1.005)` | `drawer.tsx` |
| Input | `transition-[color,box-shadow] duration-200` | default | `input.tsx` |
| Button, Badge, Progress indicator | `transition-all` (no duration set) | default | `button.tsx`, `badge.tsx`, `progress.tsx` |
| Switch | `transition-colors`, `motion-reduce:transition-none` | default | `switch.tsx` |
| Skeleton / Spinner | `animate-pulse` / `animate-spin` | — | `skeleton.tsx`, `spinner.tsx` |
| Pipeline card shadow | `transition: box-shadow 150ms` | default | `globals.css` `.pf-candidate-card` |
| Live-filter bar `pf-progress-slide` | `1.1s` infinite, `translateX(-100%)` → `translateX(250%)` | `ease-in-out` | `globals.css` `.pf-progress-bar` |
| Section nav edge fade `pf-scroll-edge-fade` | scroll-linked (`animation-timeline: scroll(self inline)`), fades 0 → 48 px | `linear both` | `globals.css` `.pf-job-section-nav` |
| Theme reveal | `var(--pf-theme-vt-duration)` on `::view-transition-group(root)`, set by the toggle; root cross-fade off, new root clipped from `var(--pf-theme-vt-clip-from)` | set by the control | `globals.css` `html[data-pf-theme-vt="active"]` |
| Candidate entrance `rise` | 320 ms, `translateY(6px)` → 0 + fade; stagger 40 ms, at most 4 cards; content after 600 ms only fades (150 ms) | `cubic-bezier(0.22, 1, 0.36, 1)` | carried over, «Espacio del candidato» 10 |
| Hover, chevron, row colour | 150 ms | default | carried over, «Espacio del candidato» 4 and 10 |

**Reduced motion** (`globals.css`): under `prefers-reduced-motion: reduce` every element gets `animation-duration:
0.01ms`, `animation-iteration-count: 1` and `transition-duration: 0.01ms` (all `!important`); states (focus, hover
colours, open/closed) stay. The live-filter bar becomes a static bar. The one exception is the scroll-linked section-nav
fade, which restores `animation-duration: auto` because it is not motion. Toasts keep
their place and only appear and go. Choice rows and switches add `motion-reduce:transition-none`; the candidate entrance
runs only inside `prefers-reduced-motion: no-preference`.

### Movement: how PeopleFlow moves (binding since 2027-01-02, `odd/tasks/motion.md`)

Every movement has **one** of these reasons. Without one, it does not move.

| Reason | What does it | Shared piece (`components/motion/`) |
| --- | --- | --- |
| Answer to the touch | buttons sink a little; a slow link says it is on its way; the drawing of a dock grows near the mouse, never its name | `button.tsx`, `pending.tsx`, `magnify.ts` |
| Say where something comes from | the name of a card travels to the view it opens; lists grow from their button | `travel.tsx` (`data-travel`, `Arriving`), `motion.css` |
| Make a change legible | the mark of what is chosen travels; one view turns into the next; a figure goes up or down; who changes column flies to its place | `mark.tsx`, `crossfade.ts`, `count.tsx`, `settle.ts` |
| Avoid a jump | a list settles when its order changes; something opens in its place; what was known stays while it is read again | `settle.ts` (`data-settle`), `unfold.tsx` |

- **Nothing waits for a movement.** The thing is usable at once, and a second click cuts short the first. Two quick changes keep their order.
- Under 300 ms; side panels 300 ms; a chart or a bar draws itself once, 560 ms at most. What leaves is faster than what arrives.
- What is done a hundred times a day barely moves (pages fade in 200 ms, they do not slide). What is started with the keyboard does not move.
- Only `transform` and `opacity`, except the mark and what unfolds. No animation library.
- With reduced motion everything is simply in its place.
- Bars of a report carry `pf-fill`; those of the dashboard, seen all day, stay still.
- What is behind a window or a panel is blurred: no other thing is blurred, and nothing glows.

## v0 reference prototypes (`docs/design/v0/reference-*/app/globals.css`)

Three stylesheets of v0 prototypes kept as **reference only**: they are what a screen was redesigned from, not product
tokens. Product code uses `frontend/src/app/globals.css`; where a reference value differs (hex violet `#7835db`,
fixed radii, `--ring: var(--primary)`), the product token wins and the difference is not a new token.

**`docs/design/v0/reference-lqiGtbQJqJc/app/globals.css`** (pipeline board polish, `odd/tasks/ui-polish.md`). Its
`:root` and `.dark` values equal the product tokens of the same name (background, foreground, card, popover, primary,
primary-foreground, secondary, muted, accent, muted-foreground, border, input, destructive, the four `--status-*`,
`--radius: .625rem`), so they are not repeated here. Its extras: `--color-ring: var(--primary)`; focus
`outline-2 outline-offset-2 outline-primary` on buttons; the same `.stage-*` recipe as the product; candidate card shadow
equal to `.pf-candidate-card`; sheet scrim `color-mix(in srgb, var(--foreground) 8%, transparent)` without blur;
dropdown items min height 40 px; body 14 px `antialiased`.

**`docs/design/v0/reference-ckk9xqMLQUp/app/globals.css`** (vacancy form redesign, `odd/tasks/vacancy-form-redesign-ui.md`).
Font `var(--font-inter)`; radii `--radius-sm: .375rem`, `--radius-md: .5rem`, `--radius-lg: .625rem`, `--radius-xl: .875rem`,
`--radius-2xl: 1rem`.

| Token | Light | Dark |
|---|---|---|
| `--background` | `#f8f9fb` | `#151419` |
| `--foreground` | `#26232d` | `#eeedf2` |
| `--card` | `#ffffff` | `#1d1c23` |
| `--primary` | `#7835db` | `#b28af0` |
| `--primary-foreground` | `#ffffff` | `#21132f` |
| `--muted` | `#f1f2f5` | `#28262f` |
| `--muted-foreground` | `#706b7a` | `#a29cac` |
| `--accent` | `#f2ecfc` | `#332641` |
| `--border` | `#e9e7ed` | `#333039` |
| `--input` | `#dfdce5` | `#45404d` |
| `--destructive` | `#c84454` | `#ef8894` |
| `--radius` | `.625rem` | — |

Recipes: buttons min height 40 px (icon-only also min width 40 px); input, select trigger, input group and combobox
chips min height 42 px; select and combobox items 40 px; card spacing 24 px (20 px below 640 px); field label 500;
badge 12 px; two-column form grid, `gap: 20px`, one column below 640 px; rich text 14/1.7, paragraphs 12 px apart, links
underlined in `--primary`; `.section-enter` 0.22 s `ease-out` from `translateY(4px)`, none with reduced motion.

**`docs/design/v0/reference-qqPqctX1XRU/app/globals.css`** (pipeline filter bar, `odd/tasks/pipeline-filter-bar-ui.md`).
Font `var(--font-geist)`; radii `--radius-sm: 6px`, `--radius-md: 8px`, `--radius-lg: 12px`, `--radius-xl: 16px`.

| Token | Light | Dark |
|---|---|---|
| `--background` | `#f8f7fc` | `#191620` |
| `--foreground` | `#252032` | `#eeeaf5` |
| `--card` | `#fff` | `#25212f` |
| `--primary` | `#7835db` | `#b28af0` |
| `--muted-foreground` | `#797186` | `#aaa1ba` |
| `--secondary` | `color-mix(in srgb,var(--primary) 6%,var(--card))` | `color-mix(in srgb,var(--primary) 8%,var(--card))` |
| `--border` | `color-mix(in srgb,var(--primary) 12%,var(--card))` | `color-mix(in srgb,var(--primary) 18%,var(--card))` |

Recipes: focus `outline: 2px solid var(--primary)`, offset 3 px (toolbar buttons 2 px); filter toolbar 1 px border,
12 px radius, `--card`, `padding: 10px 12px`, min height 58 px; filter chips 7 px radius on `--background` with a
1 px border, 28 × 32 px remove button; «más filtros» button 34 px, 7 px radius, on `--secondary` with `--primary` text; results line
50 px, 12 px muted with a 5 px `--primary` dot; kanban columns 13 px radius, `color-mix(… --primary 3%, --background)`;
reduced motion collapses animation and transition to `.01ms`.

## Component rules

- **Badge** (`frontend/src/components/ui/badge.tsx`): h-5, radius-md, 12/500, px-2, 12 px icons. Variants: `default`
  (primary fill), `secondary`, `outline`, `ghost`, `link`, and the semantic ones that paint text and a 40 % border with
  the token over a 10 % fill of the same token: `info`, `review`, `success`, `danger` (`destructive` is the same
  recipe on `--status-danger`), `accent` (primary/40 border, primary/12 fill, text `--foreground`) and `neutral` (muted
  fill, muted-foreground text, border). `dot` adds a 6 px leading dot in `currentColor`. Never status by colour alone:
  the label always says the state. The badge `link` variant is `text-primary` (not `--primary-text`): do not use it on
  dark surfaces for text; prefer a `Button variant="link"`. Focus `ring-[3px] ring-ring/50`; as a link, the tones
  darken their fill to 20 % on hover.
- **Stage tints** (`globals.css` «Pipeline presentation»): `--stage` per kind (neutral = muted-foreground, info,
  review, process = primary, success, danger); column `color-mix(--stage 4%, --background)`, heading/badge
  `color-mix(--stage 10%, --card)` with `--stage` text, dot `--stage`; a `.stage-badge` has a transparent border; the
  heading's `.stage-count` sits on `color-mix(in oklch, var(--card) 60%, transparent)`, 11 px, `padding-inline: 0.375rem`.
  Board helpers: `.pf-board-coverage` progress track 4 px `--border` with a `--status-success` indicator; `.pf-card-error`
  status line 12 px, gap 6 px; board scroll `scroll-snap-type: x proximity`, column and sheet scroll
  `overscroll-behavior: contain`.
- **Candidate card** (§14.3): `Card size="sm"`, radius-xl, p-3, gap-3, avatar 32 (secondary fill, 12/500 initials),
  name 14/500 with tooltip, metadata lines with 14px icons, `Separator`, file row (icon + truncated name), drag handle
  40px revealed on hover/focus. Menu: allowed stages → «Ver ficha» → «Descartar».
- **Button** (`components/ui/button.tsx`): `rounded-2xl` (18 px, not a full pill), 14/500, 16 px icons, disabled
  `opacity-50`, `active` nudges 1 px down, focus `ring-3 ring-ring/30`. Sizes `default` `h-8 px-3`, `xs` h-6, `sm` h-7,
  `lg` h-9 px-4, icons `icon` size-8, `icon-xs` 6, `icon-sm` 7, `icon-lg` 9; product call sites set `min-h-10` (40 px)
  and `min-h-11` (44 px) for the main action of a card or any button below `sm`. Variants `default` (primary,
  hover 12 % darker, never lighter: white text needs 4.5:1), `outline` (border, `--background` fill), `secondary`, `ghost` (muted-foreground text for header
  and card-head links), `destructive` (`destructive/10` fill, destructive text), `link` (text `--primary-text`, never `--primary`: dark
  `--primary` is a 3.7:1 fill, light `--primary` is 4.6:1 on the brand tints; underline on hover, and a link inside running text is underlined at rest).
- **Input / textarea / select / input group** (`input.tsx`, `textarea.tsx`, `select.tsx`, `input-group.tsx`):
  `rounded-2xl`, fill `bg-input/50`, no border at rest, `ring-3 ring-ring/30` on focus, `aria-invalid` paints
  `border-destructive` + `ring-destructive/20`; default `h-8`, text 16 below `md` and 14 from `md`; textarea `min-h-16`;
  forms use `min-h-10`; search fields `h-11`.
- **Card** (`card.tsx`): `bg-card`, 24 px radius, `shadow-sm ring-1 ring-foreground/5` (dark `/10`), body 14,
  `--card-spacing` 20 px (`size="sm"` 16 px) for the vertical padding, the gap between parts and the side padding of
  header, content and footer. Header is a grid: title 16/500 (`font-heading`), description 14 muted, an optional
  `CardAction` top right spanning both rows; a header with `border-b` (or footer with `border-t`) adds the card spacing
  inside the rule. A first-child image drops the top padding and takes the card's top corners.
- **Field** (`field.tsx`): vertical field `gap-3`; group `gap-6` (nested groups `gap-4`); label 14/500 with `gap-2`;
  description 14 muted, links underlined; an invalid field (`data-invalid`) turns its text **`--status-danger`** (since
  `4f1702b3`, 2026-11-24; previously `--destructive`); `FieldError` is 14 `--destructive` with `role="alert"` and lists
  several messages as bullets; legend 16/500 (`label` variant 14), `mb-3`; orientations `vertical`, `horizontal`,
  `responsive` (row from the field group's `@md`). A `FieldLabel` wrapping a field becomes a choice card: `rounded-2xl`,
  1 px border, `p-4`, hover `bg-input/40`, checked `bg-input/30`, focus `border-ring ring-3 ring-ring/50`. Disabled
  dims the label to 50 %.
- **Dialog** (`dialog.tsx`): centred, `max-w-[calc(100%-2rem)]`, `sm:max-w-md` (448 px), `--popover`, 24 px radius, `p-6
  gap-6`; close button 40 px `bg-secondary` top right with `sr-only` «Cerrar»; footer reversed column below `sm`, row
  right-aligned from `sm`. Title 16/500.
- **AlertDialog** (`alert-dialog.tsx`): same surface, `max-w-xs`, `sm:max-w-md`; title 18/500; optional 64 px round
  media; the `sm` size makes the footer a two-column grid. Use for destructive confirmations.
- **Sheet** (`sheet.tsx`): right/left/top/bottom, default floating presentation (`rounded-2xl`, 8 px inset, 16 px from
  `md`, width 3/4, `sm:max-w-sm` = 384 px, max height the dynamic viewport minus the insets); `bg-popover`; header
  `p-6`, footer `px-6 py-3`; title 16/500; description 14 muted; 40 px close button; slides 2.5 rem and fades in
  200 ms. `edge` presentation is full-bleed (mobile navigation). **Drawer** (`drawer.tsx`) is the swipe-to-dismiss bottom
  sheet (scrim `bg-black/30`, header `p-4`, footer `p-4 pt-0`).
- **Popover** (`popover.tsx`): 288 px, `p-4 gap-4`, 22 px radius, title 16/500, description muted. **Tooltip**: `bg-foreground
  text-background`, 12 px, `rounded-xl`, `px-3 py-1.5`, max 320 px. **Exception:** the audit log's filter panels are 360–460 px wide
  (see «Audit log: documented exceptions»).
- **Dropdown menu** (`dropdown-menu.tsx`): `rounded-2xl p-1`, items `rounded-xl`, 14 px, focus `bg-accent`, destructive
  items in `--destructive`, separators `bg-border/50`, labels 12 muted. A ⋯ menu behind a 40 px icon-only trigger holds
  actions only (no explanatory text); its content is `w-auto` (not the trigger's width) and items `whitespace-nowrap`, so
  every item (icon + label) stays on one line. The vacancy header's actions (editar, página pública, compartir) live in one
  such ⋯ menu («Acciones de la publicación») at the identity row's right end, never as a row of buttons.
- **Share menu** (`frontend/src/features/jobs/components/share-menu.tsx`, `share-links.ts`): one `DropdownMenu` behind a «Compartir …» button (detail card: ghost, `min-h-11`, full width, copy outcome in a visible `role="status"` line below; headers: icon-only 40 px with the label as its accessible name, outcome as toast + `sr-only` status; inside another menu — the vacancy list row, the vacancy header's ⋯ — it is the «Compartir» submenu (`ShareSubmenu`), outcome as toast, plus the host's `sr-only` status in the header). Items `min-h-10`: **Copiar enlace**, **WhatsApp** (`https://wa.me/?text=<título — empresa — url>`), **Correo** (`mailto:?subject=&body=`), **LinkedIn** (`/sharing/share-offsite/?url=`), and **Más opciones…** only where `navigator.share` exists. External links open in a new tab with `rel="noopener noreferrer"`. The shared URL is absolute, hash-free and ends in `origen=compartido`. Use the same menu on the public vacancy detail, the careers-site header (live page only, never the editor preview) and the employer's published public vacancy; never for a private or unpublished one.
- **Tabs** (`tabs.tsx`): default list `h-9 rounded-xl bg-muted p-1`, trigger `rounded-lg px-3` 14/500 in `foreground/70`, the
  active one on `--background` with `shadow-sm` (dark `foreground/10`); counts in a trigger are `rounded-full` badges
  (`h-5 min-w-5 px-1.5`, no border, `tabular-nums`) on `foreground/[0.06]` in `foreground/75` (dark `foreground/10`), and
  when active `primary/10` with `--primary` text (dark `primary/30` with `--foreground`) (`4f1702b3`); `line` variant:
  transparent list, 2 px `--foreground` underline.
- **Table** (`table.tsx`): `text-sm`; header cells `h-10 px-2` 500, rows `border-b` with `hover:bg-muted/50`, selected
  `bg-muted`, cells `p-2`, no wrapping; wrapper scrolls horizontally. **Exception:** the audit table's cells wrap up to 3 lines
  (see «Audit log: documented exceptions»).
- **Progress** (`progress.tsx`): track `h-2 rounded-2xl bg-muted`, indicator `bg-primary` with `transition-all`;
  label 14/500, value 14 muted `tabular-nums` right-aligned.
- **Switch** (`switch.tsx`): `h-10 w-14 rounded-full p-1`, `bg-primary` on, `bg-input` off. **Checkbox**: 16 px, 5 px
  radius, `bg-input/90`, hit area extended 12 × 8 px. **Avatar** (`avatar.tsx`): 32 px (`sm` 24, `lg` 40), `rounded-full`,
  image `object-cover`, a 1 px `--border` ring drawn by `::after` (`mix-blend-darken`, dark `mix-blend-lighten`);
  fallback `bg-muted` 14 muted (12 at `sm`); `AvatarBadge` bottom right, `bg-primary` with a 2 px `--background` ring
  (8 / 10 / 12 px by size); `AvatarGroup` overlaps `-space-x-2` with 2 px `--background` rings, and its count is a muted
  32 px circle. For a company logo the product uses `PublicCompanyAvatar` (48 px `rounded-xl` tile, see «Espacio del
  candidato» 4), not the round avatar.
- **Item** (`item.tsx`): list item `rounded-2xl`, variants `default` (transparent border), `outline` (`--border`),
  `muted` (`bg-muted/50`); sizes `default`, `sm`, `xs`; media `icon` (16 px) or `image` (40 px `rounded-xl`).
- **Spinner** (`spinner.tsx`): lucide `Loader2` 16 px, `animate-spin`, `role="status"`. **Separator**: 1 px `--border`.
  **Label**: 14/500.
- **Segmented control** (`toggle-group.tsx` `variant="segmented"`): `h-9 rounded-xl bg-muted p-1`, items `rounded-lg px-3`
  14/500 in `foreground/70`, the pressed item on `--background` with `shadow-sm` (dark: `foreground/10`, no shadow). Candidate page headers use it at `h-11` (44 px). Use it for one choice among 2–4
  views or sorts; a count sits after the label in a quiet badge. **Filter variant** (a segmented control that filters a
  list, e.g. Modalidad on `/vacantes`): see «Brand purple» → selected states; the chosen item is a solid
  `--brand-solid` fill with a check, never the `bg-muted`/`--background` swap above, which looks like hover.
- **Skeleton** (`components/ui/skeleton.tsx`): `rounded-2xl bg-muted animate-pulse`.
- **Choice and file controls** (binding since 2026-11-23, S1–S3; artboard `design/choice-and-file-controls/03-lista-con-palomita-y-tarjeta.html`;
  `frontend/src/components/ui/choice-list.tsx`, `frontend/src/components/ui/file-field.tsx`; tokens in «Colors — selection tokens»).
  Never show a bare radio, an option checkbox or a native `<input type="file">` («Browse… No file selected.») to choose something.
  - **Choose one or several options → `ChoiceList`.** Rows of a `divide-y` list in a 18 px frame (`bg-card`, 1 px `--border`), min 56 px
    tall, **the whole row is the target**; title 14/500, optional description / meta 12 muted, optional icon or avatar before the text,
    a 3 px `--selection` bar on the left edge (inset 14 px, `rounded-full`) and `bg-primary/7` when chosen, and a trailing 24 px check
    (circle = single, square 7 px = multiple) that fills with `--selection`. Single = `role="radiogroup"`, arrow keys move and select;
    multiple = checkboxes in a labelled group (Tab and Space). Lists of **3 or more selectable options** in multiple mode start with a
    **«Seleccionar todo»** row (muted fill): indeterminate when some are chosen, with a count («2 de 3 elegidas», announced politely).
    A disabled option stays visible, muted, with its **reason shown in the row** and linked with `aria-describedby`; an error is a
    destructive frame plus a `role="alert"` line (per option or for the group). Keyboard focus is a 2 px `--primary-text` outline
    inside the row, never the bar or the tint, so focus and selection never look alike.
  - **A single on/off setting → `Switch`** (never a lone checkbox).
  - **A styled `Checkbox`** only for **data-table row selection** (16 px, 5 px radius, `bg-input/90` with a `--control-edge` edge,
    40 px hit area, header checkbox indeterminate, chosen row `bg-muted`) and for **consent** («Acepto…»).
  - **Choose a file → `FileField`.** An input-group field (`bg-input/50`, `rounded-2xl`, 56 px) with a file glyph, the prompt («Arrastra un
    archivo o elígelo»; phones «Elige un archivo»), the formats and maximum size as a visible hint, and an outline **«Elegir archivo»**
    button (full width, 44 px on phones). Chosen, it becomes a **document card**: a format-coloured badge, the name (wraps), «PDF · 179 KB»
    and the ghost buttons **«Cambiar»** and **«Quitar»**. The native input stays in the DOM, labelled and described, only visually
    hidden. Dropping a file on the field chooses it (drag-over tints the field and ring in `--selection`). Disabled dims it; an error
    paints the destructive frame and a `role="alert"` message that says what failed and what is allowed. The field never validates:
    the caller checks format and size and passes `error`.
  - **ChoiceList details** (`choice-list.tsx`, re-read 2026-12-13): legend 14/500 with `gap-2.5` above the frame (or `sr-only` with
    `hideLegend`); frame `rounded-2xl bg-card` with a `0 0 0 1px var(--border)` ring, rows separated by `border-border/60`;
    row `min-h-14 px-4 py-2.5 gap-3`, hover `bg-muted/70`, chosen or indeterminate `bg-primary/7`; the bar is `w-[3px]` inset
    `inset-y-3.5`; leading icon 20 px muted, `--primary-text` when chosen; mark 24 px on `--card` with a 1.5 px
    `--control-edge` inset, filled `--selection` with a 14 px check (stroke 3), minus when indeterminate; «Seleccionar todo» row
    `min-h-12 bg-muted/55` with the count 12 muted `tabular-nums` and a polite `sr-only` status; disabled row `bg-muted`, title
    400 muted, a 12 px lock before the reason; errors in **`--status-danger`** text (row: 12 px with a 12 px alert icon; group:
    14 px with a 16 px icon) and a `0 0 0 1.5px var(--destructive)` frame.
  - **FileField details** (`file-field.tsx`): label 14/500, `gap-2`; empty zone `min-h-14 p-2 gap-3 rounded-2xl bg-input/50`
    with a 40 px `rounded-xl` glyph tile on `--card` (1 px `--border` ring), prompt 14/500, hint 12 muted, outline «Elegir
    archivo» `min-h-10` (44 px and full row below `sm`); drag-over `bg-primary/9`, the tile turns `--selection` with an upload
    cloud and the prompt reads «Suelta el archivo para elegirlo»; error `bg-destructive/6` plus the destructive frame and an
    alert glyph; disabled `opacity-60`. Chosen card `p-4 gap-3.5` on `--card`: 48 px `rounded-xl` extension tile (`bg-muted`,
    12/600 muted, up to 4 letters), name 14/600 (wraps anywhere), meta 12 muted («PDF · 179 KB», MB with a decimal comma),
    ghost «Cambiar» and «Quitar» (`min-h-10`, 44 px and equal width below `sm`; «Quitar» in `--status-danger`, hover
    `status-danger/10`); after «Quitar» focus returns to «Elegir archivo». The error line is 14 px `--status-danger` with a
    16 px icon.
- **Action status** (`frontend/src/components/feedback/action-status.tsx`, rules §12). The result of an action is a line
  in a slot reserved **before** any result (`ActionStatusSlot`, `min-h-10`, items centred), so a status that appears or
  changes never moves the action. `ActionStatus`: `role="status"`, 14 px, `gap-2`, wraps, a 16 px icon plus the text and
  an optional inline action; tones `success` (`CircleCheck`, `--status-success`), `error` (`CircleAlert`,
  `--status-danger`), `warning` (`TriangleAlert`, `--status-review`), `info` (`Info`, `--status-info`). `ActionBar` is the
  compact footer row: actions right (`flex-wrap justify-end gap-2`, first in the DOM for reading order), the status slot
  left (`order-first flex-1`), `items-start gap-3` so a wrapping status never shifts the buttons.
- **Targets** ≥ 40px for independent controls; semantic tokens only, no raw colors in product code (§3).

## Brand violet (one value for site and app · adopted 2026-12-19 · `odd/tasks/ui-audit-fixes.md` S3, L1)

The marketing site and the app share **one** brand violet, `#9336EA` (marketing `--pf-brand: 147 54 234`; app
`--primary`), in **both** themes: the primary CTA looks the same on staging.peopleflow.tech and on `/vacantes`, and dark
mode is never a deeper, dimmer fill (before: app light `#7008E7`, app dark `#5D0EC0`, audit `design/ui-audit/unslop`
C1). Only tokens carry it; no component holds the hex.

| Step | Token (app `globals.css` · marketing `tokens.css`) | Light | Dark | Contrast |
|---|---|---|---|---|
| Fill | `--primary` · `--primary` = `rgb(var(--pf-brand))`, `.btn-primary` | `#9336EA` | `#9336EA` | `#FFFFFF` on it **5.31:1**; as a shape 4.91:1 on `#F7F5FB`, 3.72:1 on `#0C0912`, 3.48:1 on the dark card |
| Text on fill | `--primary-foreground` (also `--brand-solid-fg`, `--sidebar-primary-foreground`) | `#FFFFFF` | `#FFFFFF` | — |
| Violet text | `--primary-text` (links, selected tab, eyebrow, focus ring) | `#7B22C9` | `--brand-decorative-strong` `#A28CED` | light 6.66:1 page, 7.21:1 card, 6.0–6.3:1 on the 10–12 % brand tints; dark 7.06:1 page, 6.60:1 card |
| Sidebar | `--sidebar-primary` | `var(--primary)` | `var(--primary)` | — |

`#9336EA` is not a small-text colour on the brand tints (4.45–4.64:1) nor on dark surfaces (3.48–3.72:1): text takes
`--primary-text`. The marketing `--pf-text-brand` (light `#9336EA`, 4.91:1 on the page; dark `#C084FC`) is unchanged.
Guarded by `frontend/src/app/globals.css.test.ts` («one brand violet shared with the marketing site»), which also reads
`marketing/src/styles/tokens.css`. Candidate auth (`/candidato/login|registro|verificar|recuperar`) uses the same tokens
through `login-screen.module.css` (S4: the cyan CTA and links are gone; the FloatingLines panel takes the employer's
violet palette).

## Brand purple (adopted 2026-11-29 · `odd/tasks/vacantes-redesign.md` S1, T4a · artboards `design/vacantes-redesign/`)

**Status: adopted.** The tokens live in the «Brand purple role ladder» block of `frontend/src/app/globals.css`,
declared in `:root`, `.dark` and the `prefers-color-scheme: dark` block, and mapped in `@theme inline` (utilities
`bg-brand-wash`, `bg-brand-selected`, `text-brand-selected-foreground`, `border-brand-selected-edge`,
`outline-brand-ring`, `ring-brand-ring-halo`, `text-brand-accent`, `bg-brand-solid`, `text-brand-solid-foreground`).
The same block adds `--brand-header-shadow` (the «Tinted cards» ring + glow in light; a 34 % ring without glow in dark),
the `pf-brand-surface` utility (`--brand-glow` over `linear-gradient(135deg, --brand-selected-bg, --brand-wash)` plus
`--brand-header-shadow`; a Tailwind `@utility`, so `lg:` / `max-lg:` work) and `.pf-progress-bar` (the live-filter
bar). First consumer: `/vacantes` (`frontend/src/features/jobs/components/JobsNavigationIsland.tsx` and its filter
components). Every value is an expression over tokens that already exist (`--primary`, `--primary-text`, `--brand-decorative-strong`, `--card`,
`--background`), so no new hue enters the system; the ≈ hex column is the computed sRGB of that expression for
reading, not a value to paste. Declare every ladder token in **both** theme blocks: a custom property that holds
`var(...)` resolves where it is declared, so a ladder declared only in `:root` keeps light values inside `.dark`.

Why: today the brand purple shows up only as button fills on `/vacantes` (audit: 18 fills, 0 tints, 0 gradients, 0
purple borders; problem 12) and tints appear ad hoc as `primary/7`, `/10`, `/12`, `/15` and 6–11 % `color-mix` in CSS
modules (audit «What system.md lacks» 1–2). The user's reference (S1) is `/candidato/dashboard` and the company
candidates table: «el morado se nota, y no está cargada la interfaz».

### Role ladder

| Token | Light | Dark | ≈ light / dark | Role |
|---|---|---|---|---|
| `--brand-wash` | `color-mix(in oklab, var(--primary) 6%, var(--card))` | `color-mix(in oklab, var(--primary) 11%, var(--card))` | `#F8F4FF` / `#211832` | Hero and banner base, «Todos los filtros» button rest, a filled field that holds a value. Same 6 %/11 % as «Siguiente paso» (`dashboard.module.css`) |
| `--brand-selected-bg` | `color-mix(in oklab, var(--primary) 10%, var(--card))` | `color-mix(in oklab, var(--primary) 24%, var(--card))` | `#F3EDFF` / `#301E4A` | Selected chip, option, list row, active popover chip, section icon tile, quiet count pill |
| `--brand-selected-fg` | `var(--primary-text)` | `var(--primary-text)` | `#7B22C9` / `#A28CED` | Text and icon on `--brand-selected-bg`: **6.30:1** light, **5.33:1** dark |
| `--brand-selected-edge` | `color-mix(in oklab, var(--primary) 40%, var(--card))` | `color-mix(in oklab, var(--brand-decorative-strong) 55%, var(--card))` | `#D1B6FC` / `#5D5188` | 1–1.5 px edge of a selected chip or filled field; 1 px ring on the dark solid segment. Decorative (1.78:1 / 2.63:1): selection is also carried by the fill, the weight and a check |
| `--brand-ring` | `var(--primary-text)` | `var(--primary-text)` | `#7B22C9` / `#A28CED` | Focus outline, 2 px, offset 2 px: **7.21:1** on the card and **6.66:1** on the page (light), **6.60:1** / **7.06:1** (dark) |
| `--brand-ring-halo` | `color-mix(in oklab, var(--primary) 22%, transparent)` | `color-mix(in oklab, var(--brand-decorative-strong) 30%, transparent)` | — | Optional soft halo outside the focus outline (`0 0 0 6px`), and the «open» state of a popover trigger |
| `--brand-accent` | `var(--primary-text)` | `var(--primary-text)` | `#7B22C9` / `#A28CED` | Leading icons of filter controls, eyebrow and its dot, «Limpiar todo» and «Ver más» links, live-status dot |
| `--brand-solid` | `var(--primary)` | same | `#9336EA` / `#9336EA` | Primary CTA, the active segment, the current page, a filled count badge: **5.31:1** in both themes (with `--brand-solid-fg` `#FFFFFF`) |
| `--brand-solid-fg` | `var(--primary-foreground)` | same | — | Text and check on `--brand-solid` |
| `--brand-hero` | `linear-gradient(180deg, color-mix(in oklab, var(--primary) 9%, var(--background)) 0%, var(--background) 100%)` | same with `18%` | `#EDE6FB → #F7F5FB` | The one page-top band (catalog hero) |
| `--brand-glow` (recipe) | `radial-gradient(38% 160% at 100% 0%, color-mix(in oklab, var(--primary-text) 12%, transparent), transparent 72%), radial-gradient(30% 120% at 0% 100%, color-mix(in oklab, var(--primary-text) 5%, transparent), transparent 70%)` | `22%` and `9%` | — | Layered over `--brand-hero` or a tinted card. 12 %/22 % = `--pf-glow-alpha` |

Text on any tint stays `--foreground` unless it *is* the selected value (then `--brand-selected-fg`); metadata stays
`--muted-foreground` (5.16:1 on the light page, 7.86:1 dark).

### Rules

1. **Budget.** Per screen: one hero wash with its glow; purple on every selected state, focus ring and leading icon of
   a control; `--brand-solid` on the primary CTA, the active segment and the current page. Cards, list surfaces and
   the page canvas stay neutral (`--card`, `--background`); the vacancy card never gets a tint or a purple border at
   rest. Purple text is for links, the eyebrow and selected values, never for body copy.
2. **Selected vs hover vs focus are three different looks.** Hover = `bg-muted` (neutral). Selected = tint
   (`--brand-selected-bg`) + `--brand-selected-fg` + weight 600 + a check (chips, options, rows) or a solid fill + check
   (segments). Focus = the `--brand-ring` outline. A selected chip that only changes to `bg-muted` (today's
   `ToggleGroup variant="outline"`) is not allowed: it is indistinguishable from hover (audit problem 5, 1.06:1).
3. **Selected chips and popover triggers** show their value inside the trigger («Ciudad de México ▾ ×», «desde
   $20,000 ▾ ×»), with a split 32–40 px «Quitar» button. A control that is visible and shows its own state is never
   echoed by a second badge (audit problem 6).
4. **Segments.** A segmented control that filters is single choice (`role="radiogroup"`, arrow keys move and select,
   roving tab stop on the checked item); the checked item is `--brand-solid` with `--brand-solid-fg`, 600 and a 14 px
   check; in dark it adds a 1 px `--brand-selected-edge` ring because the dark solid is only 2.16:1 against the page.
   Track `--card` with a 1 px `--border` inset, 44 px tall.
5. **Gradients and glow** only in the page-top band of the catalog (hero) or one tinted card per screen (the
   «Siguiente paso» pattern). Never on lists, cards, toolbars, sheets, popovers or buttons. The glow is a radial
   wash, never a coloured shadow on text. In dark, the same recipe at the dark percentages; never a light block.
6. **Focus ring.** Every interactive control uses `outline: 2px solid var(--brand-ring); outline-offset: 2px`, with the
   optional halo. This replaces the grey `ring-3 ring-ring/30` halo for the catalog and candidate screens (audit
   problem 8, «What system.md lacks» 7); T4 may also point `--ring` at `--primary-text`, which changes every
   `focus-visible:ring-ring` call site and needs its own check.
7. **Dark mode** never reuses the light tints: it uses the dark column (11 %/24 % of `--primary` over the dark card, the
   light `--brand-decorative-strong` for text, edges and rings).

## Catalog filters (adopted 2026-11-29 · `odd/tasks/vacantes-redesign.md` S2–S4, T4b)

For a public, server-rendered, URL-owned catalog with many facets (`/vacantes`: ~15 filters over `GET /v2/jobs`).
The audit log's «Filter bar with chips» (below) stays the recipe for tables; this one covers the catalog.

**As built on `/vacantes` (direction 03):** one bar with the modality segmented control and four group buttons
(Ubicación, Condiciones, Salario, Tu perfil) that show their name and a solid count, never their values; each opens a
panel up to 600 px with that group's fields that applies live, footer «Se aplica al momento · N vacantes» (N is the
result total after the apply; no count-only read) and «Limpiar <grupo>». There is no «Todos los filtros» drawer.
The phone sheet uses the same groups as tabs and its primary reads «Ver vacantes» (no count: there is no count
endpoint). Modality is single choice: a URL with several `work_mode` values redirects to the first in catalog order
(onsite, remote, hybrid). The brand header holds the search and an «Estado o municipio» combobox over the states and
the municipalities of the chosen states (the same `state`/`municipality` as the Ubicación group).

1. **Apply live on desktop.** Single choices (segments, radio chips, selects, toggles, comboboxes) navigate as soon as
   they change: one URL navigation in a transition (today's island uses `router.push`), scroll kept, `pagina` reset to 1, the list dimmed with a 3 px
   `--brand-solid` progress bar instead of a blank list. Amounts (salary, years) commit on Enter or blur. No «Aplicar
   filtros» on desktop. One persistent `role="status"` announces «N vacantes»; focus never moves to the results.
2. **Batch where several decisions are grouped:** the phone bottom sheet, and the desktop «Todos los filtros» drawer
   when that direction is chosen. Pinned footer: ghost «Limpiar» + primary «Ver N vacantes» (44 px on phones). N needs
   a request with the draft (`/v2/jobs` returns `total`; there is no count-only endpoint today); while it loads the
   button says «Ver vacantes» and is not disabled.
3. **No duplicate indicators.** A filter has one control per surface. Modality is one segmented control; it is not
   repeated as a select in a panel or as a badge. Visible controls are their own indicator; the applied-chips row
   lists only what is not visible on its own.
4. **Applied chips** (`--brand-selected-bg`, `Name: value` with the name at 85 % and the value 600, a «Quitar» button
   ≥ 32 px desktop / 44 px phone, full value, wraps) sit directly above the list with a «Limpiar todo» link
   (`--brand-accent`). Labels match the panel exactly (Estado, Salario, Idiomas…). «Limpiar todo» resets filters, not
   the query or the sort.
5. **Page length.** A secondary column never sets the page height: no filter column taller than the viewport. Either
   no column (bar + popovers/drawer), or a sticky column `top: 16px; max-height: calc(100dvh - 32px); overflow-y:
   auto; align-self: start` (no ancestor with `overflow: hidden`). The page ends at the pager (audit problem 1).
6. **Progressive disclosure.** Collapsible sections with an icon tile, title and a one-line summary that shows the
   chosen values in `--brand-selected-fg`, plus a quiet count; only the 2–3 most used open by default (Modalidad,
   Ubicación, Salario). Option lists longer than ~7 show the first ones and «Ver N más». Helper text appears only
   where it explains a rule (salary limits, «Postulo desde», experience/estudios minimums), 12 px, never in a 240 px
   column wrapping to four lines.
7. **Popover panels** for one filter or one group: 360–420 px (single filter) or up to 600 px (group), `p-4`,
   22 px radius, a footer with the live note («Se aplica al momento», `--brand-accent` dot) and «Limpiar <grupo>».
   Wider than the 288 px `Popover`, like the audit log's documented exception.
8. **Phone (390 px).** A compact sticky bar (search summary + «Filtros (n)» with a solid count pill), a full-width
   modality segmented row, applied chips in one horizontal row, then the cards; the first card's header is above
   the fold. Filters open as a bottom sheet with a grab handle, 44 px close, sections or group tabs, and the pinned
   footer of rule 2 (≈ 76 px; today's sheet footer is 213 px).
9. **Sort** is a compact select («Ordenar: Recientes ▾», options Recientes · Mayor salario · Menor salario), not a
   segmented control taking a full row; it changes live.

## Empty states (`frontend/src/components/feedback/state-card.tsx`, `components/ui/empty.tsx`, rules §22)

Reference: the draft vacancy pipeline («Esta vacante todavía no tiene pipeline»,
`features/employer-vacancies/draft-pipeline-state.tsx`). New users land on empty states first, so every screen,
section, tab and panel that can be empty designs that state explicitly; loading (skeleton), content and empty are
three separate states and none is skipped.

**Anatomy (shadcn `empty-demo`).** `EmptyHeader` → `EmptyMedia variant="icon"` (40px rounded tile, 20px icon of the
subject, never a generic one) + `EmptyTitle` + `EmptyDescription` (max-w-md, centered) → `EmptyContent` with one
primary `Button` and optionally one secondary `outline` on the same row (stacked below `sm`) → optional discreet
`variant="link"` alternative. Buttons are ≥ 40px. Icon tile tone: `muted` for empty / no results, `primary/10` for
informational «not yet» (draft, pending, not configured), `destructive/10` only for errors and permissions.

**Recipe values** (`components/ui/empty.tsx`, `components/feedback/state-card.tsx`, re-read 2026-12-13). `Empty`: dashed
frame `rounded-3xl`, `p-12 gap-4`, centred, `text-balance`; header `max-w-sm gap-2` (the feedback cards widen it to
`max-w-md`); media tile `size-10 rounded-xl bg-muted text-foreground` with a 20 px icon and `mb-2`; title 18/500
`tracking-tight`; description `text-sm/relaxed` muted, links underlined and `--primary` on hover. `StateCard` = `Card` +
`Empty py-10`, title 20/600 at heading level 2 (1 when the card is the page), optional `CardHeader` with `border-b` for a
state badge, primary + outline actions in one row from `sm` (`min-h-10`, full width below `sm`, labels may wrap), an
optional link action below; tones `error` and `forbidden` paint the tile `destructive/10` with `--destructive` icon,
`empty` `bg-muted`, `info` `primary/10`. `SectionEmpty` = `Empty` with `p-0 py-8`, title 16/600 at level 3 by default;
no live region unless the caller passes `role`.

**Copy.** Title says what is (not) there in plain words, from the person's side: «Todavía no hay vacantes»,
«Aún no hay evaluación». Description says why it is empty and what happens next or what to do, in one or two
sentences; for first-time states it also says what the thing is for. Never jargon, never «0 items», never blame.

**Actions.** The primary action creates or starts the missing thing (Crear vacante, Agregar criterio, Subir CV,
Invitar a evaluación); the secondary is the next useful path (Explorar vacantes, Ver configuración). A state with
nothing the person can do says so and offers where to go. Filter recovery (Limpiar filtros) appears only when a
filter or search is actually active, never on a truly empty catalog.

**Variants.**

| Variant | When | Composition |
| --- | --- | --- |
| Page / section | A whole screen or a page section has no data yet | `StateCard` (Card + Empty, py-10), tone `empty` or `info` |
| In a card | A card, tab or sheet section is empty while the rest of the page has content | `SectionEmpty` (same file as `StateCard`): `Empty` inside the card body (py-8), same anatomy, smaller title (16/600, heading level 3); never a bare paragraph |
| No results | Filter or search returns nothing | `SectionEmpty` (or `StateCard` for a whole page) with `SearchX`/`FilterX` icon, title «Sin resultados», description quotes the non-empty query or names the filters, action «Limpiar filtros» |
| Nothing selected | Master-detail with no selection | `SectionEmpty` in the detail panel: icon of the list subject, instruction «Selecciona … para verlo aquí», no button |
| First use (candidate page) | A candidate page whose whole list is empty (no saved vacancies, no applications) | Tinted card (`saved/queue.tsx` `EmptySaved`): eyebrow, title, description, primary + outline actions and a fan of three mini cards; see «Espacio del candidato» → Empty states |
| Compact (exception) | Board columns (dashed 96px placeholder, §13.12/14), field-level «Sin dato», combobox «Sin coincidencias.», form notices | Text allowed; these are the only plain-text empties |

## Audit log: documented exceptions and «Filter bar with chips» (binding since 2026-11-24, S4)

Chosen artboard: `design/audit-log-redesign/01-barra-de-filtros-en-linea-con-chips.html` (`odd/tasks/settings-and-audit-redesign.md` S2, S4;
self-check `design/audit-log-redesign/self-check.md`). Implementation: `frontend/src/features/audit-log/**`.

**Exceptions accepted for the owner's audit log (and nowhere else without a new review).**

1. **Multi-line cells in the audit table.** The «Table» rule says no wrapping; here every text cell (`Quién`, `Acción`, `Sobre`,
   `Vacante`, `IP y navegador`) wraps up to 3 lines (`line-clamp-3 whitespace-normal [overflow-wrap:anywhere]`) and carries the full text in `title`; the
   complete text, with all metadata, is always in the event detail sheet. Rows grow with their content (the table's `h-[100px]` is a minimum).
   `Cuándo` stays on two non-wrapping lines. The reason: a person's full name, a vacancy title or an action label must never be cut (S2).
2. **Filter popovers 360–460 px wide** (the system's `Popover` is 288 px): Persona 420, Acción 460, Vacante 460, Rango personalizado 360, Exportar 420;
   always `min(<width>, 100vw − 2rem)`. Their lists show full values that wrap; they scroll inside the popover (`max-h min(24rem, 50dvh)`).
3. **Removable chips with several lines** (`rounded-xl` 14 px, not `rounded-full`): a chip holds the whole value, so it wraps; its «Quitar» button stays 40 × 40 px.
4. **«Exportar CSV» is always enabled** and opens a panel that requires the range (previously: a disabled button plus a notice). Mono (`font-mono`) is used
   for IPs, event codes, ids and metadata keys only.
5. **The recruiter table (`/empresa/metricas/reclutadores`) extends exceptions 1 and 3 to itself and nowhere else** (`odd/tasks/recruiter-table-redesign.md`
   S1–S2; artboard `design/recruiter-table-redesign/01-pagina-propia-de-tabla.html`; implementation `frontend/src/features/company-metrics/recruiter-table.tsx`).
   Its cells wrap (`whitespace-normal [overflow-wrap:anywhere]`, up to 3–4 lines in «Placements»); nothing is cut with an ellipsis or `title`, so the eight columns
   fit at 1440 without a horizontal scroll (the region still scrolls and is focusable below that). Headers are grouped (Carga de trabajo · Entrega de candidatos ·
   Contratación), the person column and both header rows are `sticky`, and the inherited board filters (Reclutador, Cliente o área) show as the same multi-line
   chips as the audit log. Below `md` each person is one card with the same three groups (rule 14: no sideways scroll); sorting there is a labelled «Orden» selector.
   Its column headers are `text-xs font-medium` (not the table rule's `text-sm`) so every header word fits its column in ≤ 2 lines; the table's
   min-width budget is ≤ 1050 px (1440 − 288 sidebar − page padding − a 15 px classic scrollbar), and from that width up the region does not scroll
   vertically: the page scrolls and the header sticks to the viewport, so a classic-scrollbar browser never shows two scrollbars.
   «Entregas a tiempo» always shows the percentage and «N de M»; the order uses the percentage, then the count. This is the one recruiter table: the board's
   «Ver tabla completa» is a link to it (no narrow sheet).

**Recipe: Filter bar with chips** (a table or list filtered by several, sometimes long, values).

- **Toolbar** (one row, wraps below `sm`, `gap-2.5`): one outline button per multi-value filter (`min-h-10`: icon, name, a primary count pill when it holds values, a chevron;
  `aria-haspopup="dialog"`), a 1 px vertical separator, the date range as a **segmented control** (`Hoy · 7 días · 30 días · Personalizado`, `h-11`;
  «Personalizado» opens a 360 px popover with two date pickers, validated), and the table view controls at the end (`ml-auto`). No «Filtros» toggle, no form bar.
- **Selectors show the name and a count, never the value.** The value lives in the panel and in its chip, so nothing is truncated.
- **Panel** (`Popover`, `p-3 gap-3`): a search field first (`type="search"`, accent- and case-insensitive, «Sin coincidencias para «…»»), then the options as a `ChoiceList`.
  Single choice (person, vacancy): the row commits and closes the panel; the first row is «Todas …». Many choices (actions): one `ChoiceList` per category, its legend
  `Category n de m`, the «Seleccionar todo» row choosing the category, the panel stays open and a footer says «N acciones elegidas» with «Limpiar».
  Quiet secondary text for what only qualifies the value: email as description, **«Ex miembro» as a neutral `Badge`** (inside a chip it is written «(ex miembro)»),
  an identifier for an untitled or deleted vacancy («Identificador #xxxxxxxx»).
- **Chips** under the toolbar (`role="group"` «Filtros activos», `gap-2`): `Name: value` (name muted, value 500, full text, wraps), a 40 px «Quitar» icon button
  (`aria-label` «Quitar filtro Name: value», `title` «Quitar») and a ghost **«Limpiar filtros»** at the end, shown only while something is active.
  A whole category chosen collapses into one chip («Sesiones (2 acciones)»); the range is one chip («Fecha: Últimos 7 días (…)»).
- **Result line** under the chips: «**N** eventos registrados en tu empresa» (or «con estos filtros») · «Más recientes primero», `role="status"`, and a ghost ⓘ for what is and is not recorded.
- **States:** loading = the real headers over skeleton rows and a skeleton count (the bar is already there); no results = `SectionEmpty` with the chips kept and «Limpiar filtros»;
  first use = `SectionEmpty` without a button; error = `StateCard` with «Reintentar»; a failed catalog = one muted line with «Reintentar opciones» while the known actions still filter.
- **Row detail:** clicking a row, or Enter on it, opens a right `Sheet` with the full action, the Mexico City date and time, who, about what, the whole vacancy title, IP and
  browser, metadata and id, with «Copiar ID» and «Cerrar».
- **Export panel** (`Popover`, `align="end"`): the same four range choices, two date pickers for «Personalizado», the validation message and the filters that apply, then
  «Cancelar» / «Descargar CSV» (disabled while the range is invalid or the request runs). The button keeps a one-line hint under it («Requiere un rango de fechas · máx. 366 días»)
  so the toolbar never shifts. The range is required, both days, at most 366 days inclusive (what `exportRangeError` and the export route enforce).

## On-demand help (`frontend/src/features/psychometrics/help/info-popover.tsx`)

Explanations that would crowd a dense screen live behind a visible ghost ⓘ trigger (16px glyph, ≥40px target,
accessible name «¿Qué es …?» or «Ayuda: …») that opens a shadcn `Popover` with title, one or two sentences and an
optional muted footer. Never shown by default; one open at a time; Escape / outside click close it and focus returns to
the trigger. A trigger inside a selectable row is its own button and never selects the row.

## Dashboards and metrics (binding since 2026-11-08, `design/dashboard-redesign/research.md`)

Applies to overview surfaces: `/empresa/dashboard`, `/empresa/metricas` and their detail pages. Values use the tokens
above; spacing is in Tailwind steps (4 px). Status: binding; approved with artboards `07-metricas-combinada.html` and
`08-detalle-indagacion.html` (the reference implementation for these rules).

1. **Reading order.** Header → KPI strip → main analysis row → attention / rankings → detail tables. Each step answers
   one question: *how are we doing → why → who or what → the rows*. Detail is always last and opt-in. Section titles
   are short professional nouns («Cumplimiento de entregas», «Tu proceso», «Desempeño por reclutador»), never
   colloquial questions, and carry no explanatory sentence under them.
2. **Header.** Page title 24/600, one sentence of context (14 muted), period selector and at most one primary action
   on the right. Freshness («Actualizado hoy 10:42») lives here, once, 12 muted.
3. **Spacing scale (three levels, never the same value twice).** Inside a card: 8–12 px between label/value/meta,
   16 px between groups. Card padding 24 px (`p-6`). Between cards 24 px (`gap-6`). Between sections 40 px (`gap-10`).
   Page inset 24 px, 32 px from `xl`.
4. **One container level.** A card holds one job. No `border-t` subdivisions, no card or tinted figure inside a card;
   lists inside a card separate rows with `divide-y` only. Two jobs → two cards.
5. **Size is importance (12-column grid).** Main chart 8 columns + side card 4; pairs 6 + 6; tables 12. At most one
   hero element per screen (a hero KPI tile or the main chart); rows keep equal card heights.
6. **KPI card.** Label 14/500 muted-foreground with at most one 16 px icon; value 32/600 `tabular-nums` (hero 44/600);
   one line below: delta pill (12/500, success/danger tint over 10% fill, arrow + sign + «vs periodo anterior») *or*
   a context fraction («de 12 posiciones»); optional sparkline. No ⓘ, no footer, no second number block.
   Strip: 4 cards, or hero + 3–4. Rule of 6 for any group.
7. **Help.** Explanations are never shown by default. One «Cómo se calcula» ghost trigger per section heading opens
   the definitions and any reading of the data (popover or sheet); never an ⓘ per card or per stat. At most one
   muted caption line per card, and only for scope («146 vacantes asignadas»), never for prose.
8. **Charts (recharts, already installed).** Line/area for time; horizontal bars sorted descending for comparison;
   stacked bar for composition of one total. Pies/donuts only with ≤ 3 parts. One accent series in `--primary`, others
   `--muted-foreground` at 30–60% or `--primary` tints; gridlines `--border` dashed, no chart border. The same data is
   never shown as chart and table at once: table behind a «Ver como tabla» toggle.
9. **Color.** Canvas `--background`, cards `--card`. `--primary` only for the primary action, the selected control and
   the one series or bar that matters. **Delivery / deadline palette** (one hue family plus one alarm, no brown, no
   green): a tiempo `--primary`; tarde `color-mix(in oklab, var(--primary) 45%, var(--card))`; pendiente
   `color-mix(in oklab, var(--muted-foreground) 35%, var(--card))`; vencida `--destructive`; sin meta
   `--border`. Every segment always carries its word and count; color never stands alone. `--status-success` and
   `--status-review` stay for badges elsewhere, not for chart segments. **Scope:** this austerity rule is for overview
   surfaces (`/empresa/dashboard`, `/empresa/metricas` and their details). Candidate-facing screens and the public
   catalog follow «Brand purple» (tinted selection, purple accents and focus, one hero glow), which is how
   `/candidato/dashboard` already looks.
10. **Typography roles.** Page 24/600 · section 18/600 · card title 15/600 · label 14/500 · body 14 · meta 12 muted.
    Numbers `tabular-nums`, right-aligned in tables.
11. **Filters.** Period as a segmented control in the header (30 días · 90 días · Año · Personalizado). Other filters
    (reclutador, cliente o área) in one «Filtros» popover; active filters show as removable chips under the header.
    Never a full form bar above the data.
12. **Tables in an overview.** ≤ 6 visible columns, one-line cells, avatar + name first, numbers right-aligned, a
    status or bar column at most once; «Ver todos» leads to the full table (for recruiters, its own page: audit exception 5). No checkboxes, column menus or pagination
    for ≤ 10 rows.
13. **Attention list.** When a surface has actionable exceptions (vencidas, por vencer), a card «Necesita atención»
    with ≤ 5 rows, each naming the consequence and a link; empty state «Todo al día».
14. **Narrow screens.** Stack in reading order; KPI strip 2×2; main chart full width with fewer ticks; tables become
    list rows (name + the one number that matters + chevron).
15. **States.** Skeleton mirrors the layout card by card; each card has its own empty state (`SectionEmpty`); a real
    `0` shows as 0, missing data as «Sin dato».
16. **Every figure is drillable.** Each count, percentage, bar segment, chart point and table cell that counts records
    is a link (underline on hover/focus, accessible name «Ver las 5 entregas tarde») to the filtered detail page
    `/empresa/metricas/detalle?…` with the same period and filters plus the figure's own filter. The detail page:
    breadcrumb back to Métricas, title naming the figure («Entregas tarde · Diego Ramírez»), removable filter chips,
    one summary line (count and the figure it came from), a full sortable table of the records with a link to each
    vacancy or candidate, export, and server pagination. A `0` is not a link.
17. **Loading.** Header and filters render first; each section loads on its own (skeleton of its exact shape), sections
    below the fold load when they approach the viewport; changing the period keeps the old numbers dimmed until the new
    ones arrive (no layout jump); detail pages paginate on the server.

A section never disappears silently when its emptiness is meaningful to the person (a tab, a panel, a list the
person manages); optional public content (job detail sections, careers-site blocks) may be omitted.

**The report of the process** (`/empresa/metricas/proceso`, binding since 2027-01-01, `design/process-report`, `features/company-metrics/process/`).
The columns are always called what the company calls them, never by kind. One sentence says what matters most before any figure. The river is as
wide as the people who arrived at each column, `--primary` at 30%; orange (`--hot`, `--hot-band`, only inside `process.module.css`) means one thing:
longer than the limit the company set. Violet tiles are the columns of the client. Inside an open column the boxes are `--background` with a 20 px
radius, an exception to rule 4: it is one job told in parts. Below 760 px of its own width the river falls and a column opens in its place.

**The report of the delivery time** (`/empresa/metricas/entregas`, binding since 2027-01-01, `design/delivery-time`, `features/company-metrics/delivery/`).
Every delivery is a dot, in the chart and in the rows that compare; the thick mark of a row is its usual, the dashed line the usual of all that is
shown. People are compared two at most, `--primary` and `--two` (only inside `delivery.module.css`). Orange: later than promised, or slower than the
usual by a day or more. Fewer than four deliveries are shown, never compared. Cards go in two columns of their own, so none is stretched by its neighbour.

**The report of clients and areas** (`/empresa/metricas/clientes`, binding since 2027-01-01, `design/clients-report`, `features/company-metrics/clients/`).
Each client has a lane and each vacancy is a line in it, from its publication to its close: `--primary` while it is open, soft when it was filled, grey
when it closed without hiring. A client opens in its own lane, never in a window. The dots of the answers grow with how many they are. It shares the
strips, the rows and the colours of the delivery time (`report-parts.tsx`). With only one client nothing is compared nor said twice.

## Espacio del candidato (binding since 2026-11-18)

Applies to `/candidato/*`. Reference implementations: `/candidato/dashboard`
(`design/candidate-dashboard-modern/04-bento-con-siguiente-paso.html` →
`components/candidate-dashboard/candidate-dashboard-overview.tsx`, `features/candidate/dashboard/`) and
`/candidato/guardadas` (`design/candidate-saved-modern/02-postulate-primero.html` →
`features/candidate/saved-vacancies-workspace.tsx`, `features/candidate/saved/`). Values come from that code; where the
artboards differ (card radius 14 px, logo tile 36–44 px, dividers between queue rows), the code wins. The goal is one
recognisable language across the candidate screens: other candidate pages *align* to these patterns and keep their own
structure, content and flows.

**Page frame.** `DashboardPageContent width="screen-2xl"` (max 1536 px): inset 16 px, 24 px from `md` vertically and
from `lg` horizontally. Header → content 24 px (`gap-6`); between page sections 24 px. The dashboard uses 32/40 px
under its greeting because its header carries no controls.

**1. Page header.** `header.flex.flex-wrap.items-end.justify-between.gap-x-6.gap-y-4`.
- Title `h2` 24/32 600 `tracking-tight`, 28/36 from `sm` (`text-2xl sm:text-[28px] sm:leading-9`); focusable
  (`tabIndex=-1`) when actions move focus back to it.
- Summary line under it (gap 4 px): 14/20 muted, `tabular-nums`, counts joined by « · », the key counts in
  `--foreground` 600 («**3** guardadas · **2** por postularte · todas siguen abiertas»). It states facts, never a
  slogan; the dashboard uses the long date instead.
- Controls on the right, bottom-aligned with the summary, in one row: the page's view or sort segmented control
  (h-11) with its ⓘ help trigger, a search field (h-11, 240 px) and/or the page's primary actions (a form's
  «Guardar» last, on the far right). Nothing else lives there; filters beyond one segmented control go in a
  «Filtros» popover (rule 11). Below `sm` the controls take the full width
  (segmented items share it equally: `grid grid-cols-3`, four items as a 2×2 grid).

**2. Section card.** The shared card (24 px, `bg-card`, `shadow-sm ring-1 ring-foreground/5`) holding one group.
- List section: padding `px-1.5 pt-4 pb-1.5`, `sm:px-3 sm:pt-5 sm:pb-2`, so rows run almost edge to edge while the
  head text sits 24 px in (head `px-2.5 pb-2 sm:px-3`).
- Head: title 18/28 600 + count `Badge variant="neutral"` (no dot) after it; optional caption 12/16 muted under it
  (gap 2 px) saying how the list is ordered or scoped; optional action on the right as a ghost button `min-h-10`
  in muted-foreground («Ver postulaciones», «Ver todas →»), pulled up by `-mt-1.5` so it aligns with the title.
- Content sections (forms, side panels): padding 16 px, 24 px from `sm`; head then content 16 px apart; no
  `border-b` under the head and no card inside a card.
- Bento cards on the dashboard use the card title 15/22 600 (rule 10); page sections use 18/28.

**3. Tile** (`features/candidate/dashboard/charts.tsx` `Tile`): shared card, `gap-3 p-4 sm:p-6`.
- Label: 14/500 muted with one 16 px icon in `--primary-text` (`flex items-center gap-2`).
- Figure: 26/32 600 `tracking-tight tabular-nums`, 32/40 from `sm`; unit after it 14/500 muted (`de 10`, `semanas`).
  Worded figure («El mismo día») 28/34 → 32/40; a figure that is a sentence («Sin respuestas aún») 20/28.
- Context line: 12/16 muted, one line; may end in an inline link («1 en uso · Subir otro»).
- Foot link: 12/500 `--primary-text`, `mt-auto min-h-10`, underline on hover; one per tile.
- Bento grid: 2 columns, 12 from `xl`, gap 12 → 24 px from `sm`, rows `minmax(176px, auto)`. A summary that already
  exists on a screen (capacity, completeness, counts) may become a tile; never invent figures to fill one.

**4. List row** (`features/candidate/saved/queue.tsx` `QueueRow`). The whole row is one button (selection) or one
link; secondary actions live in the detail.
- Grid: `[rank 28] [logo 48] [text 1fr] [value auto] [chevron 16]`, gap 10 → 14 px from `sm`, padding `py-3 px-2.5`
  (`sm:px-3`), `rounded-xl`, min height 76 px (64 px without chips). Rows are 4 px apart (`gap-1`), no dividers.
- Logo tile: `PublicCompanyAvatar` 48 px `rounded-xl` (64 px `rounded-2xl` in a detail), the company logo or its
  initials on `--background` with a 1 px `--border`; a file uses the same tile tinted by type (PDF danger, Word info).
- Title: 15/22 600, up to 2 lines (`line-clamp-2 break-words`). Meta: 12/16 muted, facts joined by « · ».
- Chips under the meta (6 px gap, `mt-1.5`): reasons or status, see 6.
- Value: right-aligned 15/22 600 `tabular-nums` with a 12/16 muted note under it (salary «$22k–26k / bruto»), or the
  status badge for a record whose state is the point. Then a 16 px chevron, muted (`--primary-text` when selected).
- Hover `bg-muted/70`; focus `ring-3 ring-ring/40`; colour transitions 150 ms. Arrow keys move between rows.
- Rows that are not selectable (a file in a library) end in their own actions (ghost button + ⋯ menu) instead of a
  value and a chevron.
- A compact list inside a bento card (dashboard «Postulaciones recientes») uses `divide-y` rows of 60 px with the
  title 14/500 and no logo.

**5. Selected row.** `bg-primary/7` plus a 3 px bar `bg-primary` on the left edge, inset 14 px top and bottom,
`rounded-full`; `aria-current="true"` (wide) and the chevron in `--primary-text`. Narrow: the whole `li` gets
`bg-primary/6`, the row expands in place (`aria-expanded`) and the chevron turns 90°. Never an outline ring as the
selection cue: the ring is the focus cue.

**6. Status and reason chips.**
- Application status = `Badge` with `dot`, one mapping everywhere (`features/candidate/saved/application-status.ts`,
  same as the inbox): Enviada `info` · En proceso `review` · Cerrada / Vacante cerrada `neutral`. On the dark surface
  the same words re-tint: info `oklch(0.78 0.12 245)`, review `--hero-accent` at 22%, neutral `background/10`.
  Known drift: the dashboard «Postulaciones recientes» paints En proceso with `accent`; align it to `review`.
- Reason chip (why a row is where it is, or what is pending on it): `rounded-full px-2 py-[3px]` 12/16 500; the lead
  reason `bg-primary/9 text-primary-text`, the others `bg-muted text-muted-foreground`, at most 2 per row; a value
  folded in on narrow screens `ring-1 ring-border ring-inset tabular-nums`.
- Section chip (what companies see, what is missing): `h-5 rounded-full px-2` 11/16 500; complete
  `color-mix(in oklab, var(--primary) 8%, var(--card))` + `ring-1 ring-primary/15` + 12 px check; missing
  `border border-dashed border-border text-muted-foreground`; at most 3 plus «+N más».
- Chips state facts from the data; never a judgement the data cannot support.

**7. Thin brand ring** (`charts.tsx` `Ring`): one SVG, 56 px with a 5 px stroke (48/5 in «Siguiente paso»), track
`--muted` (`--border` in dark), arc `--primary-text` with round caps; with `brand` it stays violet at 100 % and shows a
20 px check (stroke 2.5) instead of «100%»; below 100 % the centre shows the percentage 13/600 `tabular-nums`. Only for a
part of a whole with a goal (profile completeness, assessment n/63). Accessible name «Perfil completo al 100 %».

**8. Empty states.** Three levels, all with the anatomy in «Empty states» above:
- First use of a whole candidate page: the tinted card (`EmptySaved`): `color-mix(in oklab, var(--primary) 5%,
  var(--card))` (11 % dark), tinted ring + glow, two radial washes; eyebrow 12/16 600 uppercase `tracking-wider`
  `--primary-text` with a 6 px dot; title 20/28 → 24/32 (`sm`); description 14/22 → 15/24 muted; primary + outline
  actions `min-h-11`, full width below `sm`; a fan of three 170–220 px mini cards (150 / 180 / 220 px tall art) that
  sits above the copy until `xl` and beside it from `xl` (`1fr 420px`). Padding 24/20 → 32 → 48/40 px.
- A group or bento card with nothing in it: `SectionEmpty` inside that card.
- Filters or search with no match: `SectionEmpty` «Sin resultados» quoting the query, with «Limpiar filtros».

**9. Skeletons.** Same footprint as the loaded layout, card by card: the header summary as a 14 px bar, list rows with
the row grid (48 px `rounded-xl` logo, title `h-3.5 w-3/5`, meta `h-3 w-2/5`, a value bar from `sm`), a tile as label
+ 32 px figure + context bar, the dark surface as a light card with skeleton blocks. Real counts are never shown as
`0` while loading. Skeletons pulse (`animate-pulse`) but never play the entrance; an `sr-only` `role="status"` says
what is loading.

**10. Motion.** Once, when a part first shows its loaded content (`dashboard.module.css`, `saved.module.css`):
- Entrance `rise`: opacity 0 → 1 and `translateY(6px)` → 0, 320 ms `cubic-bezier(0.22, 1, 0.36, 1)`, stagger 40 ms per
  card (`--d`), at most 4 staggered cards.
- Charts: ring arc 400 ms (`stroke-dashoffset`), bars 320–360 ms (`scaleX`/`scaleY`), sparkline draw 400 ms, all with
  an 80–100 ms delay.
- Content arriving more than 600 ms after mount only fades in (150 ms), without inner chart motion.
- Sorting, filtering, selecting, switching tabs or removing never replays the entrance (`.enter` lives 700 ms on the
  workspace). Hover and chevron transitions 150 ms.
- Only `transform`, `opacity` and `stroke-dashoffset`; everything inside `prefers-reduced-motion: no-preference`, and
  `motion-reduce:transition-none` on transitions.

**11. 390 px rules** (checked at 390 × 844 in a real browser):
- No horizontal page scroll and no clipped text; long titles wrap (2 lines) and long names break (`break-words`,
  `overflow-wrap:anywhere` for e-mails and URLs).
- Inset 16 px; cards 16 px padding (list cards 6 px); bento 2 columns with 12 px gaps; the dark hero 20 px padding.
- Header controls full width; four segmented options as a 2×2 grid; tab rows wrap to a second line instead of
  clipping.
- List rows: the value column folds into the chips (salary chip, status badge), the chevron stays; a master-detail
  side panel is not shown: the row expands in place, or opens the screen's existing full-screen detail.
- Buttons that are the main action of a card are full width and 44 px tall; icon-only buttons 40 × 40.
- Secondary columns (timestamps) hide below `sm`; nothing the person needs to decide is hidden.

## Superficie oscura (hero) (binding since 2026-11-18)

The dark violet/black surface (`.pf-kpi-hero`: `bg-foreground text-background`) is the strongest accent in the
product. Used sparingly it marks «this is the one thing on this screen»; used often it turns PeopleFlow into a different,
dark brand. Treat it as a scarce resource.

**Do**
- Use it for **one focal item per screen at most**: the headline figure of an overview («Este mes», «Candidatos en
  proceso», «Entregas a tiempo») or the single item the person is about to act on, with one primary action
  (the saved vacancy preview, «Postularme»).
- Keep it a card among light cards: same 24 px radius, at most half of the content width from `sm` (6 of 12 columns,
  or a 400 px side panel); full width only in the single-column layout below `sm`.
- Inside, use the dark-surface tokens: text `text-background`, secondary text `text-background/65–75`, accent
  `--hero-accent: oklch(0.70 0.14 292.759)`, status re-tints (see Espacio del candidato → 6), skeleton blocks on
  `background/14%`. Optional glow: two radial washes of `--hero-accent` (34 % / 14 %) and, in light mode, the shadow
  `0 12px 32px -12px color-mix(in srgb, var(--primary) 45%, transparent)`.
- Give it **one** primary button, the light one (`bg-background text-foreground`, 44 px); secondary actions
  `outline` on `border-background/25` or `ghost` in `text-background/70`.
- In dark mode it stays a distinct violet tile: `.pf-kpi-hero` swaps `--foreground` to
  `color-mix(in oklab, var(--primary) 30%, var(--card))` and `--background` to `--card-foreground`, with a
  `ring-1 primary/40` instead of the shadow. It is never a lighter block on a dark page.

**Don't**
- Two dark surfaces on one screen, or two side by side.
- Lists, tables, sections, side navigation, headers, banners, full-width bands, dialogs, sheets, popovers, toasts in
  product code, or forms.
- Form and settings screens (Perfil, CVs, Configuración, the vacancy editor): they have no focal figure.
- A record the person reads rather than decides on (an application detail with its activity and the company's
  message): long text on the dark surface reads worse and the panel would be dark on every visit.
- As decoration, for emphasis of a warning (that is `--destructive` / the review tone), or to fill an empty state.
- It is optional: most screens have none. Adding one to a screen that has none needs a design review.

**Inventory (2026-11-18).** Every current use complies (one per screen, focal, half width or less from `sm`):

| Screen | Item | Why it qualifies | Source |
|---|---|---|---|
| `/candidato/dashboard` | «Este mes» hero (6 of 12 columns, 2 rows) | Headline figure of the overview | `features/candidate/dashboard/charts.tsx` `MonthHero` |
| `/candidato/guardadas` | Preview of the selected vacancy (400 px sticky panel, from 1280 px) | The item to act on, one primary action «Postularme»; below 1280 px the row expands light | `features/candidate/saved/queue.tsx` `VacancyPreview` |
| `/empresa/dashboard` | «Candidatos en proceso» hero KPI (4 of 12, 2 rows) | Headline figure | `features/employer-dashboard/sections/summary-section.tsx` → `kpi.tsx` `KpiCard hero` |
| `/empresa/metricas` | «Entregas a tiempo» hero KPI (4 of 12, 2 rows) | Headline figure | `features/company-metrics/sections/summary-strip.tsx` |

Not dark surfaces: modal scrims (`bg-black/30` in `dialog.tsx`, `sheet.tsx`, `drawer.tsx`); the marketing site
(`marketing/`, a separate project) and public careers sites keep their own art direction and are outside this rule. The candidate Postulaciones, CVs and
Perfil screens have none (`design/candidate-align/`).
