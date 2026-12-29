# Process templates

How an agency works, said once. The rules are in `docs/contracts/process-templates-v1.md`; this is where they live and what somebody would undo by mistake.

| | |
| --- | --- |
| What a template keeps, its limits and the two ready ones | `internal/features/jobs/application/processtemplate` (no IO) |
| List, create, change, archive, who uses each one | `internal/features/jobs/infrastructure/postgres/draftstore/process_template.go` |
| Endpoints | `internal/features/jobs/infrastructure/http/processTemplateHandler.go`; the roles, in `cmd/api/router.go` |
| The copy of a vacancy | `processtemplate/copy.go` (no IO) and `draftstore/process_template_copy.go`, called by `CreateV2`, by `PUT /job-drafts/{id}/process-template` and by the replacement |
| Tables | migrations 00089 and 00090 |

- **Reading writes the first time.** `GET /process-templates` makes the two ready ones. It is nobody's act, so it leaves no audit event. An archived one is not made again: its `origin` stays.
- **One lock per company.** Whatever may add a template or a use takes `pg_advisory_xact_lock('process_templates:'||company)` first. Without it, two people at once pass the limit of 50 or make the ready ones twice.
- **Columns have a key, not an id.** The ids of a vacancy's columns are derived from that vacancy, so none of them means anything here.
- **The rules are borrowed.** Criteria go through `checklist.Replace`, questions through the draft v2 and names through the pipeline: what a template accepts, a vacancy accepts. Do not write them again.
- **Two definitions are compared as documents** (`processtemplate.Same`): the database reorders the keys, so their text never matches.
- **Another company's template is a 404**, except when somebody creates one with its id: then it is a 409 that says nothing about it.
- **«Directo» writes no configuration.** A vacancy without rows is what every other page already understands; writing the defaults would only add versions. The settings row is always there: it says which template it was.
- **Creating a vacancy takes no lock of the company** and makes no ready template: if nobody has opened the templates, it uses the «Directo» of the code, with a null id.
- **Changing the template adds a version to every piece** instead of deleting its row. Deleted and written again, it would have the version 1 that somebody else may have open, and they would save over it.
- **The questions are not copied here.** They are part of the form, and the page writes them (T8). A criterion about a question that is not in the form is dropped, never left pointing to nothing.
- **What the client sees is `client.portal`** (`client-portal-v1`). A template leaves it out when it is the usual one; the copy always writes it, so that a vacancy from before, that has none, keeps showing nothing new. The first time somebody chooses it in a vacancy from before templates, the settings row is born without a template: `template_name` is null, and `Template` too.
