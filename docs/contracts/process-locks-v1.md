# Process locks v1

What somebody must have before they leave a column, and how it is skipped. Specification: `odd/tasks/process-locks.md` (S1, S2, S6).

## 1. Decisions

| | Decision |
| --- | --- |
| K1 | A column may have `needs`: a list without repeats of `interview_done`, `checklist_done`, `test_finished`, `team_approved`, `client_approved` and `checklist_answered`. Each one only where the column has that; the next column may be Placement. Never in `placement`. Absent or empty is the process of today, byte by byte. |
| K2 | It is looked at only when somebody moves **forward** out of the column. Going back, discarding, recovering and emptying a column that was removed never ask. |
| K3 | Whoever lacks something stays: 409 `stage_needs_pending`, with every need and whether it is met. Nothing is written. |
| K4 | It is skipped by saying why (`skip_reason`, 1 to 300 characters once trimmed). Who: the same people who may change how the vacancy is worked (`vacancy-process-v1`): the owner, its responsible, or any recruiter of a shared team. Anybody else: 403 `stage_needs_forbidden`. With nothing to skip, the reason is ignored and not kept. |
| K5 | The system never skips. A rule that «pasa solo» becomes a proposal, the client's yes becomes «to_move», and the team's yes becomes a proposal. They wait for the recruiter in the inbox, and are not tried again. |
| K6 | There is one way to look at each thing (`internal/shared/stageneeds` and the checklist of the vacancy), shared with the rules of `automations-v1`. |
| K7 | The board, the sheet and the answer of a write say `needs` of each person: one question for each kind, however many people there are. |
| K8 | What the column no longer has is no longer needed: a column without interview, that sends no test, that does not review the checklist or has nothing required in it, whose approval is off, or that is not a client approval column. Otherwise nobody could ever leave. |
| K9 | Sending to the client skips nothing, and answers once who lacks something. |

## 2. In a template and in a vacancy

```jsonc
{ "key": "screening", "name": "Screening", "checklist": true,
  "interview": { "with": "recruiter", "minutes": 30, "mode": "video", "message": null },
  "needs": ["interview_done", "checklist_done"] }
```

| `needs` | Column | It is met when |
| --- | --- | --- |
| `interview_done` | with `interview`, or `purpose: client_interview` | the last interview of this column took place |
| `checklist_done` | with `checklist` | everything required is met |
| `test_finished` | with `psychometric` | they have finished a test; its result is never looked at |
| `team_approved` | `purpose: internal_validation` with `approval` not off | the last approval of this stay says yes (not waiting, rejected, closed or undone) |
| `client_approved` | `purpose: client_approval` | the last submission awaiting this column, in this stay and not withdrawn, was approved |
| `checklist_answered` | with `checklist` | each required criterion is met or not met, never unknown; with nothing required it is not asked |

Refused as the rest of the definition, 400 `validation_error`: `columns[1].needs[0]` is `invalid` (unknown or repeated) or `not_applicable` (the column lacks it); `columns[6].needs` is `not_applicable` in Placement.

The vacancy receives a copy in `settings.columns[stage id].needs`. It is read and changed with `GET`/`PUT /job-drafts/{id}/process`, and it travels back with `as-template` and to a replacement.

## 3. Moving somebody

`POST /v2/me/company/job-drafts/{id}/participations/{pid}/moves`

```jsonc
{ "to_stage_id": "…", "skip_reason": "Ya lo entrevisté el año pasado" }   // skip_reason is optional
```

409, and nothing is written:

```jsonc
{ "error": "stage needs pending", "code": "stage_needs_pending",
  "data": { "stage_id": "…", "stage_name": "Screening", "can_skip": true,
            "needs": [ { "kind": "interview_done", "met": true }, { "kind": "checklist_done", "met": false } ] } }
```

`stage_id` is the column they would leave. `can_skip` says whether whoever asked may send `skip_reason`. The errors of before come first: `stage_skip_not_allowed` is still said of who skips a column.

`POST …/automation-runs/{run_id}/accept` takes the same optional body, `{ "skip_reason": "…" }`, and answers the same 409 and 403. Without a body it is as before.

`POST …/submissions` answers `send_validation_failed` with the reason `needs_pending` for each person who lacks something and would change column.

## 4. Who sees what

- Each person of the board, of their sheet and of the answer of a write: `"needs": [{ "kind": "checklist_done", "met": false }]`. Absent when their column needs nothing or they are out.
- The board: `"can_skip_needs": true` when somebody on it has needs and whoever looks may skip them (K4). Absent otherwise.
- Their history: `"skipped": { "needs": ["checklist_done"], "reason": "…" }` in the move that skipped something. Absent in the others.
- The audit log, in `ParticipationMoved`: `skipped_needs`, without the reason, which is about a person.
- The client sees none of it.

## 5. Data

Migration 00100 adds `skipped_needs` and `skip_reason` to `participation_stage_history`: both or neither, only in a move made by a person. Its way back refuses to throw reasons away.
