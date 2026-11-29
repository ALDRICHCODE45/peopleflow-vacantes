# Startup and terminal failure logging

AWS phase S6 (observability, design §10 of `odd/tasks/aws-phase-design.md`). On ECS the only trace of a task that
dies is what it printed to CloudWatch Logs, so every binary names a safe, actionable cause when it fails.

## API (`cmd/api`)

When `run()` returns an error, `main` logs exactly one JSON record and exits 1:

```json
{"level":"ERROR","msg":"server failed","code_class":"internal_error","classification":"config_invalid",
 "reason":"identity verifier configuration: IDENTITY_JWT_CACHE_TTL is required"}
```

- `msg` and `code_class` are fixed (alarms and metric filters can match `"server failed"`).
- `classification` is one of: `config_invalid`, `database_config_invalid`, `database_unavailable`,
  `storage_unavailable`, `server_failed`, `unclassified`.
- `reason` is operator-safe text from `cmd/api/startup_failure.go`:
  - configuration gates (`identity verifier configuration`, `identity provider configuration`, `CV storage
    configuration`, `site media configuration`, `document storage configuration`, `trusted proxy configuration`,
    `notifications email configuration`, `server configuration`) prefix the loader message. Those loaders return fixed
    messages that name the variable but never echo its value;
  - every other failure uses a static literal, for example `DATABASE_URL is required`, `DATABASE_URL could not be
    parsed`, `database connection failed (ping)`, `initialize private CV storage`, `listen address already in use`,
    `graceful shutdown drain deadline exceeded`, `http server stopped with an error`.
- The raw error is never logged (task 6.3 logging policy: no `error`/`err` keys, no driver text). pgx, AWS SDK and
  network errors can embed the DSN user, host, database or paths, so they stay behind a static reason. The policy is
  pinned by `TestTask63A1e_APITerminalFailureLogIsBounded` (record shape) and the binary tests in
  `cmd/api/startup_failure_binary_test.go` (real executable, injected secret markers must not appear).

To add a startup gate: wrap its error with `configFailure(gate, err)` only when the loader's messages are static, or
`staticFailure(class, reason, err)` otherwise.

## One-shot jobs

- `cmd/migrate`: exit 3 with one JSON line `{"command","stage","error"}` on stderr; static messages only.
- `cmd/audit-purge`, `cmd/notifications-purge`, `cmd/psychometric-purge`: exit 1 with one stderr line
  `<name> purge failed: <stage>` where `<stage>` is a fixed literal (`invalid arguments`, `DATABASE_URL is required`,
  `DATABASE_URL could not be parsed`, `database pool could not be created`, `database connection or query failed`,
  `output write failed`). Driver errors, DSNs and argument values are never printed.
