# Interviews

Contract: `docs/contracts/interviews-v1.md`. Decisions of the user: `odd/tasks/interviews.md`. Drawings: `design/interviews/`.

- `application`: what a request may say (`DecodeNew`, `DecodeChange`…), what a change means for the invited (`Compare`) and what may still be done (`Allow`). No database.
- `infrastructure/postgres`: writes inside `Board.Mutate`, so permissions, the lock of the vacancy and «process finished» are the board's. Every write ends reading the interview again:
  what the page gets is what was stored. `read.go` holds the only query of an interview and the one of «Por agendar».
- `backend/cmd/api/interviews.go` joins it with the board; the feature imports no other.

Worth knowing:

- An interview belongs to whoever scheduled it while they can open the vacancy, else to its responsible, else to the owners (the rule of the inbox). Somebody only invited sees it and can do nothing with it.
- «Por agendar» is read from facts and stores nothing: moving the candidate on takes them out.
- `sequence` counts the changes worth telling, for the calendar file; `version` counts every write, for the pages.
- Slice 1 tells nobody: `told` is always false.
