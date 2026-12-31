# Approvals of the team

Somebody of the company says yes or no about each person of a column. The rules are in `docs/contracts/column-questions-v1.md` §2 (E1 to E10); this is what the code does not say by itself.

| Where | What |
| --- | --- |
| `internal/features/approvals/application` | What an answer does (`Outcome`) and what may be written |
| `.../infrastructure/postgres/store.go` | Asking, answering and undoing |
| `.../infrastructure/postgres/read.go` | What whoever answers reads, and the CV |
| `.../infrastructure/postgres/effects.go` | The background step: ten seconds after the answer |
| `cmd/api/approvals.go` | Joins it with the board, the checklist and the calendar |
| `jobs/.../draftstore/approver.go` | Who answers in each vacancy |

- **Whoever answers is usually not of the team of the vacancy**, so the board refuses them. `Store.open` takes the locks as the system and `authorize` says who may: every new way in has to go through it. Asking is of the team, and goes through `Board.Mutate`.
- **A trigger closes the request** when the participation changes of column or is discarded (`process_participations_close_approvals`). It is there, and not in each way of leaving, because a new one would forget it.
- **They read only while there is something to decide**: once closed, 409. Contact data and expected salary are never in it. The CV may have them, as for a client.
- **Undoing asks again**: the move back enters the column, which asks by itself, and then the note is carried to the new one.
- `history_id` is how it knows that nothing else happened, as in the automations.
- **Questions (§2.5 E11–E14)**: `team_approval_messages` holds what the approver asks and what the recruiter replies. `SendMessage` in `store.go` writes under the same row lock as answering. A recruiter's reply resets `due_at` (E13). While the last message is from the approver, the request is not late anywhere (board, inbox, detail). An undo that asks again starts without messages (E14: the new approval is a new row). `authorizeFollower` lets whoever follows the vacancy reply.
