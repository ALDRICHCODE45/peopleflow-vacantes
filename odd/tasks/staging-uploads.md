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
| T4 Images via the same direct upload (L15), after the backend extends /uploads to image kinds — Risk: item 2/3 (upload contract) | S2, L6, L14 | worker, test-first + independent verify; related 556/556, typecheck, eslint green | (this commit) |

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
- **L12** (backend) video slice committed a3af50b8 on fix/staging-uploads-backend; contract unchanged from L5. For images
  `headers` will be `{"Content-Type": <declared content_type>}` (jpeg/png/webp); T4 must compare
  `headers["Content-Type"]` with the declared content_type instead of the `video/mp4` literal.
- **L13** Independent verify of T2 (3c30aea4): S4 PASS (code), S1 PASS conditional on the bucket CORS apply (until then
  the PUT falls back to multipart, which Amplify still cuts). Related 461/461, typecheck 0, eslint 0; no backend
  mismatch changing behavior. Lows: 401/403 on complete drops the stored id (fresh create+PUT on retry); create 500 →
  502; validation order differs from backend; http URLs allowed (local MinIO); cancel during complete can still create
  the media. Open: Amplify compute request duration vs complete (up to 150 s); a 504 there is treated as retryable and a
  complete replay answers 200.
- **L14** (backend) images committed 8d8d768e on fix/staging-uploads-backend (verify PASS). Final contract, source
  backend/docs/site-media.md «Direct uploads (every kind)»: issue accepts `cover|gallery|portrait|story` →
  `image/jpeg|image/png|image/webp` size 1..5,242,880; `logo` → `image/png|image/webp` 1..5,242,880; `hero_video` →
  `video/mp4` 1..20,971,520 (exact match). Issue errors in order: malformed → 400 `invalid_request`; unknown/empty kind
  → 400 `validation_error` (field kind); content_type not accepted for the kind → 415 `unsupported_media_type`
  (previously 400); size over the kind limit → 413 `payload_too_large`; size < 1 → 400 `validation_error` (field size).
  201 headers `{"Content-Type": <declared>}`. Image complete: 404 `not_found`; 415 `unsupported_media_type` (size
  mismatch, not JPEG/PNG/WebP or undecodable, logo JPEG, detected ≠ declared); 422 `image_too_small` (no data); 422
  `image_too_large`; 422 `media_limit_reached`; 500 `internal_error` (retry complete); 201 / replay 200; no 413 on
  complete. Deploy order: user applies Terraform (CORS + lifecycle) → merge backend → merge frontend.
- **L15** T4 design (parent): every image kind uses the same direct flow as the video (create → PUT → complete), always
  (no size threshold: the Amplify cap is not documented and multipart adds overhead), with the same multipart fallback
  on create 503 `cv_storage_unavailable` or PUT status 0. The relay and `directUploadSchema` accept the table above and
  require `headers["Content-Type"]` to equal the declared content_type. Image copy and logo-specific messages unchanged.
- **L16** T4 done: shared browser client `features/company-site/direct-upload.ts`; every image kind direct-first. Parent
  review added old-backend tolerance: create 404/405/501 → relay 503 `direct_upload_unavailable`; for image kinds a
  create 415 or 400 `validation_error` on `kind` (video-only backend a3af50b8) also falls back; create with no usable
  answer falls back to multipart. Hero video 415 still shows «Sube un video MP4.». Complete unchanged. Merge order no
  longer matters for images.
- **L17** Independent verify of T4 (b5af6ba5): S2, L6, L14, L15, L16 PASS (code); related 556/556, typecheck 0, eslint 0.
  Main's backend answers the missing route with chi's 404 text/plain → fallback works. Lows: video create with no
  usable answer now falls back (documented); relay codes `invalid_request` vs backend `validation_error` (same status);
  image complete browser timeout 60 s vs relay 150 s (retry gets the 200 replay); image complete 404 shows the generic
  uncertain copy. Not verified: real S3/CORS, Amplify request duration, staging NEXTAUTH_URL.
- **L18** Full suite on b5af6ba5: 732 files passed, 1 failed, 1 skipped; 14060 tests passed, 2 failed, 2 skipped. Both
  failures in `features/jobs/requestPath.test.ts` (the fetch-caller and route-handler allowlists did not list the new
  direct-upload files); fixed by registering them; that file now 45/45. `pnpm lint` exit 0 (13 pre-existing warnings).
- **L19** (user via backend, 2026-12-12) «cuando subo el video, me aparece como si ya estuviera subido y no se ve ni en la
  vista previa ni en el editor en donde subo el video..». Evidence: `GET /media/sitios/<id>` → 413, `content-length: 0`,
  `x-amplify-status: true`, `x-cache: Error from cloudfront` — Amplify's response size cap. Fix on branch
  `fix/site-video-range` (from main c871b47e): `app/media/sitios/[id]/route.ts` clamps the forwarded Range to 2 MiB
  (`N-` and wide `N-M` → `N-(N+2MiB-1)`, `-K` > 2 MiB → `-2MiB`) and turns a whole-video 200 into a re-request of
  `bytes=0-2097151` (502 if the upstream still answers whole). Images keep their 200. Tests 44/44 + requestPath 45/45,
  typecheck 0, eslint 0. Staging check: `curl -H 'Range: bytes=0-' …/media/sitios/<id>` → 206 and 2097152 bytes.
