# The four questions of a column v1

Each column answers what it needs of four questions: what happens here, what is needed to leave, where they go if it goes well and if it goes badly, and what happens if nobody does anything. Specification: `odd/tasks/configurable-processes.md`; drawings: `design/configurable-processes/`. It extends `process-templates-v1.md` and `automations-v1.md`: same definition, same copy, same engine. It is built in slices; this document only says what exists.

## 1. If the client says no

| | Decision |
| --- | --- |
| N1 | A column with purpose `client_approval` may say where somebody goes when the client says no. Without it, they stay and the recruiter is asked, as before. |
| N2 | They only go **back**, to a column of the same path that is before that one. Nobody is ever discarded by it. |
| N3 | It happens when the answer takes effect, ten minutes after it was given, as the yes: until then the client may change it. |
| N4 | It applies only to somebody who is still in the column where they waited for that answer. Whoever was moved meanwhile stays where they are. |
| N5 | What counts is what the vacancy says at that moment, not what it said at the send. |
| N6 | It can be undone while they are still there and nothing else happened, as an advance, however many columns they had gone back. The answer of the client stays, and so does a delivery that it had completed. |
| N7 | «Ya lo vio el cliente» is a fact and is not stored: somebody whose last send to the client of the vacancy was answered, and who is now in a column before the one where they waited. It is always shown, and it cannot be turned off. |

### In a template and in a vacancy

```jsonc
// a column of a definition; absent: ask
{ "key": "own_2", "purpose": "client_approval", /* … */ "on_no": { "to": "screening" } }
// settings.columns of a vacancy, by the id of the column
{ "purpose": "client_approval", "on_no": { "to": "<stage id>", "off": true } }     // off only when it was turned off in this vacancy
```

- `on_no` in another purpose, to itself, to a later column or to one that is not there: `columns[i].on_no.to` (or `columns[i].on_no`) `invalid`. A template without it is byte by byte the one of before, so `schema_version` stays 1.
- The copy changes the key for the id of the column. A replacement keeps it with its new columns, and drops it when the column is not there.
- `GET /job-drafts/{id}/process-template` lists it in `automations` as `kind: "return"`: `stage_id`, `stage_name`, `next_name` (where they go back to), `when: "client_rejected"`, `mode`, `to` and `text` null, `enabled`, and `applies` false when the column it went to is gone or is not before any more.
- `PUT /job-drafts/{id}/automations/{stage_id}/return` `{ version, enabled }`, as the others.

### What it leaves

- The outcome of the submission: `{ "moved": true, "reason": "rejected", "from_stage_id", "to_stage_id", "history_id" }`. Without going back it stays `{ "moved": false, "reason": "rejected" }`, as today.
- Audit `SubmissionReturned` and `SubmissionReturnUndone`, by ids only.
- In the inbox, a rejection that went back is in «Hecho» with the result `returned` and the column where they are now. The notice to the recruiter does not change: it already says what the client answered.
- In the history of the candidate each move by the client's answer says which one: `client_answer` `approved` or `rejected`, also after it was undone. It is absent in every other entry.
- The board and the candidate's answer say `seen_by_client` (N7). The answer to a move says it only when it is true.
- Undoing it asks nothing in the inbox: whoever undid it already knows.

## 2. The approval of the team

Somebody of the company, «el encargado», says yes or no about each person before they go on. Built in slices (§2.6).

| | Decision |
| --- | --- |
| E1 | A column with purpose `internal_validation` may ask for it. Without the key `approval` it does nothing, as before: existing templates and vacancies do not change. |
| E2 | A template never names the person (as A11). Each vacancy says who it is; nobody chosen means the owners. |
| E3 | It may be any active owner or recruiter of the company, in the team of the vacancy or not. Choosing them **does not add them to the team**: a team member gets credit for a placement and sees the whole vacancy. They read only who is sent to them. |
| E4 | Entering the column asks for it, once per stay. Whoever was already there when it was turned on is asked for by hand. |
| E5 | The recruiter's note goes with the request, and can be written or changed until it is answered. |
| E6 | A yes moves them to the next column or proposes it (`mode`); a no sends them back (`on_no`, §1) or asks the recruiter. Both act 10 seconds later (A5), are the ordinary move (A8), and are undone while nothing else happened. Never Placement (A6) and never a discard. |
| E7 | An owner may always answer. In their inbox it appears only when nobody is chosen, when the chosen one can no longer answer, or when it is late. The first answer counts; the other is told who answered. |
| E8 | Silence is never a yes. After `days` business days it is late: whoever has to answer is reminded once. |
| E9 | Moving or discarding the person closes the request without an answer. |
| E10 | Who answered, what and when stays for ever, also after an undo or when that person leaves the company. |

### 2.1 In a template and in a vacancy

```jsonc
// a column of a definition, and settings.columns[stage id] of a vacancy (there, plus "off": true when it is turned off)
{ "key": "own_1", "purpose": "internal_validation", "approval": { "mode": "auto", "days": 2 }, "on_no": { "to": "screening" } }
```

- `mode`: `auto` | `propose`. `days`: 1 to 60 business days.
- `approval` in another purpose, or in a column followed by `placement` with `mode: auto`: `columns[i].approval` (or `.mode`) `not_applicable`.
- With `approval`, `advance` in the same column is `not_applicable`: what moves them is the answer, and another rule would go before it.
- In a vacancy whose next column became Placement, a yes only proposes it and it is listed as `propose`.
- `on_no` is now also accepted in `internal_validation`, only with `approval`. Everything else of §1 stays.
- In `automations` of a vacancy it is `kind: "approval"`, `when: "team_approved"`, with `mode`; its no is `kind: "return"`, `when: "team_rejected"`.

### 2.2 Who it is

`GET /job-drafts/{id}/approver` → `{ "version": 3, "approver": { "id", "full_name" } | null, "can_answer": true, "suggested": { "id", "full_name" } | null, "options": [ { "id", "full_name", "role" } ] }`

- `can_answer: false`: they are no longer an active owner or recruiter. The owners answer meanwhile.
- `suggested`: the last one chosen by the company in another vacancy, still active; null when there is one already.
- `PUT /job-drafts/{id}/approver` `{ "version", "user_id": "…" | null }`. Whoever may configure the vacancy, also published; not finished. Another version: 409 `process_settings_changed` with the current one. Somebody who cannot be: 400 `user_id` `invalid`; nobody is said with `null`, and without the key it is `required`. The version only grows, also when nobody is left. It answers as the `GET`, and what is waiting passes to the new one. Audit `VacancyApproverChanged`, by ids.
- A replacement process keeps it. A template saved from a vacancy does not.

### 2.3 The request

```text
team_approvals  id, company_id, process_id, participation_id, stage_id, asked_by (null: the entry), note, asked_at, due_at,
                status (waiting | approved | rejected | closed), reason_code, comment, answered_by, answered_at,
                acts_at, outcome (moved | proposed | returned | stayed | undone), history_id, reminded_at
```

One `waiting` per person and column. Ids and closed values, plus the note and the comment, which are personal data and go away with the participation.

| | |
| --- | --- |
| `POST /job-drafts/{id}/participations/{pid}/approval` `{ note? }` | asks by hand, or writes the note of the one that waits. 201 or 200 |
| `GET /approvals/{id}` | what whoever answers reads: `vacancy`, `stage_name`, `candidate` (name, profile, name of the CV, answers, criteria of the checklist with their marks and notes), `note`, `asked_by_name`, `asked_at`, `due_at`, `late`, `answer` and `can_undo`. Once they left the column without an answer: 409 `approval_closed` |
| `GET /approvals/{id}/cv` | the CV, with the rules of the board |
| `PUT /approvals/{id}/answer` `{ "decision": "approved" \| "rejected", "reason_code"?, "comment"? }` | the chosen one or an owner. 204. A reason only with a no; a comment with either. The same twice is once. Already answered by another: 409 `approval_already_answered` with who |
| `POST /approvals/{id}/undo` | within the rule of E6: they are where they were and it is asked again with its note. 200 with `{ "asked_id" }`, the approval that waits now (null when the column no longer asks), or 409 `approval_cannot_undo` |

Anybody else gets 404. Contact data and expected salary are not in it.

### 2.4 Where it is seen

- **Inbox of whoever answers**: `approval:<id>`, in «Por decidir», with the note in `text` and who sends them in `contact_name`; late when `due_at` is over. In «Hecho», with `approved` or `rejected`.
- **Inbox of who follows the vacancy**: `approval_waiting:<id>` in «Esperando», with who has to answer in `contact_name` (null: the owners); `team_declined:<id>` and `team_approved:<id>` in «Por decidir», when a no left them there or a yes only proposed it, until somebody does something. In «Hecho», `advanced` or `returned`. Whoever follows it and also answers has only `approval`.
- Those items have `approval: { id }`. While it is asked, or its answer waits for a decision, nobody is `stalled`.
- **Board and detail**: `approval: { id, status, answerer_name, note, asked_at, due_at, late, settled, answered_by_name, reason_code, comment }` of their stay of now; `settled` once the answer took effect. The board says in `approval_stage_ids` which columns ask, and in `client_stage_ids` where people wait for the client; each absent when there is none. Absent when there is none, and in the answer to a write.
- **Whoever came back because of a no**: `team_declined: { approval_id, by_name, reason_code, comment }` in the board and the detail, until they are moved or discarded.
- **History**: a move by an answer has `team_answer: { decision, by_name, reason_code, comment }`, also after it was undone. Absent in any other.

### 2.5 Questions and emails

Whoever answers may ask something before deciding, and the request keeps waiting.

| | |
| --- | --- |
| E11 | Only while it waits, and only whoever may answer it (the chosen one or an owner). A question decides nothing and moves nobody. |
| E12 | It is replied by whoever follows the vacancy (its team, or an owner). Any of them: the first reply is enough, and more can be written by both sides until it is answered. |
| E13 | Time spent waiting for a reply is not theirs: while the last message is a question, the request is not `late`, and the reply gives them the days again from that moment. |
| E14 | The messages stay with the request after it is answered or closed, to be read, and go away with the participation. An undo that asks again (§2.3) starts without them, with its note. |

```text
team_approval_messages  id, approval_id, author_id, side (approver | recruiter), body (1 to 1000), created_at
```

- `POST /approvals/{id}/messages` `{ "id", "body" }` by whoever answers, and `POST /job-drafts/{id}/participations/{pid}/approval/messages` `{ "id", "body" }` by whoever follows it. The `id` comes from the page, so the same one twice is written once. 201; 409 `approval_already_answered` or `approval_closed`; anybody else, 404.
- `GET /approvals/{id}` and the `approval` of the detail (never the board) have `messages: [ { id, side, author_name, body, created_at } ]`. The board says only `question: true` while a question has no reply.
- **Inbox**: `approval_question:<approval id>` in «Por hacer» of who follows the vacancy, with the question in `text`, until it is replied. For whoever asked, the same `approval:<id>` goes to «Esperando» meanwhile, and comes back when they reply. While there is a question, `approval_waiting` is not there: it is not them who is awaited. Who asks is in `contact_name`. Theirs has `approval: { id, asked: true }`.
- Audit `TeamApprovalQuestionSent`, by ids: never the text.

**Notices.** Three types for members, `operational`, `normal`, on in the bell and by email, and each one can turn them off. As in §2.6: never to who did it, how many and in which vacancy, never who; the text of a question is only read in PeopleFlow.

| | |
| --- | --- |
| `approval_asked` | to whoever has to answer (relation `approver`: the chosen one while they may answer, or the owners), when somebody enters, is asked by hand, or is replied. One item per person and day, so that each one leads to who it is about and goes away when it is answered; and one email per vacancy each ten minutes. Payload `{ change: asked \| replied }` |
| `approval_question` | to the team of the vacancy, when whoever answers asks something. One item each; one email per vacancy each ten minutes |
| `approval_late` | to whoever has to answer, and to the owners, once per date, when `due_at` is over (E8) and it is not waiting for a reply. One item each; one email per vacancy each ten minutes |

What was answered, or closed, before the email leaves is not told: its item is resolved.

### 2.6 The recruiters of the vacancy know

Every change of a candidate reaches the team of the vacancy (relation `team`: active assignments, never a stakeholder), and never whoever made it. Two notification types for members, `operational`, urgency `normal`, on in the bell. Their email is on too, and each one can turn it off: how many and in which vacancy, never who (`notifications-v2`, T22 to T26). Those of the same vacancy within ten minutes are one email, also the answers, which the bell tells one by one; and nothing is sent about what was already read in the bell.

| | |
| --- | --- |
| `candidate_moved` | somebody was moved, discarded or recovered, by a colleague, by a rule or by the client's answer. Grouped by vacancy and day (group rule `moves`), as the applications. Payload `{ change: moved \| discarded \| recovered, to_stage_id }` |
| `team_answered` | whoever is in charge said yes or no. One item each (`n`). Payload `{ decision, outcome: moved \| proposed \| returned \| stayed \| left, reason_code?, to_stage_id? }`, with whoever answered as the actor. The comment is never copied: it is read in the candidate |

- **One fact, one notice.** A move that the system makes because whoever is in charge answered gives only `team_answered`. One that it makes because the client answered gives `candidate_moved` to the team except whoever sent them, who already gets `client_answered`.
- `team_answered` is told when the answer takes effect, in its same transaction, and not when it is given: an answer undone before that tells nothing. The new audit event `TeamApprovalTookEffect` (`approval_id`, `vacancy_id`, `decision`, `outcome`, `reason_code`, `stage_id`, `to_stage_id`) is what is captured; its actor is whoever answered. An answer that found the person already elsewhere is still told, with `left`: nobody has anything to decide. With `stayed` a no asks the recruiter.
- The payload has ids and closed values only; the names of people and columns are resolved when it is read, as today; the column comes in `stage_name` of the item. A column that is gone is said without its name.
- Links: `participation` when it is about one person; `vacancy_candidates` for a group.
- The candidate's own notices do not change: the same event may tell the candidate and the team, each with its type.
- Words of the bell: «Olga dice que Diego no avanza» / «Regresó a Screening. Motivo: por ubicación o disponibilidad», «Olga dio el visto bueno a Mariana» / «Pasó a Visto bueno del cliente» or «Te toca moverla de columna» when it is only proposed, «Rafa movió a Diego a En proceso», «PeopleFlow movió a …» without an actor, «3 cambios en Jefe de Almacén» with the names for a group.

### 2.7 Order of building

1. Template, copy, vacancy and who it is (§2.1, §2.2). Nothing acts yet.
2. The request, its answer, its effects and its undo (§2.3), and where it is seen (§2.4).
3. Questions and emails (§2.5).
4. Pages. Nothing is offered in the template until they are there.

## 3. An interview in any column

«Al principio se hacía una entrevista con el candidato [...] no era con el cliente, era con el reclutador, y ahí el reclutador decidía» (S3). Today an interview is a purpose of an own column, always with the client, and one way of doing it for the whole process.

### 3.1 In a template and in a vacancy

```jsonc
// a column of a definition, and settings.columns[stage id] of a vacancy
{ "key": "screening", "interview": { "with": "recruiter", "minutes": 20, "mode": "phone", "message": null } }
```

| # | Rule |
| --- | --- |
| I1 | Any column except `placement`. One per column; several columns may have one, each with its own length, way and message (the ranges of `definition.interview`) |
| I2 | `with`: `recruiter`, `client` or `both`. It only prepares the form: whoever schedules may invite anybody else, as today |
| I3 | It lives together with the checklist, the test, the approval and the steps of a column. It is not a purpose any more, but a column with purpose `client_interview` and without `interview` still means «with the client», as `definition.interview` says: nothing saved before changes |
| I4 | `definition.interview` stays as what an interview scheduled by hand in a column without one starts with |
| I5 | `advance` with `interview_done` applies to every column with an interview, with the limits of any rule (never into Placement, never beside an approval) |
| I6 | An answer of an interview never discards nor hires anybody (E12) |

Refused with `columns[i].interview`: `not_applicable` in `placement`; `.with`, `.minutes`, `.mode`, `.message` as `definition.interview`.

### 3.2 What happens to the person

| # | Rule |
| --- | --- |
| I7 | Whoever is in a column with an interview, without one scheduled since they entered, waits in «Por agendar» with the new reason `column`. Scheduling, moving or discarding them takes them out. The approval of the client goes first when both are true: it carries their days |
| I8 | `to_schedule[]` gains `with` and `stage` (`{id, name}`), null for the other reasons. Whose it is follows E14, without an author: the active responsible, else the owners |
| I9 | The form starts with the length, way and message of the column. `recruiter`: with whoever schedules, and no contact. `client`: the contacts, as today. `both`: both |
| I10 | The board, and the detail of one person, say `interview_due: { with }` while that person lacks it by the rule of I7 (absent otherwise). The card then says «Falta agendar su entrevista», with its button, before the approval that waits and after a question. Not a list of columns: that would ask again for one that already took place |
| I11 | «¿Cómo fue?» works as today. With the rule on, it moves or proposes ten seconds later |

### 3.3 Order of building

1. The pages read `with`, `stage` and `interview_due`, absent or not (strict schemas), and ignore what they do not use.
2. The API: definition, copy, settings, rule, «Por agendar», board.
3. The pages: the piece «Entrevista» goes on a column, its panel, the map, the walk, the card and the form.

## 4. Steps in any column, and long processes

«Pasos en cualquier columna» (approved 2026-12-31). A step says where somebody is inside a column, without making another one. Until now only `in_process` had them.

### 4.1 In a template and in a vacancy

```jsonc
// a column of a definition
{ "key": "own_2", "steps": ["Lo está pensando", "Lo quiere más adelante"], "on_no": { "step": "Lo quiere más adelante" }, "space": 120 }
```

| # | Rule |
| --- | --- |
| ST1 | `steps`: names in the order they are shown, absent when there are none. Any column except `placement`. At most 50 in the whole process, 40 characters each. A name is not repeated inside a column, and may be in two different ones |
| ST2 | `substates`, the list of a definition from before, are the steps of `in_process`. It is still accepted there, never beside `steps` of that column, and always answered empty. Nothing stored is rewritten: it is read that way |
| ST3 | A step belongs to its column. Taking a column away takes its steps with it; a step with somebody in it is not taken away on its own (409 `substate_in_use`) |
| ST4 | Whoever changes column, leaves or comes back starts without a step. The history keeps the ones they went through. A change of step is not a new stay: in the board, `stage_since` says since when they are in the column (absent for whoever left and in the answer to a write), and orders it; `moved_at` is still the last thing that somebody did |
| ST5 | `on_no: { "step": name }`, only in `client_approval` and never beside `to`: when the client says no, the person stays in the column and goes to that step, once the answer takes effect (N2) and only if they are still there. It is a change of step made by the system. There is nothing to undo: the step is changed by hand. What waits in the inbox and on the board is the same as when nobody moves: the step that the system put does not count as somebody having seen the answer, and does not change `moved_at` |
| ST6 | The step of a person is chosen among those of their column: another one is 409 `step_of_another_column`, also for somebody discarded |
| LN1 | Up to 12 own columns, `own_1` to `own_12`: 17 in all. It is the same number for every company until there are plans |
| LN2 | `space`: 10 to 400, how much more room there is on the map before that column. Absent when there is none; never in the first one. It changes nothing else, and everybody sees it |

Refused: `columns[i].steps` `not_allowed` in `placement`, `too_long`; `columns[i].steps[j]` as any name, `duplicate`; `columns[i].on_no` `invalid` with both or none, `columns[i].on_no.step` `invalid` when it is not one of its steps; `columns[i].space` `not_allowed` in `new`; `substates` `invalid` beside the steps of `in_process`.

In a vacancy the catalog keeps `{id, name, stage_id}`; without `stage_id` it is of `in_process`. `settings.columns[id]` keeps `space` and `on_no: { "step": id }`.

### 4.2 Where it is read

- `GET …/process`: `step_ids` and `steps_in_use` go by column: `{ "own_2": { "Lo está pensando": "uuid" } }` and `{ "own_2": ["Lo está pensando"] }`. When saving, a `step_ids` whose value is a string is a step of `in_process`, as before.
- The board: each of `substates[]` says its `stage_id`.

### 4.3 Order of building

1. The pages read both shapes and up to 17 columns, and go on writing the one of before.
2. The API.
3. The pages: steps in every column, the map with room, the board that folds what is empty.

