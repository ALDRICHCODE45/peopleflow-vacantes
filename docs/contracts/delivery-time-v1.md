# Delivery time v1

How long the team takes to **deliver** a vacancy: not until the placement. Drawing approved on 2027-01-01: `design/delivery-time`. The owner, verbatim: «cuanto tiempo tardan los reclutadores en entregar la vacante, no necesariamente en que el candidato llegue a placement, si no en que cuente como entregado para el reclutador [...] cuanto tardan en promedio, que tipo de vacante tardan mas, quien tarda menos, quien mas, grafica de aumento de tiempo o de disminucion del tiempo de entrega, comparacion de reclutadores, fechas personalizadas».

Who reads it, the period, the common filters, the errors and the snapshots (60 s) are those of `stakeholder-metrics-v2`. Nothing of it changes.

## 1. What is counted

- **DT1. A delivery** is a vacancy whose last promised candidate arrived (the target of stakeholder-metrics-v1 D8) **in the period**. One per vacancy, and it stays although the vacancy is reopened. A replacement has its own.
- **DT2. Its days** are the business days, in Mexico City, between the first publication and that moment, **without the days it was paused or closed**.
- **DT3. To the first** is the same until the first of the candidates delivered.
- **DT4. Whose** it is: the responsible at that moment, or every member in a shared team (stakeholder-metrics-v1 §2.3). In a shared team it counts for each of them, and once in the total. `recruiter_id` chooses by this rule.
- **DT5. On time** is the result that already exists: on or before the commitment in effect.
- **DT6. Up or down**: in a period of 180 days or more, its last 90 days against the 90 before; in a shorter one, the whole period against the one of the same length before it.
- **DT7. The line** is the median of the deliveries around each point, and has no point where there are fewer than two. About twelve points, at least a week apart; around each, one and a half times the distance between points, at least 21 days. Only deliveries of the period count.
- **DT8. Not delivered yet**: open vacancies with a target and a commitment. It is of today and does not depend on the period. The longest first, at most 100.
- **DT9. Without a goal** are the vacancies published in the period without a delivery configured: there is no way to know when they were delivered.

«Mediana a la meta» of a recruiter (stakeholder-metrics-v1) is another figure: by commitment date, and with the paused days.

## 2. `GET /v2/me/company/metrics/delivery-time`

Filters of §3.0 (`from`, `to`, `requester_kind`, `requester_id`, `recruiter_id`, `process_kind`) plus `template` (process-report-v1 §2).

```json
{
  "definitions_version": "v2", "period": {"from": "2026-01-02", "to": "2027-01-01", "time_zone": "America/Mexico_City"}, "as_of": "2027-01-01T20:00:00Z",
  "total": {"deliveries": 58, "median_business_days": 12, "median_business_days_to_first": 5, "on_time": 43, "stopped": 5, "without_goal": 3},
  "trend": {"recent": {"from": "2026-10-04", "to": "2027-01-01", "deliveries": 14, "median_business_days": 9}, "before": {"from": "2026-07-06", "to": "2026-10-03", "deliveries": 15, "median_business_days": 11}},
  "line": [{"date": "2026-01-16", "median_business_days": 18}],
  "deliveries": [{"vacancy": {"draft_id": "…", "title": "…", "kind": "original", "root_draft_id": "…", "sequence": null}, "requester": null, "people": ["…"], "template": null, "area": "logistics_transport", "level": "senior",
    "published_at": "…", "first_at": "…", "delivered_at": "…", "business_days": 9, "business_days_to_first": 4, "stopped_business_days": 0, "target": 3, "business_days_late": null}],
  "people": [{"person": {"user_id": "…", "name": "…", "former_member": false}, "deliveries": 14, "median_business_days": 8, "mostly": "logistics_transport", "line": []}],
  "kinds": {"area": [{"id": "logistics_transport", "name": "", "deliveries": 16, "median_business_days": 11}], "level": [], "template": [], "requester": []},
  "pending": [{"vacancy": {}, "requester": null, "people": ["…"], "published_at": "…", "business_days": 17, "commitment_date": "2026-12-29", "business_days_left": -3, "delivered": 1, "target": 3, "stopped": false}],
  "names": [{"user_id": "…", "name": "…", "former_member": false}],
  "choices": {"processes": [{"template_id": "…", "name": "…"}]}
}
```

- `deliveries` are all of the period, the oldest first; every other figure is computed from them. `people` inside them are user ids, named in `names`.
- `people` and `kinds` go from the least to the most days. `mostly` is the area of at least a third of their deliveries, from four on: who takes the hard vacancies takes longer.
- In `kinds`, `id` is the code of the area or the level, the id of the template or of the requester; empty when the vacancy does not say. `name` comes only for templates and requesters.
- `business_days_late` is `null` when it was on time. `business_days_left` is negative when the commitment passed.
