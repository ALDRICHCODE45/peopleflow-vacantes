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
- `infrastructure/postgres/outbox.go` queues every email with the write that causes it; `mail` sends them, and reads the interview again before each one. A row is a fact to tell later, never an order.
- An email carries a new link each time and only its hash is stored. How long a link works is read from the interview, so moving the interview moves it too.
- `guest` is the page of whoever is invited: no session, one interview, one person. Its answer raises `version`, so a recruiter who was editing finds out.
- A contact of the client also finds theirs in the portal, with the same reads and rules: `guest.RegisterContact`, mounted behind the session of the portal by `cmd/api/router.go`.
- The words and the calendar file live in `notifications/email/{interview,calendar}.go`; `cmd/api/interviews_mail.go` joins both.
- To look at the emails: `INTERVIEW_EMAILS_DIR=/some/dir make test PKG=./internal/features/notifications/email/...` writes them there as HTML.
