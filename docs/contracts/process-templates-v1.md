# Process templates v1

How an agency works, said once. A new vacancy receives a copy. Specification: `odd/tasks/process-templates.md` (S1 to S8).

## 1. Decisions

| | Decision |
| --- | --- |
| T1 | A template is a **definition**: one JSON document, strict on writing. Its columns are named by a **key** (`new`, `screening`, `screening_ok`, `in_process`, `placement`, or `own_1` to `own_3`), never by the id of a vacancy's column. |
| T2 | A vacancy receives a **copy**, in the same transaction that creates it. Changing or archiving a template changes no vacancy. |
| T3 | The copy writes only what differs from what a vacancy has today. **«Directo» writes no configuration at all**: a vacancy without a template keeps working as before. |
| T4 | What had no place in a vacancy (purpose of a column, time per column, how it is sent to the client, how interviews start) lives in a **new table**, `job_draft_process_settings`. The stored pipeline does not change. |
| T5 | Which one: chosen by hand, else the client's, else the company's, else «Directo». An archived one is never chosen. |
| T6 | Every company has two ready ones, «Directo» and «Con visto bueno del cliente». They are ordinary rows, made the first time the company needs them, and can be changed or archived. |
| T7 | Only an **owner** creates, changes, archives, and says who uses each one. Owners and recruiters read them and choose one for a vacancy. A stakeholder gets 403. |
| T8 | The screening questions are part of the form of the vacancy: the page writes them there, where they can be changed before the first save. The API copies everything else. A criterion that points to a question that is no longer in the form is not copied. |
| T9 | A template never keeps the position, the salary, the team, the dates, the client's people or candidates. The delivery date is computed when the vacancy is created. |
| T10 | Salary and contact are never a default of a send. Consent is asked every time. |

## 2. Definition

```jsonc
{
  "schema_version": 1,
  "columns": [                       // 5 to 8, in order; `new` first, `placement` last, the five of the system always there
    { "key": "new", "name": "Nuevos", "purpose": null, "checklist": false, "psychometric": false, "max_days": null },
    { "key": "own_1", "name": "Visto bueno", "purpose": "client_approval", "checklist": false, "psychometric": false, "max_days": 3 }
  ],
  "delivered_in": "own_1",           // any column but `new`
  "substates": ["Oferta", "Primer día"],
  "checklist": [ /* criteria, as in the checklist of a vacancy */ ],
  "questions": [ /* screening questions, as in the form of a vacancy */ ],
  "delivery": { "candidates": 3, "business_days": 5 },   // or null: each vacancy says it
  "client": { "cv": true, "requirements": true, "days": 3, "auto_advance": true, "message": null },
  "interview": { "minutes": 45, "mode": "video", "message": null }
}
```

- `name`: 1 to 40, unique among the columns, as in the pipeline. `interview` in any column but `placement` (column-questions-v1 §3). `purpose` only in `own_*`, never null there: `internal_validation`, `client_approval`, `client_interview`, `other`.
- `max_days`: 1 to 60 business days, or null for the 7 of always. Never in `placement`. `checklist`: neither in `new` nor in `placement`. `psychometric`: not in `placement`.
- `substates`: up to 50 of 1 to 40, unique. `checklist`: up to 50, the rules of `checklist.Replace`. `questions`: the rules of the draft v2. A `screening_answer` criterion points to a question of the same definition.
- `delivery`: 1 to 999 candidates, 1 to 60 days. `client.days`: 1 to 60. `client.message`: up to 2,000. `interview`: 5 to 720 minutes; `video`, `in_person` or `phone`; message up to 1,000.
- Every rejection says its `field` with its path, for example `columns[2].name`.

## 3. Endpoints

All under `/v2/me/company`, with session and an active company.

| | | |
| --- | --- | --- |
| `GET /process-templates` | owner, recruiter | the ones not archived, by name, each with who uses it, and `recommended_id` |
| `POST /process-templates` | owner | `{ id, name, definition }`. The page makes the id: repeating it answers the same, 200 |
| `PUT /process-templates/{id}` | owner | `{ version, name, definition }`. Another version: 409 `process_template_changed` with the current one |
| `POST /process-templates/{id}/archive` | owner | whoever used it goes back to the next of T5 |
| `PUT /process-template-uses` | owner | `{ client_id, template_id }`. `client_id` null is the company; `template_id` null takes it away |
| `GET /job-drafts/{id}/process-template` | who opens the vacancy | which one it started from, its settings, and whether it can still be changed |
| `PUT /job-drafts/{id}/process-template` | who edits the vacancy | `{ template_id }`. Only while it is a draft: afterwards 409 `vacancy_already_published`. It replaces the whole configuration, and every piece gets a new version: whoever had one open does not save over it |
| `GET /job-drafts/{id}/as-template` | who may open the vacancy | `{ definition }`: how that vacancy is worked, to draw its map or, only the owner, to save it. What is off there is not in it |
| `POST /job-drafts?process_template={id}` | as today | without it, T5. Not a template of the company, or archived: 409 `process_template_not_available`. The same `Idempotency-Key` with another template: 409 `idempotency_conflict` |

```jsonc
// GET /process-templates
{ "items": [ { "id": "…", "name": "Con visto bueno del cliente", "version": 1, "definition": {}, "updated_at": "…",
               "company_default": false, "clients": [ { "id": "…", "name": "Distribuidora Cerro Alto" } ] } ],
  "recommended_id": "…", "can_edit": true }
```

- Names: 1 to 60, unique in the company among those not archived, without regard to capitals: 409 `process_template_name_taken`. Up to 50 templates: 409 `process_template_limit`.
- `client_id` is a client or an internal area of the company (`job_draft_requesters`).

## 4. The copy

| Piece | Where | How |
| --- | --- | --- |
| Columns | `job_draft_pipeline_configs` | the five of the system take the ids of the vacancy; an own one, `uuid5(vacancy, "template:" + key)`. Not written when it is what a vacancy has by default |
| Substates | `job_draft_substate_catalogs` | with ids of the vacancy; not written when there are none |
| Checklist | `job_draft_checklists` | the criteria, and the columns that remind of it; not written when there is nothing |
| Psychometrics | `job_draft_psychometric_profiles` | only the columns that send it. What is evaluated is chosen in each vacancy, and nothing is sent until then. Changing the template keeps what was already chosen |
| Delivery | `job_draft_delivery_configs` | the column, how many, and the date: so many business days after today. Not written when `delivery` is null |
| The rest | `job_draft_process_settings` | purpose and time by column id, client, interview, and the template and version it came from. Always written |

A replacement copies the settings of its source with the map of columns it already has (`replacement-processes-v1`, D11).

## 5. What the settings of a vacancy do

- **Time per column**: `businessdays` counts as always; the limit is the one of the column, or 7. Reaching it is already too long, as with the 7. It moves the board («Lleva N días sin moverse»), the inbox («Detenidos»), and the metrics and the dashboard that count stalled candidates. `stalled_threshold_business_days` stays as the general limit.
- **Client**: starting values of the send dialog. **Interview**: starting values of the form. Neither is a permission nor a limit.
- **Purpose**: for the automations of delivery 5. It draws the client's zone in the map and decides nothing today.

## 6. Storage

```sql
process_templates          (id, company_id, name, definition jsonb, origin null|'direct'|'client_approval', version, created_by, created_at, updated_at, archived_at)
process_template_uses      (company_id, client_id null, template_id)   -- one per client, one for the company
job_draft_process_settings (draft_id pk, version, settings jsonb, template_id null, template_version null, template_name)
```

- `origin` is unique per company: it is how a ready one is made once.
- Audit: `process_template.created`, `.changed`, `.archived`, `.assigned`, with ids and versions, never names.
- Deleting a company deletes them with it.

## In the pages

| Where | What |
| --- | --- |
| «Plantillas» | the list and the map of each one. The owner changes, a recruiter reads |
| New vacancy, step 1, «Solicitante» | which one and why, following T5. «Cambiar» chooses by hand, and that stays when the client changes. Its questions enter and leave with it; one that somebody touched stays |
| Draft already saved | the one it has. Changing it asks first, because it replaces the configuration. Its questions are saved with «Guardar borrador» |
| A client's sheet | «Cómo trabajan con este cliente»: its own, or the company's |
| Configuration of a vacancy | which one it started with, and for the owner «Guardar como plantilla» |

- The page sends the template it showed. Archived meanwhile, the save answers 409, nothing written is lost, and the card goes back to the order of T5.
- Without the templates (no answer), a vacancy can still be created: the API chooses, and the page says that its questions will be missing.
