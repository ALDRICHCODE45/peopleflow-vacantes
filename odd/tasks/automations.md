# Automations (delivery 5)

The bolt of the map can go on any line: when something happens, the person moves on alone or PeopleFlow proposes it.
Status: APPROVED by the user on 2026-12-28. Nothing is built yet. Drawings in `design/automations/`; design in `docs/architecture/procesos-portal-y-automatizaciones.md` §3.7.
Decided before (D4, user): the owner creates them in the template; whoever is responsible for a vacancy turns them off or adjusts them there.

## Specs

- S1 — «Avanza solo» lives on the line between two columns: one rule per line. It answers two questions, «Cuándo» and «Qué hace». No formulas, no code.
- S2 — When, by what the column has: «Contesta lo que buscas» (Nuevos, questions with a wanted answer), «Palomeas todo lo obligatorio» (checklist), «Termina la prueba» (never by its result), «Tu cliente dice que sí» (exists today, 10 minutes later), «La entrevista se hizo» (said in the inbox).
- S3 — What: «Pasa solo» or «Te lo propone» (it appears in the inbox with a button).
- S4 — Whoever does not meet it stays where they are. No rule discards or hires anybody, and none reaches Placement: the line says «Contratar lo confirmas tú».
- S5 — «Aviso» hangs from a column: whom it tells when somebody arrives, and what they have to do. Several people at once are one notice.
- S6 — Everything it did is in the history of the person, with its reason and «Deshacer». Somebody taken back by hand does not move alone again by the same rule.
- S7 — In a vacancy, whoever is responsible turns each one off, or changes «Pasa solo» for «Te lo propone», only there.
- S8 — Taking away what a rule waits for (its checklist, its test) takes the rule away, and it says so. A rule about a column that is no longer there says «no aplica aquí».
- S9 — It checks again before acting: if somebody already moved the person, it does nothing.

## Questions for the user (answered, L3)

- Q1 — Is the bolt on the line, with those two questions, what he imagines? Yes.
- Q2 — The recommended template: only «Tu cliente dice que sí» on, as today, and the rest off until somebody turns it on? Yes.

## Tasks

- [x] T1 | S1-S8 | drawings in `design/automations/`
- [x] T2 | S1-S9 | contract `docs/contracts/automations-v1.md`
- [x] T3 | S1-S5, S7, S8 | API 1: rules in the definition of a template, in the copy and in the vacancy
- [x] T4 | S2-S4, S6, S9 | API 2: the worker with what happens on applying, finishing a test and an interview; its undo and the history
- [x] T5 | S2 | API 3: the checklist evaluated on the server
- [x] T6 | S3, S5 | API 4: what is proposed and who arrived, in the inbox
- [-] T6b | S5 | dropped (L6): the bell would repeat what the inbox already says
- [x] T7 | S1-S5, S8 | the map: the bolt, the notice, their panels and the walk
- [x] T8 | S3, S6, S7 | the inbox, the history and the configuration of a vacancy

## Log

- L1 (user, 2026-12-27) On leaving the templates ready for the automations: «dejarlo preparado para las automatizaciones me parece buena idea».
- L2 (parent, 2026-12-28) Read in the code: there is no table of facts nor of pending work (the inbox is a reading); the only move of the system is the one after a client approves (`board.MutateAsSystem`, `submissions/infrastructure/postgres/effects.go`), and it can already be undone. The psychometric test already sends itself on arriving at a column. Nothing knows on the server whether somebody meets every required criterion: the automatic ones are evaluated by the page, so T4 must bring that to the server or count only what a person marks.
- L3 (user, 2026-12-28) To both questions: «Si hermano, la vdd es que todo me gusta mucho, la unica duda que tengo: [...] En muchas ocaciones veo que para seleccionar la columna se le tiene que poner el nombre de la columna, si lo entiendo bien, debe ser una columna ya existente en el pipeline no es asi?? [...] el usuario puede facilmente poner una columna que no existe por un error ortografico.. me sigues? pero creo que estoy siendo muy exagerado..»
- L4 (parent) The name is only what the board shows: a column has a key, and nothing looks it up by name. But the panel shows an empty-looking field called «Nombre» and he read it as a search. So the panel says what the name is for, and a base column that was renamed can go back to its own name. No rule ever asks to write the name of a column.
- L5 (parent, 2026-12-28) Contract written. Differs from the drawing: a notice goes to the responsible or to the whole team, never to one person by name (A11). To tell the user when the map is shown.
- L6 (parent, 2026-12-28) No notification in the bell for who arrived (T6b dropped): it is the same matter that the inbox already shows and counts, and he dislikes repeated information. To tell the user when the screens are shown.
