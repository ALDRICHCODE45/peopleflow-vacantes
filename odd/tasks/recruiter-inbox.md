# The recruiter's inbox (delivery 2)

One place with what depends on the recruiter in all their vacancies, solved right there. Design: `design/client-approval/09-bandeja.html` and
`10-bandeja-en-celular.html`. Architecture: `docs/architecture/procesos-portal-y-automatizaciones.md` §3.5.
Not here: interviews (delivery 3), notes for the team, tasks handed over to a colleague and requests of documents: they need data that does not exist yet.

## Specs

- S1 — User, verbatim (2026-12-24): «que el reclutador tenga todos sus pendientes, su bandeja para responder sin necesidad de abrir la vacante, buscar el candidato, abrir el mensaje, leerlo»; (2026-12-26): «Puedes iniciar con la bandeja hermano».
- S2 — It is a reading of facts, not a list somebody keeps. An item appears when the fact happens and leaves when it is solved, wherever it was solved (inbox, board or detail). Nothing to write down, nothing to tidy up. The only thing stored is what a person postponed.
- S3 — Four views:
  - S3a «Por hacer»: the client asked and nobody answered; approved and waiting to be moved (`outcome.reason` `manual` or `next_is_placement`, not moved since); the client said no and nobody moved or discarded them since; no recipient got the email; the day asked for passed without an answer; a stalled candidate.
  - S3b «Esperando»: sent and not answered, saying whether they opened it, until when, and that we remind them.
  - S3c «Pospuestos»: what this person postponed, until its moment comes; then it goes back to «Por hacer» on its own.
  - S3d «Hechos»: what was solved in the last 14 days, by whom.
- S4 — Whose: what follows a send belongs to whoever sent it, or to the active responsible of the vacancy when they lost access (the rule of the notices); a stalled candidate belongs to the active responsible. Without a responsible, it is shown to the owner. Never an item of a vacancy the person cannot open.
- S5 — One rule for each thing, already written: «stalled» is the one of metrics (DV1, 7 business days, never in Placement) and never while a client has the candidate. The card of the board (`pipeline-movement/turn.ts`) uses 10 calendar days today: it moves to the same rule, given by the server.
- S6 — Solved in place: answer the question (the same endpoint as the tab «Cliente»), move or discard (the same confirmations as the board), postpone (later today, tomorrow at 9:00, Monday at 9:00, a date) and open the detail or the CV. After solving one, the next one opens.
- S7 — Grouped as in the design: «Hoy» and «Se están atrasando» (past its day, or stalled); filtered by client; the number of «Por hacer» in the menu.
- S8 — On a phone the list first and the item full screen, with back; the action at the foot (rule 13.3). Looks like «Base de talento» and «Clientes» where the design does not say otherwise. Every state: loading, empty («No te falta nada»), error, offline, expired session.
- S9 — The client's approval, the board and the notices behave as before.
- S10 — Tried as a person would (`odd/tasks/whole-system-walk.md` S2-S4) before showing it.

- S11 — Second round, direction 01 of `design/recruiter-inbox/` (L10-L12). A work place that takes the whole height under the header of the page, not a card in the middle:
  - S11a A column always in sight with the views, «Por tipo» («Preguntas del cliente», «Te toca decidir», «Envíos por revisar», «Detenidos») and «Clientes», each with its number. It can be hidden, and
    stays as this person left it. A type and a client can be combined, and «Quitar filtro» takes both out. Choosing a view leaves the type; choosing a type goes to «Por hacer».
  - S11b The rows read like mail: who and their client, the date, what happens, the first words, the vacancy; with the initials of the person and the icon of the kind.
    Groups: «Se están atrasando» first, then «Hoy», «Ayer» and «Antes».
  - S11c «Buscar persona, cliente o vacante» over the list, in the view that is open.
  - S11d The conversation as the drawing has it: who writes on the left with their initials, what we wrote in the color of the brand, the reply always at the foot.
  - S11e On a phone: the views as a row, the types and clients behind the button of filters, one screen at a time.
  - S11g On a computer the border between the list and what is open is dragged to give either more room (also with the arrows; a double click brings the usual width back). It stays as this person left it.
  - S11f The address keeps view, type, client, search and item, so that a reload or the back button do not lose the place.

## Contract

`GET /v2/me/company/inbox?view=todo|waiting|snoozed|done&client_id=&cursor=&limit=` (`requireRecruiter`; limit 1 to 50, 25 by default):

```json
{ "counts": { "todo": 5, "waiting": 2, "snoozed": 1 },
  "clients": [ { "id": "…", "kind": "client", "name": "Cerro Alto", "count": 4 } ],
  "items": [ {
    "id": "question:<submission_id>", "kind": "question", "late": false, "at": "…",
    "vacancy": { "id": "…", "title": "…" }, "client": { "id": "…", "kind": "client", "name": "…" },
    "stage": { "id": "…", "name": "…" },
    "candidates": [ { "participation_id": "…", "full_name": "…", "submission_id": "…", "business_days_in_stage": 3 } ],
    "candidates_total": 1,
    "contacts": [ { "contact_id": "…", "full_name": "Laura Méndez", "opened_at": null, "undelivered": false } ],
    "contact_name": "Laura Méndez", "text": "¿Puede viajar?", "reason_code": null,
    "sent_at": "…", "due_at": null, "reminders_sent": 0,
    "snoozed_until": null, "done": null } ],
  "next_cursor": null }
```

- C1 — Whose (S4). Items of a send: `sent_by` while they are a member who is not `stakeholder` and is owner or has an open `vacancy_assignments` row; otherwise the active `responsible` of the vacancy; otherwise every owner. `stalled`: the active `responsible`, otherwise every owner. Same rule as `GetNotificationSender`. Never a process with `process_status='finished'`; `stalled` also never with `status='closed'` (metrics `LoadPipeline`). Another company or a vacancy that cannot be opened: nothing.
- C2 — Kinds, one per candidate, the first that applies, as on the card of the board. Only the latest submission not withdrawn of each participation counts; discarded participations never.
  1. `question` (`question:<submission_id>`): the last message is the client's. `at` = that message, `text` = its body, `contact_name` = its author.
  2. `undelivered` (`undelivered:<batch_id>`): still `sent`, and NO recipient got the invitation (the expression of `itemSQL` in `submissions/infrastructure/postgres/desk.go`). `at` = `sent_at`.
  3. `overdue` (`overdue:<batch_id>`): still `sent` and `due_at` < now. `at` = `due_at`.
  4. `waiting` (`waiting:<batch_id>`): still `sent`, none of the above. `at` = `sent_at`. The only kind of the view `waiting`.
  5. `declined` / `to_move` (`declined:<submission_id>`, `to_move:<submission_id>`): the outcome is written, `effective_at` passed, and nobody did anything with the participation after `effective_at` (a move, a discard or a change of substate: what the board calls `moved_at`); `rejected`, or approved with `outcome.reason` `manual` or `next_is_placement`. `at` = `effective_at`, `contact_name` = who decided, `text` = `decision_comment`, `reason_code`.
  6. `stalled` (`stalled:<vacancy_id>:<stage_id>`): 7 or more business days in the stage, never `placement`, and no submission `sent`, or answered whose outcome is not written yet. Who already asks for something by 1 to 5 is not listed here, not even when that follows somebody else. `at` = the oldest entry.
- C3 — Kinds 2, 3, 4 and 6 are ONE item for all their candidates (`candidates` has at most 50, longest in the stage first; `candidates_total` is exact; `stage` is null when they are in several). A candidate with a question leaves the group of their send and is listed on their own.
- C4 — `late`: `overdue` and `stalled` always; the others when 2 or more business days passed since `at`. Order of `todo` and `snoozed`: not late first, newest first; then late, oldest first. `waiting`: nearest `due_at` first, without date last, then oldest first. `done`: newest first. Ties by `id`. The cursor is opaque and follows that order.
- C5 — `done` (last 14 days, only their own under C1, at most 100): `done` = `{ "at", "by_name", "result" }`. `answered`: a recruiter's message after a client's question (kind `question`, the newest of each submission). `advanced`: the client's approval moved them (`outcome.moved`, kind `to_move`, `by_name` null). `moved` / `discarded`: the first thing a person did to the participation after `effective_at` of a `declined` or `to_move`.
- C6 — `counts` and `clients` do not depend on the page; `counts` obeys `client_id`; `clients[].count` counts the view asked for, without `client_id`; `clients` has every client with something in any of the three views. A client is a requester of the vacancy (`client` or `internal_area`); without one, `client` is null.
- C7 — `GET /v2/me/company/inbox/count` -> `{ "todo": 5 }`. `PUT /v2/me/company/inbox/{id}/snooze` `{ "until": "<RFC 3339>" }`: strict JSON, after now, at most 60 days, else `400 validation_error` on `until`; 404 when the item is not theirs in `todo` or `snoozed`; 204; repeating replaces. `DELETE` the same path: 204 always. It is kept per person; it does not touch anybody else.
- C8 — A postponed `question`, `to_move`, `declined`, `undelivered` or `overdue` comes back before its time when its `at` is newer than the one it had when it was postponed.
- C9 — The board (`applications/application/board` `Item`) gives `business_days_in_stage` and `stalled` for every participation with the same rule (7, never placement, never discarded), and so does its detail. Additive; the answer to a write does not carry them.

## Tasks

- [x] T1 | S2-S5, C1-C9 | worker + parent | backend: the reading, the count and the postponing, with its migration (risk 2: who sees what)
- [x] T2 | S5 | worker + parent | the server says «stalled» on the board and the card obeys it
- [x] T3 | S3,S6-S8 | parent | the screen
- [x] T4 | S9,S10 | parent | walk it as a person, both sides, phone and desktop

## Log

L1 — User, 2026-12-26, verbatim: «Puedes iniciar con la bandeja hermano, anota por favor en pendientes que hay que probar todo el sistema como lo haria el usuario [...]» (the rest is in `whole-system-walk.md` S1).
L2 — Decision of the parent: the first slice reads what delivery 1 and the metrics already record. Interviews, notes for the team, tasks handed over and requested documents of the drawing are left out because nothing records them yet; the user is told.
L3 — Found while planning: «stalled» already existed (7 business days, `docs/contracts/company-dashboard-v2.md` §3.2) and the card of the board had been given another number.
L4 — Decision of the parent: what is one matter is one item. Ten candidates sent together and not answered are one item, not ten; the same for those stalled in one stage of one vacancy. Otherwise the inbox would be the list nobody opens.
L5 — The rule of 7 business days and its calendar (`businesscalendar.IsBusinessDay`) go to one shared place injected by `cmd/api`, so that metrics, board and inbox cannot disagree.
L6 — User, 2026-12-26, before going to sleep, verbatim: «Me ire a dormir hermano, cuando termines de hacer lo que estes haciendo, propongo hacer las pruebas de las que te comente, tienes permiso para publicar y para todo lo que creas conveniente, antes de irme, necesitas algo de mi?» Answer: nothing. Order: finish and publish the inbox, then the walk of `whole-system-walk.md`.
L7 — The backend of the worker was rewritten by the parent: a recruiter who is not an owner never got what they had sent (`hasAccess` only knew owners), the board swallowed its errors, and there were no integration tests. Kept from it: the shared calendar, the migration and the wiring.
L8 — The board refuses keys it does not know (the cause of #109), so the order of publishing is: first the board that accepts `stalled`, then the API, then the screen.
L9 — Published in three steps: #113 (board), #114 (API, native review approved, independent verification of C1-C9 without problems) and #115 (screen). In staging on 2026-12-26. Walked against the real API at 1440, 390 and 320 px.
L10 — User, 2026-12-26, on the published screen, verbatim: «no esta nada mal realmente, en serio que no, sin embargo, mi postura era algo asi: [an admin inbox with a column of views, types and saved views, each with its count, then the list, then the conversation] (me parece que ya te lo habia comentado no? [...]), Mira, shadcn tiene algo: [block sidebar-09, «Collapsible nested sidebars»: an inbox read like mail] que me parece interesante por lo menos [...] creo que podemos tomar las dos capturas de referencia que te di como un punto de partida.. de nuevo, lo de hoy no me disgusta para nada, pero creo que puede ser mucho mejor».
L11 — The approved drawing (`design/client-approval/09-bandeja.html`) already had the column of views and clients and the whole height; the parent built tabs inside a card instead, and did not say so. Second round in `design/recruiter-inbox/`: 01 «Vistas, lista y conversación» (recommended), 02 «Como un correo», 03 «La persona al lado», 04 the 01 on a phone. They only use what the API already knows. New for the API if 01 or 02 are chosen: counts by type, and search.
L12 — User, 2026-12-26, verbatim: «1. la 01 esta bien.» The order of the groups changes with S11b: the late ones go first (C4 had them after), because the drawing chosen has them first.
L13 — User, 2026-12-27, on the demo, verbatim: «me encanta, de verdad, la ux/ui es sumamente buena [...] lo unico que me gustaria agregar, es un detalle sumamente pequeno, que en desktop, se pueda redimensionar y es solamente la ventana del "hecho" [the open conversation] por medio de su borde con "hechos" [the list]». S11g.
