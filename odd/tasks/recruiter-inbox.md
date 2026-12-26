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

## Contract

`GET /v2/me/company/inbox?view=todo|waiting|snoozed|done&client_id=&cursor=&limit=` (recruiting team; an area lead gets 403):

```json
{ "counts": { "todo": 5, "waiting": 2, "snoozed": 1 },
  "clients": [ { "id": "…", "kind": "client", "name": "Cerro Alto", "count": 4 } ],
  "items": [ { "id": "question:<submission_id>", "kind": "question", "late": false, "at": "…", "due_at": null, "business_days": null,
               "vacancy": { "id": "…", "title": "…" }, "client": { "id": "…", "kind": "client", "name": "…" },
               "candidate": { "participation_id": "…", "full_name": "…", "stage": { "id": "…", "name": "…" } },
               "contact_name": "Laura Méndez", "text": "¿Puede viajar?", "reason_code": null, "opened_at": null,
               "submission_id": "…", "snoozed_until": null, "done_at": null, "done_by": null } ],
  "next_cursor": null }
```

`kind`: `question`, `to_move`, `declined`, `undelivered`, `overdue`, `stalled` (todo); `waiting` (waiting). `clients[].count` counts the view asked for.
`GET /v2/me/company/inbox/count` gives `{ "todo": 5 }`, cheap enough for the menu.
`PUT /v2/me/company/inbox/{id}/snooze` `{ "until": "…" }` (after now, at most 60 days) and `DELETE` the same path: only for oneself, only for an item that is theirs, 204, repeatable. A new fact about the same thing (another question) brings it back before its time.

## Tasks

- [ ] T1 | S2-S5 | worker + parent | backend: the reading, the count and the postponing, with its migration (risk 2: who sees what)
- [ ] T2 | S5 | worker + parent | the server says «stalled» on the board and the card obeys it
- [ ] T3 | S3,S6-S8 | parent | the screen
- [ ] T4 | S9,S10 | parent | walk it as a person, both sides, phone and desktop

## Log

L1 — User, 2026-12-26, verbatim: «Puedes iniciar con la bandeja hermano, anota por favor en pendientes que hay que probar todo el sistema como lo haria el usuario [...]» (the rest is in `whole-system-walk.md` S1).
L2 — Decision of the parent: the first slice reads what delivery 1 and the metrics already record. Interviews, notes for the team, tasks handed over and requested documents of the drawing are left out because nothing records them yet; the user is told.
L3 — Found while planning: «stalled» already existed (7 business days, `docs/contracts/company-dashboard-v2.md` §3.2) and the card of the board had been given another number.
