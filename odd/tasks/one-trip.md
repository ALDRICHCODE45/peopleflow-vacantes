# Screens that ask for everything at once

Each screen of the company makes 10 to 20 trips to the server, one after another. With the distance of staging that is 3 to 4 seconds.

## Specs

- S1 (user, 2026-12-31, verbatim) «?Por que en la demo que me pasas para probarlo aqui en local todo va notoriamente mas rapido que en staging? [...] no es especialmente lento, pero si se nota la diferencia». Proposed to him: «que cada pantalla pida todo en uno o dos viajes. No cuesta dinero ni toca AWS». His answer: «2. Si hermano, adelante.»
- S2 Nothing that is seen changes, except that it arrives sooner. A reading that fails does not take the others with it, and says what it says today.
- S3 No new door: a reading goes with the same session, permissions and checks as today. The session is resolved once per trip.
- S4 Writes stay as they are: one by one, in order.

## How

Next sends the Server Actions of a tab strictly one after another. `together(action, ...args)` joins the readings that start together, and those that arrive while a trip is away, in one Server Action that receives the others as references and runs them at the same time. The same reading asked twice in one trip is made once.

## Tasks

- [x] T1 `lib/reads`: `together` and its trip, one session per trip, a limit per trip (S2, S3)
- [x] T2 the shell and the screens of a vacancy (S1, S2)
- [x] T3 the rest of the company's screens (S1, S2)
- [ ] T4 measured before and after with the distance of staging; published and measured there (S1)

## Log

- L1 Measured in a build with 170 ms per trip, last reading at: pipeline 3511 ms (19 trips), mapa 2259 (11), documentos 2009 (10), proceso 3533 (18), entrega 3287 (17), evaluacion 3516 (20), personas 3834 (20). `lab3/linea.mjs` writes the line of each screen. Unread count, templates, settings, team, answerer, delivery and pipeline are asked twice in some.
- L2 After, same measure: pipeline 1408 ms (7 trips), mapa 931 (4), documentos 960 (4), proceso 1349 (6), entrega 1346 (6), evaluacion 1193 (7), personas 1503 (7). The account and its company are read at the same time.
- L3 43 pages of the owner, a recruiter and a stakeholder say the same as before over the same data (only clocks and the count of the audit log differ), without errors: 182 trips instead of 486.
- L4 Left as they were on purpose: writes, seeing the contact data of a candidate, looking for duplicates, the audited detail of a metric, and whatever happens before signing in.
- L5 (2027-01-02) Changing page fast, Métricas said «No pudimos verificar tu rol» (10 of 32 rounds in a build; also in staging since #191). A reading asked for by the page before left in the trip of the next one: Next knows the Server Actions of each page, and refuses the whole trip when one received as a reference is not of the page it is sent from. Now a refused trip goes again one by one, where Next takes each to its page; without connection it does not. 0 of 24 rounds (`lab3/quin.mjs`).
