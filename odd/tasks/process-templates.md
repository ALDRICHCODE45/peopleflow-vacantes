# Process templates (delivery 4)

An agency says once how it works, and every new vacancy starts that way, by company or by client. Today each vacancy is configured from zero in six places.
**State: approved by the user on 2026-12-27 (L6). The editor is drawing 09, «El mapa de tu proceso».** Drawings: `design/process-templates/`. Architecture: `docs/architecture/procesos-portal-y-automatizaciones.md` §3.6.

## Specs

- S1 — A template holds how a vacancy works, and nothing of the position: its columns and substates, what happens in each column, the checklist, the screening questions, the delivery and what the client sees.
  - S1.1 — Columns: the fixed ones, up to three of its own (PIPE-4) with their names and order, and the substates of «En proceso».
  - S1.2 — In each column: whether it reminds of the checklist, whether it sends the psychometric test, whether it counts as delivered (always exactly one column: removing it passes it to the next, and the page says so) and what its own column is for (internal validation, client approval, client interview, something else).
  - S1.3 — Delivery: how many candidates and in how many business days. The date of the vacancy is computed when it is created, and can be changed.
  - S1.4 — Sending to the client: what they may see, how many days they have to answer, and whether an approval advances on its own. They are the starting values of the send dialog, never a permission: salary and contact still ask for it every time.
  - S1.5 — Never in a template: the position, the salary, the team, the dates, the client's people, candidates.
  - S1.6 — How long somebody may stay in each column, in business days: past it they appear in the inbox. Today it is 7 days for every column.
  - S1.7 — The message every send to the client starts with.
  - S1.8 — How interviews start: how long they last, how they are held, and what the candidate should know.
- S2 — A new vacancy starts with one without anybody choosing: the client's, else the company's, else the recommended one. The page says which and why, and it can be changed there.
  - S2.1 — Choosing another client changes it, unless somebody chose the template by hand.
- S3 — A vacancy receives a copy. Changing a template changes no vacancy that exists, and the page says so before saving.
- S4 — It is useful without configuring anything: every company has two ready ones, «Directo» (what a vacancy has today) and «Con visto bueno del cliente».
- S5 — The shortest way to make one is a vacancy that already works well: «Guardar como plantilla».
- S8 — Ready for the automations of delivery 5: a column is where something happens, and the line between two columns is where a rule lives. The one that exists today («Al aprobar, avanza solo») is already drawn there.
- S6 — The owner creates, changes and archives them; any recruiter uses them.
- S7 — An archived template disappears from the lists and changes no vacancy. If a client or the company used it, they go back to the next in the order of S2, and it says so before archiving.

## Questions for the user

- Q1 — Answered (L6): only the owner.
- Q2 — Answered (L6): 09 «El mapa de tu proceso», with 10 in dark and 11 on a phone.
- Q3 — Answered (L3): with S1.6 to S1.8, and ready for the automations.

## Tasks

- [x] T1 | S1-S7 | drawings in `design/process-templates/` | parent
- [x] T2 | S1-S8 | contract `docs/contracts/process-templates-v1.md` | parent
- [x] T3 | S1-S4, S6, S7 | API 1: the definition and its rules, storage, the two ready ones, list, create, change, archive and who uses each one
- [x] T4 | S1, S2, S3, S5 | API 2: the copy when a vacancy is created or while it is a draft, the replacement, and a vacancy as a template
- [x] T5 | S1.6-S1.8 | time per column in the board, the inbox and the metrics; starting values of the send and of the interview
- [x] T6 | S1, S7, S8 | the list and the map in the settings
- [x] T7 | S2, S5 | the new vacancy, the client's one, and saving one from a vacancy

## Log

- L1 (user, 2026-12-27, verbatim) «Me ire a dormir, no puedo hacer las pruebas ahora, puedes anotarlo como pendiente mio por favor?? mientras quisiera que sigas avanzando, ya sabes como me gusta la ui, ya sabes los patrones que ocupa este proyecto, en que vas a avanzar mientras duermo?» The parent answered with this delivery, only its proposal and drawings.
- L2 (parent) Found in the code: a vacancy cannot be published without its delivery and its request filled in, so every publication repeats that work; the only copy that exists is the replacement of a vacancy (`replacement_start.go`), which already renews the ids of the columns and can be reused; the decoder of the pipeline refuses unknown keys, so the purpose of a column needs a new `schema_version`.
- L3 (user, 2026-12-27) «que tanto se puede configurar en cada plantilla nueva o existente?? que tanto nivel de personalizacion existe? eso me interesa porque de ahi surgue la utilidad de las plantillas y posiblemente una de las features mas interesantes y valiosas del sistema..» The parent proposed adding S1.6 to S1.8 and leaving the place for the automations. User: «Si hermano, estoy de acuerdo con lo que dices, dejarlo preparado para las automatizaciones me parece buena idea..» He is not a recruiter and has no answer yet for what changes most between clients.
- L4 (user, 2026-12-27) «la 01 es la que recomiendes, no me desagrada, pero creo que esta es una de las funcionalidades en donde podemos aprovechar para lucirnos en la ux/ui, tu primera propuesta me recuerda a n8n [...] pero sin el mismo nivel de ui, me sigues?? creo que tiene bastante margen de mejora.. [...] a mi cabeza me llega algo asi: [a node canvas: tiles, dashed lines, a client card outside, pieces hanging above and below] obviamente adaptado a nosotros, con nuestros colores, siguiendo nuestro system design, etc.. que piensas?»
- L5 (parent) Drew 09 to 11 (`design/process-templates/_src/live.{js,css}`). It takes the look of a node canvas and not its free wiring: the path is one line, so there is nothing to connect wrongly, and with three own columns at most it always fits without panning. No glows, by `design/system.md`.
- L6 (user, 2026-12-27) On whether the map is what he had in mind, and on only the owner changing templates: «1. si, completamente, de hecho es mejor de lo que tenia en la cabeza. 2. estoy de acuerdo.»
- L7 (parent) Read in the code before the contract: no configuration is written when a vacancy is created, and the pipeline decoder is strict. So «Directo» writes nothing, and what is new goes to a table of its own instead of a new version of the stored pipeline.
- L8 (parent, 2026-12-28) T7 built. Three things came out by using it. What was typed after the first save of a new vacancy was lost, and had been before the templates (#156): the editor that leaves hands itself, with its template, to the page of the draft. A new vacancy said «Cambios sin guardar» without anybody touching it, because México by default counted as written. And the template of a saved draft is changed at once while its questions wait for «Guardar borrador», so the notice says it and leaving asks.
