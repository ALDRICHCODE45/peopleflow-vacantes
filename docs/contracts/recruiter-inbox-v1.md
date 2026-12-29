# Recruiter inbox v1

Status: **agreed (2026-12-26)**. Feature document: `odd/tasks/recruiter-inbox.md` (S1-S10). Design: `design/client-approval/09-bandeja.html`.
How it works inside: `backend/docs/inbox.md`.

One place with what depends on a recruiter in all their vacancies. It is a reading of facts: an item appears when the fact happens and leaves when
it is solved, in the inbox or anywhere else. The only thing it stores is what a person postponed.

## Routes and rules

`GET /v2/me/company/inbox?view=todo|waiting|snoozed|done&type=&client_id=&q=&cursor=&limit=` (`requireRecruiter`; limit 1 to 50, 25 by default):

```json
{ "counts": { "todo": 5, "waiting": 2, "snoozed": 1 },
  "types": { "question": 2, "decide": 1, "delivery": 1, "stalled": 1 },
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
- C4 — `late`: `overdue` and `stalled` always; the others when 2 or more business days passed since `at`. Order of `todo` and `snoozed`: late first, oldest first; then the rest, newest first (second round, 2026-12-26: it was the other way round). `waiting`: nearest `due_at` first, without date last, then oldest first. `done`: newest first. Ties by `id`. The cursor is opaque and follows that order.
- C5 — `done` (last 14 days, only their own under C1, at most 100): `done` = `{ "at", "by_name", "result" }`. `answered`: a recruiter's message after a client's question (kind `question`, the newest of each submission). `advanced`: the client's approval moved them (`outcome.moved`, kind `to_move`, `by_name` null). `returned`: their rejection took them back (kind `declined`, `by_name` null; `column-questions-v1.md`). `moved` / `discarded`: the first thing a person did to the participation after `effective_at` of a `declined` or `to_move`.
- C6 — `counts` and `clients` do not depend on the page; `counts` obeys `client_id`; `clients[].count` counts the view asked for, without `client_id`; `clients` has every client with something in any of the three views. A client is a requester of the vacancy (`client` or `internal_area`); without one, `client` is null.
- C10 (2026-12-26, second round) — `types` are the parts of `todo`: `question`; `decide` = `to_move` + `declined`; `delivery` = `undelivered` + `overdue`; `stalled`. They obey `client_id` and nothing else, and add up to `counts.todo`. `type=` filters the items of any view by the same four; `clients[].count` obeys it. An unknown one is `400 invalid_request`.
- C11 — `q=` (at most 100 characters, else `400 invalid_request`) keeps the items that have every word, in any order, without accents or capitals, in: every candidate of the item, the contacts, who wrote or decided, the client, the vacancy, and the text of the client. `counts`, `types` and `clients` do not change with it.
- C7 — `GET /v2/me/company/inbox/count` -> `{ "todo": 5 }`. `PUT /v2/me/company/inbox/{id}/snooze` `{ "until": "<RFC 3339>" }`: strict JSON, after now, at most 60 days, else `400 validation_error` on `until`; 404 when the item is not theirs in `todo` or `snoozed`; 204; repeating replaces. `DELETE` the same path: 204 always. It is kept per person; it does not touch anybody else.
- C8 — A postponed `question`, `to_move`, `declined`, `undelivered` or `overdue` comes back before its time when its `at` is newer than the one it had when it was postponed.
- C12 (2026-12-27) — Type `interview`: its kinds, what they bring and `next_interview` in the count are in `interviews-v1.md` §6.
- C9 — The board (`applications/application/board` `Item`) gives `business_days_in_stage` and `stalled` for every participation with the same rule (7, never placement, never discarded), and so does its detail. Additive; the answer to a write does not carry them.

The approvals of the team add four kinds to `decide` and `waiting`: `docs/contracts/column-questions-v1.md` §2.4.
