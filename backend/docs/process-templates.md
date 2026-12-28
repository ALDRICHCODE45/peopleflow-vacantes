# Process templates

How an agency works, said once. The rules are in `docs/contracts/process-templates-v1.md`; this is where they live and what somebody would undo by mistake.

| | |
| --- | --- |
| What a template keeps, its limits and the two ready ones | `internal/features/jobs/application/processtemplate` (no IO) |
| List, create, change, archive, who uses each one | `internal/features/jobs/infrastructure/postgres/draftstore/process_template.go` |
| Endpoints | `internal/features/jobs/infrastructure/http/processTemplateHandler.go`; the roles, in `cmd/api/router.go` |
| Tables | migration 00089 |

- **Reading writes the first time.** `GET /process-templates` makes the two ready ones. It is nobody's act, so it leaves no audit event. An archived one is not made again: its `origin` stays.
- **One lock per company.** Whatever may add a template or a use takes `pg_advisory_xact_lock('process_templates:'||company)` first. Without it, two people at once pass the limit of 50 or make the ready ones twice.
- **Columns have a key, not an id.** The ids of a vacancy's columns are derived from that vacancy, so none of them means anything here.
- **The rules are borrowed.** Criteria go through `checklist.Replace`, questions through the draft v2 and names through the pipeline: what a template accepts, a vacancy accepts. Do not write them again.
- **Two definitions are compared as documents** (`processtemplate.Same`): the database reorders the keys, so their text never matches.
- **Another company's template is a 404**, except when somebody creates one with its id: then it is a 409 that says nothing about it.
