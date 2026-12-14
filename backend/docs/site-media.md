# Company site media: disk or private S3

Site images and hero videos use this selection. Candidate CV storage (`CV_STORAGE`,
[candidate-cvs.md](candidate-cvs.md)) is selected separately; `CV_STORAGE=s3` requires
`SITE_MEDIA_STORAGE=s3` because disk site media lives in `CV_STORAGE_ROOT`. The frontend always reads media through the API-relative capability URL
`/v2/company-sites/media/{id}`, never an S3 URL or a presigned URL. The only presigned URL is the
write-only PUT of a direct upload (see «Direct uploads»).

## Kinds and image rules

| kind | formats | px per side | used by (contract §2.1, §2.3) |
| --- | --- | --- | --- |
| `cover` | JPEG, PNG, WebP | 200–6,000 | `hero.cover`, `style.image` |
| `gallery` | JPEG, PNG, WebP | 200–6,000 | gallery items, `hero.images`, `areas.overrides[].photo`, `areas.items[].photo` (manual mode) |
| `portrait` | JPEG, PNG, WebP | 200–6,000 | testimonial and team photos |
| `story` | JPEG, PNG, WebP | 200–6,000 | `story.image` |
| `logo` | PNG, WebP (alpha kept) | 64–6,000 | `logos.items[].image` (sections v2) |
| `hero_video` | MP4 (`video/mp4`) | from `tkhd`, 1–16,384 or unknown (`null`) | `hero.background_video` (slice B, contract §2.4) |

Every kind is detected by magic bytes, limited to 5,242,880 bytes and stripped of
EXIF/XMP/text chunks without re-encoding (`application.PrepareMediaKind`). The
database mirrors the rules: migration 00066 (`company_site_logo_media`) widened
`company_site_media_kind_check`, made the width/height CHECKs 64 px for `logo` and
200 px otherwise, and added `company_site_media_logo_format_check` (PNG/WebP only).
Its Down refuses while any `logo` row exists. A saved document references media by
company **and** kind, so a logo can never be used as a cover and vice versa.

## Company logo

The company logo (`companies.logo_url`, required by the publish check
`company_logo_missing`) is a site media of kind `logo`: the owner uploads it with
the usual direct upload (`kind:"logo"`, PNG/WebP, 64–6,000 px, ≤ 5 MiB, metadata
stripped) and then calls `PUT /v2/me/company/logo` with the media id. Migration
00074 (`companies_logo_media`) adds `companies.logo_media_id uuid NULL REFERENCES
company_site_media(id) ON DELETE SET NULL`; its Down refuses while any company
references a media. `logo_url` is stored as the absolute
`APP_BASE_URL + /media/sitios/<media id>` (the frontend route that serves
`/v2/company-sites/media/{id}`), so every reader keeps reading `logo_url` unchanged.
Media stay public by id whether or not the site is published. Endpoint contract:
[company-profile.md](company-profile.md#company-logo).

## Hero videos (slice B)

`kind=hero_video` goes through the same multipart endpoint. The handler streams the
file part to a temporary spool (`os.CreateTemp` in `$TMPDIR`, mode 0600, at most
20,971,520 + 1 bytes, removed on every path); a file part sent before the `kind`
field is kept in memory up to 5 MiB and continues into the spool past that. The
request envelope is 20 MiB + 64 KiB. The spool (here and in direct-upload completion)
needs a writable `$TMPDIR` (default `/tmp`) for uid 65532: with ECS
`readonlyRootFilesystem` the task mounts a bind volume at `/tmp`, and on Fargate that
volume is root-owned and not writable by a non-root user **unless the image declares
`VOLUME` at the same path**, so the image's `/tmp` (root, 1777) is copied into it.
`backend/Dockerfile` declares `VOLUME ["/tmp"]`; keep it equal to the task's
`containerPath` (`infra/modules/ecs-service`). Without it completion answers 500 at
step `spool`. The read/write deadlines of one video upload
or download are extended to 2 minutes. Validation (`application.InspectVideo`) is
structural and dependency-free: `ftyp` first with an accepted brand (`isom`, `iso2`,
`mp41`, `mp42`, `avc1`), top-level boxes tiling the file, `moov` before or after
`mdat`, `mvhd` (version 0 or 1) with non-zero timescale and duration, dimensions
from the first `vide` track's `tkhd`. Hostile input is bounded: every box size is
checked against its parent (32-bit, 64-bit `largesize`, size 0 = to the end),
at most 1,024 top-level boxes and 4,096 box headers in total, only
`moov/trak/mdia/hdlr` is descended, fields are read with `ReadAt` (never the whole
box). Codes: 415 `unsupported_media_type`, 413 `payload_too_large`, 422
`video_too_long` (`data {max_ms, duration_ms}`), 422 `video_invalid`. No ffmpeg:
codecs and audio are not verified.

Storage is file-first: the upload is stored (`Storage.PutStream`) before the short
transaction that re-checks the 300-media quota under the company lock and writes
the row; any later failure deletes the object. Migration 00067
(`company_site_hero_video_media`) adds the nullable `duration_ms` (required and
1..30000 iff `hero_video`, NULL otherwise), makes width/height nullable only for
`hero_video` (both or neither: `company_site_media_dimensions_check`), allows
`video/mp4` only with `hero_video` (`company_site_media_video_format_check`) and a
20 MiB byte size for videos (5 MiB for images). Its Down refuses while any
`hero_video` row exists and restores the 00066 schema under the same names.

## Direct uploads (every kind, S3 only)

Amplify's web compute caps request bodies at a few MB, so the browser sends a hero
video (up to 20 MiB) or an image (up to 5 MiB) straight to the bucket and the API
only issues and completes the upload. Both routes sit behind the same gate as `POST /v2/me/company/site/media`
(authenticated recruiter or owner of an active company; `no-store`). In disk mode
(no presigning) both answer **503 `cv_storage_unavailable`**; the multipart route
keeps working there.

**Issue** — `POST /v2/me/company/site/media/uploads`, strict JSON body (unknown,
missing or `null` fields, a non-integer `size` or a trailing value are rejected):

```json
{"kind":"hero_video","content_type":"video/mp4","size":14766410}
{"kind":"cover","content_type":"image/webp","size":3145728}
```

| `kind` | accepted `content_type` (exact, no parameters) | `size` |
| --- | --- | --- |
| `cover`, `gallery`, `portrait`, `story` | `image/jpeg`, `image/png`, `image/webp` | 1..5,242,880 (`MaxMediaBytes`) |
| `logo` | `image/png`, `image/webp` | 1..5,242,880 |
| `hero_video` | `video/mp4` | 1..20,971,520 (`MaxVideoBytes`) |

| Case | Answer |
| --- | --- |
| malformed body | 400 `invalid_request` |
| `kind` not in the table | 400 `validation_error`, `fields:[{"field":"kind","code":"invalid"}]` |
| `content_type` not accepted for the kind (e.g. `logo` + `image/jpeg`, `cover` + `video/mp4`) | 415 `unsupported_media_type` |
| `size` above the kind's limit | 413 `payload_too_large` |
| `size` < 1 | 400 `validation_error`, `fields:[{"field":"size","code":"invalid"}]` |
| body > 4 KiB | 413 `payload_too_large` |
| OK | **201** `{"upload_id","method":"PUT","url","headers":{"Content-Type":<content_type>},"expires_at"}` |

Checks run in that order and a rejection writes nothing. `url` is a SigV4 presigned
PUT (15 minutes, `expires_at`, RFC 3339 UTC) for a fresh random key
`pending/<64 hex>` at the **bucket root** (outside `SITE_MEDIA_S3_PREFIX`, so one
lifecycle rule covers it). `Content-Type` and `Content-Length = size` are signed
headers: S3 refuses any other type or length (403). No checksum or ACL is signed.
The client PUTs the file body with exactly the returned headers (the browser adds
`Content-Length`). The upload row (`company_site_media_uploads`, migration 00072,
widened to the image kinds by 00073 with the same kind/type/size rules: company,
creator, kind, key, size, type, `expires_at`) is persisted; the same request
purges the company's rows whose `expires_at` is more than a day old.

**Complete** — `POST /v2/me/company/site/media/uploads/{id}/complete`, no body:

| Case | Answer |
| --- | --- |
| unknown or malformed id, another company's upload, not completed and past `expires_at` + 1 h, or no object at the key | 404 `not_found` |
| stored size ≠ declared size (HeadObject, then the streamed bytes) | hero video: 422 `video_invalid`; image: 415 `unsupported_media_type` |
| hero video: `InspectVideo` rejection | same as the multipart route: 415 `unsupported_media_type`, 422 `video_too_long` (`data {max_ms, duration_ms}`), 422 `video_invalid` |
| image: `PrepareMediaKind` rejection | same as the multipart route (no `data`): 415 `unsupported_media_type` (not JPEG/PNG/WebP, JPEG as logo, undecodable), 422 `image_too_small` (< 200 px a side, < 64 px for `logo`), 422 `image_too_large` (> 6,000 px a side); `payload_too_large` is unreachable here (issue caps the size and a mismatched object is 415) |
| image: detected type ≠ declared `content_type` | 415 `unsupported_media_type` |
| 300-media quota | 422 `media_limit_reached` |
| storage/database failure | 500 `internal_error` (the pending object is kept; the call can be retried) |
| OK | **201** with exactly the media JSON of `POST .../site/media` (`id, kind, url, width, height, duration_ms, content_type`) |
| already completed (replay) | **200** with the same media JSON, nothing written |

Completion spools the object to a temporary file (`InspectVideo` needs random
access; same spool rules as the multipart route) and validates it: hero videos with
`InspectVideo`; images with the same `PrepareMediaKind(kind, bytes)` as the multipart
route (magic bytes, metadata stripped without re-encoding, per-kind format and
dimension rules), whose detected type must equal the declared one. It then checks that the upload
is not already completed (a completed one replays, even at the quota boundary), checks
the quota, uploads **the validated bytes** (the video spool itself, or the
prepared, stripped image: never the original upload) with `Storage.PutStream` to a new key in
the served layout (`<prefix>/<64 hex>`), then writes the media row and marks the upload
completed in one transaction under the company lock (the stored object is deleted if
it does not commit), and finally deletes the pending object. The pending object is
never copied: the presigned PUT stays valid for up to 15 minutes, so its bytes could be
replaced after validation; only bytes that passed `InspectVideo` or `PrepareMediaKind`
are ever stored or served. Every validation failure (size, inspection, quota) deletes the pending object
and inserts nothing. Two concurrent completions serialize on the company lock: the
loser's stored object is deleted and it replays the winner (or answers 404 if the
pending object is already gone). The
1-hour grace lets a PUT started just before `expires_at` finish and be completed.

**Failure logs.** Every 500 `internal_error` of the issue and complete routes logs
exactly one JSON record at ERROR, `msg` `site upload failed`, with `code_class`
`internal_error`, `step` (`company_context`, `issue_presign`, `issue_store`,
`find_upload`, `replay_find`, `pending_size`, `open_pending`, `read_pending`, `spool`,
`image_read`, `put_stream`, `complete_tx`), `company_id`, `upload_id`, the chi
`request_id` (as in the request completion record), `error` (URLs cut to
`scheme://host`), `aws_code`, `http_status`, `aws_request_id` (S3) and `sql_state`
(PostgreSQL). The keys are fixed literals, always present (empty string or 0 when
unknown), so the task-63 logging-security census inspects the call; `error` is its one
explicit exception, scoped to `upload_log.go` (`task63_logging_security_a1f_test.go`,
decision L4 of `odd/tasks/site-upload-complete-500.md`). A pending object that cannot
be deleted after a rejection or a completion logs `site upload cleanup failed` at
WARN (same keys without `code_class`, `step` `delete_pending`); the answer is
unchanged. Response bodies and statuses never carry
these details; presigned URLs, query strings, credentials and object bytes are never
logged. Example:

```json
{"level":"ERROR","msg":"site upload failed","code_class":"internal_error","step":"put_stream","company_id":"…","upload_id":"…","request_id":"…","error":"site media storage unavailable: PutObject: operation error S3: PutObject, https response error StatusCode: 403, RequestID: …, HostID: …, api error AccessDenied: Access Denied","aws_code":"AccessDenied","http_status":403,"aws_request_id":"…","sql_state":""}
```

Abandoned objects under `pending/` expire through the bucket lifecycle rule (1 day,
including noncurrent versions and incomplete multipart uploads); abandoned rows
are ignored once expired and purged after a day. The bucket needs a CORS rule
allowing `PUT` from the app origin with header `content-type` (exposing `ETag`);
Terraform provisions both for staging (`infra/envs/staging/main.tf`,
`bucket_site_media`). Served media still never use presigned URLs.

## Serving and Range

`GET /v2/company-sites/media/{id}` uses `http.ServeContent` for every kind: one
`Range` (first-last, `N-`, `-N`) → 206 with `Content-Range`; none → 200; both with
`Accept-Ranges: bytes`. An unsatisfiable range → 416 `Content-Range: bytes */size`,
`no-store`, empty body; several ranges, a malformed spec, another unit or `bytes=-0`
→ the header is ignored and the answer is 200 with the whole file. Images are opened
whole (`Storage.Open`: the file on disk, or the bounded S3 buffer below); videos
through `Storage.OpenRange`: the file on disk, or a lazy S3 reader whose `Prefetch`
issues one ranged `GetObject` for exactly the response bytes right before the
status is written (a missing key still answers 404 `no-store`, other failures 500)
and streams the body. Video S3 transfers use a client without a whole-request
timeout (20 s to response headers), bounded by the request context.

Disk mode uses its own adapter (`infrastructure/storage/disk`) on `CV_STORAGE_ROOT`
with the flat random 64-hex layout the CV adapter used for site images, so files
written before slice B stay readable. Because the root is shared, the CV
reconciliation keeps every key referenced by `company_site_media`.

## Configuration

| Variable | Default | Meaning / example |
| --- | --- | --- |
| `SITE_MEDIA_STORAGE` | `disk` | `disk` or `s3` |
| `SITE_MEDIA_S3_BUCKET` | empty | Required in S3 mode, e.g. `peopleflow-site-images` |
| `SITE_MEDIA_S3_REGION` | empty | Required in S3 mode, e.g. `us-east-1` |
| `SITE_MEDIA_S3_PREFIX` | empty | Optional relative prefix, e.g. `company-sites/v1/` |
| `SITE_MEDIA_S3_ENDPOINT` | empty | Local/MinIO origin, e.g. `http://127.0.0.1:9000`; forbidden when `APP_ENV=production` |
| `SITE_MEDIA_S3_FORCE_PATH_STYLE` | `false` | Optional boolean; use `true` for local MinIO |

Disk mode reuses the existing private `CV_STORAGE_ROOT` (CV disk mode). Without that
root, media storage is disabled as before; with `CV_STORAGE=s3` startup refuses disk
site media. S3 mode works independently of the CV root. S3-only
settings in disk mode, missing bucket/region, malformed names/prefix/origin or a
non-boolean path-style setting fail startup with a static, value-free error.
Prefixes permit letters, digits, slash, underscore and hyphen (no leading slash,
empty segments or traversal). The adapter adds one slash before the random key.

Credentials are **only** resolved by the AWS SDK default credential chain:
`AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` (and optional `AWS_SESSION_TOKEN`),
shared AWS configuration, or workload/IAM roles. Use an IAM role in deployment.
No credential is stored in application config. The startup log allowlists only
mode/bucket/region/prefix; SDK request logging is disabled. Provider errors of the
image/video serving and multipart paths (`Put`, `Open`, `OpenRange`) are replaced by
domain sentinels without wrapping URLs, keys, request IDs or secrets. The
direct-upload operations (`PresignPut`, `PendingSize`, `OpenPending`, `PutStream`,
`Delete`) instead return `ErrStorageUnavailable` **wrapping** the SDK error
(`errors.Is` still matches the sentinel; `errors.As` reaches `smithy.APIError` and
`awshttp.ResponseError`), whose message has every URL cut to `scheme://host`; the
upload routes log it server-side only (see «Failure logs»).

Endpoint policy is separate from credential discovery: production rejects
`SITE_MEDIA_S3_ENDPOINT`, `AWS_ENDPOINT_URL`, `AWS_ENDPOINT_URL_S3`, and loaded
shared-config `endpoint_url`/service endpoint settings at startup. The production
S3 client has no custom base endpoint and uses the standard AWS resolver for the
configured region. Outside production, inherited SDK endpoint settings are
ignored; **only `SITE_MEDIA_S3_ENDPOINT`** can override the S3 endpoint.

Provision a **private** production bucket separately. Grant the API role only:

- `s3:PutObject` (also what a direct-upload presigned PUT, signed by the role, needs)
- `s3:GetObject` (also authorizes HeadObject, used on `pending/` by direct uploads)
- `s3:DeleteObject`

Direct uploads write under `pending/` at the bucket root, so scope the object
actions to that prefix too, add the CORS rule and the `pending/` lifecycle rule
(«Direct uploads»).

Scope these object actions to
`arn:aws:s3:::peopleflow-site-images/company-sites/v1/*` (or the chosen prefix).
Also grant `s3:ListBucket` on the **bucket ARN**, **without** an `s3:prefix`
condition. AWS only reports an absent object as 404/NoSuchKey when the caller holds
ListBucket on the bucket; a GetObject request carries no list-prefix context, so a
prefix-conditioned grant never matches it and absent keys would answer
403/AccessDenied (HTTP 500 here). Example bucket statement:

```json
{
  "Effect": "Allow",
  "Action": "s3:ListBucket",
  "Resource": "arn:aws:s3:::peopleflow-site-images"
}
```

This lets the API role list every key in the bucket, so dedicate the bucket to site
images (keys are random and the bucket is private). The API itself never lists. **403/AccessDenied remains storage-unavailable**
(generic HTTP 500), never not-found: hiding a real permission error as 404 would
mask deployment problems. 404/NoSuchKey/NotFound maps to 404/no-store.
No public policy, ACL or CreateBucket permission is needed by the API. Enable S3
Block Public Access. The application never sends an ACL or creates a bucket at
startup. Encryption/retention/backups are operator responsibilities; do not
configure lifecycle deletion of referenced images (only `pending/` expires).

Images remain limited to 5,242,880 bytes. S3 image reads buffer at most that limit
plus one sentinel byte before public headers are written; broken/oversized reads
fail closed. Hero videos never use that buffered read (see «Serving and Range»). Successful responses use the DB content type and length, `nosniff`, CSP
`default-src 'none'; sandbox` and `public, max-age=31536000, immutable`. Unknown
media IDs or missing S3 keys return 404 with `Cache-Control: no-store`; other
storage failures return generic `internal_error` without provider details.

Changing mode/bucket does **not** migrate existing objects. Keep the DB and object
storage together; changing the prefix affects new uploads only (existing DB keys
include their prefix). Back up both before an operator-led migration.

## Local MinIO (no AWS CLI or mc image required)

The separate compose file never starts or changes the existing Postgres compose.
It builds MinIO from AGPL-3.0 source for **local development/integration only**;
it is not shipped with the API. The Dockerfile verifies release
`RELEASE.2025-10-15T17-29-55Z` resolves exactly to commit
`9e49d5e7a648f00e26f2246f4dc28e6b07f8c84a` before building with Go 1.24.8 and
CGO disabled. Runtime is Alpine, UID/GID 10001, with a named `/data` volume and
an HTTP liveness check. First build downloads source and modules and can take
several minutes. No prebuilt MinIO registry image is required.

From the repository root:

```sh
docker compose -f backend/docker-compose.minio.yml up -d --build
```

API: `127.0.0.1:9000`; console: `127.0.0.1:9001`. These credentials are disposable,
local-only and deliberately checked into the separate compose file:

```sh
export APP_ENV=local
export AWS_ACCESS_KEY_ID=site-local
export AWS_SECRET_ACCESS_KEY=site-local-disposable-only
export SITE_MEDIA_S3_TEST_ENDPOINT=http://127.0.0.1:9000
cd backend
# Tiny bucket-bootstrap helper: creates site-media if absent, no public policy/ACL.
# Re-runnable; needs only MinIO, not Postgres. Local root credentials permit CreateBucket.
make test-integration PKG=./internal/features/companysites/infrastructure/storage/s3 RUN='^TestMinIOBootstrap$'
```

For a live API on port 8090, retain your normal migrated `DATABASE_URL` and
`IDENTITY_JWT_*` configuration (see the identity docs), then run from `backend/`:

```sh
export APP_ENV=local
export SITE_MEDIA_STORAGE=s3
export SITE_MEDIA_S3_BUCKET=site-media
export SITE_MEDIA_S3_REGION=us-east-1
export SITE_MEDIA_S3_PREFIX=company-sites/
export SITE_MEDIA_S3_ENDPOINT=http://127.0.0.1:9000
export SITE_MEDIA_S3_FORCE_PATH_STYLE=true
PORT=8090 go run ./cmd/api
```

The API does not bootstrap buckets; run the helper first. Do not reuse these
local root credentials with any deployed bucket. An unset `CV_STORAGE_ROOT`
still disables CV storage without disabling S3 site images.

## Validation

Bootstrap and integration helpers **refuse `APP_ENV=production` before loading
SDK configuration or making requests**. The endpoint must be an HTTP(S) origin
with host exactly `127.0.0.1`, `localhost` or `::1`; remote hosts, credentials,
paths, queries and fragments are rejected. Outside production, tests skip
explicitly unless `SITE_MEDIA_S3_TEST_ENDPOINT` is set. Integration credentials
use the same SDK default chain as production, not test-only injection.
The helper and object tests use the private `site-media` bucket and random test
prefixes, delete their objects, and leave the bucket/container running.

```sh
# With the local AWS_* and SITE_MEDIA_S3_TEST_ENDPOINT exports above:
make test-integration PKG=./internal/features/companysites/infrastructure/storage/s3 RUN='TestMinIO'
# Supply an isolated migrated/test database; harness applies embedded migrations.
DRAFT_TEST_DATABASE_URL='postgres://draft_test:draft_test@127.0.0.1:32776/draft_test?sslmode=disable' \
  make test-integration PKG=./cmd/api RUN='TestCompanySiteS3'
```

Coverage: put/get/delete, random keys/prefix, S3 HEAD size, denied anonymous object
access, not-found, near-5-MiB object, unreachable endpoint to sanitized domain
errors, and real-router multipart upload/public GET with exact bytes and headers;
`TestCompanySiteS3HeroVideoRange` uploads a > 5 MiB MP4 (built box by box by
`testsupport/mp4fixture`, no ffmpeg) through the router and checks 200/206/416.
Unit tests separately exercise fake S3 failures, read bounds and config guards.
`TestMinIODirectUpload` checks that the presigned PUT refuses another type or
length, then sizes, reads and deletes the pending object. Without MinIO, direct uploads are
covered by `TestPresignPut`/`TestPendingObjects` (signed headers, expiry, pending-key
guard, Head/Get against a fake S3), the handler unit tests (`upload_test.go`, including
a re-PUT of other bytes after validation that must never be stored)
and `TestCompanySiteDirectUploadFlow` (router + Postgres + in-memory bucket).
