# Expected salary on the application

The candidate may tell a company what they expect to earn, per application. Optional, prefilled from the profile, frozen with the application.
Nothing is published until the user has seen it in the local demo.

## Specs

- S1. In the application wizard, step «Datos», the candidate finds «¿Cuánto esperas ganar?», marked «Opcional». It is prefilled from the
  profile (`expected_salary` + `salary_currency` + `expected_salary_period` + `expected_salary_basis`) and may be changed or removed for
  this vacancy only. What they decide wins: a removed amount never comes back from the profile, nor one they did not see. The profile is never written from here. No prefill when the profile amount is empty or 0, or its currency is not MXN or USD.
- S2. The field has an amount in whole units (1 to 100,000,000), currency (MXN default, USD), period (monthly default, annual) and basis
  (`net` «Neto», `gross` «Bruto», explained under the field). An empty amount means «not shared», and
  then the other three are not even shown. With an amount,
  the basis is required: «Elige si es neto o bruto, o borra la cantidad.». A bad amount says «Escribe una cantidad entre 1 y 100,000,000, sin centavos.».
- S3. The step says who receives it: «{empresa} lo verá en tu postulación. Si prefieres no decirlo, deja el campo vacío.». When the vacancy
  publishes its pay, the same place shows it («La vacante ofrece …»). Nothing compares both numbers for the candidate.
- S4. The summary is one sheet, «Esto es lo que recibirá {empresa}.», with each fact once: who they are, their profile, «Expectativa salarial» («No la compartes» when empty),
  the CV with a download, and the answers; «Editar» goes back to a step and the profile has its own page. The card «Tu postulación» beside it is not shown there, and the step
  of the CV has no «CV elegido» card. Beside the button: «Al enviar, {empresa} recibirá todo lo que ves aquí para {vacante}.» Progress kept in the tab keeps the amount as well.
- S5. It is stored with the application and never changes when the profile changes. A process that carries its candidates into a replacement carries it.
- S6. The recruiter sees it in the candidate's sheet of the board, «Expectativa salarial», e.g. «$32,000 MXN al mes · Neto». Whoever applied without it: «No la compartió».
  A candidate added by hand has no such row. The card of the board does not change.
- S7. Sending to a client: with «Sueldo que espera» on, the monthly amount comes written from the application (annual / 12, rounded to units; each person in the currency of
  their own application), and the recruiter may change or clear it. The switch stays off by default and the written permission is still required.
- S8. The profile gains «¿Neto o bruto?» for the expected salary (optional). The current salary is never shared with anybody.
- S9. The texts stay true: the profile says that the expected salary is only seen by the candidate until they decide to include it when applying.
- S10. It never reaches: the talent base, stakeholders (internal areas), metrics, exports, notifications, emails, or the audit log (amounts are not logged).

## Contract

- `POST /v2/jobs/{id}/applications`: optional key `expected_salary: {"amount": 32000, "currency": "MXN"|"USD", "period": "monthly"|"annual", "basis": "net"|"gross"}`.
  Exactly those four keys. Absent = not shared. `null`, other keys, decimals or strings: 400 `invalid_request`, like any other malformed body.
  The fingerprint of a body without the key does not change (requests of older pages still replay).
- `process_participations`: `expected_salary_amount INTEGER`, `expected_salary_currency`, `expected_salary_period`, `expected_salary_basis` TEXT; all null or none,
  with CHECKs on range and values. `candidate_profiles.expected_salary_basis TEXT NULL` CHECK in (`gross`,`net`). Migration 00085.
- Board (`participations[]`) and participation detail: `expected_salary: {amount,currency,period,basis} | null`, outside `profile`. Null for manual candidates.
  The answer to a move does not carry it, like `profile`: the page keeps the one it had.
- `GET/PUT /v2/…` profile of the candidate: `expected_salary_basis: "gross"|"net"|null`, same conventions as `expected_salary_period`.

## Tasks

- [x] T1 | S5, S6, S10, contract | backend: migration, apply, board and detail, carry, profile basis, tests, docs | worker
- [x] T2 | S1-S4, S6-S9 | frontend: wizard, sheet, send dialog, profile, tests | worker
- [x] T3 | S1-S10 | walked in the demo by the parent (done); used in the demo, desktop and phone, by the parent; shown to the user | parent
- [ ] T4 | publish in three steps: pages that accept the new keys, API, pages that send and show it | parent, after the user's yes

## Log

- L1 (user, 2026-12-26, verbatim): «quisiera que me des tu opinión sobre algo, según yo, el candidato en tu perfil, puede poner su expectativa salarial, pero no la
  puede hacer publica, es decir, no puede hacer que un reclutador la vea cuando se postule, segun yo, cuando el candidato se postula, puede dejar su expectativa
  salarial no?? Es decir, creo que ese campo se debe llenar desde el perfil del usuario. O hay algo que no estoy considerando??»
- L2 (user, 2026-12-26, verbatim, to the proposal of deciding it per application with the profile as the starting value, and to «opcional u obligatoria»):
  «Estoy de acuerdo contigo, opcional.»
- L3 — Reads of the frontend are strict and the body of the API counts its keys, so neither side may go first with everything: three steps (T4).
- L4 — For the lawyer, before production: it is financial data; the candidate sends it by an explicit act with the text of S3 in view.
- L5 — Left out on purpose: filtering or ordering the board by it, a required version per vacancy, showing the client whether it is net or gross.
- L6 — Found while reviewing the workers: a removed amount came back from the profile after a reload; one person in USD put everybody of the same send in USD; a moved card lost the
  amount until the page was read again; the fingerprint test compared the new code with itself (now it pins the bytes of the previous code, and passed against it); there was no test of
  a real application with a salary. All fixed and pinned.
- L7 — Walked on 2026-12-26 in a production build at 1440, 390 and 320 px: prefill, remove and reload, odd amounts, summary, send, sheet, move, send to the client. Full suites green:
  backend unit and integration, 15,054 frontend tests, lint.
- L8 (user, 2026-12-26, after trying the demo, verbatim): «me gusta mucho en general, son solo algunos detalles los que me gustaria cambiar, como por ejemplo, cuando selecciono un cv en
  el flujo de postulacion, por alguna razon aparece una card a aun lado, con cv elegido.. pero yo lo considero innecesario, no aporta nada que no vea en el renglon de eleccion (en el
  select) y yo lo quitaria. esta pantalla: [the step «Revisa y envía»] no me convence del todo tampoco, creo que se puede mejorar.. lo demas, me gusta mucho.» S4 rewritten.
- L9 (user, 2026-12-27, after seeing the new last step, verbatim): «Si hermano, ya recuerdo, y si, me gusta mucho como se ven las dos cosas, doy mi visto bueno.» T4: #123 (pages accept) and #124 (API) are in staging; this is the third.
