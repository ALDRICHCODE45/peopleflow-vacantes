# Clients and areas: who asks for more vacancies, and how it goes with each one

After `odd/tasks/delivery-time.md`. Drawing `design/clients-report` (approved). Contract `docs/contracts/clients-report-v1.md`. Branch `feat/clients-report`.

## Specs

- **S1** «lo mismo con los clientes/areas, que clientes me pidieron mas vacantes, sus estadisticas, etc..»
- **S2** In the same style as the reports before it: one sentence first, one visual made of the real things, filters, dates, download, phone and dark.

## Tasks

- [x] T0 Inventory (below).
- [x] T1 (S1-S2) Drawing, his yes.
- [x] T2 Contract and API, tests first. In staging: #200 `58e30f8b`.
- [x] T3 Page `/empresa/metricas/clientes`, walked in a production build.
- [ ] T4 His yes, staging.

## Log

- **L1** (2027-01-01, verbatim) «lo mismo con los clientes/areas, que clientes me pidieron mas vacantes, sus estadisticas, etc..»
- **L2** (2027-01-01, inventory) Already loaded per vacancy in the metrics dataset, groups in Go without new SQL: requester, publication, closes and reason, headcount, delivery, credits (`did_not_hold`), origin. Needs new SQL: `client_submissions` (migration 00076: `status` sent/approved/rejected/withdrawn, `created_at`, `decided_at`, `decision_reason_code` with five codes: lacks_experience, wrong_profile, location_availability, already_have_someone, other) and `client_batches.sent_at`. `by_requester` of the summary only gives vacancies and filled. Internal areas live in `job_draft_requesters`, without contacts nor portal: they have no answers to count. The requester of a vacancy is overwritten, without history. The clients page shows only contacts, no figures.
- **L3** (2027-01-01) Drawing: each line is a vacancy, from its publication to its close, in the lane of who asked for it; a client opens in place (what they ask, how they answer, how it goes); who answers fast; whose answer is awaited; all side by side; why they say no.
- **L4** (2027-01-01, verbatim, about the drawing and the column «Días en entregar») «1. 2. si.»
- **L5** (2027-01-01, evidence) T2: one unit test per rule, checked by breaking the code nine times; `TestClientsReport` over candidates really sent; the placements by client equal those of the summary in `TestMetricsDemo`; the delivery equals `kinds.requester` of delivery-time. **The drawing was wrong in one thing, and the inventory too**: an area of the company can be sent candidates and answers like a client, so its answers are shown when there are any. Tell him.
- **L6** (2027-01-01, evidence) T3 walked with the mouse, the keyboard and a phone, 390 to 1960 px, dark, as owner, stakeholder and recruiter. Found by using it and fixed: the sentence repeated the name; the dots of many open vacancies touched; dates cut at the edge; one client alone was compared with itself. Together with it goes the column «Días en entregar» (T4 of `delivery-time.md`), which can be sorted in the full table. Ask him: «Mediana a la meta» beside it says almost the same.
- **L7** (2027-01-01, verbatim, in the lab) «1. si hermano, me gusta. 2. si, estoy de acuerdo.»: published, and «Mediana a la meta» waits in «Columnas» (`hide=none` shows every column; old links with `hide=…` or sorted by it still work).
