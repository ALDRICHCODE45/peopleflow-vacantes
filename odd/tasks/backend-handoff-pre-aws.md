# Backend handoff before the AWS phase (2026-11-29)

Closing note of the backend session. The next session starts the AWS phase (staging, CI/CD, rollbacks, deployment
strategy, automated tests) — design first, nothing provisioned until the design is reviewed by the user.

## What is on main (local; the user pushes)

| Feature | Contract / feature doc | Merge |
| --- | --- | --- |
| Notifications stage 1 (in-app: capture, fan-out, scheduler, inbox, marks, facets, candidate routes, purge) | `docs/contracts/notifications-v1.md`, `odd/tasks/notifications-backend.md` | e6b2d501 |
| Notifications stage 2 (preferences, in-app off, email deliveries with 10-min coalescing, sender loop, one-click unsubscribe, purge) | `docs/contracts/notifications-v2.md`, `odd/tasks/notifications-v2-backend.md` | 622f2b94 |
| Email design «03 · Centrada» (Go templates, NOTIFICATIONS_EMAIL_POSTAL_ADDRESS, candidate seal fallback, leading-fallback capitalization) | notifications-v2 §Templates, L24–L27 | dbbdaaaa |
| Embedded login backend (POST /v2/me/employer-account, role-neutral messages, Cognito GetUser provider) | `docs/contracts/embedded-auth-v1.md`, `odd/tasks/embedded-auth-backend.md` | 4e26564e |
| Industries catalog 00070 (47, alphabetical, «Otro» last) | migration `00070_industries_catalog.sql` | 3c6b21a2 |
| Public jobs page-number pagination (page, cap ceil(1000/limit)) | `docs/contracts/public-jobs-page-pagination-v1.md`, `odd/tasks/public-jobs-page-pagination.md` | 531eac30 |

Migrations on main go up to **00070**. The dev DB is at **70**.

## Environment state (dev)

- `backend/.env` (user-edited): `IDENTITY_PROVIDER=cognito_getuser`, `IDENTITY_COGNITO_REGION=us-east-1`,
  `IDENTITY_USERINFO_ENDPOINT` commented out. Verified end to end against the REAL Cognito pool (L9 of embedded-auth).
- Real Cognito pool «User pool - shqlba» (us-east-1), app client `peopleflow-web-dev` configured by the user by hand
  (L8 of `odd/tasks/embedded-auth-backend.md`): ALLOW_USER_PASSWORD_AUTH added, scope aws.cognito.signin.user.admin added,
  prevent user existence errors on, refresh token 5 days, required attributes email + name, email verified by code.
- Dev DB keeps ALL demo data on purpose (user: «eso se queda, más adelante voy a querer hacer más pruebas»). Notification demo
  seeds, changed values and cleanup SQL: `.scratch/notifications-demo-v2/` (created.json, README) — do not run the cleanup
  unless the user asks. Email preview program: `.scratch/notifications-demo-v2/design-preview/`.
- Nothing is running: no API, Mailpit container stopped (not removed), test containers stopped.
- Demo-data branches kept on purpose (dev only, never for main): `feat/live-demo-data`, `feat/rich-demo-data`.
- Also kept: `feat/vacancy-team-production` (frontend commit bdcc5340 that removes the vacancy-team prototype flag in
  production — «Prepared for the user's decision, not merged»: pending product decision). `backup/3a-30dcced7` (a
  superseded pre-rewrite backup of the stakeholder 3a branch) was deleted by the frontend session on 2026-11-29.

## Pending — do not forget

1. **4 junk test industries in the dev DB, active with sort_order 0 → they show FIRST in the company signup combo**:
   `bootstrap-test-industry` («B», 6 companies), `companies-write-ws2db-industry` («WS2DB», 0), `company-members-test-industry`
   («T9», 2), `integration-test-industry` («Test», 30). They come from integration tests that once ran against the dev DB.
   Recommendation: `UPDATE industries SET active = false` for those 4 ids (dev data only; never delete — 38 test companies use
   them). ~~Waiting for the user's decision.~~ **Resolved (2026-12-03 cleanup)**: user chose «Marcar active=false», done
   in the dev DB (`odd/tasks/aws-phase-design.md` L2).
2. **Verification email of Cognito still in English** — translate with SES in the AWS phase: subject «Tu código de
   verificación de PeopleFlow», body «Tu código de verificación es {####}.». **Resolved (2026-12-03 cleanup)**: PR #18
   (100202d8) sends Cognito email through SES with exactly that subject/body (`infra/modules/cognito/main.tf:68-72`,
   `cognito_email_via_ses`); PR #20 (5621721f) adds the branded per-event custom message Lambda; delivery seen in staging
   (`odd/tasks/cognito-custom-message.md` L1, L9).
3. **AWS phase (next sessions), design first**: IaC tool and structure; staging equal to production with its own test data;
   CI/CD (unit, integration with a disposable Postgres, e2e, lint, archguard, what blocks a merge); deployment strategy
   (blue/green or rolling) and rollback; backward-compatible migrations; secrets; observability (logs, metrics, alerts);
   backups. Then: SES (domain identity, Spanish templates, `NOTIFICATIONS_MAILER=ses` adapter is reserved, bounce/complaint
   ingestion into `email_suppressions`); social login (Google, Microsoft, LinkedIn) + PreSignUp linking Lambda as IaC; retire
   the PostConfirmation Lambda; remove ALLOW_USER_SRP_AUTH; schedule `cmd/notifications-purge` (and the audit purge) in
   deploy; `docs/decision-email-provider.md` already notes the DB-backed in-process sender (no queue yet).
   **Status (2026-12-03 cleanup)** — resolved: design (`odd/tasks/aws-phase-design.md`, f7e4aac7); SES domain identity +
   `ses` mailer adapter (1157ef9d, PR #8); Spanish Cognito templates (item 2); purges scheduled daily by EventBridge
   Scheduler (`infra/envs/staging/jobs.tf:32`, 154d4854). Still open: bounce/complaint ingestion into `email_suppressions`
   (infra/README §9e); social login + PreSignUp linking Lambda; retire the PostConfirmation Lambda (decision; not
   provisioned, infra/README Open TODOs); remove ALLOW_USER_SRP_AUTH (still listed at `infra/modules/cognito/main.tf:120`).
4. **Integration tests that read DATABASE_URL** (`make test-integration` sources `backend/.env`, which exports the dev
   DATABASE_URL): several legacy packages can write to the dev DB (this is how the junk industries appeared). Fix in the CI
   design: every integration test on a disposable DB only. **Resolved (2026-12-03 cleanup)**: `make test-integration-ci`,
   disposable DBs only (`odd/tasks/aws-phase-design.md` T3, 2b283643; T3b ab314405).
5. Known follow-ups (non-blocking), with detail in each feature log:
   - notifications: lock failure paths of the scheduler untested; deleted-company / manual-participation cases only unit-tested;
     optional index on `notifications(source_event_id)`; operator doc for `cmd/notifications-purge`.
   - embedded auth: same-subject race test relies on a 200 ms sleep; `canceled` class only unit-tested; loopback check also
     accepts `::ffff:127.x`; GetUser client honours HTTP(S)_PROXY; soft-deleted subs can onboard again (pre-existing).
   - frontend fixture `real-responses.json:351` had the old «candidate role required» text (frontend-owned).
   - cmd/api integration suite: 4 tests depend on geo_countries seeding order, 1 on IDENTITY_* from the sourced .env.

## How the previous session worked (useful conventions)

- ODD feature docs under `odd/tasks/`, contracts under `docs/contracts/`, agreed with the frontend session before coding.
- Integration tests: `DRAFT_TEST_DATABASE_URL=<disposable loopback draft_test> make test-integration PKG=… RUN=…`; never run
  packages whose tests read DATABASE_URL.
- Never `git add backend` blindly in a worktree with scratch dirs; add explicit paths.
- `gentle_review` needs the full 40-char base SHA; large review candidates must be split by slice.
