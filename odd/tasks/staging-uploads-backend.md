# Staging uploads — backend presigned hero video upload

Backend half (T3) of the frontend session's `odd/tasks/staging-uploads.md` (worktree
`/home/aldrich_coder45/Desktop/workspace/peopleflow-vacantes-frontend`, branch `fix/staging-uploads`). Amplify
WEB_COMPUTE caps request bodies at ~4–6 MB, so the hero video (up to 20 MiB) must go browser → S3 with a presigned PUT.
Branch `fix/staging-uploads-backend` from `86b785b9`.

## Specs

- **S1** (user, verbatim, via the frontend doc) «estoy tratando de subir un video de fondo para tener mi sitio web en la
  app de staging y no puedo […] según yo cumple con todos los requisitos, pero cuando lo intento incluso con videos
  mucho más cortos, sigue sin dejarme.» Test file: MP4 h264 1920×1080, 12.46 s, 14,766,410 bytes.
- **S2** (frontend S4, verbatim) «Hero video upload goes straight from the browser to S3 with a presigned PUT (backend
  issues it and completes the upload with the existing validation; bucket CORS for `https://app.<domain>`), keeping the
  progress bar and the current limits («MP4 · hasta 20 MB · hasta 30 segundos») and error copy.»
- **S3** Issue: `POST /v2/me/company/site/media/uploads`, same gate as `POST /v2/me/company/site/media` today. Strict body
  `{"kind":"hero_video","content_type":"video/mp4","size":<int>}`.
  - `size` must be 1..`MaxVideoBytes` (20 MiB); anything larger is 413 `payload_too_large`.
  - A `content_type` other than `video/mp4` is 415 `unsupported_media_type`.
  - A wrong `kind` or a malformed body is 400, using today's validation/invalid_request shape.
  - 201 `{ "upload_id", "method":"PUT", "url", "headers":{"Content-Type":"video/mp4"}, "expires_at" }`. The URL is a
    SigV4 presigned PUT for one random key under `pending/`, signing Content-Type and Content-Length = `size`, valid
    15 minutes.
  - The upload (company, creator, key, size, expires_at) is persisted.
- **S4** Complete: `POST /v2/me/company/site/media/uploads/{id}/complete`, same gate, no body.
  - An upload that is unknown, belongs to another company, is expired and never completed, or whose object is missing
    is 404 (code chosen to match today's not-found style).
  - The stored object size must equal the declared size.
  - The object is streamed through the existing `InspectVideo` (same limits and the same error codes as today:
    `payload_too_large`, `unsupported_media_type`, `video_too_long`, `video_invalid`, …).
  - Then the existing quota check runs and the media row is inserted.
  - On success, answers exactly like today's 201 from `POST .../site/media`; the object ends up where served media
    lives (copied out of `pending/`).
  - On any validation failure the pending object is deleted and nothing is inserted.
  - A replay of a completed upload answers the same media without writing.
- **S5** Abandoned uploads: objects under `pending/` expire through an S3 lifecycle rule (1 day); upload rows are purged
  or ignored by age.
- **S6** Infra (Terraform, the user applies): site-media bucket CORS allows `PUT` from `https://app.<domain>` with
  header `content-type`; lifecycle rule for `pending/`; the API task role can Put, Get, Delete and copy in that bucket.
- **S7** Existing `POST .../site/media` (images, logo, small videos) and `GET` behaviour unchanged; media is still never
  served via presigned URLs.

- **S8** (user via the frontend session, verbatim) «Video e imágenes grandes»: image kinds also get direct uploads.
  `cover`, `gallery`, `portrait` and `story` accept `image/jpeg|image/png|image/webp`. `logo` accepts `image/png|image/webp`.
  Size is 1..`MaxMediaBytes`, the same as POST /media.
  - The declared `content_type` must equal the type detected from the bytes; otherwise 415 `unsupported_media_type`.
  - Complete runs the same `PrepareMediaKind` rules as today (decode, metadata strip, min side 200 px, or 64 px for
    logo; max 6000 px). Error codes and statuses are those POST /media uses today (`payload_too_large`,
    `unsupported_media_type`, `image_too_small`, `image_too_large`, `media_limit_reached`).
  - It stores the prepared (stripped) bytes and answers like the 201 of POST /media.

## Tasks

| Task | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 Backend issue/complete endpoints, upload persistence, storage presign/copy/delete, tests first — Risk: item 2 (upload contract, security) | S1–S5, S7 | worker + independent verify | `a3af50b8` (with T2; slice 2134 lines incl. tests/docs/sqlc — over the ~400 guide, delivery shape decided at PR time) |
| T2 Terraform: CORS, lifecycle, IAM; README runbook — Risk: item 5 (infra) | S6 | worker (same) | `a3af50b8` |
| T3 Image kinds on the direct-upload routes — Risk: item 2 | S8 | worker + independent verify | see next commit |

## Log

- **L1** Frontend session request (2026-12-11 00:18), relaying the user's decision recorded in their L1: video →
  «Subida directa a S3 (recomendado)»; T3 assigned to the backend session. Recruiter invitations PRs #26/#27 merged
  (main `86b785b9`). `git fetch` unavailable in this session (no SSH key); base taken from the local clone.
- **L2** T1+T2 worker (2026-12-10, uncommitted). Contract (backend/docs/site-media.md «Direct uploads»): issue 201
  `{upload_id,method:"PUT",url,headers:{"Content-Type":"video/mp4"},expires_at}`; 400 `invalid_request` (malformed /
  unknown / missing field), 400 `validation_error` (`kind` or `size`<1), 415 `unsupported_media_type`, 413
  `payload_too_large`. Complete 201 = media JSON of POST /media; replay 200 same JSON; 404 `not_found` (unknown, other
  company, uncompleted past `expires_at`+1 h grace, object missing); size mismatch 422 `video_invalid`; InspectVideo
  codes unchanged; quota 422 `media_limit_reached`; storage failure 500 keeps the pending object. Disk mode: both 503
  `cv_storage_unavailable`. Pending keys `pending/<64hex>` at the bucket root; rows in `company_site_media_uploads`
  (00072), purged per company on issue after a day. Terraform: module `s3-bucket` gains `cors_rules` /
  `expiring_prefixes` (default off); IAM unchanged (comment only).
- **L3** Verify FAIL fix (2026-12-10, uncommitted). BLOCKING validate-then-copy race: completion no longer CopyObjects
  the pending key (re-PUT-able for 15 min); it stores exactly the validated spool with `Storage.PutStream`, then
  deletes the pending object. `Promote`/CopyObject removed from `DirectUploads` and the S3 adapter. Non-blocking: the
  store checks "already completed" (replay) before the quota. RED: handler unit `TestCompleteUploadStoresValidatedBytes`
  (re-PUT swapped after the spool read → "stored bytes are not the validated bytes") and the integration flow
  ("completed upload at quota: media limit reached", then "served bytes are not the validated bytes"); GREEN after the
  fix, plus MinIO `TestMinIO*` 3/3 and `TestCompanySite*` 28/28 with MinIO. Docs/README/iam.tf comment updated (Get
  on pending, Put on final, Delete on pending; no CopyObject).
- **L4** Independent verify round 1: FAIL on S4 (validate-then-copy race: CopyObject of the pending key after
  InspectVideo let a still-valid presigned PUT swap bytes). Fixed by storing the validated spool with PutStream (L3).
  Round 2: PASS on S2-S7 and migration 00072; S1 and the Terraform plan need a staging deploy (user applies). MinIO
  integration (real SigV4 presign + PUT, 403 on wrong type/length) passes. Non-blocking follow-ups: narrow quota window
  where a concurrent loser at exactly the limit answers 422 instead of a replay (data stays correct); orphan if deleting
  a loser's stored object fails; presigned URL lifetime capped by task-role credentials; guard against
  `SITE_MEDIA_S3_PREFIX=pending`.
- **L5** Full suite after the race fix (disposable DB + local MinIO): `make test` 140 packages ok; `make
  test-integration` 142 ok, 1 FAIL `TestRun_StartsOnlyWithValidExplicitMode` (the known pre-existing environment
  leak, see recruiter-invitations L7). Video slice committed (T1, T2).
- **L6** T3 worker (2026-12-10, uncommitted). Image kinds on the direct-upload routes (S8). Issue per kind
  (`application.UploadAccepts`/`UploadMaxBytes`): cover/gallery/portrait/story `image/jpeg|png|webp`, logo
  `image/png|webp`, size 1..`MaxMediaBytes`; hero_video unchanged. Order: unknown kind 400 `validation_error` (kind) →
  type not accepted for the kind 415 → size above limit 413 → size < 1 400 (size). Behaviour change: a known image kind
  with `video/mp4` was 400 kind and is now 415. Complete for images: spool, `PrepareMediaKind` (same codes as POST
  /media, no `data`: 415, 422 `image_too_small`, 422 `image_too_large`), detected ≠ declared 415, size mismatch 415 (video
  keeps 422 `video_invalid`), quota 422; stores the prepared (stripped) bytes with PutStream; 201 = POST /media JSON,
  replay 200. Migration 00073 widens the 00072 CHECKs (same names) + `company_site_media_uploads_format_check`; Down
  refuses while image rows exist. RED: http unit `TestIssueUploadImageKinds`, `TestCompleteUploadImage`,
  `TestCompleteUploadImageRejections`, `TestCompleteUploadImageStoresValidatedBytes` all FAIL before the change.
- **L7** T3 (S8) independent verify: PASS, no regressions in S3/S4/S7; the 400→415 change for an image kind sent with
  video/mp4 kept (routes unreleased). Docs: 413 marked unreachable on the image complete path. Full suite: `make test`
  139 ok + `scripts/closure` gate failed only because the parent edited a doc mid-run (rerun alone: ok); `make
  test-integration` 142 ok + the known `TestRun_StartsOnlyWithValidExplicitMode` environment failure.
