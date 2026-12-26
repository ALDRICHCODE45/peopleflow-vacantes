# Use the whole system as a person would

Pending, asked for by the product owner on 2026-12-26. Not started: it goes after the inbox (delivery 2), or before if they say so.
Always with invented data, in the local demo first and then in staging with an account of its own.

## Specs

- S1 — User, verbatim: «anota por favor en pendientes que hay que probar todo el sistema como lo haria el usuario, porque esto que paso hoy (el error del ingreso manual del candidato) pudimos haberlo prevenido haciendo pruebas en el navegador (tu con una cuenta ya sea en staging o en local), en esa prueba ingresaremos data parcialmente, completamente, haremos cosas "raras" incluso para ver que hace el sistema, que dice.. etc.. me sigues?»
- S2 — Every form is sent four ways: only what is required; with EVERY optional field filled; half filled and left; and with odd values (accents, emojis, very long text, spaces around, a name of one letter, limits and one past them, a pasted phone or link, a renamed or empty file, dates in the past).
- S3 — Every screen is tried with odd behaviour: double click, back and forward, reload in the middle, two tabs, two people at once, offline, an expired session, a role that should not be there, an empty list and a very long one.
- S4 — After each action, look at what comes next: the list, the board, the detail, the email, the notice and the history. The error of 2026-12-26 did not break the form but the board after it.
- S5 — For each problem: what was done, what it said, what it should say, a screenshot, how bad it is. Blocking ones are fixed at once with a test that fails before; the rest go to a list ordered by how many people would meet them.
- S6 — What can be repeated stays as an end-to-end test (`frontend/e2e`), so that it does not depend on somebody remembering.

## Tasks

- [ ] T1 | S2-S4 | an environment close to staging: the demo with the geo catalog, S3-like storage and an account per role
- [ ] T2 | S2-S5 | recruiter: vacancy from draft to published, documents, checklist, psychometrics
- [ ] T3 | S2-S5 | recruiter: candidates by hand and organic, board, moves, discards, comparison, talent base, exports
- [ ] T4 | S2-S5 | client approval: clients, send, portal, answers, reminders, undo
- [ ] T5 | S2-S5 | candidate: sign up, profile, CVs, application, messages, saved
- [ ] T6 | S2-S5 | company: team, roles, settings, careers site, metrics, audit
- [ ] T7 | S3 | the public site and a phone for all of the above
- [ ] T8 | S6 | end-to-end tests of what was found

## Log

L1 — Origin: adding a candidate by hand with a postal code said HTTP 502 although it created them, and hid the whole board (#109). No test and nobody had filled every field. The demo had no geo catalog, so there it could not even be filled.
