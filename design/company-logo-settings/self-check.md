# Self-check · design/company-logo-settings (T3 · S3, S4)

Date: 2026-12-13. Feature: `odd/tasks/site-areas-and-logo-ui.md` (UX research L2). The canvas `gentle_design` tool was
not available in this session, so the «list» gate did not run; `design/system.md` had been re-synced the same day (T2).
The artboards were checked in headless Chromium (Playwright and `@axe-core/playwright` 4.13 from `frontend/node_modules`)
through inline scripts. No file was written outside this folder, and screenshots were only inspected in memory.

## What actually ran

| Check | Scope | Result |
|---|---|---|
| Render and console | 3 artboards × desktop light and dark × every state (01: 11, 02: 15, 03: 11 → 74 runs); each run includes the 1440 frame and the two 390 frames (light and dark) | 0 JS errors |
| axe-core (WCAG 2.0/2.1/2.2 A and AA, including contrast) | the same 74 runs, whole document | 0 violations |
| Horizontal overflow (element outside its frame) | the same 74 runs, all 3 frames | 0 |
| Clipped text (`scrollWidth > clientWidth` on leaf elements) | the same | 0 |
| Targets < 32 px (buttons and links outside the rail) | the same | 1 found and fixed: the «Ir al sitio de empleo» link inside the status line was 20 px tall, now 40 px (`.st a`). Every other control is ≥ 40 px (≥ 44 px on phones) |
| Click and keyboard flows | 01: pick → uploading → done (auto), Recortar opens the dialog with focus on «Cancelar», «Solo el símbolo» changes the crop, Escape closes it, Quitar → confirm → empty, Enter on «Elegir archivo» starts the upload, light/dark preview switch. 02: «Subir logo» opens the sheet with focus on «Cerrar», pick → review, «Guardar logo» → done, «Cambiar logo» → Escape → done. 03: the logo slot starts the upload → done, «Transparente» background | all pass |
| Visual review | screenshots of 01 (empty, done, err-small on phones, crop in dark), 02 (review, err-type on phones in dark), 03 (empty, uploading with a transparent background in dark, err-big on a phone) | fixed after review: the main stage and the cropper now always use the light checkerboard (a dark checkerboard hid the logo's ink while you edit), and the icon now has a gap in the 03 stage label. The blurred, mirrored backdrop that shows behind the dialogs in element screenshots is a headless `backdrop-filter` capture artifact, not part of the layout |

Artboard heights (max `scrollHeight` across states): 01 3782 px, 02 2506 px, 03 3864 px, recorded in `design.json` as 3800,
2520 and 3880.

## UX self-check (composition-and-feedback, adaptive-interfaces, task-and-content)

| Criterion | 01 Panel with live preview | 02 Compact row + sheet | 03 Site stage as drop zone |
|---|---|---|---|
| Job first: upload what publishing needs, see it where candidates do | dropzone and preview are both in the first view of the card; «Necesario para publicar» badge | the row says why it is needed; the preview sits in the sheet's step 2 | the preview *is* the card; the slot sits where the logo goes |
| Constraints said before picking (L2) | requirements list under the zone | the same list in step 1 | inline requirements row under the bar |
| Hierarchy | page `sec-h` 12/600 → card title 16/500 → labels 14/600 → meta 12 muted; one primary per state | the row matches «Organización» (14/500 + 12 meta + one button) | card title 16/500, stage brand 22/600 (scaled mock), bar 14/600 |
| Group without noise | one card; the preview is a single muted panel (one inner boundary that changes meaning: «what candidates see») | one row; the sheet holds a single job | one card; the stage is the only inner frame |
| Feedback: progress, success, error | real progress 62 % with «Vista previa · aún no se guarda»; success line (`role="status"`) with a link to the site; errors say what failed, what is allowed, and mark the requirement | the same, plus «Subido · falta guardar» and a disabled «Guardar logo» while uploading | the same; the slot border turns red on error; the progress ring sits around the slot |
| Error recovery and data safety | the error keeps «Elegir otro archivo»; the network error says nothing was saved and that retrying is safe | the same; closing without saving keeps the old logo | the same |
| Not color alone | badges carry words; errors use an icon plus text; a requirement turns red *and* swaps ✓ for ⓘ | same | same |
| Destructive action | «Quitar» → AlertDialog that states the consequence (iniciales «AC», no publishing) | same, from the sheet | same |
| Never auto-crop (L2) | `contain` everywhere; cropping is optional in a dialog, «Completo» is the default | optional, inside the sheet | optional, in a dialog |
| Light and dark backgrounds | switch in the preview plus small sizes on both backgrounds at once; a warning when the ink disappears on dark | the two columns side by side | three-way background switch plus 96/48/32 px on both backgrounds |
| Non-owner | «Solo lectura» badge, logo and preview visible, no actions, the reason stated | the row is read-only with «Ver vista previa»; the sheet has no actions | the stage is visible, the slot is inert, the reason sits in the bar |
| 390 px | one column, preview below the control, full-width 44 px buttons, «Sube el logo de tu empresa» (no drag wording on phones), dialogs become bottom sheets | bottom sheet with a handle, footer buttons share the width | compact stage (56 px slot, no nav), a full-width 3-way segmented control, stacked bar |
| Keyboard, focus, overlays | the visible button is the keyboard path (the zone is not a second tab stop); focus moves into dialogs and Escape closes them; returning focus to the trigger is specified for implementation but not simulated in the artboard; segmented controls use arrow keys with a roving tab stop | same; Escape steps back (crop → manage → done) | same |
| Motion | color transitions of 150 ms on the zone and the stage, crop box 200 ms, progress width 300 ms; all off under `prefers-reduced-motion` | same | same |

## System self-check (design/system.md)

- **Colors used (all three):** `--background`, `--foreground`, `--card`, `--popover`, `--primary`, `--primary-foreground`,
  `--primary-text`, `--secondary`, `--muted`, `--accent`, `--muted-foreground`, `--border`, `--input`, `--destructive`,
  `--status-review`, `--status-success`, `--status-danger`, `--sidebar`, `--sidebar-accent`, the selection tokens
  (`--selection`, `--selection-foreground`, `--control-edge`) and the Brand purple roles (`--brand-wash`,
  `--brand-selected-bg`, `--brand-selected-fg`, `--brand-ring`), with the system's light and dark values. Outside the
  token blocks, the only literals are the Tailwind shadows and the scrim: black at 10 %, 30 % and `bg-black/30`.
- **Fonts:** system UI stack as the canvas fallback for Inter; no other family.
- **Components:** Card (24 px), Button (18 px radius, 40/44 px), Badge (`review`/`success` with dot, `neutral`),
  segmented control, logo tile `PublicCompanyAvatar` (14 px radius up to 48 px, 18 px from 64 px, `--background` with a
  1 px `--border`, `contain`), FileField states (drag-over in `--selection`, error frame `--destructive`, alert in
  `--status-danger`), Progress (8 px track `--muted`, `--primary` indicator), ActionStatus line (`min-h-10`), Dialog
  448 px, AlertDialog, Sheet floating 448 px (`sm:max-w-md` variant), Drawer on phones, the public vacancy card (18 px,
  footer rail `muted/40`).
- **Deviations to decide (none are silent):**
  1. **The logo artwork** (`--logo-ink` `#1A1626`, `--logo-mark` `oklch(0.47 0.12 70)`) is customer content. It reuses the
     light values of `--foreground` and `--status-review` and stays fixed in dark mode on purpose: an image file does not
     follow the theme. This is also what shows the dark-background problem.
  2. **The checkerboard** behind a transparent logo (`--muted`/`--card` at 16 px) is a new pattern. The system has no
     transparency backdrop.
  3. **The image dropzone** in 01 and 02 is larger than `FileField`'s 56 px input-group zone (a 48 px tile, a 15/22 title, a
     44 px button), because the file being chosen is an image that will be previewed. State colors match `FileField`.
  4. **The step pills** in 02 are a new small pattern, built from the selection tokens.
  5. **The careers header** in every mock uses the logo tile with `contain`. Today it renders a round `Avatar size-10`
     with `object-cover` (`features/company-site/public/company-site-presentation.tsx:158`,
     `editor/site-settings.tsx:149`), which crops wide logos. Implementing any direction needs that change (see open
     questions).
  6. **The focus ring** is the Brand purple `--brand-ring` outline (rule 6), as in the settings artboards, not the grey
     `ring-3 ring-ring/30` of the Button recipe.

## Open questions

1. **Dark background:** should the logo tile keep a light plate in dark mode? Transparent logos with dark ink vanish on
   `--background` dark, which is what candidates in dark mode see today. Right now the artboards only warn.
2. **Careers header:** replace today's round, cropping avatar with the `contain` tile (deviation 5)?
3. **Removing the logo while the site is published:** does the site stay online? The confirmation only says «Sin logo
   no podrás publicar tu sitio».
4. **Requirements copy:** the product enforces 64 px and today recommends 256 px. The artboards say «Mínimo 64 px por
   lado; se ve mejor desde 256 px». Keep both numbers?
5. **New behavior worth confirming:** paste with Ctrl + V; dropping on the whole card or stage; crop presets
   («Completo», «Solo el símbolo», «Libre») on top of today's free crop; and in 02, an explicit «Guardar logo» (today
   the logo saves as soon as the upload finishes).
6. **Read-only reason:** say «pídeselo a quien registró la empresa», or name the owner?
