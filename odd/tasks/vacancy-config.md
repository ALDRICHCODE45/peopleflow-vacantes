# The configuration of a vacancy, in four

From eight sections to four, without a side menu: Proceso (columns and automations, edited over the map), Entrega y plazas, Evaluación, Personas. Drawing approved: `design/vacancy-config/` (01 to 08).

## Specs

- S1 (user) «creo que ya estamos creciendo en cosas que puede configurar el usuario en su vacante, y aparte de que no me parece que esta tab este "bien pensada" como tal». Four sections, each one saying what it has today; no side menu.
- S2 (user) «la configuracion de las columnas del pipeline, no me gusta como se configuran, y de lo que menos me gusta es la "vista preview" que hay, no me gusta nada, muy cutre». The whole process of a vacancy is edited over its map: columns, interview, approval of the team, checklist, longest time, rules and notices, also adding what its template did not have. The preview goes away.
- S3 (user) «Si, el dueno y el reclutador responsable.» They edit the process. The rest of the team of the vacancy sees it and changes nothing.
- S4 (approved with the drawing) Before saving, it says whom it touches, by their name, and that nobody else moves. Of a column that is taken away with people, it is chosen where they go. No email is sent to a candidate.
- S5 (user) «el formulario de entrega de la vacante, no me gusta como se ve, no creo que este bien aprovechado el espacio, el input de objetivo de entrega ocupa todo el espacio aunque sea solamente un numero, la solicitud lo mismo». Entrega and Solicitud are one page of short sentences, with fields as wide as what goes in them, and the dates in a line.
- S6 (user) «la psicometria esta mejor, apartir de ahi esta mejor todo, aunque lo revisaria tambien». Checklist and psychometrics together; team, who gives the approval and what the client sees together. What they do today is not lost.
- S7 (user) «cuidaria muchisimo la version mobile de esto tambien». On a phone first the list of the four, then one at a time; saving within reach of the thumb.
- S8 A vacancy works with its own copy: nothing here reads or changes the template (L28 of configurable-processes).

## Tasks

- [x] T1 | S2-S4, S8 | contract: `docs/contracts/vacancy-process-v1.md`
- [x] T2a | S3, S8 | API: reading (contract §1 P2, P3, P11, P13; §2)
- [x] T2b | S2, S4 | API: what a request would leave, computed without the database (§3, §4)
- [x] T2d | S2, S4 | API: preview and saving, with the people that move (§3, §4)
- [ ] T2c | S3 | the old addresses ask for the same permission, once the pages are live (§5)
- [x] T3 | S1, S7 | the frame of the four sections, and the old addresses that lead to them
- [x] T4 | S2-S4 | Proceso
- [x] T5 | S5 | Entrega y plazas
- [x] T6 | S6 | Evaluación and Personas
- [ ] T7 | S1-S8 | walked in a production build, and shown to him

## Log

- L1 (user, 2026-12-31) Verbatim in L28 to L30 of `configurable-processes.md`.
- L2 (decision, 2026-12-31) A vacancy of a shared team has no responsible: there any recruiter of its team edits the process. To be told to the user.
- L3 (evidence, 2026-12-31) Today a column with people cannot be taken away (`pipelineconfig.Occupied`), own columns get their key by their order (`processtemplate/copy.go` `columnsOf`), each piece has its own version, and any recruiter of the team may write them. The contract answers the four.
- L4 (evidence, 2026-12-31) T2b and T2d: `application/vacancyprocess` (what it would be left with), `draftstore/vacancy_process{,_save}.go`, `cmd/api/vacancy_process{,_save}_integration_test.go` (25 tests). Whoever comes from a column that went away is sent nothing (kind `configured`), but the team is asked what the column asks. Rules that the reading does not show (off, or asleep) stay.
- L5 (evidence, 2026-12-31) T3 to T6 in `feat/vacancy-config-pages`, used by hand in a production build (:3217): a new column, one taken away with two people inside, delivery in sentences, leaving without saving, phone, dark, 820, 1366 and 1960 wide. API: native review approved (risk, reliability), verified rule by rule, 25 integration tests. The first version of T5 was thrown away: it said «Llevas 0» without knowing it. A change from the drawing, told to him: the button says «Guardar», and the review only comes when somebody is touched.
- L6 (pending) T2c: the old addresses ask for the same permission. It also reaches ordering the columns from the board (`pipeline-movement/use-board-column-order.ts`), that must hide it from whoever may not.
- L7 (user, 2026-12-31, verbatim, over the build of :3217) «al final me gusto lo que aplicaste, editar la plantilla de la vacante en la misma configuracion del proceso y no irte a la pagina de plantillas, esta bien, el unico tema es que considero que en algunas pantallas, ese "Proceso" que sale en la configuracion, ese "mapa" editable, en algunas pantllas se ve muy pequeno, especialmente porque si el usuario lo quiere editar en laptop, el espacio se ve muy reducido para trabajar con soltura, la primera idea que se me viene a la mente es tener un boton de "agrandar" y que ocupe mucho mas espacio, incluso con algun tipo de efecto de "que se ponga por encima de todo" pero flotando».
- L8 (user, 2026-12-31, verbatim, with two captures: «Orden: Llegada» and «Quién da el visto bueno») «a lo largo del sistema se repite este tipo de cosas, tanto selects cuyo contenido u opciones se cortan y generan un error visual, como selects que parecen estar sin errores, pero realmente no me gusta como se ven estos selects, obviamente hay que arreglar el error pero tambien los que aparentemente estan "bien" no me gustan, considero que lo podemos hacer mucho mejor.. no crees?»
- L9 (user, 2026-12-31) asked why the local copy is clearly faster than staging, being its only user. Measured: a trip to the API 60 ms (local 0.7), a page 135 ms (local 8); «Proceso» makes 17 server actions, «Pipeline» 16, «Personas» 19. With 170 ms added to each trip «Proceso» goes from 0.5 s to 3.5 s.
- L10 (evidence, 2026-12-31) T2c built in `feat/process-permission-everywhere` (units and 3,043 neighbours green) and in the board; to be published after the pages.
- L11 (evidence, 2026-12-31) L7 and L8 built in `feat/selects-and-big-map`: `process-templates/map/big-map.tsx` (the same map moves to a floating window; nothing is lost; Escape goes one step back) and one rule for every list in `components/ui/select.tsx` and `combobox.tsx` (as wide as its options, never over its button). Looked at in a build: 1366x650, 1440x780, 1960x950, 1024 and phone; no list is cut in twelve pages.
- L12 (found while trying it) renaming a column asked about people for columns that they had skipped before. The contract says «a new column behind them»: corrected in `vacancyprocess/impact.go`, with its test.
