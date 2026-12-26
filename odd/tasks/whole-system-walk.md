# Use the whole system as a person would

First walk done on 2026-12-26, asked for by the product owner. With invented data, in the local demo built as in production.
What it found and what was not walked is at the end; it is repeated before each delivery.

## Specs

- S1 — User, verbatim: «anota por favor en pendientes que hay que probar todo el sistema como lo haria el usuario, porque esto que paso hoy (el error del ingreso manual del candidato) pudimos haberlo prevenido haciendo pruebas en el navegador (tu con una cuenta ya sea en staging o en local), en esa prueba ingresaremos data parcialmente, completamente, haremos cosas "raras" incluso para ver que hace el sistema, que dice.. etc.. me sigues?»
- S2 — Every form is sent four ways: only what is required; with EVERY optional field filled; half filled and left; and with odd values (accents, emojis, very long text, spaces around, a name of one letter, limits and one past them, a pasted phone or link, a renamed or empty file, dates in the past).
- S3 — Every screen is tried with odd behaviour: double click, back and forward, reload in the middle, two tabs, two people at once, offline, an expired session, a role that should not be there, an empty list and a very long one.
- S4 — After each action, look at what comes next: the list, the board, the detail, the email, the notice and the history. The error of 2026-12-26 did not break the form but the board after it.
- S5 — For each problem: what was done, what it said, what it should say, a screenshot, how bad it is. Blocking ones are fixed at once with a test that fails before; the rest go to a list ordered by how many people would meet them.
- S6 — What can be repeated stays as an end-to-end test (`frontend/e2e`), so that it does not depend on somebody remembering.

## Tasks

- [x] T1 | S2-S4 | environment: `next build` instead of the dev server (it ran out of memory with four people), geo catalog, documents, sign up, an account per role
- [x] T2 | S2-S5 | vacancy: form, publication, pause, close, reopen, columns, checklist, documents
- [x] T3 | S2-S5 | candidates by hand with every field, board, moves, discard, recovery, hire, talent base, edition, export
- [x] T4 | S2-S5 | client approval: send with pay and contact, email, phone, question, answer in the inbox, approval
- [x] T5 | S2-S5 | candidate: sign up, forgotten password, profile, CVs, application from a phone, saved
- [x] T6 | S2-S5 | psychometrics from the invitation to the result; invitations used, made up and with another account; emails on a phone; exports; company: sign up, team and roles, settings, logo, careers site to its publication, metrics, audit
- [x] T7 | S3 | 28 pages at 320 and 1440 px: nothing overflows; axe finds two texts with low contrast
- [ ] T8 | S6 | end-to-end tests of what was found (today: unit and integration tests of each fix)

## Findings

Fixed and published the same day:

| # | What | How bad | PR |
|---|------|---------|----|
| 0a | **The link of a psychometric evaluation opened nothing in staging**: it redirected to `https://localhost:3000`. No candidate could answer | blocking | #121 |
| 0b | **The result of an evaluation could not be read** while the position had no confirmed profile, which is how everybody starts | blocking | #122 |
| 1 | «Resumen profesional», written when adding somebody by hand, was saved and no screen showed it; the board did not show the company, the links nor the studies | high: work lost from sight | #116, #117 |
| 2 | The candidate's profile lost everything when leaving with changes, without a word | high | #118 |
| 3 | The notification preferences did the same | medium | #118 |
| 4 | «Solo tú · la empresa no lo recibe» read as if it spoke of the phone and the place, which the company does receive | medium: trust | #118 |
| 5 | «Podrás publicar vacantes cuando verifiquemos tu empresa»: nobody verifies, every company is born active | medium: false | #119 |
| 6 | The card said 10 calendar days and the metrics 7 business days for the same «stalled» | medium | #113, #114 |
| 7 | Links without https, an RFC with its separators, country always empty, «Revisa este dato.» without saying what | low | #116 |
| 8 | «Editado por» without an edit; metrics offered the same empty period; «este borrador» for a published vacancy; phone without spaces; negative pay; «8,5 años» | low | #116, #118, #119 |

Not fixed: they need a decision, or are not urgent.

1. **One value that a screen does not expect hides the whole page.** It is the cause of #109, it happened again in this walk with a logo without https, and it forces to publish in two steps every key that the API adds. Proposal: what is READ ignores what it does not know and leaves out what it does not understand; what is WRITTEN stays strict.
2. In the client's portal, four groups of the same vacancy differ only in the hour. Proposal: the names of the candidates.
3. The root of the application is the sign in of companies; a candidate has to find a small link. The marketing site may be enough: to be decided.
4. An empty title with only spaces is saved as a draft («Sin título»). A draft may be empty, so it is probably right.
5. Before production: every email ends with «[Dirección postal de PeopleFlow]», and the evaluation shows the candidate «Aviso v1 · pendiente de aprobación y revisión legal». Both need the real text.
6. The email «Laura respondió» and its question open the board; they could open the inbox.
7. The files of the metrics say «pending», «active», «direct»; the screens say it in Spanish.
8. Low contrast: the placeholder of a select in the vacancy form, and a text of the careers editor.

What looked like an error and was not, checked one by one: «Reabrir», the notification switches, the pay with letters (it is refused when saving), and the saved vacancies (the demo serves its logo without https).

Not walked: the replacement of a vacancy from its start to its publication, offline in every form, and a real iPhone.

## Log

L1 — Origin: adding a candidate by hand with a postal code said HTTP 502 although it created them, and hid the whole board (#109). No test and nobody had filled every field. The demo had no geo catalog, so there it could not even be filled.
L2 — User, 2026-12-26, before going to sleep: «cuando termines de hacer lo que estes haciendo, propongo hacer las pruebas de las que te comente, tienes permiso para publicar y para todo lo que creas conveniente».
L3 — Three testers walked in parallel and the parent repeated each finding: 4 of their 7 «errors» were not. Never report what was not repeated by hand.
L4 — Two test files of the inbox never ran: several `vi.hoisted` in one statement make the file fail to load, and the count of passed tests does not say it. Read «Test Files», not only «Tests».
L5 — The two blocking ones share a lesson: the development server and the invented answers of the tests are kinder than reality. A walk is done on a build, and a test of a read uses an answer of the real API.
