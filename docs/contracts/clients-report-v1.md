# Clients report v1

Who asks for vacancies, whether they ask for more or less, how they answer and how it goes with each one. Drawing approved on 2027-01-01: `design/clients-report`. The owner, verbatim: «lo mismo con los clientes/areas, que clientes me pidieron mas vacantes, sus estadisticas, etc..».

Who reads it, the period, the errors and the snapshots (60 s) are those of `stakeholder-metrics-v2`. The answer carries no candidate, no contact and no comment of a client: only when, how many and which reason of the list.

## 1. What is counted

- **CR1. Who** is the requester of the vacancy: a client, or an area of the company itself. It is the one it has today: a change of requester leaves no history. Vacancies without a requester come together, with `requester: null`.
- **CR2. Asked** is an original vacancy **published in the period**. A replacement is not a new request: it is counted apart, in `replacements`.
- **CR3. How it ended** is of today: `open`, `filled` (its last close was for having hired) or `closed` (without hiring). Of those asked in the period the three add up to `asked`. `open_now` are all its open originals, also the ones asked before.
- **CR4. Seats** are the people each vacancy asks for; one that does not say it adds nothing.
- **CR5. The lanes**: `vacancies` are its original vacancies alive at some moment of the period, the oldest first; `asked: false` when it was published before it.
- **CR6. More or less**: what was asked in the recent stretch and in the one before, with the stretches of delivery-time-v1 DT6.
- **CR7. Delivery** is the one of delivery-time-v1 (DT1, DT2, DT5), replacements included: the same figure as its `kinds.requester`.
- **CR8. Answers** are the yes and no given in the period to candidates sent by the portal, by who answered. Their days are the business days from the sending to the answer. Withdrawn ones do not count. An answer that was changed counts once, as it is now. An area of the company answers too when somebody is sent to it. `answers` is `null` for who neither answered in the period nor is awaited.
- **CR9. Waiting** is of today, whatever the period: sent and not answered, of an open vacancy, whose candidate is still in it. One row per vacancy, the longest first, at most 100.
- **CR10. Hired** are the placements of the period (stakeholder-metrics-v1 §2.4), and `left` those of them that did not hold.
- **CR11. `recruiter_id`** leaves the vacancies the person had in the period (CR2 to CR6), the deliveries and the answers that were theirs at that moment (delivery-time-v1 DT4; for an answer, when it was sent; for one awaited, now) and the placements credited to them.

## 2. `GET /v2/me/company/metrics/clients`

Filters: `from`, `to`, `requester_kind`, `requester_id`, `recruiter_id`, `template`. `process_kind` is refused (CR2).

```json
{
  "definitions_version": "v2", "period": {"from": "2026-02-01", "to": "2027-01-01", "time_zone": "America/Mexico_City"}, "as_of": "2027-01-01T20:00:00Z",
  "total": {"asked": 75, "seats": 139, "answers": 210, "median_business_days_to_answer": 2, "median_business_days_to_deliver": 11},
  "stretches": {"recent": {"from": "2026-10-04", "to": "2027-01-01"}, "before": {"from": "2026-07-06", "to": "2026-10-03"}},
  "clients": [{
    "requester": {"kind": "client", "id": "…", "name": "Liverpool"},
    "asked": 17, "seats": 31, "filled": 11, "open": 5, "closed": 1, "open_now": 5, "replacements": 1, "recent": 8, "before": 4,
    "areas": ["sales_business_development", "technology_systems"],
    "delivery": {"deliveries": 16, "median_business_days": 10.5, "on_time": 15},
    "answers": {"total": 42, "yes": 27, "median_business_days": 5, "waiting": 6, "days": [{"business_days": 2, "answers": 4}], "reasons": [{"reason": "wrong_profile", "answers": 9}]},
    "hired": 20, "left": 4,
    "vacancies": [{"vacancy": {"draft_id": "…", "title": "…", "kind": "original", "root_draft_id": "…", "sequence": null}, "published_at": "…", "ended_at": null, "state": "open", "asked": true}]
  }],
  "waiting": [{"vacancy": {}, "requester": {}, "candidates": 2, "since": "…", "business_days": 26}],
  "choices": {"processes": [{"template_id": "…", "name": "…"}]}
}
```

- `clients` go from who asked for more to who asked for less; then by open ones, and by name. Only who has something to tell in the period, is awaited, or asked in the stretch before it.
- `areas` go from the most asked to the least; a vacancy that does not say its area is not there.
- `reasons` go from the most to the least given. `reason` is one of `lacks_experience`, `wrong_profile`, `location_availability`, `already_have_someone`, `other`, or empty when none was given.
- `ended_at` is the last close of a vacancy that is not open.
