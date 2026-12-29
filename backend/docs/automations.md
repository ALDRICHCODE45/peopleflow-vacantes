# Automations

What a vacancy does by itself when something happens to a person. The rules are in `docs/contracts/automations-v1.md`; this is where they live and what somebody would undo by mistake.

| | |
| --- | --- |
| A rule in a template and in a vacancy, and when it applies | `internal/features/jobs/application/processtemplate/automation.go` (no IO) |
| Turning one off in a vacancy | `draftstore/process_template_copy.go`, `AdjustAutomation` |
| What it decides | `internal/features/automations/application` (no IO) |
| Writing that something happened | `automations/infrastructure/postgres/store.go`, `Happened` |
| Doing it | `automations/infrastructure/postgres/effects.go`, one per instance, every 5 s |
| Accepting, leaving, undoing | `automations/infrastructure/postgres/store.go` |
| Whether somebody meets the whole checklist | `jobs/application/checklist/evaluate.go`, twin of `frontend/src/features/vacancy-checklist/evaluate.ts`: both run `docs/contracts/checklist-evaluation-cases.json` |
| Who tells `Happened` | `cmd/api/automations.go`: applying (`entered`), a criterion marked as met (`WhenMarked`), a test that finishes (`WhenFinished`), an interview that took place (`WhenTookPlace`) |
| Who came into a column that tells somebody | `automations/infrastructure/postgres/arrivals.go`, `Arrived`, on every entry into a column (`entered` in `cmd/api/automations.go`) |
| In the inbox | `inbox/infrastructure/postgres/store.go`, `proposed`, `arrivals` and `accepted` |
| Tables | migrations 00091, `automation_runs`, and 00092, `automation_arrivals` |

- **`Happened` runs in the transaction of somebody else.** It is one conditional insert: without a rule that waits for it, it writes nothing, and it never makes that transaction fail for a repeated fact.
- **A move sets off nothing.** Neither does arriving: that is why there is no counter of depth, nor any way to make a loop. Do not call `Happened` from a move.
- **`automation_runs_once` is A3.** A run that moved or proposed stays there for ever, also undone or dismissed: it is what keeps the same rule from moving the person again. Only a `skipped` one lets it try again.
- **`history_id` is how it knows that nothing else happened**: for a move, its own row; for a proposal, the last one there was. Any other event of the person makes undoing or accepting impossible.
- **The client's yes is not here.** It is `client_batches.auto_advance`, in `submissions/infrastructure/postgres/effects.go`.
- **The client's no is not here either.** A `return` automation (`on_no` on a `client_approval` column, column-questions-v1 §1) moves the candidate back when the client rejects. It lives in `submissions/infrastructure/postgres/effects.go`, `reject`, using `Retreat` from the application layer. Undo uses the same `UndoAdvance` endpoint. The inbox shows `returned` in Done.
- **The result of a test is never read**, only that it finished.
- **The archguard refuses a file with «worker» in its name**: it is `effects.go`, as the one of the submissions.
