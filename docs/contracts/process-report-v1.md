# Process report v1

The metrics of the company's **own** process: its columns with its names, its steps, and everything it configured in them. Drawing approved on 2027-01-01: `design/process-report`. Rule of the owner, verbatim: «todo lo que el usuario configure en su automatizacion debe poder representarse dentro de las analiticas [...] todo lo que hoy en dia PeopleFlow te ofrece a nivel de analiticas, debe de mantenerse, pero orientado a lo que el usuario configuro».

Nothing of `stakeholder-metrics-v2` changes. Who reads it, the filters, the period, the errors and the snapshots (60 s) are those of that contract.

## 1. What is counted (PR1-PR12)

- **PR1. A stay** is the time of a person in a column of a vacancy: from an `intake`, `move` or `recovery` row into it to the next row that takes them out. A change of step never starts a stay.
- **PR2. Each person once per column and vacancy**: the last stay that **began in the period** counts.
- **PR3. What happened with it**, always one of: `moved_on` (to a later column), `moved_back` (to an earlier one), `left` (discarded, with its reason), `here` (still there, in an open vacancy), `ended` (still there when the vacancy closed), `hired` (the last column). They add up to `arrived`.
- **PR4. Later or earlier** is the order of the columns of that vacancy today. A column that was removed keeps the place it had.
- **PR5. Days** are business days between the dates of arrival and departure in Mexico City, the same rule as the board. `median_business_days` is of the stays that finished (`moved_on`, `moved_back`, `left`).
- **PR6. Too long** is the rule of the board and the inbox: as many days as the limit of the column, or more. `over_limit` counts it in the finished stays; `stalled` in who is there today. The last column has neither.
- **PR7. Today** (`here_now`, `stalled`) is a picture of now, of the open vacancies: it does not depend on the period.
- **PR8. One process** is the vacancies that started from the same template. Those without one are another process, `template_id: null`.
- **PR9. The same column of two vacancies of a process**: the built-in ones by what they are, those of the template by their place in it although one of them was renamed, and the ones added by hand by their name.
- **PR10. Between processes**, columns with the same name add up, ignoring capital letters and outer spaces.
- **PR11. Names and order** are those of the newest vacancy of the process that has the column. A renamed column has its new name in the past too. A removed column is there only if somebody arrived in the period, with `retired: true`, in the place it had, and never after the last one.
- **PR12. Steps** add up by name inside their column: how many people were in each, and its median days, until the next step or the end of the stay.

## 2. Requests

### `GET /v2/me/company/metrics/process`

Filters of §3.0 (`from`, `to`, `requester_kind`, `requester_id`, `recruiter_id`, `process_kind`) plus `vacancy_id` and `template`: the id of a template, or `none` for the vacancies without one. Without `template`, all of them.

```json
{
  "definitions_version": "v2", "period": {"from": "2026-10-04", "to": "2027-01-01", "time_zone": "America/Mexico_City"}, "as_of": "2027-01-01T20:00:00Z",
  "processes": [{"template_id": "…", "name": "Mandos medios", "vacancies": 9, "people": 212, "hired": 8, "median_business_days_to_hire": 27, "slowest": {"key": "c_…", "name": "Entrevista", "median_business_days": 6, "limit": 4}}],
  "total": {"vacancies": 9, "people": 212, "hired": 8, "median_business_days_to_hire": 27, "slowest": null},
  "columns": [{
    "key": "c_0123456789abcdef", "name": "Entrevista", "kind": "custom", "retired": false, "vacancies": 9,
    "limit": {"min": 4, "max": 4},
    "arrived": 74, "moved_on": 46, "moved_back": 0, "left": 19, "here": 9, "ended": 0, "hired": 0, "came_back": 3,
    "here_now": 12, "stalled": 6,
    "median_business_days": 6, "over_limit": 42,
    "days": [{"days": 0, "people": 1}, {"days": 1, "people": 3}],
    "reasons": [{"group": "recruiter", "code": "not_a_fit", "people": 11}],
    "steps": [{"name": "Por agendar", "people": 74, "median_business_days": 4}],
    "processes": []
  }]
}
```

- `processes` ignores `template`: it is what the selector and the comparison show. `columns` and `total` follow it.
- With `template`, `columns` go in the order of the process and `processes` of each column is empty. Without it, the most used first, with `processes: [{"template_id", "name", "arrived", "median_business_days"}]`.
- `choices` are what can be chosen with the other filters as they are: `processes: [{"template_id", "name"}]` by name, and `vacancies: [{"id", "title", "requester", "open"}]` of the process chosen, by title. The vacancy chosen now narrows neither.
- `days` has every day from 0 to 15, and the last one, `{"days": 15, "open": true}`, is 15 or more; the empty ones at the end are left out.
- `slowest` is the column whose median passes its limit by more days, with at least 5 finished stays; `null` when none does. `total.slowest` only with `template`.
- `people` are those who arrived in the vacancies of the process in the period; `hired`, those who arrived in its last column.
- `key` is opaque: it asks for the people of a column (§3) with the same filters.

Errors: 422 `invalid_filter` with `template: invalid`; a template of another company or unknown gives an empty report, never 404.

## 3. The people of a column

### `GET /v2/me/company/metrics/process-people`

The filters of §2, plus `column` (required, the `key` of a column with the same `template`), `what`, `sort`, `order`, `limit` and `cursor` (stakeholder-metrics-v2 §5).

- `what`: `moved_on`, `moved_back`, `left`, `here`, `ended`, `hired` (PR3), `over_limit`, `here_now`, `stalled`. Without it, everybody who arrived. **PR17**: the total of each one is the figure of the column; `facets.what` has them all.
- `here_now` and `stalled` are of today: they include who arrived before the period.
- `sort`: `arrived_at` (default, the last first), `business_days`, `candidate`, `title`.

```json
{"participation_id": "…", "candidate": {"id": "…", "full_name": "…"}, "vacancy": {"draft_id": "…", "title": "…", "kind": "original", "root_draft_id": "…", "sequence": null}, "requester": null,
 "arrived_at": "…", "left_at": null, "business_days": 11, "too_long": true, "outcome": "here", "to": null, "reason": null, "step": "Por decidir", "came_back": false}
```

`business_days` is `null` in the last column and when the vacancy closed with the person inside. `to` is the column where they went; `step`, the one they are in, or the last one they had there. `applied_filters.column` names the column with its limit; its name is empty when it is not there any more.

It carries names, so each page writes `MetricsDetailViewed` with `report: "process_people"` before it is served.

### `GET /v2/me/company/metrics/process-people/export`

The same rows in CSV (`metricas-personas-por-columna-<from>-<to>.csv`), never `limit` nor `cursor`; `MetricsDetailExported` with `row_count`. Over 50,000 rows: `metrics_export_too_large`.

## 4. What was configured (PR13-PR16)

Each column carries `pieces`. A piece is `null` when no vacancy counted has it on and nothing of it ever happened there; `configured` says whether it is on today.

- **PR13. Of which column** a fact is: the client's and the team's answers, the automations, the tests sent by a column and the notices say their column; an interview, a requirement and a test sent by hand are of the column where the person was at that moment.
- **PR14. People once, facts every time.** `pieces` covers every stay that began in the period, not only the last one: a no of the client is a no although the same person was sent again.
- **PR15. After a no** (`after_no`) is what happened with that stay (PR3): `moved_back` is who returned to an earlier column.
- **PR16. By itself** (`moved_alone`, `moved`) is what the system moved; `accepted`, what somebody accepted of what it proposed.

```json
"pieces": {
  "interviews": {"configured": true, "with": "recruiter", "scheduled": 63, "took_place": 55, "no_show": 5, "to_reschedule": 0, "upcoming": 3, "unrecorded": 0, "cancelled": 0, "median_business_days_to_schedule": 4},
  "client": {"configured": true, "asked": 35, "approved": 22, "rejected": 7, "waiting": 5, "withdrawn": 1, "moved_alone": 22, "median_business_days_to_answer": 5, "after_no": {"moved_on": 0, "moved_back": 3, "left": 4, "here": 0}, "by_client": [{"name": "Grupo Bimbo", "answered": 20, "median_business_days": 3}]},
  "team": {"configured": true, "asked": 46, "approved": 35, "rejected": 7, "waiting": 4, "closed": 0, "moved_alone": 35, "median_business_days_to_answer": 2, "after_no": {"moved_on": 0, "moved_back": 0, "left": 7, "here": 0}},
  "automations": [{"when": "interview_done", "configured": true, "moved": 0, "undone": 0, "proposed": 50, "accepted": 44, "dismissed": 6, "waiting": 0}],
  "tests": {"configured": true, "sent": 118, "finished": 97, "waiting": 21, "cancelled": 0, "median_business_days_to_finish": 1},
  "requirements": {"configured": true, "people": 60, "met": 150, "not_met": 12},
  "notices": {"configured": true, "told": 30, "done": 28, "waiting": 2}
}
```

`unrecorded` is an interview whose hour passed and nobody said how it went. `with` is empty when the vacancies differ. `when`: `answers_wanted`, `checklist_done`, `test_finished`, `interview_done`. `undone` is part of `moved`. `closed` is an approval that stopped being needed.

## 5. «Pipeline por etapa» with the names of the company

What is today in the columns of the open vacancies, by name, beside what was there by kind (which does not change):

- `GET …/metrics/pipeline` and `GET …/dashboard/pipeline` add `columns: [{"name", "kind", "candidates", "median_business_days_in_stage", "stalled"}]`, only those with somebody inside. They add up to the same people as `stages`.
- The candidates lists of both take `column_name` (a name, ignoring capital letters and outer spaces) and add `facets.column: [{"name", "kind", "candidates"}]`. **PR18**: each figure is the total of its list. `applied_filters.column_name` echoes it.
- **PR19. The order** is how far each column is in its own process, on average. **PR20. The name** is the spelling that more people are in.

`columns` and `facets.column` are new keys: the pages that read these answers strictly have to know them before this API is published.
