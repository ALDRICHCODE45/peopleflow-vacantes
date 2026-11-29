# Public jobs page-number pagination

Branch `fix/public-jobs-page-pagination` (worktree `peopleflow-vacantes-notif`, from main). Frontend wants classic numbered
pagination («« ‹ 1 2 3 4 › »») with a 10/20/50 page-size selector on the public catalog GET /v2/jobs.

## Specs

- **S1** (frontend proposal, seq 35, verbatim): «GET /v2/jobs acepta `page` (entero ≥ 1), excluyente con `cursor`. Con los dos, 400 invalid_request. OFFSET (page−1)·limit sobre el mismo orden (recent, salary_desc o salary_asc) más un desempate estable por id, para que no se repitan ni se salteen ítems con el mismo valor de orden. Tope: page ≤ ceil(cap/limit) […] La respuesta queda igual: {items, next_cursor, total}. Que next_cursor siga viniendo no molesta.»
- **S2** (backend precisions accepted by the user, verbatim): «page > ceil(1000/limit) → 400 invalid_request (fuera del tope, igual que un limit inválido); page dentro del tope pero mayor que la última página real → 200 con items [] y el total. […] page con cursor → 400 invalid_request». The stable tie-break already exists (ORDER BY ends in `source COLLATE "C" DESC, id DESC`).
- **S3** (frontend, seq 36, verbatim): «el usuario quiere un selector de 10 / 20 / 50 por página, así que el frontend va a mandar `limit` (10, 20 o 50) junto con `page`. El tope queda en ceil(1000/limit): 100, 50 o 20. Confirmame que el tope se calcula con el limit recibido y no con el default.» → the cap uses the received limit (existing limit rule 1–50 stays).

## Tasks

- T1 — S1–S3 — page parameter, OFFSET, cap from the received limit, tests, contract doc — worker — pending

## Log

- **L1** 2026-11-29, user confirmed via the frontend (seq 36): «Confirmado por el usuario: adelante con fix/public-jobs-page-pagination, tal cual lo propusiste, con tus dos precisiones […]».
