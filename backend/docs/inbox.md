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
| Interviews that may ask for something (`interviews-v1.md` §6) | `meetings` |
| What a rule proposes, and who came into a column that tells somebody (`automations-v1.md` §5) | `proposed`, `arrivals` |
| What was solved in 14 days (only for the view `done`) | `done` |
| What it asks for, groups, order, postponed, counts, pages | `application/inbox.go`, without a database |

Whose it is (C1) is decided in SQL (`senderSQL`, `followsSQL`), with the rule of the notices. Business days are decided in Go, because the
holidays live in `businesscalendar`.

`interview_next` («Recordármelo antes») is the only matter that is not a fact: it exists because of its row in `inbox_snoozes`, which therefore
outlives its date (60 days) and is not deleted when it is brought back.

## Days in the stage

`internal/shared/businessdays` has the count, the threshold (7, DV1) and the limits that the columns of a vacancy say (`Limits`, read from `job_draft_process_settings`). Metrics, the board (`stalled`, `business_days_in_stage`) and the inbox
use it, and all three count from the entry into the current stage. A change of substate does not start the count again, although it changes
`moved_at`.

## Postponing

Migration **00084**, `inbox_snoozes`: one row per person and matter, with the date the matter had. A newer date (another question) brings it
back before its time. Expired rows of a person are deleted the next time they postpone something. There is no audit event: it changes nothing
for anybody else.

## Approval questions (§2.5)

`approval_question:<approval id>` appears in «Por hacer» of everybody who follows the vacancy when the approver asks something
and nobody has replied. The author of the question does not see it. For whoever asked, `approval:<id>` goes to «Esperando».
The item disappears when it is replied, answered or closed. While a question waits for a reply, the approval is not late.

## Tests

`application/inbox_test.go` has the rules; `cmd/api/inbox_integration_test.go` has who sees what, through the real router and database.
