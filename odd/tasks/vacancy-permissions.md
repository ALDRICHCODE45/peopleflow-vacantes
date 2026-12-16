# Vacancy permissions for the public board

Backend half of the frontend session's `odd/tasks/public-board-chrome.md` (T1/S3, worktree
`/home/aldrich_coder45/Desktop/workspace/peopleflow-vacantes-frontend`, branch `feat/public-board-chrome`): the public
job list shows in-place shortcuts only on vacancies the signed-in recruiter may manage. Branch
`feat/vacancy-permissions` from `origin/main`.

## Specs

- **S1** (owner decision relayed by the frontend session, 2026-12-16) «El dueño aprobó tu recomendación para la lista:
  implementá `GET /v2/me/company/vacancy-permissions?ids=…`».
- **S2** Route `GET /v2/me/company/vacancy-permissions`, in the group `NoStore + requireAuth + requireRecruiter`.
  - Anonymous → 401.
  - Candidate and stakeholder → 403, like the rest of the group.
  - Every answer carries `Cache-Control: no-store`.
- **S3** Query `ids`: comma-separated UUIDs.
  - Duplicates are collapsed.
  - At most 50 distinct ids; more → 400 with a documented code.
  - Missing, empty, malformed, or an unknown query key → 400 `invalid_request` (or the repo's validation shape; document
    which).
- **S4** One query returns `{ "items": [ { "id": "<uuid>", "allowed_actions": [ … ] } ] }`.
  - It includes only ids that are a `job_draft` of the caller's company where the caller is owner or holds an active
    tramo: the same rule as `draftstore` `authorized()`.
  - `allowed_actions` comes from `lifecycle.AllowedActions` for that vacancy's state.
  - Ids without access, of another company, unknown or legacy are omitted, indistinguishably.
  - Order is stable (document it). An empty result is `{"items":[]}`.
- **S5** Tests:
  - authorization: owner, active collaborator, ended tramo, other company, stakeholder, anonymous;
  - the cap, de-duplication, malformed input;
  - `no-store`;
  - route topology.
- **S6** Contract documented next to the vacancy-team / lifecycle contracts.

## Tasks

| Task | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 Endpoint + query + tests + contract — Risk: item 2 (authorization) | S2–S6 | worker + independent verify | see next commit |

## Log

- **L1** (2026-12-16) Exploration (parent's explorer): the panel group is `router.go:483-547`; `authorized()` =
  owner or active tramo (`draftstore/store.go:463-468`); `lifecycle.AllowedActions` (`application/lifecycle/
  lifecycle.go:61-90`); public `items[].id` (source vacancy) = `job_drafts.id`; legacy items use `jobs.id`; there is
  no per-vacancy permission endpoint today.
- **L2** (2026-12-16) T1 implemented (worker; not committed). Route in the `NoStore + requireAuth + requireRecruiter`
  group (`router.go`). Grammar in `application/vacancypermissions` (`ParseIDs`): only key `ids`, once, canonical
  lowercase UUIDs only (uppercase/braces/urn/empty elements → 400 `invalid_request`), duplicates collapse to the first
  occurrence, > 50 distinct → 400 `validation_error` `fields:[{"field":"ids","code":"too_many"}]` (the pool batch-cap
  shape). Store `draftstore/vacancy_permissions.go`: one REPEATABLE READ tx, `lockGates`, then one statement
  `visibleV2Drafts AND d.id = ANY($4)` (= `authorized()`, schema-2 only; legacy `jobs` ids never match), then
  `readLifecycle` per match so `allowed_actions` is GET V/lifecycle's. Order = first occurrence in `ids`; empty →
  `{"items":[]}`. Contract `docs/contracts/vacancy-permissions-v1.md` (+ pointer in `backend/docs/vacancy-lifecycle.md`).
  Tests: parser and handler units, route unit, topology, stakeholder/candidate gate tables, integration
  `TestVacancyPermissionsFlow` (owner, collaborator, ended tramo, foreign, unknown, legacy, schema-1, stakeholder,
  candidate, anonymous, no-store, cap, duplicates, lifecycle parity for published/paused/closed/draft).
- **L3** Independent verify: PASS S2-S6, no blockers (notes: per-match lifecycle reads bounded by the 50 cap; schema
  check mirrors the list endpoint). Full suite found `TestGate_GateArch_*` failing: archguard's ad-hoc `"code"` scan
  matched a doc comment in `vacancyPermissionsHandler.go` that quoted the JSON body. Comment reworded; `scripts/closure`
  gate-arch tests and the jobs http package pass. Otherwise `make test` 144 ok and `make test-integration` 146 ok, plus
  the known `TestRun_StartsOnlyWithValidExplicitMode` environment failure.
