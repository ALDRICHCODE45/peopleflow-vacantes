# Recruiter inbox

Implementation reference for `docs/contracts/recruiter-inbox-v1.md` (rules C1 to C9).

## How it reads

`GET /v2/me/company/inbox` and `/count` build the same thing: the whole inbox of one person, in one read-only snapshot, and then answer a page
or a number of it. There is no table of tasks to keep in step with the facts.

| Step | Where |
|------|-------|
| Vacancies the person can open, unfinished | `infrastructure/postgres/store.go` `vacancies` |
| Latest submission of each active candidate, with its last message, contacts and outcome | `sent` |
| Active candidates that no client has, a week or more in their stage | `idle` |
| What was solved in 14 days (only for the view `done`) | `done` |
| What it asks for, groups, order, postponed, counts, pages | `application/inbox.go`, without a database |

Whose it is (C1) is decided in SQL (`senderSQL`, `followsSQL`), with the rule of the notices. Business days are decided in Go, because the
holidays live in `businesscalendar`.

## Days in the stage

`internal/shared/businessdays` has the count and the threshold (7, DV1). Metrics, the board (`stalled`, `business_days_in_stage`) and the inbox
use it, and all three count from the entry into the current stage. A change of substate does not start the count again, although it changes
`moved_at`.

## Postponing

Migration **00084**, `inbox_snoozes`: one row per person and matter, with the date the matter had. A newer date (another question) brings it
back before its time. Expired rows of a person are deleted the next time they postpone something. There is no audit event: it changes nothing
for anybody else.

## Tests

`application/inbox_test.go` has the rules; `cmd/api/inbox_integration_test.go` has who sees what, through the real router and database.
