# Process templates (delivery 4)

An agency says once how it works, and every new vacancy starts that way, by company or by client. Today each vacancy is configured from zero in six places.
**State: proposal. The user has not approved it; nothing is built.** Drawings: `design/process-templates/`. Architecture: `docs/architecture/procesos-portal-y-automatizaciones.md` §3.6.

## Specs

- S1 — A template holds how a vacancy works, and nothing of the position: its columns and substates, what happens in each column, the checklist, the screening questions, the delivery and what the client sees.
  - S1.1 — Columns: the fixed ones, up to three of its own (PIPE-4) with their names and order, and the substates of «En proceso».
  - S1.2 — In each column: whether it reminds of the checklist, whether it sends the psychometric test, whether it counts as delivered (always exactly one column: removing it passes it to the next, and the page says so) and what its own column is for (internal validation, client approval, client interview, something else).
  - S1.3 — Delivery: how many candidates and in how many business days. The date of the vacancy is computed when it is created, and can be changed.
  - S1.4 — Sending to the client: what they may see, how many days they have to answer, and whether an approval advances on its own. They are the starting values of the send dialog, never a permission: salary and contact still ask for it every time.
  - S1.5 — Never in a template: the position, the salary, the team, the dates, the client's people, candidates.
- S2 — A new vacancy starts with one without anybody choosing: the client's, else the company's, else the recommended one. The page says which and why, and it can be changed there.
  - S2.1 — Choosing another client changes it, unless somebody chose the template by hand.
- S3 — A vacancy receives a copy. Changing a template changes no vacancy that exists, and the page says so before saving.
- S4 — It is useful without configuring anything: every company has two ready ones, «Directo» (what a vacancy has today) and «Con visto bueno del cliente».
- S5 — The shortest way to make one is a vacancy that already works well: «Guardar como plantilla».
- S6 — The owner creates, changes and archives them; any recruiter uses them. (Proposed, to be confirmed.)
- S7 — An archived template disappears from the lists and changes no vacancy. If a client or the company used it, they go back to the next in the order of S2, and it says so before archiving.

## Questions for the user

- Q1 — Who may change the templates: only the owner (proposed), or also whoever recruits?
- Q2 — The way of editing: 01 «El proceso como un camino» (recommended) or 02 «Por apartados», as a vacancy is configured today.
- Q3 — Is anything missing or left over in what a template keeps (S1)?

## Tasks

- [x] T1 | S1-S7 | drawings in `design/process-templates/` | parent
- [ ] T2 | S1-S7 | the user's answers; contract `docs/contracts/process-templates-v1.md`
- [ ] T3 | S1, S3, S4 | API: tables, versions, the two ready ones, resolution and copy when a vacancy is created
- [ ] T4 | S2 | the new vacancy: which one and changing it
- [ ] T5 | S1, S7 | «Plantillas» in the settings: list and editor
- [ ] T6 | S2, S5 | the client's template, and saving one from a vacancy

## Log

- L1 (user, 2026-12-27, verbatim) «Me ire a dormir, no puedo hacer las pruebas ahora, puedes anotarlo como pendiente mio por favor?? mientras quisiera que sigas avanzando, ya sabes como me gusta la ui, ya sabes los patrones que ocupa este proyecto, en que vas a avanzar mientras duermo?» The parent answered with this delivery, only its proposal and drawings.
- L2 (parent) Found in the code: a vacancy cannot be published without its delivery and its request filled in, so every publication repeats that work; the only copy that exists is the replacement of a vacancy (`replacement_start.go`), which already renews the ids of the columns and can be reused; the decoder of the pipeline refuses unknown keys, so the purpose of a column needs a new `schema_version`.
