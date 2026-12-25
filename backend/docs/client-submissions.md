# Client submissions

A recruiter sends candidates of one vacancy to contacts of its client. Contract: `docs/contracts/client-approval-v1.md` §3, §5.2,
§7, §9. Code: `internal/features/submissions`; the link with the board is `cmd/api/submissions_board.go`.

`POST /v2/me/company/job-drafts/{id}/submissions` does everything in one transaction or nothing at all:

1. `board.Store.Mutate` opens the vacancy with the board's own authorization and locks, so two sends of one vacancy run one
   after the other.
2. Recipients, stages and checklist are checked for every candidate before the first write.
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

Any other value stops the start-up. It stays off in production until the privacy notice is published, its acceptance is recorded
and a lawyer has checked §4 of the architecture document.

## Tests

`make test PKG='./internal/features/submissions/...'`, and `TestSubmissionsSend*` in `cmd/api` with
`make test-integration-ci` and a disposable database in `DRAFT_TEST_DATABASE_URL`.
