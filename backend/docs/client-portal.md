# Client portal access

A contact of a client enters with a link from an email, without a password. Contract: `docs/contracts/client-approval-v1.md` §1.2, §6.
Code: `internal/features/submissions/clientportal`.

| Piece | How it works |
|---|---|
| Link | `CreateLink` is the only place that creates one, inside the caller's transaction and only for a recipient of the batch. 14 days, one use |
| Entry | `GET /v2/portal/entry` reads it and changes nothing, because mail filters open links on their own. `POST` consumes it and opens a session |
| Session | 30 days idle, 90 absolute, by the database clock; extended at most every 5 minutes |
| Cut | Every request checks the contact and the company again, so disabling a contact ends their access on the next request |
| Secrets | 32 random bytes; only the SHA-256 is stored. They travel in `X-PF-Portal-Link` and `X-PF-Portal-Session` between the Next server and the API, never in a path, a query, a cookie or a log |
| Limits | `Limiter`: 30 unknown tokens per address and 300 requests per real token every 10 minutes, per instance |

## What a contact reads and answers

`review.go` and `review_handler.go`. Every query starts from `client_batch_recipients`, so a group the contact did not receive does
not exist for them, even inside the same client.

- **One shape.** `Submission` is the only form of a candidate that leaves the portal, built from the frozen `disclosed`. When the
  recruiter withdraws it, everything but the name is emptied here, not in the screen.
- **Answering** locks the submission row. The first contact decides; only they can change it, for ten minutes by the database clock.
  The same answer again is a retry and changes nothing. Nothing moves in the pipeline here: that waits for `effective_at` (T8).
- **Asking** never decides, and a contact who may only look can also ask.
- **Closing** stores the days and the note of the whole group, replacing them.
- **CV** is the exact version that was sent, named after the candidate.
- **Views**: `client_batch_recipients.first_viewed_at` when the group is opened, `client_submission_views` when a candidate is.

An unknown token, a disabled contact, a suspended company and a batch with nothing left to show give the same answer. A database
failure is `500`, never `401`.

Other portal routes go behind `Handler.RequireSession` and read `FromContext`. Old links and sessions are purged by `clientmail`, every hour, 30 days after they end.

Tests: `TestPortal_*` and `TestPortalReview_*` in `cmd/api`, with `make test-integration-ci` and a disposable database in `DRAFT_TEST_DATABASE_URL`.

## Emails

`clientmail.Mailer` (started in `cmd/api/main.go`) sends what is in `client_email_deliveries` and queues the reminders of the day.
Rows are added where things happen: the send, the recruiter's message and `POST /v2/portal/renew`. The words are in
`internal/features/notifications/email/client.go`; `cmd/api/client_mail.go` joins both features. To look at them without sending,
open `internal/features/notifications/email/testdata/client_*.html`; `make test PKG='./internal/features/notifications/email -args
-update' RUN=TestClientEmails` rewrites them.

The same loop deletes, every hour, sessions and links that ended 30 days ago and emails older than 180 days.

To see why somebody did not get an email: `SELECT kind,status,skip_reason,attempts,due_at FROM client_email_deliveries WHERE contact_id=…`.
The log has the id, kind and reason, never the address or the link. Tests: `TestClientEmails_*`.
