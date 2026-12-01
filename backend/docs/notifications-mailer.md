# Notifications mailer (`NOTIFICATIONS_MAILER`)

The notification email sender (`internal/features/notifications/sender`, contract
`docs/contracts/notifications-v2.md` §Sender) runs inside every API instance: it claims due rows of
`notification_email_deliveries` one at a time (`FOR UPDATE SKIP LOCKED` + lease), renders them and
sends through the `email.Mailer` port. `NOTIFICATIONS_MAILER` selects the adapter:

| Value | Adapter | Use |
| --- | --- | --- |
| `off` (default) | none | No deliveries are created and no sender runs (kill switch). |
| `log` | `email/logmail` | One value-free log line per email (CI, dev without Mailpit, staging before SES). |
| `smtp` | `email/smtpmail` | Plain SMTP to `NOTIFICATIONS_SMTP_HOST:PORT` (Mailpit). **Refused with `APP_ENV=production`.** |
| `ses` | `email/sesmail` | Amazon SES v2 `SendEmail` with a raw MIME message (AWS T8). |

## Keys

Every non-off mailer requires `NOTIFICATIONS_EMAIL_FROM`, `APP_BASE_URL`,
`NOTIFICATIONS_UNSUBSCRIBE_URL` and `NOTIFICATIONS_UNSUBSCRIBE_KEYS`; `NOTIFICATIONS_EMAIL_MAX_PER_SECOND`
(1–1000, default 1) and `NOTIFICATIONS_EMAIL_POSTAL_ADDRESS` are optional. Adapter keys:

| Key | Mailer | Rule |
| --- | --- | --- |
| `NOTIFICATIONS_SMTP_HOST`, `NOTIFICATIONS_SMTP_PORT` | `smtp` | Required; host name or IP, TCP port. |
| `NOTIFICATIONS_SES_REGION` | `ses` | Required; an AWS region identifier (`us-east-1`). Never falls back to `AWS_REGION`. |
| `NOTIFICATIONS_SES_CONFIGURATION_SET` | `ses` | Optional; 1–64 letters, digits, `_` or `-`. Sent with every `SendEmail` (bounce/complaint events). |

Each mailer ignores the other adapters' keys, valid or not. Errors are fixed messages that name the
key and never echo a value; startup logs only the mailer kind.

## `ses` adapter

- **Message**: the same bytes as `smtp`: both call `email.BuildRaw` (multipart/alternative, text +
  HTML, quoted-printable), so `From`, `To`, `Subject`, `Date`, `Message-ID`, `Auto-Submitted`,
  `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058, non-mandatory
  types only) are identical across transports. The request pins `Destination.ToAddresses` to the one
  rendered recipient and `FromEmailAddress` to the sender address.
- **Credentials**: the SDK default chain (the ECS task role in AWS). No keys in configuration.
- **Provider id**: SES's `MessageId` (stored in `provider_message_id`; it is the key of SES bounce and
  complaint events), or the `Message-ID` if SES returns none.
- **Failure classes** (the sender retries transient failures with backoff up to 8 attempts and fails
  permanent ones at once):
  - permanent (`email.ErrPermanent`): `MessageRejected`, `BadRequestException` (for example an
    invalid address), and any message the builder refuses
    (invalid address, `Message-ID` or header) before calling SES;
  - transient: `MailFromDomainNotVerifiedException` (an account state an operator fixes, so queued
    deliveries recover instead of all failing), throttling (`TooManyRequestsException`,
    `ThrottlingException`, HTTP 429), quota and
    account states (`LimitExceededException`, `SendingPausedException`, `AccountSuspendedException`),
    `NotFoundException` (for example a missing configuration set), access denied, 5xx, timeouts,
    transport errors and any unknown error — operator-fixable states recover without losing the
    delivery.
  Error texts carry at most a fixed SES error code or HTTP status, never SES's message, the request
  or an address.
- **Rate**: pacing stays the sender's per-instance `NOTIFICATIONS_EMAIL_MAX_PER_SECOND` bucket (global
  rate = rate × tasks). The adapter adds no throttle and allows at most one SDK retry per send, so SES
  throttling surfaces to the sender's backoff instead of stalling one send (each send is bounded by the
  sender's 15-s timeout). The SES sandbox allows 1 email/s: with 2 tasks at the default 1/s some sends
  may be throttled and retried. After production access, set the variable to
  `floor(SES max send rate / tasks)` if more throughput is needed.
- **Endpoints**: with `APP_ENV=production`, any configured endpoint override (`AWS_ENDPOINT_URL`,
  `AWS_ENDPOINT_URL_SESV2`, a shared-config `endpoint_url`) refuses startup with a static error, the
  same guard as the S3 adapters. Outside production the SDK honours them (local tests against a fake
  SES or LocalStack).
- **Startup**: a `ses` mailer that cannot be built (no region, endpoint override in production, AWS
  configuration unavailable) is a startup configuration error, never a silently idle queue.

## Tests

`internal/features/notifications/email/sesmail/sesmail_test.go` runs against an in-process fake SES
v2 HTTP endpoint (raw bytes and headers, envelope, configuration set, provider id, HTTP error
classification, bounded retries on throttling, production endpoint guard) and a fake client (typed and
generic SDK errors). `internal/runtime/config/notifications_email_test.go` covers every valid and
invalid key; `cmd/api/notifications_email_test.go` covers the startup composition. None of them call
AWS.

Infrastructure (identity, DKIM, MAIL FROM, DMARC, configuration set, IAM, the `enable_ses_sending`
switch): `infra/README.md`, SES section.
