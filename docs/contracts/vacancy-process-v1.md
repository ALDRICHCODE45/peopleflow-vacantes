# The process of a vacancy v1 (internal, employer-only)

Status: **agreed (2026-12-31)**, not implemented. Product source: `odd/tasks/vacancy-config.md` S2 to S4 and S8, and the drawing `design/vacancy-config/` (01, 02, 07).

A vacancy works with its own copy of a process. Until now each piece of that copy was saved apart, and most of them could only be chosen in the template. This contract reads and saves the whole process at once, with people inside.

Related: [process-locks-v1](process-locks-v1.md) — columns may declare `needs` that lock forward moves.

## 1. Rules

| # | Rule |
| --- | --- |
| P1 | **One save, one transaction.** Columns, steps, reminders of the checklist, columns that send the test, times, interviews, approvals, rules, notices, ways back and the column where deliveries count change together or not at all. |
| P2 | **A column is its id.** The keys of a definition (`own_1`…) are only names inside one request: `ids` says which real column each one is. A key without an id is a new column. Reordering never turns a column into another one. |
| P3 | **Who edits**: any owner, and the responsible of the vacancy. In a vacancy of a shared team, that has no responsible, any recruiter of its team. The rest of the team reads it (`can_edit: false`) and gets 403 `process_edit_forbidden` on writing. Outside the team 404, stakeholder 403, as everywhere. |
| P4 | **Nobody moves unless it was chosen.** The only people that move are those in a column that is taken away, to the column chosen for them in `moves`. Without a choice: 409 `stage_occupied`, and nothing is saved. |
| P5 | Such a move is an ordinary one: history, audit, notice to the team, delivery, closing of what waited for an answer. It may skip columns, forward or back, because its column stopped existing. It never goes to `placement` nor to the exit: nobody is hired or discarded by configuring. **No email to the candidate**: a column that sends the test does not send it to whoever comes this way. What the column asks of the team (an approval, a notice) does happen. |
| P6 | What changes counts **from then on**. Turning on an approval or a rule does nothing to who is already in the column. An interview asked for in a column does count as missing for who is there without one (column-questions-v1 I). |
| P7 | What waited looks again before acting (automations-v1 A4): a rule that is not there any more does not act. An approval that waits in a column that stops asking for it is closed, as when it is turned off today. |
| P8 | The base columns (`new`, `screening`, `screening_ok`, `in_process`, `placement`) are never taken away. Only own ones are, and they are kept as retired, to read the history. |
| P9 | A step with somebody in it is not taken away: 409 `substate_in_use`. |
| P10 | The column where deliveries count is changed with the rules of `PUT …/pipeline/delivery`. It cannot be taken away while it is that one: the same request must name another. |
| P11 | **Not of this contract, and kept as they are whatever the request says**: questions of the form, criteria of the checklist, target and date of the delivery, what the client sees (`client.portal`), and what the test evaluates. |
| P12 | A rule, notice, approval or way back that was off and is absent in the request stays off, with what it had. |
| P13 | A finished vacancy is only read. |
| P14 | The template is neither read nor changed. The vacancy still says which one it started from. |

## 2. Reading

`GET /v2/me/company/job-drafts/{id}/process` → 200

```json
{
  "version": "opaque",
  "can_edit": true,
  "read_only_reason": null,
  "definition": { "schema_version": 1, "columns": [], "…": "as GET …/as-template" },
  "ids": { "new": "uuid", "screening": "uuid", "own_1": "uuid" },
  "step_ids": { "in_process": { "Entrevista técnica": "uuid" } },
  "people": { "new": 4, "own_1": 2 },
  "steps_in_use": { "in_process": ["Entrevista técnica"] }
}
```

- `read_only_reason`: `not_responsible` or `finished`; null when it can be edited.
- `step_ids` and `steps_in_use` go by column (column-questions-v1 §4). A column without any is not there.
- `people` counts who is in each column now. Discarded people do not count. A column without anybody says 0.
- `version` covers every piece that P1 writes: if any of them changed, also from its old address, it is another one. It goes back in the body, as in process templates.

## 3. What it would touch

`POST /v2/me/company/job-drafts/{id}/process/preview`, with the body of §4 (`moves` and `confirm_impact` may be missing) → 200

```json
{
  "moves": [{ "from": { "id": "uuid", "name": "Entrevista" }, "people": [{ "participation_id": "uuid", "full_name": "Mariana Ríos" }], "to": ["new", "screening"] }],
  "not_applicable": [{ "column": "own_2", "people": [] }],
  "recovery": [{ "from": { "id": "uuid", "name": "Entrevista" }, "to": "screening", "people": [] }],
  "approvals_closed": [{ "column": "own_1", "people": [] }],
  "interviews_missing": [{ "column": "screening", "people": [] }],
  "touches_people": true
}
```

- `moves`: who has to be given another column, and which ones may be chosen.
- `not_applicable`: a new column behind them. They do not go back; their history says it did not apply.
- `recovery`: discarded people whose column is taken away. If somebody recovers them they come back to `to`.
- It writes nothing, and has the permissions and errors of §4 except `stage_occupied`.

## 4. Saving

`PUT /v2/me/company/job-drafts/{id}/process` → 200, the body of §2 with its new `version`

```json
{
  "version": "the one that was read",
  "definition": {},
  "ids": { "screening": "uuid", "own_2": "uuid" },
  "step_ids": { "Entrevista técnica": "uuid" },
  "moves": [{ "from": "uuid of the column taken away", "to": "own_2" }],
  "confirm_impact": true
}
```

- The definition is validated as that of a template, with the questions and criteria of the vacancy (P11), so a rule that waits for something this vacancy does not have is refused the same way.
- `step_ids` lets a step change its name and still be the same one. A name without an id is a new step, unless one with that name exists.
- Saving what is already there changes no version and writes no audit.

| Status | Code | When |
| --- | --- | --- |
| 400 | `invalid_request` | a body that is not this one; an id that is not of this vacancy; an id used twice; a base column with the id of another |
| 400 | `validation_error` with `fields`, as a template | the definition does not hold |
| 422 | `invalid_move` | to a column that does not exist after saving, to `placement`, or from a column that stays |
| 403 | `process_edit_forbidden` | P3 |
| 409 | `stage_occupied` with `stage_ids` | P4 |
| 409 | `impact_confirmation_required` | it touches people and `confirm_impact` is not true |
| 409 | `substate_in_use` with `substate_ids` | P9 |
| 409 | the errors of the delivery | P10 |
| 409 | `process_finished` as today | P13 |
| 409 | `vacancy_process_changed` | somebody saved after it was read |

Audit: `VacancyProcessChanged` (`columns_added`, `columns_removed`, `people_moved`, counts only), plus the ordinary one of each move.

## 5. The old addresses

`PUT …/pipeline`, `PUT …/pipeline/substates` and the change of an automation keep working while pages that use them are published. When the new pages are live they ask for P3 as well. That is a separate change.
