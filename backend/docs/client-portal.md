# Client portal access

A contact of a client enters with a link from an email, without a password. Contract: `docs/contracts/client-approval-v1.md` §1.2, §6.
Code: `internal/features/clientportal`.

| Piece | How it works |
|---|---|
| Link | `CreateLink` is the only place that creates one, inside the caller's transaction and only for a recipient of the batch. 14 days, one use |
| Entry | `GET /v2/portal/entry` reads it and changes nothing, because mail filters open links on their own. `POST` consumes it and opens a session |
| Session | 30 days idle, 90 absolute, by the database clock; extended at most every 5 minutes |
| Cut | Every request checks the contact and the company again, so disabling a contact ends their access on the next request |
| Secrets | 32 random bytes; only the SHA-256 is stored. They travel in `X-PF-Portal-Link` and `X-PF-Portal-Session` between the Next server and the API, never in a path, a query, a cookie or a log |
| Limits | `Limiter`: 30 unknown tokens per address and 300 requests per real token every 10 minutes, per instance |

An unknown token, a disabled contact, a suspended company and a batch with nothing left to show give the same answer. A database
failure is `500`, never `401`.

Later portal routes go behind `Handler.RequireSession` and read `FromContext`. Old links and sessions are not purged yet.

Tests: `TestPortal_*` in `cmd/api`, with `make test-integration-ci` and a disposable database in `DRAFT_TEST_DATABASE_URL`.
