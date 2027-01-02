# Process fields v1

What each company wants to know of a person in its process, with its own names, and the column that asks for it. Specification: `odd/tasks/process-locks.md` (S8). Drawing: `design/process-fields/`. It builds on [process-locks-v1](process-locks-v1.md).

## 1. Decisions

| | Decision |
| --- | --- |
| F1 | A template has `fields`: what may be written of each person. A vacancy receives a copy with **the same ids**, as with everything else of its template, and changes its own. At most 40, and no two with the same name. |
| F2 | A column has `asks: { enter: [ids], leave: [ids] }`. To enter is asked when somebody would arrive **going forward**; to leave, when they would go forward from it. Never `enter` in `new` (whoever applies arrives there) nor `leave` in `placement`. |
| F3 | It is a lock as the others (process-locks-v1 K2 to K9): only forward, 409 `stage_needs_pending`, skipped with a reason by who may, never by the system. |
| F4 | A value belongs to a person in a vacancy, not to the candidate: another vacancy of the same company does not see it. Who wrote it last and when is kept, and nothing else. |
| F5 | Writing values never moves anybody, and moving never writes values. The window saves first and moves afterwards, so what was written is not lost if they cannot move. |
| F6 | A file of a field **is a document of that person** (`placement-vacancy-documents-v1`): uploaded, verified, downloaded and deleted there. The value only says which one. Deleting the document empties the field. |
| F7 | The type of a field does not change once somebody has a value in it: 409 `field_in_use` with `data: { id, name }`. The name, the options and where it is asked do. An option with values is not taken away either. `GET …/process` says `fields_in_use` and `options_in_use`, the ids with values, so that the page says it before. Taking the field away hides its values without deleting them: putting it back (same id) brings them back. |
| F8 | Only the team reads them. Nothing goes to the client, the candidate, the emails nor the audit log, that only says which fields were written. Sharing one with the client is another task, off by default. |
| F9 | What PeopleFlow knows alone (interview, checklist, test, a yes) happens in a column, so it is only asked to leave it. `needs` does not change. |

Absent `fields` and `asks` is the process of today, byte by byte, in the template, the vacancy, the board and the answers.

## 2. In a template and in a vacancy

```jsonc
{ "schema_version": 1,
  "fields": [
    { "id": "8f0c…", "name": "Sueldo final acordado", "type": "money", "currency": "MXN" },
    { "id": "1b2d…", "name": "Fecha de ingreso", "type": "date" },
    { "id": "77aa…", "name": "INE del candidato", "type": "file", "formats": ["pdf", "image"] },
    { "id": "c3e1…", "name": "Disponibilidad", "type": "choice", "options": [ { "id": "…", "label": "Inmediata" }, { "id": "…", "label": "En un mes" } ] } ],
  "columns": [ { "key": "own_2", "name": "Oferta", "asks": { "enter": ["77aa…", "8f0c…", "1b2d…"], "leave": [] } } ] }
```

| `type` | More | Value | Limits |
| --- | --- | --- | --- |
| `text` | | `"…"` | 1 to 2,000 characters, trimmed |
| `number` | | `"1250.5"` | decimal in a string, up to 12 digits and 4 decimals, may be negative |
| `money` | `currency`: `MXN` or `USD` | `"28000.00"` | from 0, up to 12 digits and 2 decimals |
| `date` | | `"2027-01-18"` | a real day, from 1900 to 2200 |
| `yes_no` | | `true` or `false` | both are an answer |
| `choice` | `options`: 2 to 20, `label` of 1 to 60, without repeats | the id of an option | one of them |
| `file` | `formats`: one or more of `pdf`, `word`, `image` | `{ "document_id": "…" }` | a document of this person in this vacancy, in one of those formats |
| `link` | | `"https://…"` | `https` or `http`, up to 2,000 characters |

Ids are UUIDs, kept in lower case. `name`: 1 to 60, in one line and with single spaces. Refused with the definition, 400 `validation_error`: `fields[0].name`, `fields[2].formats`, `columns[3].asks.enter[1]` (`invalid`, `not_applicable`, `too_long`, `required`, `duplicate`, `not_allowed`). A key that the type does not use is `invalid`. An id of `asks` that is not in `fields` is `invalid`; the same one may be asked in several columns, and once in each list.

`asks.enter` and `asks.leave` are always both there. In a vacancy: `settings.fields` and `settings.columns[stage id].asks`. `GET`/`PUT /job-drafts/{id}/process`, `as-template` and a replacement carry them. The people of a replacement start without values.

## 3. Writing values

`PUT /v2/me/company/job-drafts/{id}/participations/{pid}/fields` — whoever may move that person; not in a finished vacancy.

```jsonc
{ "values": { "8f0c…": "28000", "1b2d…": "2027-01-18", "c3e1…": null } }   // null empties it
```

1 to 40 values, all or none. 200 with the `fields` of §4. Two people writing different fields do not step on each other; on the same one, the last wins. It does not change the version of the person nor their history.

- 400 `validation_error` with `values.<field id>` for each one that is wrong. A field that the vacancy does not have, and a file that is not a document of that person, are `not_found`. `null` is the only way of emptying: a blank text is `required`.
- For a file: upload it first to `POST …/participations/{pid}/documents`, and write its id. The document that was there before stays among their documents.

## 4. Reading them

- **The sheet** (`GET …/participations/{pid}`): `fields`, in the order of the vacancy, with `id`, `name`, `type`, what the type adds, `value` (or `null`), `written_by: { id, name }` and `written_at`, and `asked: [{ stage_id, when: "enter" | "leave" }]`. A file says `{ document_id, name, size, content_type }`. Absent when the vacancy has none.
- **The board**: `fields`, only the definitions, when the vacancy has some. No value travels with it.
- **`needs`** of a person, and of the 409: `{ "kind": "field", "field_id": "8f0c…", "stage_id": "…", "when": "enter", "met": false }`, after those of their column. To enter are those of the next column, which is the only one they may go forward to. `stage_id` is the column that asks. One that both ask for is said once, to leave.
- **The 409** `stage_needs_pending`, on the board and when accepting a proposal: `data.fields`, the definitions of the fields among its `needs`. Whoever is refused may have no board at hand.
- **Their history**: `skipped.needs` says `field:Sueldo final acordado`, with the name it had then.
- **The audit log**: `ParticipationFieldsWritten`, with the ids of the fields. Never a value nor a file name. Writing the same again is not an event. `skipped_needs` of a move says `field`, without its name.

## 5. Data

Migration 00101: `participation_field_values (participation_id, field_id, type, value jsonb, document_id, written_by, written_at)`, one for each person and field: a row is a value, and what is emptied has none. `type` is the one it was written with (F7). `document_id`, only of a file, refers to `placement_documents`, and its value goes away with it; the rows go with the person.
