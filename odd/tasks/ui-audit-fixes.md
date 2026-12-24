# UI audit fixes (unslop + unslop-anything)

Apply the user's decisions on the combined audit `design/ui-audit/README.md` (reports in design/ui-audit/unslop and
design/ui-audit/unslop-anything): honest selling copy on the two vacancy landings, one visual block (Geist, one violet),
candidate auth in brand violet, compact desktop card, a better «Racha», then the usability fixes.

## Specs

- **S1 Honest copy on the vacancy landings** (L1, L2): marketing `/` (empresas) and `/candidatos` only (`/talento` stays).
  Every claim must be real and sell what the system offers today; remove AI («No hay ia, lo sacamos»): «Screening con IA»,
  «scoring automático», «La IA filtra y ordena» and any equivalent go. Claims checked against the feature inventory.
- **S2 Market numbers with sources** (L1, L2): the «−68 %» goes; the stats strip uses market figures with a visible source
  (publisher, year), phrased so they don't imply PeopleFlow achieved them; PeopleFlow's own number later, once measured.
- **S3 One visual block** (L1): the app uses Geist (as the marketing site) and one brand violet shared by site and app.
- **S4 Candidate auth in brand violet** (L1): cyan in candidate login/registro becomes the brand violet.
- **S5 Dashboards** (L1): greetings stay; «Racha» is redesigned into something with a real benefit for the user.
- **S6 Compact desktop vacancy card** (L1, L2): ~180 px with title, company, location · modality, salary, 3 skills, date and
  «Ver vacante»; description only on the detail. Design on canvas first, user validates on the dev server.
- **S7 Usability fixes from the audit**: #3–#9 and #16–#25 of design/ui-audit/README.md, each validated visually.
- **S9 Company phrase on the career site** (L31): «Que cada empresa escriba el suyo». A new optional hero text, `eyebrow`
  (plain text, at most 60 characters, trimmed like the hero title), edited in the hero form of the career-site editor.
  Written: «{Empresa} · {frase}». Empty, null or absent: only «{Empresa}», no separator. The fixed «Tu próximo capítulo»
  disappears from all four hero renderers. The eyebrow keeps its look (uppercase, approved exception to #16) and a long
  name plus a long phrase wraps without overflow at 360 px. Sites already saved or published without the field stay valid
  for reading, editing and publishing. The backend must accept the field before the frontend sends it, and a frontend that
  gets no `eyebrow`, or gets null, must not fail.

## Tasks

| ID | Task | Specs | Route | Commit |
|---|---|---|---|---|
| T1 | Feature inventory + claims table (research) | S1 | explore | |
| T2 | Market numbers research | S2 | explore | |
| T3 | Copy proposal for / and /candidatos → user approves → implement | S1, S2 | | |
| T4 | Geist + one violet in the app | S3 | | |
| T5 | Candidate auth violet | S4 | | |
| T6 | Compact desktop card (canvas → dev → PR) | S6 | | |
| T7 | «Racha» redesign proposal | S5 | | |
| T8 | Usability fixes | S7 | worker | #55-#57 (slice 1), #58-#62 (slice 2), #69 (follow-ups) |
| T10 | Company phrase on the career site (backend, then editor and public page) | S9 | worker | #64 `f137c29c`, #65 `5314c0b5` |

## Log

- **L1** (user, 2026-12-19) «1. No hay ia, lo sacamos, 2. no hay fuente, lo pusimos basicamente xq consideramos que el uso de
  este sistema reducira mucho el tiempp de contratacion, quisieramos algun numero que tenga algo de fundamento 3. si. 4. si 5.
  si pero creo que la "racha" hay que pensarse mejor, teber un sistema de racha que el usuario realmente le vea un beneficio 6.
  como lo recomiendas?. Por ultimo, los textos de la landing de vacantes deben ser reales y textos que vendan, que sean reales
  sobre lo que ofrece el sistema, solo los de la landing de vacabtes tanto para candidatos como para empresas.»
- **L2** (user, ask) pages: «Portada (empresas) y /candidatos»; desktop card: «Sí, compacta como recomiendas»; number: «Cifras
  del mercado con fuente».
- **L3** (parent) T2 done: `design/ui-audit/copy/market-numbers.md` — no independent ATS-impact number exists; shortlist of
  5 sourced market figures (OCC 2025 10 días / 5 días, ManpowerGroup 70 %, SHRM 44 días EE. UU., Talent Board 34 %) and
  the rule «never claim PeopleFlow achieved it».
- **L4** (parent) T1 done: `design/ui-audit/copy/feature-inventory.md` (real features per audience, claims table).
- **L5** (parent) T7 research done: `design/ui-audit/racha/research.md` (today's streak, evidence, C1–C3 / R1–R3).
- **L6** (parent) T3 proposal `design/ui-audit/copy/landing-copy-proposal.md` (115 rows: 41 false/unsourced removed, 35
  vague made concrete, 35 kept, 8 questions for the owner). T6 artboards `design/board-desktop-card/` (main worktree):
  01 «Compacta» 172 px, 4 cards per 1440×900 screen; 02 «Lista densa» ~120 px, 7 rows; «Buscar» the only solid violet.
- **L7** (user, ask) Racha: «La primera la descartaria (yo) porque estas poniendo a trabajar al usuario y no es algo en lo
  que el usuario vea un beneficio inmediato, creo que hay que hacerlo de cierta forma que el usuario vea un beneficio y/o un
  "gancho" para que se quede aqui, ya sea entretenido pero que al final de cuentas esta haciendolo para encontrar empleo..
  me sigues?/ creo que amerita una investigacion o que opinas?» Recruiters: «Creo que por el momento, para reclutadores
  nada.»
- **L8** (user, ask) CTA/precio: «Es cierto.. esto tambien es un tema del que podriamos platicar.. y esto mis socios me
  dijeron que hiciera mi propuesta yo mismo sobre los planes que podria haber, que ofrece cada plan, etc.. ayudame a
  pensarlo.» → new task T9 pricing plans proposal (research + draft); the CTA copy waits for it. Última etapa: «Contratación»
  en el sitio. Talent Board: «Usarla con la nota de país y año». Tarjeta: «Todavia no lo vi pero no se donde esta?»
- **T9** Pricing plans proposal (L8): research job boards + ATS pricing in Mexico/LatAm and globally (includes the pending
  Get on Board employer research), map PeopleFlow's real features into plans, draft for the user and partners.
- **L9** (parent) T7 research v2 `design/ui-audit/racha/hooks.md`: 3 candidate proposals (Para ti esta semana · Lo que pasó · Tu perfil de trabajo).
- **L10** (user, ask) Racha replacement: «1 «Para ti esta semana»», «2 «Lo que pasó con tus postulaciones»» (3 not now).
- **S8 Candidate dashboard hooks replace the «Racha»** (L7, L9, L10): (1) «Para ti esta semana» — new public vacancies since
  the last visit that fit the profile, each with a fit level (Alto/Medio/Bajo, never %) and requirement rows (✓/✗/? from the
  public requirements_profile, skills, location), with «Publicada hace N días · menos de 10 postulantes»; missing profile
  data shows «Completa X para ver tu encaje» and «Te falta 1 dato para encajar en +N vacantes»; (2) «Lo que pasó con tus
  postulaciones» — only real events since the last visit (respuesta, paso a proceso, mensaje, prueba pendiente). No flames,
  no loss framing, no ranking against others. Design on canvas first, user validates on the dev server before any PR.
- **L11** (parent) T9 research `design/ui-audit/pricing/research.md`: Get on Board employer offering in full (US$150/vacancy,
  subscriptions US$250–1,248/mo, free post but «locked» candidates, monthly talent credits, no CFDI), MX/LatAm job boards
  and ATS pricing, psychometric tests $40–690 per evaluation; three plan structures (A per active vacancy with unlimited
  users — recommended; B per user; C paid posting + free ATS), launch strategy («Fundadores», posting always free), risks
  (no billing infra, CFDI 4.0), 10 questions for the partners.
- **L12** (parent) S8 artboards `design/candidate-dashboard-hooks/` (main worktree): 01 «Para ti + Lo que pasó» (two hooks
  replace the Racha row; «Siguiente paso» stays), 02 «Una columna de novedades» (Por hacer · Lo que pasó · Para ti). States:
  incomplete profile, nothing new, many events. New data needed: last visit (localStorage v1), fit computed on the frontend
  (skills_preview has only 6 skills), «+12 vacantes» count, fit rule (Alto all met · Medio one missing · Bajo two or more).
- **L13** (parent) T4 start: the earlier `feat/geist-typography` branch (6 commits, never pushed, conflicts with main now)
  is the base for S3; it gets ported onto main together with the single brand violet, in branch `feat/brand-unify`.
- **L14** (user) T6: «Sobre las tarjetas de vacante, la primera opcion me sigue pareciendo mejor … nos quedamos con la primera
  opcion» (artboard 01 «Compacta»), and «es necesario que se tomen en cuenta todos y cada uno de los detalles posibles … que
  pasa si el nombre de la empresa es muy grande … si el nombre de la vacante es muy grande … si los badges son muchos.. se
  amontonan … cada interaccion, cada posible evento que pueda pasar hay que tenerlo en cuenta completamente.»
- **L15** (parent) T6 implemented (branch `feat/board-card-compact`): card 01 on /vacantes from 768 px; the S11 phone card is
  unchanged and the list HTML is the same for every viewer (S7). Rules: title 2 lines max (clamp on the link, full text as
  accessible name and tooltip); company 1 line «…»; «place · modality · remote scope» 1 line «…», the date never cut (server HTML
  absolute UTC date, «Hace 3 h» after hydration); «Nueva» right after the title; salary right column from 1024, under the
  facts at 768–1023, each end of a range on one line, «Salario no publicado» (product copy, not «Sueldo»), hourly/net/USD as
  published; skills: 3 chips max in entered order + «+N» (rest of the total, named for screen readers), one line always —
  short chips whole, long ones share the rest with «…», chips ≤ 10 rem; no skills: no row; benefits, description,
  conditions, applicants and screening only on the detail; «Ver vacante» outlined on the card surface («Buscar» the only
  solid), «Editar» outlined too; a save result line wraps under the actions and reaches left under the skills, never moving
  the title or the buttons. Edge cases served by the fixture API at `/vacantes?q=tarjeta-casos`; checks and screenshots in
  `frontend/tests/e2e/public-board-card.spec.ts` (768/1024/1440 light/dark, 115 % text, keyboard, hover, focus, pressed,
  visitor prompt, candidate result line, 50 results). Deviations from the artboard: the bookmark stays after «Ver vacante»
  and at 40 px (save-control's DOM order and size, outside this task); «Ver vacante» keeps its name (no «: título» suffix).
- **L17** (user, on card 01 at :3300) «No crees que le falta algo de ese violeta caracteriztico a las cards?? me parece que esa
  no era la card "original" que usabamos cierto? este es otro diseno, no esta mal, pero si me falta eso... al menos eso creo,
  si quieres utiliza las skills de diseno que tienes para ocupar el color con tonalidades si es que lo crees necesario, (las
  skills de anti-ia jeje, o las que quieras.»
  Parent: artboard 01 was neutral on purpose (colour budget); the live card before T6 had violet tile/initials and icons.
  Next: violet-tint variants of card 01 on canvas (keep one solid action per screen), plus the empty skills row on cards
  without skills.
- **L18** (parent) violet variants `design/board-desktop-card/03-compacta-con-violeta.html`: A acentos (recommended), B + chips, C hover bar; no-skills cards drop the empty row (174 → 128–140 px).
- **L19** (user) «Si, la A pero son muchos acentos, el morado no lo pondria en el salario, y resaltaria mas el badge "Nueva"
  porque se ve igual que todos los demas badges, le pasaste las skills pertinentes?? en el caso de que si, solo haz los
  cambios que te comento y veamos como se ve,»
  Decision: implement 03-A (violet tile/initials, violet icons, title violet on hover) WITHOUT violet salary; «Nueva»
  clearly distinct from skill chips; cards without skills drop the empty row.
- **L20** (parent, 2026-12-21) T8 slice 1 resumed. #50 is in main; the compact card (#51) went into feat/brand-unify after #50
  merged and reaches main through PR #53. Branch feat/ui-audit-usability merges main + the card. First full run on the merge:
  typecheck and lint pass, 14612 tests pass, 3 fail (two route tests expect links before the session resolves, #7; the
  legacy company-site markup snapshot). Items #3–#7 are written in the WIP; #8 and #9 were not started.
- **L21** (parent) #8 decision, pending the user's dev-server check: the tabs already carry every count by status, so the five
  cards become one line at every width with the only number the tabs lack, candidates in process. #9: measure first, then
  defer the auth «FloatingLines» effect as the board already does with its rays; no numeric budget was requested.
- **L22** (user) On the `:3300` dev server, asked about the #8 summary line: «Si, me sirve. esta bien, me gusta el resultado».
  L21's #8 decision is final.
- **L23** (parent) T8 slice 1 boundary: two PRs to main, each green alone and mergeable in any order. `fix/focus-outline` holds #6 (one
  app-wide outline, 59 files); `fix/employer-usability` holds #3–#5, #7–#9 and the audit date choices and markup.
  Items #16–#25 are slice 2. Dashboard, team and audit log were only seen locally in their error state (the fixture API
  has no data for them): check them on staging after the merge.
- **L24** (user, 2026-12-22) T8 slice 1 merged (#55, #56). Slice 2 decisions, chosen from options: the career-site eyebrow
  «{Empresa} · Tu próximo capítulo» → «Que cada empresa escriba el suyo» (new editor field, needs backend work, so its own
  delivery); #23 marketing mocks → «Al final, en un PR aparte».
- **L25** (parent) #21 is already done (compact card). Slice 2 order: (a) `feat/ui-polish-primitives` #17, #18, #22, #24;
  (b) #16; (c) #19, #20, #25; (d) the career-site phrase; (e) #23. Each one is validated on the local server before its PR.
- **L26 (user, 2026-12-22, verbatim):** «Me voy a ir a dormir, que te puedo dejar haciendo?? estaba pensando en que te quedaras haciendo una exploracion a profundidad de la ui de todo el sistema, mejorar la ux/ui, microanimaciones, con patrones de ux modernos, considerar edge cases, en fin, todo lo que se te ocurra que eleve el nivel de la interfaz del sistema actual.. que dices?» Overnight scope: explore every area, rank by impact, implement what needs no product decision in local commits of about 400 lines. No push, PR or deploy; L30 validation by the user stays required.
- **L27 (user, 2026-12-22, verbatim):** «Por cierto, antes de irme a dormir quisiera decirte algo que no me gusta nada dentro del sistema, los multi selects, en especial los que se encuentran dentro de /vacantes para filtrar por estado o por cualquier cosa que permita multi selects, me parecen muy feos esteticamente.. considero que estaria muy bien mejorarlos tanto ahi como en todo el sistema, me sigues??» First overnight item: one shared multi-select design for /vacantes and every other multi-select, in its own local branch; the user validates it in the morning.
- **L28 (parent, 2026-12-22) overnight result, local commits only, nothing pushed.** Stack: `feat/ui-polish-primitives` (#17, #18,
  #22, #24) → `feat/sentence-case-labels` (#16) → `feat/plain-copy` (#19, #20, #25) → `fix/talent-base-tablet`; `feat/multi-select`
  (L27) sits on the first one; `fix/application-answers` and `fix/profile-skeleton-keys` start from main. Each branch is its own
  delivery slice. `preview/overnight` merges them only so the user can try everything on `:3300`; it is not for delivery.
  Evidence on the combined branch, before the skeleton fix: 14644 unit tests, ESLint without errors, 35 browser tests, one scroll
  on the 12 employer routes, 16 screens captured at 390 / 360@115% / 768 / 1440 in both themes. The skeleton fix passes the 177
  profile tests. Not seen locally: the checklist editor multi-select, and dashboard, team, audit log and talent base with data.
  Pending from the user: validation, and whether application answers may stay in the tab's `sessionStorage`.
- **L29 (user, 2026-12-22, verbatim, after trying `preview/overnight` on `:3300`):** «completamente, los multi selects son mucho mejores ahora, me gustan mucho. muy muy pero muy bien lo demas de igual forma, algo tan sencillo como los radious bien organizados y bien pensados cambia la ui mucho.» The visual result of the overnight branches is approved. The recovery of an application after the session expires was not part of this check (the local server has no application endpoints).
- **L30 (user, 2026-12-22)** Application answers when the session expires: chose «Sí, guardarlas en la pestaña (recomendado)» (tab `sessionStorage`; removed on submit, sign-out or closing the tab). `fix/application-answers` may go to a PR.
- **L31 (user, 2026-12-22, ask)** Career-site phrase. No phrase yet: «Solo el nombre de la empresa (recomendado)». With a
  phrase: «Nombre · frase (recomendado)». Also approved: splitting the GitHub browser tests into parts in their own small PR.
- **L32 (user, 2026-12-22, verbatim, after trying the company phrase on `:3300`):** «Si hermano, me gusta.» S9 merged as #64 (API) and #65 (frontend).
- **Evidence (2026-12-22): browser tests that failed on GitHub**, branch `fix/e2e-on-github` from `5314c0b5`, one delivery slice:
  tests and this log only, mostly the removal (`b599dc73`) of two specs of screens that no longer exist. While the session check is
  pending, both logins drop an Enter without a message; the test now waits for the form, and the app change waits for the user.
  Unexplained: the submit button stayed disabled twice on a fresh dev server (once over 30 s). It did not happen again in 60 loads
  on the dev server nor in 100 loads of the production build. Pending: the run on GitHub.
- **L33 (user, 2026-12-22, verbatim, asked whether the login should remember an Enter pressed during the session check):**
  «1. Bien, adelante.» Own PR, branch `fix/login-early-enter` (`16c7faf4`). Found on the way: an Enter before React ran put the
  email and password in the address on both logins and both sign-ups; the same branch fixes it.
- **Evidence (2026-12-22): PR #66 on GitHub**, `9252a9aa`, run 51222927698: `login.spec.ts:186` failed three times because it read
  the canvas after the theme change without waiting for the reveal, while the animation is paused. The test now waits for it.
- **L34** (user, 2026-12-22) #66 (`8c25c0f7`) and #67 (`33ee0812`) merged. Save bar of `fix/review-followups` approved: «me gusta la
  barra de guardado». #23 scope, chosen from options: «Imágenes y textos falsos» (mocks plus the false claims: AI, scores, interview
  calendar, offers, comments and «−68%»; other copy stays) and, for «Tu tablero, en acción», «Corregir solo los datos».
- **Evidence (2026-12-22): #23**, branch `feat/marketing-real-mocks`. Stage names are the product defaults (`pipelineconfig.Defaults`:
  Nuevos, Screening, En proceso, Placement); requirement counts use the checklist format «Obligatorios 3/4»; candidate statuses are
  Enviada, En proceso and Cerrada. `copy.test.ts` pins it. `/talento` is untouched: its CV form keeps the grey bars.
- **L35 (user, 2026-12-22, verbatim):** «Bien, ya subi las dos rmas, 3: si, adelante con lo que recomiendes. 4. Ya lo revise, todo
  bien.» Item 3 is the patch to Next for the `useId` bug; item 4 is the staging check with real data. #69 (review follow-ups,
  `88258721`) and #68 (#23, `bb23ae53`) merged.
- **Evidence (2026-12-22): `useId` patch**, branch `fix/next-useid-replay`. Likely cause of the one-off id mismatch in the
  `/vacantes` location filter (run 51222927698): React lost its position when a lazy component arrived just after hydration reached
  it (facebook/react#35518). `next-use-id-replay.test.ts` fails without `patches/next@15.5.25.patch` and passes with it, in both
  bundles; the production build serves the fixed copy to every App Router page. Not reproduced in the app itself.
- **Left for the Next 16 upgrade:** facebook/react#35494 (two nested lazy components make React discard the server HTML). Seen only
  in an isolated script.
- **L36 (user, 2026-12-23, verbatim):** «1. si, 2. ya lo subi. 3. como lo recomiendes.» Item 1 approves reducing CI (branch
  `ci/only-what-changed`), item 2 is #71 (search test), item 3 is keeping focus after a search, in its own PR. #70 merged
  (`3a5b74c3`) and its patched React confirmed on staging. Making the repository private stays on hold.
- **Evidence (2026-12-23): focus after a search**, branch `fix/search-keeps-focus`. The `/vacantes` search field had
  `key={query.q}`, so every search replaced it and dropped focus. It now stays mounted and only its text follows the URL. «Buscar»
  gets focus back when it started the search; on touch screens the field is left so the keyboard does not cover the results.
- **Evidence (2026-12-23): merged.** #71 `ca58984c` (`main` green, browser tests 5/5), #73 `65f19f2f` (focus), #72 `165f246a` (CI).
- **CI after #72:** a pull request tests only the areas it changes, the API deploys straight from the merge, and browser tests run by
  hand (`docs/aws/flujo-de-entrega.md`). The first run of #72 showed the frontend shards passing in 20 seconds without running a
  test: `RUN_TESTS=true` replaced the test command, because `pnpm test` uses that variable as its prefix. It was renamed and
  `changed-areas.test.sh` rejects the name. Lesson: for a CI change, count the tests that ran, not only the green checks.
