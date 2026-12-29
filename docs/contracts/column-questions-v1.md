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
