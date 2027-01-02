# Locks, time and «Antes de empezar» (processes, part 5)

What is left of `configurable-processes.md` (T9). Drawings `design/configurable-processes/` 01, 04 and 05, approved by him (L2).
Branches from `main`, one pull request per task; the API may go before, a new screen only after his yes.

## Specs

- **S1 What is needed to leave a column.** Drawing 01: «¿Qué hace falta para salir?» — «La entrevista ya se hizo», «Lo obligatorio de la checklist», the test, and later «Subió los archivos», «Notas del reclutador», «Sueldo y fecha de ingreso». «Sin esto nadie pasa. El responsable se lo puede saltar escribiendo por qué, y queda en el historial.»
- **S2 The lock, when somebody is moved.** Drawing 04: «A Jorge Luis le faltan 2 cosas para pasar. Lo pide la columna «Screening»», each thing with its state and what solves it there, «Pasarlo de todos modos» and «Dejarlo en Screening». The card says «Faltan 2 cosas».
- **S3 What if nobody does anything.** Drawing 01: «Después de − 4 días hábiles +»: «Me avisa en mi bandeja», «Le avisa al encargado», «Me propone pasarla a la siguiente», «Pasa sola a la siguiente», «Nada».
- **S4 Before starting.** Drawing 05: «El único candado de la vacante. Es opcional, y después nadie la mueve a mano»: documents of the vacancy, and the go-ahead of somebody.
- **S5 Pausing or closing with a reason.** «Siempre con un motivo: la pausó el cliente, la cubrió por su lado, se canceló. Así sabes por qué pierdes vacantes.» A pause may say when it comes back.
- **S6 Rules of always.** Nobody is ever discarded alone. Silence is not a yes. No automatic rule hires. What is configured must show in Métricas with its own name.
- **S7** The yes of whoever is in charge, the yes of the client, and every required thing of the checklist answered, yes or no («que el reclutador realmente diga si lo tiene o no», memory 18372).
- **S8** «creo que lo mejor es hacerlo configurable, que el usuario eliga/cree esos campos obligatorios para pasar a una columna, por ejemplo quiero este campo obligatorio que se llame "sueldo final acordado" de tipo numero, que sea necesario para pasar a esta columna (o para salir de esta columna) y quiero otro campo de tipo fecha que se llame "fecha acordada de ingreso" que sea necesaria para entrar a esta columna [...] y lo mismo con los archivos, quiero este archivo de tipo .pdf y este de tipo .docx que se llame "INE del candidato" necesario para ingresar o salir de x columna».

## Decisions (technical)

| | Decision |
| --- | --- |
| K1 | A column may have `needs`: a list without repeats of `interview_done`, `checklist_done`, `test_finished`. Each one only where the column has that (same rule as `advance`, but the next column may be Placement). Never in `placement`. Absent or empty is the process of today, byte by byte. |
| K2 | A lock looks only at a move **forward** out of the column. Going back, discarding, recovering and emptying a removed column never ask. |
| K3 | A person moving forward without what is needed gets 409 `stage_needs_pending`, with every need and whether it is met. Nothing is written. |
| K4 | It is skipped by sending `skip_reason` (1 to 300 characters, trimmed). Who: the owner, the responsible of the vacancy, or any of its members when the team is shared. Anybody else: 403 `stage_needs_forbidden`. The reason stays in the history of the person; the audit log only says that it was skipped and which needs, never the text. A `skip_reason` with nothing pending is ignored and not kept. |
| K5 | The system never skips a lock. A rule «Pasa solo», the client's yes or the team's yes that finds one pending becomes what «Te lo propone» does today: it waits for the recruiter in the inbox. |
| K6 | Met is looked at with the same questions as the rules (`automations` `met`): the checklist of that column, the last interview of that column held, the test finished. One place for both. |
| K7 | The board says for each person `needs: [{ kind, met }]` of their column, read for all at once and never one by one. Absent when the column has none. |
| K8 | What the column no longer has is no longer needed (its interview, its test, its checklist or anything required in it). Otherwise nobody could ever leave. |
| K9 | Sending to the client skips nothing: it says once who lacks something (`needs_pending`). |
| K10 | `team_approved`: only in a column that asks for the approval; met when the last approval asked in this stay says yes and was not undone. `client_approved`: only in `purpose: client_approval`; met when the last thing sent to the client in this stay, not withdrawn, was approved. `checklist_answered`: where the checklist is reviewed; met when each required criterion says yes or no, also by itself. All the other rules (K2-K9) are the same. |

## Tasks

- [x] T1 | S1, S2, S6, K1-K7 | the locks in the API: definition, copy to the vacancy, editing it, move, skip, history, board, contract `docs/contracts/process-locks-v1.md`
- [ ] T2 | S1, S2 | the locks in the pages: panel of the column, map, window when moving, card, history | his yes before publishing
- [ ] T2b | S1, S7, K10 | three more locks with what exists: the yes of whoever is in charge, the yes of the client, and the checklist answered: API, then pages
- [x] T2c1 | S8 | fields in the definition of a template and of a vacancy, and `asks` of each column: contract sections 1 (F1, F2, F7 but for what needs values, F9) and 2. API
- [x] T2c2 | S8 | values of a person, what is lacking, the sheet, the board, the history and the audit: the rest of the contract. API
- [ ] T2c3 | S8 | pages: create, ask for, fill in the window and in the sheet, on a phone too; shown to the user before publishing
- [ ] T3 | S3 | what if nobody does anything: API, then pages
- [ ] T4 | S5 | pausing and closing with a reason and a date: API, then pages
- [ ] T5 | S4 | «Antes de empezar»: API, then pages
- [ ] T6 | S8 | asking the candidate for a file by email, with a link of their own | needs his decision (personal documents: who sees them and how long they are kept)

## Log

- **L1** (user, 2027-01-02) «Me encanta, adelante con los pasos recomendados.» After being told that processes 5 comes next.
- **L2** (user, 2026-12-28, in `configurable-processes.md` L7, L8) To «Antes de empezar» and closing with a reason: «Si, claro, me cierra completamente.» To the drawings: «1. me gusta.» To the order: «3. Estoy de acuerdo.»
- **L3** (2027-01-02, what exists) Every change of column goes through `Store.move` (`applications/infrastructure/postgres/board/store.go`). The days of a column are only shown. Nobody keeps notes of a person, an agreed salary, a start date nor a date to come back from a pause, and no candidate is asked for a file: that is why they go in T6.
- **L4** (2027-01-02, T1) The first version of a worker was rewritten after reading it: a vacancy without settings could not move anybody, saving the process lost the locks, the board asked person by person, and the history never told why. Now twelve integration tests go through the API.
- **L5** (2027-01-02, T2, shown to him in the lab, NOT published) Panel of the column («Qué hace falta para salir», only with what the column has), «N candados» on the map, the window of drawing 04, the line on the card, the history, and the yes of the inbox. Departures from the drawing: «Pasar de todos modos» and «Dejar en «Screening»» without a gender; «Notas», «INE» and «Sueldo» wait for T6; the line of the card is not written when the card already says it; a fixed column has a pin, because a padlock now means this.
- **L6** To do in T3 (S6): Métricas must say how many went on without what a column asked for (`skipped_needs` of the history), in the report of the process.
- **L7** (user, 2027-01-02) «1. me gustan.. sin embargo, me pregunto si el checklist y la entrevista son los unicos "candados" que habra, porque recuerdo que habiamos platicado algo mas..» → T2 is published. He is told which ones are left (notes, salary and start date, files, and his own idea of answering the checklist, memory 18372), and is offered two more that need nothing new: the yes of whoever is in charge and the yes of the client.
- **L8** (user, 2027-01-02) For later: «hay botones dentro del sheet que abren otro sheet encima [...] la unica forma de "volver" al sheet anterior inmediato es cerrando el sheet actual y se cierra todo [...] pensaba en una flecha hacia atras, en el/los sheets hijos». From «Screening», «Quién y cómo».
- **L9** (user, 2027-01-02) To building the other locks now, all but files: «Si..», and then S8, verbatim. About the notes: «Lo que mencionas de "tus notas: que le viste, en tus palabras" no me queda claro.» With S8 the notes, the salary and the date are fields of theirs and none is built by hand.
- **L10** (user, 2027-01-02, on the drawing `design/process-fields`) «Bien, yo solamente cambiaria ese texto de "Que le vi" por algo mejor, yo por lo menos no lo entiendo.» → «Notas del reclutador», and the drawing is approved. The same words in the window of a move («Qué le viste») change too. Found while redoing it: what PeopleFlow knows alone (interview, checklist, test, a yes) happens IN a column, so it is only asked to leave it; to enter, only fields.
- **L11** (evidence, 2027-01-02, T2b) The API is `b2ffb662`. The worker's reading of the client's yes looked at hours, and what is sent is written an instant before the person arrives at the column: a yes given there never counted. Now it is the last thing sent from the column with nobody having left it since, and `TestLocks_ClientApprovedRightAfterSending` holds it. Found while using the pages: with a long name of a column the main button went out of the window (already in staging), «3 más» was over «Agrandar», and three pieces together wrote over each other. «Contestar» and «cumplir» the checklist, asked for together, are said as one. The arrow of L8 is in every panel opened from another one.
- **L13** (evidence, 2027-01-02, T2c2) The worker ran out of room half way. Its code compiled and had to be written again: it kept the configuration of the last vacancy in the store, that every company shares; a deleted file went on counting; the board did not say what the next column asks for. Nothing of it was ever committed.
