# Client approval by link (delivery 1)

The agency sends candidates to its client; the client answers from a phone, without a password; the candidate moves.
Design: `design/client-approval/` (01, 04, 05, 06, 07, 08). Architecture: `docs/architecture/procesos-portal-y-automatizaciones.md` §3.2-3.4, §4, §6, §7.
Not here: inbox (delivery 2), interviews and calendar (delivery 3), templates, rules engine, sample profile.

## Specs

- S1 — Decisions of the product owner, 2026-12-24 (architecture D1-D4): «Al aprobar el cliente, el candidato avanza solo y se puede deshacer»; «El cliente entra con un enlace por correo, sin contraseña»; «Pueden pedir una vacante y usar el portal un cliente o un área interna».
- S2 — «si, apruebo las 4»: (a) 10 minutes to change an answer before it takes effect, and one notice to the recruiter for the whole group; (b) the client can ask without deciding; (c) sending also moves the candidate; (d) with several contacts, the first answer counts.
- S3 — User, verbatim: «que tambien ofrezca una opcion de pasarla a otra etapa, obviamente segun su pipeline o configuraciones, se podra o no se podra». The next stage is proposed; staying or going back can be chosen; skipping is shown as blocked with its reason.
- S4 — User, verbatim: «me gusta mucho lo de "ya respondio otra persona" tener eso en cuenta es importante tambien»; «lo de que un candidato ya no este disponible, igual me gusta».
- S5 — Direction 01 «Primero el grupo»: «me gusta la 01 del as primeras 3». Emails: «los correos que se mandan me gustan mucho, sin comentarios».
- S6 — The client taps the days they can interview after approving (artboard 01, last screen).
- S7 — User, verbatim: «la version mobile es sumamente importante, muchas personas (y mas los clientes empresas) van a ingresar principalmente desde el celular».
- S8 — User, verbatim: «en la version en la app todo estara pulido, con micro interacciones, etc.. lo que consideres que debe llevar una ux/ui con atencion a los detalles». The states, motion, focus order and copy of the artboards are acceptance criteria of each UI task, not later polish.
- S9 — Scalable, reusable, clean («hay que disenar todo esto de una forma escalable, reutilizable, limpia»): module boundaries of architecture §5, enforced by `archguard`.

## Tasks

- [x] T1 | S1-S9 | worker + parent | contract `docs/contracts/client-approval-v1.md` and business rule changes
- [x] T2a | S1,S9 | worker + parent | clients and contacts, backend
- [ ] T2b | S1,S7-S9 | after T2a | clients and contacts, screen (needs its artboard)
- [x] T3a | S1,S2c,S3 | parent, after T2a | send a batch: tables, stage on send, frozen disclosure, privacy switch, audit (risk 1, 2, 3)
- [x] T3b | S2b,S4 | worker + parent, after T3a | read, withdraw and messages for the recruiter (risk 2)
- [x] T4 | S1,S4 | worker + parent, after T3 | portal access, backend: links, entry, session, rate limits (risk 2); renewal goes with the emails in T7
- [x] T5a | S2,S4-S8 | parent, after T4 | portal reads, answer, question, closing and CV, backend (risk 2, 4)
- [x] T5b | S2,S4-S8 | after T5a | client pages: group, candidate, answer, question, available days
- [ ] T6 | S2,S3,S5,S8 | after T3 | recruiter: send with live preview, seen and answered states, reply
- [ ] T7 | S2a,S5 | after T3, T4 | emails, up to two reminders, link renewal, purge of old links and sessions
- [ ] T8 | S1,S2a | after T3 | effective answer: system actor, history, undo (risk 1, 3)

Release gate, not a build gate: no real candidates until the final privacy notice is published, its acceptance is recorded and a
lawyer has checked architecture §4.

Delivery strategy: ask-on-risk. The design and documents (branch `design/client-approval`) are their own PR; each task is at least one PR.

## Log

L1 — User approval of the design (2026-12-24), verbatim: «Sinceramente me gusta hermano, me gusta mucho, estoy consiente que en la version en la app todo estara pulido, con micro interacciones, etc.. lo que consideres que debe llevar una ux/ui con atencion a los detalles. pero mi visto bueno lo doy.» It answers the proposal «Si te convence, el próximo paso es escribir el contrato de la entrega 1 para empezar a construir».
L2 — T1: contract written by a worker, reviewed twice by the parent. First version rejected with 31 corrections: approvals never advanced (compared with the stage before sending), no notice when the client answered only some, no notice for questions, message and recipients not stored, a legal basis that LFPDPPP does not list, rule IDs that collided with SUB-1..6. Second review fixed by the parent: the send body no longer carries candidate data, notices are their own step, entry screen data, `can_start` and salary typed by the recruiter.
L3 — Decisions of the parent, told to the user: sending is all-or-nothing; links last 14 days; any recruiter manages contacts; the experience list is hidden in v1 because the data does not exist. For T6: the send form needs two optional fields per candidate, «Puede empezar» and «Sueldo que espera».
L4 — The pdf.js question was unnecessary: `pdfjs-dist` is already in the frontend since 2026-11-18 (`55f4f236`) and draws page 1 of the candidate's CVs. T5 extends that loader to every page. No decision is open.
L5 — T2a: worker delivery rejected once (no SQL had ever run; a duplicate email returned 500; a contact could be edited through another client's path). After its fixes the parent added: one plain address per email, a re-check of user, company and role inside each write, no stakeholder access, the audit screen labels, and a full flow through the real router. Full backend run on a disposable Postgres 16: vet 0, unit 0, integration 0, 14,789 passes. Frontend audit log: 231 passes.
L6 — The contract changed with it: stakeholders get 403 on every client and submission route. `BackendCapabilities` and `traceability.json` belong to the original specs; new modules are not added there.
L7 — T3a: the worker's version was discarded (invented tables, its own SQL to move candidates, CV stored even when not shared, no database test). Written by the parent: `board.Store.Mutate` and `Mutation.Move` expose the one existing move, `cmd/api/submissions_board.go` joins both features, the request never carries candidate data. RED seen on a real database: an organic CV pointed to its library entry instead of its file version. Evidence: 10 `TestSubmissionsSend*` tests; full backend run vet 0, unit 0, integration 0, 14,839 passes.
L8 — T3a reviews of `4acaf4d7`: native review approved (tier high, escalated for item 2; lenses risk, resilience, reliability; lineage review-95d094502512a146, four suggestions, none blocking) and independent verification met on S1, S2c, S3 and its seven points, without findings.
L9 — T3b: worker delivery with real-database tests; the parent fixed the first view (always empty), the version on withdrawal, malformed message bodies, an unbounded list and copied queries. A failure the worker called pre-existing (`TestPublicGeoSearchIndexCapability/state`) passes. Full backend run: vet 0, unit 0, integration 0, 14,878 passes.
L10 — T4 decisions (contract §6): tokens travel only in headers between servers; the backend sets no cookies; access is re-checked on every request instead of revoking rows when a contact is disabled; the raw link token is minted when its email is rendered (T7), so it is never stored.
L11 — T4: the worker's tests did not compile and had never run; the feature was rewritten by the parent on its tables. Changed: the database decides every expiry, a database failure is 500 and not 401, a batch with nothing left to show opens nothing, only unknown tokens spend the address budget, one shared window limiter instead of a copy, and the audit screen names the contact instead of showing «Usuario eliminado». Evidence: 10 `TestPortal_*` tests on a real database. Full run on a clean database: vet 0, unit 0, integration 0, 14,892 passes.
L12 — User, 2026-12-25, verbatim: «tienes mi permiso para gestionar/mergear los prs, me iré a dormir, trabaja en todo lo que no necesite mi decisión» and «recuerda hacer todas las pruebas necesarias RIGUROSAS de la interfaz, no solo te conformes con que pasen los tests, controla la interfaz y vela, como reacciona, como interactua el usuario, que tan intuitiva es [...] la ux/ui debe estar pulida». The portal access (T4) and what depends on it wait for the user before merging: its native review needs their confirmation.
L13 — T5a: migration 00079 adds `client_submission_views`, which the contract named and nobody had created, and `client_batches.client_note` for «¿Algo más para Daniela?», which the design has and the contract had forgotten; the route is `closing`, with the days. Repeating the same answer never restarts the ten minutes. A withdrawn candidate keeps only the name in the response. The rules were checked by breaking the code on purpose: 10 of 10 breaks turn a test red (the row lock escaped at first, so that test now forces both answers to meet). Leaving the portal also spends the guessing budget, as the T4 verification asked. For T6: the recruiter's list does not return the days or the note yet.
L14 — T5b, screens of the client: `/portal` (entry and every way of not being able to enter), `/portal/envios` (all groups) and `/portal/envios/{id}` (group, candidate, summary), `frontend/src/features/client-portal`. Driven by hand in a browser at 390, 320 and 1280 px, light and dark, against the real API and a disposable database. Found only by using it, not by tests: with `Referrer-Policy: no-referrer` browsers send `Origin: null` on the entry form, so nobody could enter; the client saw the candidates in another order than the recruiter wrote (`client_submissions.position`, migration 00079); keyboard focus was lost after answering; «Escribirle» next to another person's answer looked like writing to that person; two groups of the same vacancy were identical. axe is clean on 9 states. The portal package moved to `internal/features/submissions/clientportal`: the architecture gate forbids importing another feature. Left for T7: the button to ask for a new link. Not checked on a real iPhone: the keyboard over a panel (`useKeyboardInset`) and the swipe back.
