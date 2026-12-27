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

## Tasks

- [ ] T1 | S1-S5 | the transport: `unknownKeys` in `lib/api/requestJson.ts`, every caller decides, tests, docs | parent
- [ ] T2 | S6 | the screens that matter most: board and sheet, talent base, inbox, evaluation result | parent
- [ ] T3 | walked in the demo with an API that sends something new

## Log

- L1 (user, 2026-12-27, verbatim, to the proposal «al mostrar, tolerantes; al guardar, estrictos; con aviso para nosotros; con excepciones en permisos y respuestas del cliente»): «si, adelante.»
- L2 — Map: 52 of 54 reads go through `requestJson`. It would have avoided #109, not #122 (a known key with an unexpected `null`): that is S6.
- L3 — Found by the parent, not by the map: the editors that replace what they read (S2).
- L4 — A union with two variants alike blames, in zod 3, the keys that only the second one knows (`org-candidates/history`): the fewest keys that make the answer readable are taken out.
- L5 — The test that refused a list of evaluations with `scores` protects that a candidate never receives their result: now it asserts that the result does not reach them and that we are told.
- L6 — 56 tests of 24 files said «one key more refuses everything». Decided one by one: the ones that protect privacy (contacts, history, invitations, evaluations, a candidate's applications, CV upload)
  now assert that the extra data never reaches the page; the previews go back to `refuse` (S2.1); the rest read the same without the key.
