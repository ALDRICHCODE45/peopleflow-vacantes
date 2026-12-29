# Client submissions

A recruiter sends candidates of one vacancy to contacts of its client. Contract: `docs/contracts/client-approval-v1.md` §3, §5.2,
§7, §9. Code: `internal/features/submissions`; the link with the board is `cmd/api/submissions_board.go`.

`POST /v2/me/company/job-drafts/{id}/submissions` does everything in one transaction or nothing at all:

1. `board.Store.Mutate` opens the vacancy with the board's own authorization and locks, so two sends of one vacancy run one
   after the other.
2. Recipients, stages, checklist and own-contact collisions are checked for every candidate before the first write.
   A candidate whose effective or original email (normalized, case-insensitive) matches any chosen contact's email is
   refused with `own_contact`. A `+` variant is a different address. The check is one query for the whole batch.
3. `Mutation.Move` is the ordinary stage move (history, delivery, credit, psychometric invitation, audit, notifications). There is
   no second implementation. Staying in the same stage writes no history.
4. `client_submissions.disclosed` holds only what the recruiter shares. A phone, email, salary or CV that is not shared is not in
   the row.

A retry with the same `batch_id` and content returns the first result.

## Privacy switch

| `CLIENT_SUBMISSIONS_ENABLED` | Behaviour |
|---|---|
| `off` (default) | `422 submissions_disabled`; the vacancy is not even opened. Existing submissions stay readable. |
| `on` | Sending is allowed. |

Any other value stops the start-up. Staging turns it on with `client_submissions_enabled` (Terraform, `infra/README.md` §9h), with
invented candidates only. It stays off in production until the privacy notice is published, its acceptance is recorded
and a lawyer has checked §4 of the architecture document.

## Read, withdraw, messages

`GET …/job-drafts/{id}/submissions` lists every submission of a vacancy, newest first, in one query
per page (no N+1). `GET …/submissions/{sid}` adds `disclosed`, `checklist_snapshot` and `recruiter_note`.

`POST …/submissions/{sid}/withdraw` withdraws from `sent`, or from `approved`/`rejected` while
`now() < effective_at` and `outcome IS NULL`. Idempotent: a second call returns the same result
without a second audit event. The candidate is not moved.

`GET` and `POST …/submissions/{sid}/messages`: a recruiter writes 1–2000 characters after trimming,
only on a submission that is not withdrawn. Oldest first. The author name comes from `users` or
`client_contacts` at read time.

Audit events: `SubmissionWithdrawn` and `SubmissionMessageSent` carry IDs and enums only, never text.

## When an answer takes effect

`Effects` (`infrastructure/postgres/effects.go`) runs every 5 s in every instance, started in `cmd/api/main.go`. Ten minutes after an
answer it writes `outcome` and, for an approval, moves the candidate one stage through `board.Store.MutateAsSystem`: the ordinary
move, with the system as its author. It never hires. `POST …/submissions/{sid}/undo-advance` takes the candidate back while that
move is the last thing in their history; otherwise `409 undo_not_possible`. The client's answer and a completed delivery stay.

When the client rejects and the column has `on_no.to` (column-questions-v1 §1), the candidate is moved back to that target column
by `Effects.reject`. Rules N1–N5: only when still in the same stage, not discarded, with the 10-min delay. The inbox shows
`returned` in Done; undo uses the same `UndoAdvance` endpoint, and
puts them back over several columns if they had gone back several (`Mutation.PutBack`; a move by hand never skips one).
Audit: `SubmissionReturned` / `SubmissionReturnUndone`.

When a batch has `auto_advance = false`, an approval writes `outcome` with `{"moved":false,"reason":"manual"}` instead of
moving the candidate. No history row, no audit event for the advance. The notice to the recruiter is unchanged. Undo of a
`manual` outcome is refused like any other non-moved outcome (`undo_not_possible`). The field is part of the content hash only
when false, so a retry of a send made before this field existed still matches.

Metrics by recruiter count moves made by people, so an advance by approval counts for the vacancy and for nobody in particular.

## What the recruiter is told

`Effects.Notify` (`infrastructure/postgres/notices.go`) tells once about a group when none of its answers can change any more. It only
writes an audit event; `notifications/capture` and `fanout` make the notice, its email and who gets it (relation `sender`). A question
of the client takes the same road from `clientportal`.

## Tests

`make test PKG='./internal/features/submissions/...'`, and `TestSubmissions*` / `TestClientAnswers*` / `TestClientNotices*`
in `cmd/api` with `make test-integration-ci` and a disposable database in `DRAFT_TEST_DATABASE_URL`.
