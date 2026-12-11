# Staging uploads (Amplify)

Uploads fail on staging (frontend on AWS Amplify WEB_COMPUTE, backend ALB → ECS). Two defects: the route handlers'
same-origin check compares against `request.url` (Amplify reports `localhost:3000`), and Amplify caps request bodies at
~4–6 MB, so hero videos (up to 20 MiB) never reach Next. Branch `fix/staging-uploads` from `main` (86b785b9).

## Specs

- **S1** (user, verbatim) Video: «estoy tratando de subir un video de fondo para tener mi sitio web en la app de staging y
  no puedo […] según yo cumple con todos los requisitos, pero cuando lo intento incluso con videos mucho más cortos,
  sigue sin dejarme.» Message shown: «No pudimos confirmar la subida. Revisa tu conexión e inténtalo de nuevo.» Test
  file: MP4 h264 1920×1080, 12.46 s, 14,766,410 bytes.
- **S2** (user, verbatim) Image: «cuando intento subir una imagen de fondo me dice "No tienes permiso para subir
  imagenes" pero estoy dentro de la cuenta del dueño de la empresa.»
- **S3** Same-origin check: route handlers accept a request whose `Origin` equals the configured public origin
  (`NEXTAUTH_URL` / `validateAuthEnv(process.env).siteUrl`) even when `request.url` reports another host (e.g.
  `https://localhost:3000`); a different `Origin`, a missing one where today it is rejected, or `sec-fetch-site:
  cross-site` is still 403 `forbidden`. Never derive authority from `Host` / `x-forwarded-host`. Applies to every route
  handler with the copied check.
- **S4** Hero video upload goes straight from the browser to S3 with a presigned PUT (backend issues it and completes
  the upload with the existing validation; bucket CORS for `https://app.<domain>`), keeping the progress bar and the
  current limits («MP4 · hasta 20 MB · hasta 30 segundos») and error copy.

## Tasks

| Task | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 Shared same-origin helper against the public origin, used by all route handlers — Risk: item 2 (request guard) | S2, S3 | worker (context backstop), test-first + independent verify; related 286/286, typecheck, eslint green | (this commit) |
| T2 Hero video presigned upload: frontend client + route relay, after the backend contract — Risk: item 2/3 (upload contract) | S1, S4 | worker, test-first; related 461/461, typecheck, eslint green | (this commit) |
| T3 Backend presigned upload endpoints + bucket CORS (backend session) | S4 | backend session | |
| T4 Large images (> ~4 MB) via the same direct upload, after the backend extends /uploads to image kinds | S2, L6 | after backend contract | |

## Log

- **L1** (user, 2026-12-10) S1 and S2 above; decisions: «¿Arreglo ya el chequeo de origen…?» → «Sí, arrancá»; video →
  «Subida directa a S3 (recomendado)».
- **L2** Exploration: origin check at `frontend/src/app/api/company/site/media/route.ts:52-53` (`origin !== new
  URL(request.url).origin`), copied in `app/api/candidate/cvs/route.ts:16`,
  `features/vacancy-documents/route-handlers.ts:44`, `app/api/company/metrics/[kind]/export/route.ts:43`,
  `app/api/company/audit-events/export/route.ts:35`, `app/api/company/dashboard/[kind]/export/route.ts:41`,
  `app/api/company/manual-candidates/[vacancyId]/route.ts:15`, `app/api/company/candidates/.../cv/route.ts:19`. Message
  «No tienes permiso…» needs JSON 403 `forbidden` (`features/company-site/media.ts:58,67-68,78-84`); backend gate also
  serves `GET /v2/me/company/site`, so it is unlikely. Amplify: `infra/modules/amplify/main.tf:49,73`; body cap ~4–6 MB
  (amplify-hosting #3598), not configurable. Backend hero video: `backend/internal/features/companysites/infrastructure/http/media.go`
  streams to S3 itself; no presign exists; `backend/docs/site-media.md` says media is served by the API, never a
  presigned URL (GET side). Not yet confirmed on staging logs.
- **L3** Image uploads go up to 5 MiB, CVs similar: bodies above the Amplify cap would also fail after T1; scope note for
  T2/T3 (only hero video requested).
- **L4** (backend session, 2026-12-11, branch `fix/staging-uploads-backend`, spec odd/tasks/staging-uploads-backend.md)
  contract: `POST /v2/me/company/site/media/uploads` (same gate as POST /media) strict body
  `{"kind":"hero_video","content_type":"video/mp4","size":N}`; size > 20 MiB → 413 `payload_too_large`; other
  content_type → 415 `unsupported_media_type`; bad kind/body → 400. 201 `{ upload_id, method:"PUT", url,
  headers:{"Content-Type":"video/mp4"}, expires_at }`: SigV4 presigned PUT to `pending/<random>`, 15 min, signs
  Content-Type and Content-Length = size (browser PUT must send exactly that header and exactly `file.size` bytes, else
  S3 403). `POST /v2/me/company/site/media/uploads/{id}/complete` (no body): verifies S3 size, InspectVideo, quota, copies
  to final, inserts row; answers exactly like today's 201 of POST /media; same error codes as today; deletes pending on
  failure; unknown/other company/expired/missing object → 404 (code names confirmed with the commit); replay of a
  completed upload returns the same media, writes nothing. Lifecycle deletes `pending/` after 1 day. Infra: bucket CORS
  PUT from https://app.staging.peopleflow.tech, header content-type, ExposeHeaders ETag — applied by the user after
  merge; until then the browser PUT fails on CORS, so the frontend must not become the only video path before that
  apply. GET/POST /media unchanged.
- **L5** (backend final T3 contract, source backend/docs/site-media.md «Direct uploads», not yet committed): create →
  201 `{upload_id, method:"PUT", url, headers:{"Content-Type":"video/mp4"}, expires_at}`; errors 400
  `invalid_request` (malformed/unknown/missing/null fields, non-integer size, trailing data), 400 `validation_error`
  (field `kind`, or `size` < 1), 415 `unsupported_media_type` (content_type not exactly `video/mp4`), 413
  `payload_too_large` (size > 20,971,520 or body > 4 KiB). Complete → 201 media JSON (same as POST /media); replay → 200
  same JSON; 404 `not_found` (unknown/malformed id, other company, not completed by expires_at + 1 h, no object); 422
  `video_invalid` (stored size ≠ declared); InspectVideo errors as today (415 `unsupported_media_type`, 422
  `video_too_long` with `data`, 422 `video_invalid`); 422 `media_limit_reached`; 500 `internal_error` (object kept,
  complete retryable). Disk mode (local dev) → 503 `cv_storage_unavailable` on both: fall back to multipart POST /media.
  Also fall back when the browser PUT fails (CORS before the Terraform apply). PUT sends only `Content-Type: video/mp4`
  and the raw file, no other headers.
- **L6** (user, 2026-12-11) backend asked «¿solo para hero_video o también imágenes > 4 MB?» → «Video e imágenes
  grandes». Image kinds via /uploads requested from backend; frontend T2 covers video now and images when the backend
  extends the contract (T4).
- **L7** T1 done: the 8 copies (all found) use `frontend/src/lib/http/same-origin.ts` `isSameOriginRequest`; missing
  Origin still accepted as before; with an Origin, invalid auth env fails closed.
- **L8** T2 design (parent): Next relay routes under `frontend/src/app/api/company/site/media/uploads/` — `route.ts` (create)
  and `[id]/complete/route.ts` — with `isSameOriginRequest`, the session token and JSON-only answers, like the media
  route. Client `features/company-site/editor/media/video-upload.ts`: create → XHR PUT to the presigned `url` with only
  the returned headers and the raw file (progress from `upload.onprogress`) → complete. Fallback to today's XHR
  multipart POST when create answers 503 `cv_storage_unavailable` or the PUT fails at the network level (status 0:
  CORS before the Terraform apply). Complete 201 or 200 replay = success; 500 → retryable uncertain message (retry calls
  complete again, no new PUT); 404 → start over. Existing limits, copy and cancel behavior unchanged.
- **L9** (backend proposal for images, their S8, pending commit): same routes/flow; `cover|gallery|portrait|story` →
  `image/jpeg|image/png|image/webp`; `logo` → `image/png|image/webp`; size 1..5 MiB (else 413 `payload_too_large`;
  other content_type → 415). Complete runs today's PrepareMediaKind (byte sniffing, decode, metadata strip, min 200 px
  per side, 64 for logo, max 6000): detected ≠ declared → 415; errors 413, 415, 422 `image_too_small`, 422
  `image_too_large`, 422 `media_limit_reached` (exact statuses as POST /media, confirmed with the commit); 201 like POST
  /media, replay 200. PUT signs Content-Type and Content-Length like video.
- **L10** Independent verify of T1 (e38be7b7): S3 PASS, S2 PASS (code side); related 286/286, typecheck 0, eslint 0.
  Low: an Origin matching request.url but not NEXTAUTH_URL (127.0.0.1 vs localhost in dev, the *.amplifyapp.com
  domain) is now 403 — intended by S3. Not verified on staging: NEXTAUTH_URL equals https://app.staging.peopleflow.tech.
- **L11** T2 done against L5 (backend not committed yet): relays `app/api/company/site/media/uploads/route.ts` and
  `[id]/complete/route.ts`, server client `features/company-site/api/upload-client.ts`, client create → PUT → complete
  with multipart fallback on create 503 `cv_storage_unavailable` or PUT status 0; complete-only retry kept per File in
  memory. New copy «La subida venció. Vuelve a subir el video.» (complete 404). Not exercised against real S3/CORS.
