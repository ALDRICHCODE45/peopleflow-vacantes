# Site upload complete answers 500 on staging

Direct uploads (PR #28/#29) reach S3 on staging, but `POST /v2/me/company/site/media/uploads/{id}/complete` answers
500 `internal_error` in ~100–140 ms with no logged cause. Branch `fix/site-upload-complete-500` from `origin/main`
(`6205f63c`).

## Specs

- **S1** (user, verbatim) «ya lo intente y sigue sin poderse» — Network: `uploads` 201, `PUT` to S3 ok (14.94 MB
  transferred), `POST /api/company/site/media/uploads/a1ee687d-28cc-41ff-89eb-352fd595f0bb/complete` → 500. API log:
  `"path":"/v2/me/company/site/media/uploads/{id}/complete","status":500,"duration":143970929,"code_class":"internal_error"`
  (three times, durations 100–144 ms), no other line explains it.
- **S2** Every 500 on the direct-upload issue/complete routes (and the S3 adapter errors behind them: HeadObject,
  GetObject, PutObject, DeleteObject, presign, DB) logs one structured line at ERROR with: route step (e.g.
  `pending_size`, `spool`, `inspect`, `put_stream`, `complete_tx`), upload id, company id, and the underlying error
  class/message (AWS error code + HTTP status for S3; SQL state for DB). Never log presigned URLs, credentials,
  tokens or object bytes. Response bodies unchanged.
- **S3** The real cause on staging is found from those logs and fixed test-first; the user's 14,766,410-byte MP4 then
  completes with 201.

## Tasks

| Task | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 Structured error logs on direct-upload 500 paths and S3 adapter errors (tests assert the log line, no secrets) | S2 | worker | see next commit |
| T1b Dockerfile `VOLUME ["/tmp"]` (1777) so the nonroot user can write the Fargate bind mount — Risk: item 5 | S3 | worker, with T1 | see next commit |
| T2 Diagnose from staging logs after deploy; fix root cause test-first — Risk: item 2 | S1, S3 | after T1 deploy | |

## Log

- **L1** (user, 2026-12-12) S1 evidence above. Parent checks: S3 CORS preflight 200 with the app origin; frontend relay
  401 without session; IAM task role has Get/Put/Delete on `site-media/*`; `/tmp` is a mounted volume
  (readonlyRootFilesystem). `Storage.PutStream` maps every PutObject error to `ErrStorageUnavailable` without logging;
  `CompleteUpload` answers 500 on several paths without logging — cause not observable.
- **L2** (worker, T1, 2026-12-12) Implemented S2, uncommitted. HTTP (`companysites/infrastructure/http`): new
  `upload_log.go` (`uploadFailed`/`logUpload`, slog default + chi `request_id`, error text with URLs cut to
  `scheme://host`, `aws_code`/`http_status`/`aws_request_id`/`sql_state` read via interfaces, no SDK/pgx import);
  `upload.go` logs one ERROR `site upload failed` per 500 with `step` ∈ company_context, issue_presign, issue_store,
  find_upload, replay_find, pending_size, open_pending, read_pending, spool, image_read, put_stream, complete_tx
  (put_stream vs complete_tx told apart by the put closure), plus WARN `site upload cleanup failed`
  (`delete_pending`). Statuses/bodies unchanged. S3 adapter: new `cause.go` (`providerError`: `errors.Is`
  ErrStorageUnavailable, `Unwrap` keeps the SDK error, redacted message) used by PresignPut, PendingSize,
  OpenPending, PutStream, Delete; Put/Open/OpenRange unchanged (still bare sentinels). Tests: `upload_log_test.go`,
  `storage_cause_test.go`; updated `storage_test.go` (network: Delete now wraps), `storage_upload_test.go`
  (403 HeadObject wraps), `storage_integration_test.go` (Delete wraps; compiled, not run). Doc: site-media.md
  «Failure logs». RED observed: 9 http 500 paths + replay/company/cleanup → no log record; adapter → "api error
  lost". GREEN: `make test PKG=./internal/features/companysites/...` ok; `make build`, `make vet` ok.
  **Blocked:** `make test PKG=./cmd/api` fails `TestTask63A1h_RuntimeHandlerSlogCallCensus` (20 calls, want 19):
  the task-63 logging-security census inventories every handler slog call and forbids literal keys `error`/`err`
  (`task63_logging_security_a1f_test.go:84`). Updating the census (or renaming the key) is a security-policy
  decision left to the parent/user.
  Hypotheses for the staging 500 (unverified, behavior unchanged): (1) spool `os.CreateTemp` EACCES — image runs as
  `nonroot` (backend/Dockerfile:53) and `/tmp` is an empty Fargate task volume (infra/modules/ecs-service/main.tf:72,
  89-92) that may be root-owned; fast (HEAD + GET headers) → fits 100–140 ms; would also break multipart hero video
  (media.go:115). ENOENT there would answer 404, not 500 (media.go:342 maps fs.ErrNotExist). (2) GetObject response
  checksum validation (SDK s3 v1.78.2 default WhenSupported; uploads.go:84) failing at EOF of the streamed body
  (S3 now stores a CRC64NVME for every new object, incl. the browser PUT) → read_pending. (3) PutStream
  (storage.go:124): default WhenSupported request checksum on HTTPS = aws-chunked + trailing CRC32 with an explicit
  ContentLength through the custom `s.stream` client (storage.go:80-85); MinIO tests run over plain http where the
  SDK signs differently, so this path is AWS-only → put_stream with an AWS code (e.g. SignatureDoesNotMatch,
  IncompleteBody). Timing only fits if the 14.9 MB GET is very fast in-region. (4) HeadObject 403 (uploads.go:68)
  from a policy/ownership mismatch → pending_size (IAM looks right). (5) DB in complete_tx (CHECKs of 00067, company
  lock) → sql_state. The first staging log line after deploy decides between them.
- **L3** Leading hypothesis (parent, sourced): Fargate bind-mount volumes are not writable by a non-root user unless the
  image declares `VOLUME` at the same path (aws/containers-roadmap#938; AWS bind-mount docs: data at a `VOLUME` path
  equal to `containerPath` is copied into the volume). Our image runs `USER nonroot` with `readonlyRootFilesystem` and
  `/tmp` bind mount, no `VOLUME`; only site-media code writes `/tmp` (`os.CreateTemp` in upload.go and media.go) and it
  never worked on staging. T1b: Dockerfile `VOLUME ["/tmp"]` with a 1777 `/tmp` in the final stage, shipped with T1.
- **L4** (user, 2026-12-12) Guard decision for the task-63 logging-security census: «B: claves fijas + excepción
  explícita (recomendado)» — fixed keys so the guard inspects the call, plus an explicit, visible exception for the
  `error` key scoped to the one upload log file; the logged error is URL-redacted.
- **L5** (worker, T1 guard + T1b, 2026-12-12) Uncommitted. Guard (L4 option B): `upload_log.go` now has two calls with fixed
  literal keys, always present (empty string/0 when unknown): `slog.ErrorContext` "site upload failed"
  (code_class, step, company_id, upload_id, request_id, error, aws_code, http_status, aws_request_id, sql_state)
  and `slog.WarnContext` "site upload cleanup failed" (same keys, no code_class). `task63_logging_security_a1f_test.go`:
  `t63A1fForbiddenKeyExceptions` = {upload_log.go: [error]} with a comment citing L4 and URL redaction;
  `t63A1fForbiddenLiteralKeyIn(file, key)` is used only by the a1h census; the a1g composition-root scan and the
  forbidden list are unchanged. New `TestTask63A1f_ForbiddenKeyExceptionIsNarrow` covers `err`/`token`/`object_key`
  still forbidden in upload_log.go, `error` still forbidden in other files, and a single entry. Census 19→21
  (direct 10→12, uninspected 9). RED: census "20, want 19"; the new test failed to build (undefined exception).
  GREEN after the change. T1b: distroless static-debian12:nonroot already ships `tmp/` as `drwxrwxrwt 0/0`, so the
  only change is `VOLUME ["/tmp"]` in the final stage (backend/Dockerfile, with a comment). Verified: `docker build -f
  backend/Dockerfile -t peopleflow-api:t1b backend` ok; inspect `Volumes={"/tmp":{}} User=nonroot:nonroot`; export
  `drwxrwxrwt 0/0 tmp/`; `docker run --read-only` → anonymous volume `/tmp rw=true ReadonlyRootfs=true`; a busybox
  probe as uid 65532 on that volume saw `drwxrwxrwt root root /tmp` and created `/tmp/site-media-upload-*`. This is
  local Docker, not Fargate, so Fargate's copy-into-volume behaviour is still unverified until deploy. Doc:
  site-media.md spool note and «Failure logs» updated. `make test PKG=./internal/features/companysites/...`,
  `make test PKG=./cmd/api`, `make build`, `make vet`: all ok.
- **L6** Independent verify: S2 PASS, T1b PASS (Fargate behaviour confirmed only after deploy). Finding F1 fixed by the
  parent test-first: S3 AccessDenied text can carry `arn:aws:s3:::bucket/key` and the caller's role/account ARN, so
  `redactURLs` now also cuts every ARN to partition and service (RED `TestRedactURLs` → GREEN); cause.go comment
  corrected. Unit suite 140/140 before F1; after F1 companysites/... and cmd/api `^TestTask63` ok, vet ok.
- **L7** (user, 2026-12-12) After PR #30 deployed: «cuando subo el video, me aparece como si ya estuviera subido y no se
  ve ni en la vista previa ni en el editor en donde subo el video..» — upload completes (S3 met: the /tmp VOLUME fix
  worked). New, separate defect: `GET /media/sitios/{id}` (Next proxy on Amplify) → 413 with `x-amplify-status: true`,
  `content-length: 0` — Amplify's response-size cap on a `bytes=0-` 206 of ~14.9 MB. Handed to the frontend session
  (clamp ranges to 2 MiB chunks in `app/media/sitios/[id]/route.ts`); API range serving unchanged.
