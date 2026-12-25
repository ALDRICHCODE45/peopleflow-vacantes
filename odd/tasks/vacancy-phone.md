# Candidate experience on a phone, and the company logo

Phone-first polish of what a candidate sees: the vacancy, the company logo, dates, the application form and the lists.
Branch `feat/vacancy-phone` from `main` (4dd39456), split into PRs of about 400 lines. Approved design:
`design/vacancy-phone/` (01 the page, 04 states and edge cases, 05 the logo). 02 and 03 are the rejected directions.

## Specs

- **S1** (user, verbatim) «la version mobile debe estar, pulida no, lo siguiente a eso, hay que meterle mucho carino,
  mucha atencion a los detalles»; «si tu analizis dice que hay que mejorar mas cosas y no solo esto, adelante, pero
  siempre con cabeza, con respaldo, utilizando evidencia de ux/ui, haciendo investigacion sobre los patrones mas
  utilizados, micro interacciones, todos los detalles mas especificos que pueda haber para mejorar la experiencia del
  candidato (del usuario que no es reclutador)».
- **S2** Logo (user, verbatim) «se ve raro por lo menos, no ocupa todo el espacio de su contenedor, es mas, no me gusta
  su contenedor».
- **S3** Vacancy below `lg`, direction 01 «Lectura continua»: no cards, all text visible, sections separated by space
  and hairlines; the pay high on the page; section tabs that stay under the header and mark the current section; the
  vacancy title in the sticky header once the `h1` has scrolled away; a long benefits list expands on request.
  Desktop (`lg` and up) keeps its layout.
- **S4** One «Postularme» on the first screen, always at hand in the fixed bar. The pay is not repeated there: it
  appears in the bar only once the main pay has scrolled away. The bar respects the safe area and never covers the last
  content.
- **S5** Saving responds at once, with «Vacante guardada» and «Deshacer». A failure restores the previous state and
  says so.
- **S6** Requirements read as a list when the text is one item per line, and as paragraphs otherwise. No text is lost
  or rewritten.
- **S7** States: open, saved, already applied, closed, no published salary, no logo, very long title and company name,
  many skills, 360 px at 115 % text, dark theme. Copy as in artboard 04.
- **S8** Touch: targets of at least 44 px, a visible pressed state, motion of 100–200 ms that respects
  `prefers-reduced-motion`.
- **S9** Logo tile: the logo's own background fills the square and its excess margin goes away; transparent logos sit
  on white, also in the dark theme; wide wordmarks fit whole; no logo shows initials on a brand tone. Logos already
  uploaded improve without a new upload where that is safe.
- **S10** Upload gets an adjust step: size control, candidate previews, «Usar este logo», «Elegir otro archivo».
- **S11** Publication dates use the Mexico City calendar day, not UTC: a vacancy published after 18:00 must not show
  tomorrow's date. «Ayer» and «Hace n días» count the same days. Date-only values (closing, commitment) do not move.
- **S12** Application form: `autoComplete`, `inputMode` and `enterKeyHint` suited to each field, and no zoom on focus
  in iOS.
- **S13** List, saved, applications and profile on a phone: touch response, spoken result counts when filtering, and
  what the in-depth review confirms.

## Tasks

| Task | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 Publication dates in Mexico City time. Risk: item 3 (shared formatters) | S11 | inline, test-first | 371e9879 |
| T2 Vacancy on a phone: page structure, tabs, header title, requirements | S1, S3, S6–S8 | inline, test-first | bfbe4818, 1abb6087 |
| T3 Vacancy on a phone: apply bar and saving | S4, S5, S7, S8 | inline, test-first | dd62407c + outline fix |
| T4 Logo tile that fills its square | S2, S9 | worker, then reworked inline, test-first | 4aa9cd11 |
| T5 Logo adjust step | S2, S10 | worker, then reworked inline, test-first | cd8f631f |
| T6 Application form keyboards and autofill | S12 | inline, test-first | 2f3e7513 |
| T7 In-depth phone review of list, saved, applications and profile, then fixes | S13 | explorer, then inline | 70776430 |

Before each PR: 390, 360 at 115 % text, 768 and 1440 px in both themes, then the user validates on `:3300`.

## Log

- **L1** (user, 2026-12-23, original request, verbatim) «te queria pasar esto: [images] asi es como se ve una vacante
  desde el celular, no esta mal, para nada, sin embargo, considero que la mayoria de los usuarios se ve a meter a
  buscar trabajo (o directamente al sistema) en un celular, por lo que la version mobile debe estar, pulida no, lo
  siguiente a eso, hay que meterle mucho carino, mucha atencion a los detalles.. al menos eso es lo que yo creo.. me
  parece que hay margen de mejora, ojo, recuerda que estamos en una version staging que no ocupa nadie, por lo que si
  tu analizis dice que hay que mejorar mas cosas y no solo esto, adelante, pero siempre con cabeza, con respaldo,
  utilizando evidencia de ux/ui, haciendo investigacion sobre los patrones mas utilizados, micro interacciones, todos
  los detalles mas especificos que pueda haber para mejorar la experiencia del candidato (del usuario que no es
  reclutador) quiero realmente eso.. me sigues?? Un tema tambien que no entiendo del todo por que se ve asi es el logo
  de la empresa: [image] se ve raro por lo menos, no ocupa todo el espacio de su contenedor, es mas, no me gusta su
  contenedor, no se.. igualmente creo que hay un area de oportunidad alli. que dices?»
- **L2** (evidence, staging at 390×844) The detail is 5,881 px high, about 7 screens; pay and apply appear twice on the
  first screen; section tabs are 40 px high; requirements render as one paragraph. The logo is a 2400×1350 opaque PNG
  whose symbol is 750 px wide: contained in a white tile with 8 % padding, the symbol ends up about 17 px in 64.
  `published_at` `2026-12-24T00:27:05Z` (18:27 on the 23rd in Mexico City) shows as the 24th.
- **L3** (research) Mobile is the main channel in Mexico (OCC 2025: 8 of 10 candidates use mobile apps); pay and
  qualifications are read first (LinkedIn via SHRM); sticky headers help on long pages when small (NN/g). No solid
  evidence was found for continuous text against collapsible sections: that choice is judgment, and the user was told.
- **L4** (user, 2026-12-23, verbatim) «Si, estoy de acuerdo en todo, ya hice el merge de ese pr.» Approves direction
  01, the logo with its adjust step, and the order of work.
- **L5** (evidence, T3, local stack at 390 and 360 px at 115 % text, both themes; 768 and 1440) Saving marks the bookmark
  within 250 ms; «Deshacer» unmarks it; a 503 restores it and offers «Reintentar». An applied candidate reads «Ya te
  postulaste» with the state and «Ver mi postulación». The footer's legal links clear the bar. Found and fixed: the
  section hairline showed under the tabs at 115 % text (tabs are 49 px, the anchor margin was only in rem), and the bar
  was 4 px off the text margin. Open: the shared toast prints its title under the description and sits off centre.
- **L6** (evidence, e2e) T2 was committed without the e2e of the board header and the detail: 6 were outdated for a phone (logo,
  «Compartir», top gap, and a hero that has no box there, so its bottom always read 0). Updated. Open, a design decision: on a
  phone, a recruiter on another company's vacancy sees the content under the title move (the tabs went 577 → 557 → 725 px)
  when «Tu sesión es de empresa» arrives above them. The notice already sat above the content before this feature.
- **L7** (slices) PR 1 = T1 + T2, up to de41b500; PR 2 = T3, dd62407c. The user validates T1–T3 on `:3300` first.
- **L8** (evidence, full unit suite on 5dbe68f1) 14,699 passed, 2 skipped, 1 failed: two outline links added by T3 did not merge
  their classes, so they had no border («Ver mi postulación» in the bar, «Iniciar sesión» in the save prompt). Fixed in the
  commit that adds this entry, which belongs to PR 2; that check and the related tests pass. The full suite was not rerun.
- **L9** (user, 2026-12-24, verbatim) «Lo veo bien, adelante con los pasos recomendados.» T1–T3 validated on `:3300`. PR 1 is
  `feat/vacancy-phone-page` (up to de41b500), PR 2 is `feat/vacancy-phone` on top of it; T4 on `feat/company-logo-fill`.
- **L10** (evidence, T4) `/media/sitios/<id>` is served by the app itself, so the browser may read the pixels of logos already
  uploaded. The real 2400×1350 file goes from about a quarter to 75 % of the square, as in artboard 05. Checked in Chromium and Firefox,
  both themes, 390 and 1440 px; not in Safari. `object-view-box` was discarded: missing in Firefox and in Safari before 27.3. Full unit
  suite: 14,717 passed, 2 failed (the card's initials border and the careers site's initials colour), both fixed in the code; the 28
  files around the logo then passed. A test-runner timeout during that run came with browsers running at the same time.
- **L11** (decision, T5) The tile trims margins by itself (T4), so a size baked as margin would be undone. The backend stores the pixels
  as sent and has no per-logo metadata; adding it needs a migration. Chosen: the adjust step saves a file whose longest side is exactly
  1021 px, a signature nobody produces by chance; for those files the tile reads the margin as the chosen size instead of excess. If a
  future re-encode loses the signature, the logo falls back to the automatic size. Discarded: trusting small margins (ignores every
  choice smaller than the automatic size) and square files (wide wordmarks would lose their shape on the careers header). The slider
  stops before the logo is cropped (S9), not at the 1.6 of artboard 05.
- **L12** (evidence, T5) In Chromium and Firefox at 390 and 1280 px, the real logo, a transparent one and a wordmark set to 70 % and saved
  read back at that size, in square and wide tiles. The upload was simulated: check it once against staging. 2,540 tests of the affected
  areas pass; the full suite runs in CI.
- **L13** (evidence, T6) Measured in Chromium at 390 px: every sign-in, sign-up, recovery and search field is 16 px. Keyboards and
  autofill are attributes checked by tests; they still need a look on a real iPhone. 1,273 tests of the affected areas pass.
- **L14** (evidence, T7) The list was measured in Chromium at 390 px and at 360 px with 115 % text: no overflow. Saved, applications and
  profile were reviewed in the code, not in a signed-in browser. Left as they are: the card title (23 px tall; «Ver vacante» beside it is
  44 px) and the saved summary (it has no filter, and removing one is already announced).
L15 — User tried the phone series on staging from a phone (2026-12-25), verbatim: «si hermano, lo probe y me gusto.» #82 to #88 are in main.
