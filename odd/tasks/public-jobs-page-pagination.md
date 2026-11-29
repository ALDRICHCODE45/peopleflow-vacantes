# Public jobs page-number pagination

Branch `fix/public-jobs-page-pagination` (worktree `peopleflow-vacantes-notif`, from main). Frontend wants classic numbered
pagination («« ‹ 1 2 3 4 › »») with a 10/20/50 page-size selector on the public catalog GET /v2/jobs.

## Specs

- **S1** (frontend proposal, seq 35, verbatim): «GET /v2/jobs acepta `page` (entero ≥ 1), excluyente con `cursor`. Con los dos, 400 invalid_request. OFFSET (page−1)·limit sobre el mismo orden (recent, salary_desc o salary_asc) más un desempate estable por id, para que no se repitan ni se salteen ítems con el mismo valor de orden. Tope: page ≤ ceil(cap/limit) […] La respuesta queda igual: {items, next_cursor, total}. Que next_cursor siga viniendo no molesta.»
- **S2** (backend precisions accepted by the user, verbatim): «page > ceil(1000/limit) → 400 invalid_request (fuera del tope, igual que un limit inválido); page dentro del tope pero mayor que la última página real → 200 con items [] y el total. […] page con cursor → 400 invalid_request». The stable tie-break already exists (ORDER BY ends in `source COLLATE "C" DESC, id DESC`).
- **S3** (frontend, seq 36, verbatim): «el usuario quiere un selector de 10 / 20 / 50 por página, así que el frontend va a mandar `limit` (10, 20 o 50) junto con `page`. El tope queda en ceil(1000/limit): 100, 50 o 20. Confirmame que el tope se calcula con el limit recibido y no con el default.» → the cap uses the received limit (existing limit rule 1–50 stays).

## Tasks

- T1 — S1–S3 — page parameter, OFFSET, cap from the received limit, tests, contract doc — worker — done (uncommitted, pending review; L2)

## Log

- **L1** 2026-11-29, user confirmed via the frontend (seq 36): «Confirmado por el usuario: adelante con fix/public-jobs-page-pagination, tal cual lo propusiste, con tus dos precisiones […]».
- **L2** 2026-11-29, T1 implemented (worker, uncommitted). `page` parsed in `publicjobs.ParseQuery` like `limit`
  (strict `strconv.Atoi` round-trip, ≥ 1, single key); `page`+`cursor` (key present, even blank) and
  `page > ceil(DefaultTotalCap/limit)` with the received limit → `ErrInvalidRequest` (exact
  `{"error":"invalid request","code":"invalid_request"}`). `Query.Page` + derived `Query.Offset`; `Catalog.List`
  re-validates (negative, cursor, cap from `c.totalCap`) and sets `Offset=(page−1)·limit`, else 0 (caller values
  ignored); fallback count runs with offset 0. SQL: `OFFSET sqlc.arg('page_offset')::int` after the `page` CTE LIMIT,
  ORDER BY untouched; `make sqlc` regenerated `internal/db/public_jobs.sql.go`; store passes `PageOffset`.
  RED observed: unit build failure (`q.Page undefined`), handler `page=1: 400`, integration
  `TestPublicJobsPagePagination` 400 on `limit=10&page=1` for every sort while the keyset walk passed. GREEN:
  `make test PKG='./internal/features/jobs/... ./cmd/api/'` 937 PASS / 0 FAIL; disposable DB
  `make test-integration PKG=./cmd/api` with all 11 `TestPublic*` integration tests (incl. the new one, sort/total,
  cap 1001, flow, salary, profile, geo, company, enrichment, requirements) PASS; `go tool sqlc diff` clean;
  `go vet ./...` and `go vet -tags=integration ./cmd/api/` clean. Docs: `backend/docs/public-jobs-v2.md` § «Page
  numbers» + test map, new `docs/contracts/public-jobs-page-pagination-v1.md`. Scratch (untracked):
  `backend/internal/features/jobs/.scratch-page/main.go` (seeds 25 rows in a rolled-back tx for example responses).
  Risk: offset pages shift if vacancies are published/removed between requests (documented); deep pages scan
  `offset+limit+1` sorted rows, bounded at 1000 by the cap.
