# Self-check · `design/careers-areas-source/`

Feature: `odd/tasks/site-areas-and-logo-ui.md` (T3, S1, S4). System: `design/system.md` (synced 2026-12-13).
Checks done **statically** (no browser render was run): HTML tag balance and duplicate ids with a Python parser,
`node --check` on each inline script, an `<use href>` → `<symbol>` resolution check, no external URLs, and a literal
inventory of every colour and font in each file. Heights in `design.json` are estimates (no layout measurement).

## System token self-check (all three artboards)

The three files share one `:root` block; the literal inventory is identical in all three.

| Literal in the file | System token / source | Status |
|---|---|---|
| `#F7F5FB` `#1A1626` `#FFFFFF` `#F1EEF7` `#6B6480` `#E4DFF0` | `--background`, `--foreground`, `--card`/`--popover`, `--muted`, `--muted-foreground`, `--border`/`--input` («Colors — light»); `--site-page/card/muted/foreground/secondary-light` (theme-tokens.ts) | ✅ |
| `oklch(0.491 0.27 292.581)`, `oklch(0.969 0.016 293.756)` | `--primary`, `--primary-foreground` | ✅ |
| `oklch(0.577 0.245 27.325)` | `--destructive` | ✅ |
| `oklch(0.45 0.2 25)` `oklch(0.46 0.13 152)` `oklch(0.47 0.12 70)` `oklch(0.45 0.16 250)` | `--status-danger`, `--status-success`, `--status-review`, `--status-info` | ✅ |
| `oklch(0.985 0 0)`, `oklch(0.97 0 0)` | `--sidebar`, `--sidebar-accent` | ✅ |
| `oklch(0.14 0.02 292 / 0.66)`, `oklch(0.99 0 0)` | `--pf-hero-scrim` and `--pf-hero-fg` (cover) — reused for text over area photos | ✅ (see note 1) |
| `rgb(0 0 0 / .1)` | Tailwind `shadow-sm/md/lg/xl` recipes named in «Shadows» | ✅ |
| `rgb(0 0 0 / .3)` | Dialog scrim `bg-black/30` | ✅ |
| Derived: `--control-edge`, `--brand-wash`, `--brand-selected-bg`, `--brand-selected-edge`, `--brand-ring`, `--selection` | «Colors — selection tokens», «Brand purple» role ladder (light column) | ✅ |
| `--site-band: color-mix(in srgb, var(--primary) 7%, var(--site-page))` | `--site-band-light = brandMix(fill, page, .07)` with the default violet brand | ✅ approximation of a computed token |
| Photo stand-ins | `color-mix()` of `--primary`, `--foreground`, `--card`, `--status-info` only | ✅ illustrative, labelled as example photos in 02 |
| Font: `system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` | Inter via `--font-sans`; system.md: «Canvas fallback: system UI stack» | ✅ |
| Weights 400/500/600 only | Typography roles | ✅ (650/550 and a Georgia wordmark were found in the first pass and **fixed**) |

Radii used: 8 (badge), 10/14 (segmented, tiles, list rows), 18 (button, input, choice list, item frames), 22 (popover,
empty slot, menus 18), 24 (cards, dialog) — all from «Radius». Spacing on the 4 px step.

Notes / documented deviations:
1. The product's photo scrim is `AREA_PHOTO_SCRIM` in `site-blocks-v2.tsx`, which is **not** in system.md; the
   artboards use `--pf-hero-scrim` instead. Implementation should keep the code's constant or record it in system.md.
2. Focus uses `--brand-ring` (Brand purple rule 6, 2 px outline). Today's editor components use the grey
   `ring-3 ring-ring/30`; inputs in the artboards keep a 3 px halo in `--brand-ring` at 30 %. Pick one at implementation.
3. 03's source cards use the Brand purple selected look (`--brand-selected-bg` + `--brand-selected-edge` + check),
   not the Field choice-card `bg-input/30`, because Brand purple rule 2 forbids a selected state that looks like hover.
4. The «Ícono | Foto» toggle uses the system **segmented** recipe; today's code uses `ToggleGroup variant="outline"`
   with `primary/10`. Either is within the system; the segmented one is the documented component for 2–4 choices.
5. The editor's empty slot uses the editor's own ink (`--primary` dashed 45 %), as `editor-placeholder.tsx` does, so it
   never reads as company content.

## UX self-check (gentle-ui-design: composition-and-feedback, adaptive-interfaces, task-and-content)

### 01 · Origen arriba en Propiedades y áreas en acordeón

| Check | Result |
|---|---|
| Job and first viewport | ✅ Act: the source choice and the area list are in the inspector's first screen; the preview shows the result next to it. |
| Hierarchy | ✅ Inspector title 16/600 → group legends 14/600 → labels 14/500 → help 13 muted. Only «Publicar» is primary in the header; inside the panel the primary appears only in empty states. |
| Density / grouping | ✅ One ChoiceList, one list; no cards inside cards. ⚠ Accepted: several open accordions make the panel long (tradeoff in design.json). |
| Truthful copy | ✅ Every state names the cause («Hoy no tienes ninguna publicada con área»), counts are facts, the public card says «Sin vacantes por ahora» instead of hiding the gap. |
| Feedback | ✅ Live counter «86/160», error «169/160» + message in `--status-danger`, success line after switching, confirm dialog stating what is lost (4 areas, 3 descriptions) and the outcome. |
| States | ✅ Content, vacancies-empty, manual-empty, error (length, upload, duplicate), limit 16/16, publish blocked. Loading: the preview keeps its existing skeleton (not redrawn here). |
| Input access | ✅ Radiogroup with roving tabindex + arrows (scripted); icon buttons named («Más acciones de Producto»); handle with Space + arrows and ⋯ Subir/Bajar as the non-drag path; dialog focus starts on the safe action. Targets ≥ 40 px. |
| Colour not alone | ✅ Errors carry icon + text; badges carry words. |
| Narrow screens | ✅ Public cards follow today's grid (1 / 2 / 4 columns), descriptions wrap. ⚠ The editor below 1024 px is not redesigned here (open question). |
| Reduced motion | ✅ Only 150 ms colour/rotation transitions inside `prefers-reduced-motion: no-preference`. |

### 02 · Catálogo de un vistazo, detalle por área y deshacer

| Check | Result |
|---|---|
| Job and first viewport | ✅ Adding several areas is one popover; the list stays short so the whole section fits. |
| Hierarchy | ✅ Same roles as 01; the catalog popover has one primary («Agregar 2 áreas») with a live count. |
| Density / grouping | ✅ Compact 64 px rows with 2-line description; detail in its own view; no nested cards. |
| Truthful copy | ✅ Disabled catalog rows give the reason («Ya está en tu lista»); undo line says what was removed and that the section stays empty. |
| Feedback | ✅ Errors repeated on the list row (the detail is hidden), counter, undo line with `role="status"`. ⚠ Undo-instead-of-confirm relies on the person reading one line (tradeoff). |
| States | ✅ Content, detail, vacancies-empty, manual-empty (inline catalog), errors, publish blocked (note). |
| Input access | ✅ Segmented radiogroup with arrows; catalog is a dialog: focus into search, Escape closes and returns focus to «Agregar áreas» (scripted); detail view moves focus to its title and back to the row (scripted). ⚠ Reorder by Alt+↑/↓ is specified in notes, not drawn. |
| Colour not alone | ✅ |
| Narrow screens | ✅ Photo cards keep text over the scrim, 4-line description fits 160 characters. ⚠ Editor below 1024 px not covered. |
| Reduced motion | ✅ No motion beyond 150 ms colour transitions. |

### 03 · Comparar antes de cambiar y áreas a la vista

| Check | Result |
|---|---|
| Job and first viewport | ✅ Decide + act: source cards show outcome thumbnails and today's fact; all area fields are visible without opening anything. |
| Hierarchy | ✅ Compare bar has one primary («Usar vacantes publicadas») and the safe outline action first; «Ahora / Después» captions with word badges. |
| Density / grouping | ✅ One frame per area with its fields; ⚠ panel is 384 px and long with many areas (tradeoff). |
| Truthful copy | ✅ Compare bar names exactly what is removed; quick-add chips are the catalog in its order, not invented suggestions. |
| Feedback | ✅ Staged state on the touched card («Viendo cómo quedaría…»), row-level invalid frame + per-field messages, counters. |
| States | ✅ Content, compare (both directions, with «Empezar con»), vacancies-empty, manual-empty with quick-add, errors, upload failure, 16/16 limit, publish blocked (note). |
| Input access | ✅ Arrows between source cards; choosing the other card moves focus to the compare bar, Escape cancels (scripted). The 48 px look button's name includes the current value. Public phone cards are full-width buttons ≥ 44 px. |
| Colour not alone | ✅ «Hoy: 0 áreas» is a worded badge; invalid row also has messages. |
| Narrow screens | ✅ Public result shown at 390 px (one column, icon left, full text). ⚠ Editor below 1024 px not covered. |
| Reduced motion | ✅ The compare appears instantly (no animation). |

## Open items found by the checks (not fixed, need a decision)

- Editor layout below 1024 px is out of scope of these boards.
- Heights in `design.json` are estimated; a real render may differ by a few hundred pixels.
