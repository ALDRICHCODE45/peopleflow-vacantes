# The report of the company's own process

Branch `feat/process-report`. Contract `docs/contracts/process-report-v1.md`. Drawing `design/process-report` (approved). Before it: `odd/tasks/configurable-processes.md`.

## Specs

- **S1** «todo lo que el usuario configure en su automatizacion debe poder representarse dentro de las analiticas, en los reportes, es decir, todo lo que hoy en dia PeopleFlow te ofrece a nivel de analiticas, debe de mantenerse, pero orientado a lo que el usuario configuro».
- **S2** «puedan de alguna forma saber cuanto tiempo estuvo un candidato atorado en quick meeting, o cuantos usuarios estuvieron en las columnas propias que la empresa agrego [...] Y debe de mantenerse ese nivel de detalle que existe ahora».
- **S3** The river of the drawing: «si, se entiende el rio». It opens in the river, with the table beside it.
- **S4** Columns with the same name in two processes add up and can be compared: «si, me parece bien».
- **S5** One piece says what it did, with its figure, in the column where it was configured: interview, client's answer, what happens with a no, team's approval, automation, test, requirements, steps.
- **S6** The people of a column, one by one, with when they arrived, how long, and what happened; to download.
- **S7** «Pipeline por etapa» in Métricas and in the dashboard shows the columns of the company, not «Columnas propias». The rest of Métricas does not change.
- **S8** It works on a phone, in dark, and with seventeen columns.

## Tasks

- [x] T1 (S1-S4) API: the figures of each column and step, by process and all together. Route inline.
- [x] T2 (S5) API: the figures of each configured piece.
- [x] T3 (S6) API: the people of a column and its CSV, audited.
- [x] T4 (S3, S4, S5, S8) Pages: the report.
- [x] T5 (S6) Pages: the people.
- [x] T6 (S7) Métricas and dashboard with the columns of the company.
- [ ] T7 Walk in a production build with people in it, his yes, staging.

## Log

- **L1** (2027-01-01, verbatim) «Si claro hermano, ahora si podemos retomar en donde nos quedamos exactamente, algo especifico que me gustaria mantener es la idea de que todo lo que el usuario configure en su automatizacion debe poder representarse dentro de las analiticas, en los reportes, es decir, todo lo que hoy en dia PeopleFlow te ofrece a nivel de analiticas, debe de mantenerse, pero orientado a lo que el usuario configuro, me sigues??»
- **L2** (2027-01-01, verbatim, about the drawing) «1. si, se entiende el rio. 2. si, me parece bien. 3. No, creo que no faltaria nada sobre lo que me muestras».
- **L3** (2027-01-01) Asked apart, for later and important: how long recruiters take to deliver, and the clients or areas that ask for more vacancies (memory `ideas/delivery-and-clients-reports`).
- **L4** (2027-01-01, decision) «Too long» is the rule that already exists, as many days as the limit or more, so the report never calls stalled somebody the board does not.
- **L5** (2027-01-01, evidence) T1 against the lab with people: «están hoy» and «detenidas» are the same as in `metrics/pipeline` with every filter (245 and 11), the own columns the same as counted in the database, 20-34 ms. It found 22 people discarded without a discard row: their departure is read from the participation.
- **L6** (2027-01-01, decision) People are counted once, what happened is counted every time. Against the lab, counting only the last stay lost 5 of 12 answers of the client: who said no, went back and was sent again. Now interviews, team, automations, requirements and notices are the same as in the database; the 4 answers left are of a seed that put people in columns where they never were.
- **L7** (2027-01-01, decision) The page opens in the process with more people, not in all of them together; «Todos tus procesos» is one of the choices. What can be chosen (`choices`) is never narrowed by the vacancy chosen.
- **L8** (2027-01-01, decision) Different from the drawing, to tell him: the card of Métricas has no selector of process (it shows every column, and the whole report is one click away); a column that nobody reached is only named, in one line; what was configured falls in columns of its own height; the names of who is in a column are read (and recorded) for the open column only.
- **L9** (2027-01-01, evidence) Walking it with people in it found three faults of the API, each with its test: a removed column went after Placement; a step written in the same instant as the arrival was counted in the column before; the vacancies to choose narrowed themselves.
- **L10** (2027-01-01) Slices to publish: #195 (the pages accept the new keys, live), then the API whole, then the pages. Each over 400 lines because the report does not work by halves; the API has its unit, integration and lab evidence.
