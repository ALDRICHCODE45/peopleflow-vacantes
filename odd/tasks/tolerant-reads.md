# Tolerant reads

One unexpected value in an answer of our own API must not hide a whole page (the board, #109; the psychometric result, #122). Writes stay exact.

## Specs

- S1 — A key a page does not know is ignored and reported; the page shows everything else. It never reaches the page (it is taken out before the data is used).
- S2 — Where the page saves by replacing what it read (editors: vacancy, profile, site, checklist, evaluation profile, columns), an unknown key is still refused: ignoring it would erase
  it on the next save. An error is better than a silent loss.
- S2.1 — What somebody reads to accept a change (preview of the columns, of the delivery, of a person who leaves the team) is refused too: a consequence that the page does not know is not left out in silence.
- S3 — Every read says which of the two it is; leaving it out does not compile. No default to forget.
- S4 — What is ignored is reported on the server: the route without ids and the names of the keys, never a value, once per process.
- S5 — Schemas do not change, so what validates a write, or tells two variants apart, is as exact as before.
- S6 — Second slice: a value that is only shown and cannot be read says «No disponible» and the rest stays; an item of a list that cannot be read is counted on screen, never dropped in
  silence. What changes a meaning (`discard`, state, permissions, sessions, the client's decisions, contact) is never guessed.
  - S6.1 — The transport does it (`Readable` in `lib/api/unknown-keys.ts`): `unreadable` names the fields of an item that are not there, `unreadable_items` counts the items of a list. Reported like S4, as `api_unreadable_value`.
  - S6.2 — Where a field is in `unreadable` the screen says «No disponible», never «Sin dato», «No la compartió» or an empty state that lies.
  - S6.3 — Board: person by person. Only shown: `profile.location`, `profile.skills`, `profile.years_of_experience`, `profile.seniority`, `profile.education.highest_completed`, `profile.education.in_progress`,
    `profile.languages`, `profile.professional_title`, `expected_salary`, `corrected_fields`. Anybody else unreadable is counted: «Falta 1 candidato en este tablero: no pudimos leer sus datos. Sigue en la vacante, sin cambios.» /
    «Faltan 2 candidatos en este tablero: no pudimos leer sus datos. Siguen en la vacante, sin cambios.» A move keeps `unreadable` and does not lose the count of a column with somebody unreadable.
  - S6.4 — Candidate's sheet of the board: the same fields, and `screening` (a new type of question), `record` and `original`. The answers tab says «No pudimos leer las respuestas», not «Todavía no hay respuestas».
  - S6.5 — Talent base: list (the profile fields of S6.3, `professional_title`, `current_company`, `corrected_fields`; «Falta 1 candidato en esta lista: no pudimos leer sus datos. Sigue en tu base de talento.») and
    sheet (its fields, and its `participations` one by one: «Falta 1 proceso en esta lista: no pudimos leer sus datos.»). The CSV writes «No disponible» in those cells.
    With anything unreadable, «Editar datos» is disabled and says why: «No pudimos leer todos sus datos. Para no perderlos, la edición está en pausa.» (S2).
  - S6.6 — Inbox: item by item: «Falta 1 asunto en esta lista: no pudimos leerlo. Búscalo en el tablero de su vacante.» / «Faltan 2 asuntos en esta lista: no pudimos leerlos. Búscalos en el tablero de su vacante.»
    With nothing else to show, never the «all done» empty state.
  - S6.7 — The evaluation result stays exact: half a result may lead to a wrong decision about a person, and its failure stays inside its own tab.

## Tasks

- [x] T1 | S1-S5 | the transport: `unknownKeys` in `lib/api/requestJson.ts`, every caller decides, tests, docs | parent
- [x] T2 | S6 | the screens that matter most: board and sheet, talent base, inbox (S6.7: not the evaluation result) | worker
- [x] T3 | walked in the demo with an API that sends something new

## Log

- L1 (user, 2026-12-27, verbatim, to the proposal «al mostrar, tolerantes; al guardar, estrictos; con aviso para nosotros; con excepciones en permisos y respuestas del cliente»): «si, adelante.»
- L2 — Map: 52 of 54 reads go through `requestJson`. It would have avoided #109, not #122 (a known key with an unexpected `null`): that is S6.
- L3 — Found by the parent, not by the map: the editors that replace what they read (S2).
- L4 — A union with two variants alike blames, in zod 3, the keys that only the second one knows (`org-candidates/history`): the fewest keys that make the answer readable are taken out.
- L5 — The test that refused a list of evaluations with `scores` protects that a candidate never receives their result: now it asserts that the result does not reach them and that we are told.
- L6 — 56 tests of 24 files said «one key more refuses everything». Decided one by one: the ones that protect privacy (contacts, history, invitations, evaluations, a candidate's applications, CV upload)
  now assert that the extra data never reaches the page; the previews go back to `refuse` (S2.1); the rest read the same without the key.
- L7 — Decided by the parent: S6.7, and S6.5 «Editar datos» in pause: languages and studies are saved by replacing the whole list.
- L8 — Walked (T3) on desktop and phone over a proxy that changes the real answers: new keys everywhere, a seniority, a language level, a type of question, a source, a kind of matter and of candidate that nobody knows.
  Every page stayed whole and each thing was reported once. Seen and left: in the filters, whoever has an unreadable value is under «Sin dato»; if the preview of a send does not load, the dialog says nothing.
