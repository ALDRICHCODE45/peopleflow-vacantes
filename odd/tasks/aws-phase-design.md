# AWS phase — staging design

Design-first plan for the first AWS environment (staging, prod-like, ~USD 100/mo) plus the repository work it needs:
container images, CI, Terraform, CD. Agents write code and guide; the user runs every AWS command. Branch `feat/aws-staging`.
Open decisions are marked **OPEN** and wait for the user; everything else is a proposal the user can still change.

## Specs

- **S1 — Staging first, prod-like.** User: «Si, staging/pruebas pero no necesariamente tiene que ser "minimo", quiero que sea lo mas
  parecido a produccion, para eso es staging.» Staging uses the same topology, the same Terraform modules and the same deploy path
  as the future production; only sizes and a few cost knobs differ, each one listed in §Design 2.
- **S2 — Budget.** User chose «Hasta ~USD 100/mes» for staging: same topology as prod, single-AZ DB, no RDS Proxy; cost trade-offs
  are explicit in §Design 3.
- **S3 — Who touches AWS.** User chose «Yo en consola/CLI, ustedes guían y escriben Terraform». Agents never run AWS CLI, Terraform
  plan/apply or console actions; they write code, validate it offline and hand the user exact commands.
- **S4 — CI/CD.** User chose «GitHub Actions + OIDC a AWS»: no long-lived AWS keys in GitHub.
- **S5 — Domain.** User: «no importa si por el momento no tenemos ese dominio, si es que podemos ocupar otro provisionalmente y no es
  un problema, vamos directamente a esa opcion y mas adelante en unos dias hacemos esa configuracion». The domain is one Terraform
  variable. Decided (L7): `peopleflow.tech` directly, no provisional domain — root zone `peopleflow.tech` in `infra/bootstrap`,
  staging subzone `staging.peopleflow.tech` delegated from it (`app.staging.peopleflow.tech`, `api.staging.peopleflow.tech`).
- **S6 — Design scope (from the pre-AWS handoff, `odd/tasks/backend-handoff-pre-aws.md` §Pending 3–4).** IaC tool and structure;
  staging equal to production with its own test data; CI/CD (unit, integration with a disposable Postgres, e2e, lint, archguard,
  what blocks a merge); deployment strategy and rollback; backward-compatible migrations; secrets; observability (logs, metrics,
  alerts); backups. Every integration test runs on a disposable DB only.

## Design

### 1. Target architecture (staging)

Region `us-east-1`, account ****5308. All resources tagged `project=peopleflow`, `env=staging`, `managed-by=terraform`.

```
Browser ──HTTPS──> Amplify Hosting (Next.js SSR)   app.<domain>
   │                    │ server-side fetch
   │                    ▼
   └──HTTPS──> ALB (public subnets, ACM cert)       api.<domain>
                        │ :8080, SG: ALB only
                        ▼
              ECS Fargate service "api" (2 tasks, arm64, 2 AZs)
                 │            │             │              │
                 ▼            ▼             ▼              ▼
          RDS Postgres 16   S3 buckets    Cognito        SES (later)
          (private, 1 AZ)   media/docs/   user pool
                            cvs           (staging)

EventBridge Scheduler ──RunTask──> ECS one-off tasks: notifications-purge, audit-purge, psychometric-purge (daily)
GitHub Actions (OIDC) ──> ECR push, migrate one-off task, ECS deploy, Amplify build
```

- **Network**: one VPC `10.40.0.0/16`, 2 AZs; public subnets (ALB, NAT/egress), private subnets (RDS; ECS tasks per the egress
  choice in §3). S3 gateway endpoint (free) so S3 traffic never pays NAT.
- **API**: ECS Fargate service, 2 tasks of 0.25 vCPU / 0.5 GB on Graviton (arm64), rolling deploy with the deployment circuit
  breaker and automatic rollback; ALB health check `/readyz`, container health check `/healthz`.
- **Jobs**: the same image runs `migrate up` (one-off task in CD before the service update) and the three purges (EventBridge
  Scheduler, daily, `-execute`).
- **DB**: RDS PostgreSQL 16, `db.t4g.micro`, gp3 20 GB, single-AZ, encrypted, automated backups 7 days, deletion protection on,
  Performance Insights free tier. Prod: Multi-AZ + larger class (+ RDS Proxy only if connection counts need it).
- **Frontend**: Amplify Hosting app connected to the GitHub repo, `frontend/` as app root, branch `main` → staging (prod later uses
  a release branch or tag). Server env vars set in Amplify; changing them needs a rebuild (`docs/decision-frontend-hosting.md` §6).
- **Identity**: a **new staging Cognito user pool** managed by Terraform (the existing «User pool - shqlba» stays as the dev pool,
  untouched). Hosted UI domain under the custom domain later; Cognito prefix domain meanwhile.
- **Storage**: three private S3 buckets (site media, documents, CVs), SSE-S3, versioning on, public access blocked, lifecycle for
  old versions. CVs need app work (today disk-only → T7).
- **Email**: `NOTIFICATIONS_MAILER=log` in staging until the SES adapter (T8) and the SES domain identity exist.

### 2. Staging vs production (the only allowed differences)

| Knob | Staging | Production |
|---|---|---|
| RDS | `db.t4g.micro`, single-AZ, 7-day backups | `db.t4g.small`+, Multi-AZ, 14–30-day backups |
| RDS Proxy | no | only if connection count demands |
| Egress | see §3 (OPEN) | NAT Gateway per AZ or one shared |
| API tasks | 2 × 0.25 vCPU / 0.5 GB | 2–4 × 0.5 vCPU / 1 GB, autoscaling |
| Log retention | 14 days | 90 days |
| Domain | provisional (OPEN) | `peopleflow.tech` |
| Data | own synthetic test data, never prod copies | real |

Everything else (modules, images, task definitions, deploy pipeline, alarms, IAM shape) is identical; each env is one
Terraform root calling the same modules with a different `.tfvars`.

### 3. Cost estimate (staging, us-east-1, on-demand, before tax; orientative, not a quote)

| Item | USD/mo |
|---|---|
| ALB (base ~16.4 + low LCU) | ~20 |
| ALB public IPv4 (2 AZs × 3.65) | ~7 |
| Fargate arm64, 2 × 0.25 vCPU / 0.5 GB, 24/7 | ~14 |
| RDS db.t4g.micro single-AZ + 20 GB gp3 + backups | ~16 |
| Amplify Hosting (builds + low SSR traffic) | ~5 |
| CloudWatch logs + alarms | ~5 |
| Secrets Manager (~5 secrets) | ~2 |
| Route 53 zone, ECR, S3, Scheduler, KMS default keys | ~3 |
| **Subtotal without managed egress** | **~72** |
| Option A: one NAT Gateway (36.5 incl. IPv4 + data) | +~37 → **~109** |
| Option B: ECS tasks in public subnets with public IPs, SG inbound only from the ALB | +~7 → **~79** |
| Option C: NAT instance (`t4g.nano`, fck-nat AMI) | +~7 → **~79** |

**DECIDED (L20, 2027-01-02) — staging goes to Option B, production keeps Option A.** Runbook: `docs/aws/runbooks.md`, «Quitar el NAT de staging»; what production must have: `docs/aws/arquitectura-staging.md`. Before, L9: Option A (NAT Gateway) in staging. Original analysis: The API needs outbound HTTPS (Cognito JWKS and GetUser, SES, ECR pulls, CloudWatch). Recommendation:
**Option B** for staging: inside the budget, zero moving parts; tasks still accept traffic only from the ALB security group,
and the DB stays private. The difference from prod (NAT) is the subnet type only, the app behaves the same. Option A is the most
prod-faithful but exceeds ~USD 100; Option C is cheap but adds an instance to patch.

### 4. Terraform layout

```
infra/
  README.md                 # how the user runs each step (exact commands)
  bootstrap/                # applied once with the user's IAM credentials
    main.tf                 # S3 state bucket (versioned, native lockfile), GitHub OIDC provider,
                            # roles: gha-ci-plan (read-only), gha-deploy-staging (ECR/ECS/Amplify scoped)
  modules/
    network/  ecr/  rds/  ecs-cluster/  ecs-service/  ecs-scheduled-task/  alb/
    dns-cert/ s3-bucket/  cognito/  amplify/  ses/ (later)  observability/
  envs/
    staging/                # main.tf, variables.tf, staging.tfvars, backend.tf (key envs/staging)
    production/             # later, same modules
```

- Terraform `~> 1.10` (S3 native state locking, no DynamoDB), AWS provider `~> 6.0`, pinned in `.terraform.lock.hcl`.
- `domain_name` is a single variable (S5): ACM certs, Route 53 records, Cognito callback/logout URLs, `APP_BASE_URL`,
  `NEXTAUTH_URL`, CORS all derive from it.
- Offline checks the agents run: `terraform fmt -check`, `terraform validate` (via the `hashicorp/terraform` container),
  `tflint`, `trivy config`. `plan`/`apply` only by the user.

### 5. Container image

One multi-stage `backend/Dockerfile`: `golang` builder (CGO off, `-trimpath`, `GOARCH` from buildx) builds `api`, `migrate`,
`notifications-purge`, `audit-purge`, `psychometric-purge`; final stage `gcr.io/distroless/static-debian12:nonroot`, no shell,
entrypoint selects the binary (`/app/api` default; tasks override `command`). Image tag = git SHA; ECR immutable tags, scan on push,
lifecycle keeps the last 30.

### 6. CI (GitHub Actions, no AWS)

`.github/workflows/ci.yml` on pull requests and pushes to `main`; required checks block the merge:

- **backend**: `gofmt` check, `go vet`, `go build ./...`, `make test` (unit), archguard gate, `sqlc` diff clean,
  integration tests against a Postgres 16 **service container** (disposable, per job) through a CI-safe make target that never
  sources `backend/.env`.
- **frontend**: `pnpm install --frozen-lockfile`, `lint`, `typecheck`, `test`, `build`.
- **e2e** (Playwright against the Cognito mock): runs on `main` and on PRs labelled `e2e`; non-blocking until the 7 known
  `vacantes.spec` failures are fixed (frontend backlog), then blocking.
- **docker**: build the backend image (no push) to catch Dockerfile breakage.
- **infra**: `terraform fmt -check` + `validate` + `tflint` when `infra/**` changes.

### 7. CD (GitHub Actions + OIDC)

`.github/workflows/deploy-staging.yml` on push to `main` after CI passes (and `workflow_dispatch` with an image SHA for
rollback/redeploy). GitHub environment `staging` with the role ARN as a variable:

1. Assume `gha-deploy-staging` via OIDC (trust limited to `repo:<owner>/peopleflow-vacantes:environment:staging`).
2. Build arm64 image, push `ECR:<sha>`.
3. Register a task definition revision with the new image.
4. Run `migrate up` as a one-off task with that revision; wait; fail the deploy on non-zero exit.
5. Update the ECS service; wait for steady state (circuit breaker rolls back automatically on failed health checks).
6. Smoke test `https://api.<domain>/readyz`.
7. Frontend: Amplify auto-build on the same `main` push (or triggered by the workflow after step 5 to keep API-first order).

**Rollback**: re-run the workflow with the previous SHA (`workflow_dispatch`) → redeploys that image; migrations are never rolled
back automatically (see §8).

### 7b. Branching and promotion strategy (decided, L8)

- **Trunk-based development**: `main` is the only long-lived branch and must always be deployable; work arrives through short-lived
  feature branches and pull requests, and CI (required checks) blocks the merge when anything fails.
- **Environments are decided by the pipeline, not by branches**: every merge to `main` deploys automatically to **staging**;
  there is no `staging` or `develop` branch.
- **Build once, deploy many**: production never rebuilds. It **promotes the exact image already running in staging** (same git
  SHA / ECR tag) through a `deploy-production` workflow triggered by a release tag (`vX.Y.Z`) or manual dispatch, gated by the
  GitHub environment `production` with required reviewers. Its AWS role trusts only `repo:<repo>:environment:production`.
- **Why not one branch per environment (GitFlow-style)**: the merge into the production branch creates a new commit and a new
  build, so production runs something that was never tested in staging; hotfixes must be back-merged and branches drift.
- **Frontend (Amplify) nuance**: Amplify deploys branches, not images. Production will track a `production` branch that is only
  fast-forwarded to a commit already verified in staging (no new commits), to be detailed when production is designed.

### 8. Migration policy (backward compatible, expand/contract)

- Every migration must be compatible with the **currently running** API version, because step 4 runs before step 5 and a rollback
  reuses the new schema with the old code.
- Destructive changes go in two releases: (1) expand (add nullable column/table, code writes both / stops reading), (2) contract
  (drop) in a later release once no running version uses it.
- `goose down` is not used in deployed envs; fixes are forward migrations.
- Seed migrations (e.g. `00008_jobs_seed.sql`) already in the chain stay; staging test data comes from a separate dev seeder
  run manually, never from new migrations.
- A short checklist goes into `backend/db/migrations/README.md` and the PR template.

### 9. Secrets and configuration

- Secrets Manager: DB master credentials (RDS-managed secret), `NOTIFICATIONS_UNSUBSCRIBE_KEYS`, `AUDIT_PROXY_SECRET`,
  `NEXTAUTH_SECRET`, Cognito app client secret. ECS injects them via `secrets`; Amplify gets them as environment variables set by
  the user (Amplify cannot read Secrets Manager for SSR runtime without app code).
- Non-secret config as plain task-definition env vars generated by Terraform (`APP_ENV=production`, `IDENTITY_*`, S3 buckets,
  `TRUSTED_PROXY_CIDRS` = VPC CIDR, etc.).
- The app connects with a least-privilege DB role, not the master user (created once by a bootstrap SQL the user runs; documented).
- No secret ever lands in Terraform state as plain input where avoidable (`manage_master_user_password = true`, random secrets
  generated in Secrets Manager).

### 10. Observability

- Logs: JSON slog to CloudWatch Logs (`/peopleflow/staging/api`, `/…/jobs`), 14-day retention.
- Metrics: ALB (5xx, target response time, unhealthy hosts), ECS (CPU, memory, running count), RDS (CPU, free storage,
  connections), scheduled job failures (EventBridge/ECS task stopped with non-zero exit).
- Alarms → SNS topic → email to the user. Container Insights off in staging (cost); app metrics exporter is a later item.

### 11. Backups and recovery

- RDS automated backups 7 days (PITR) + manual snapshot before each risky migration (documented step).
- S3 versioning on all buckets.
- Terraform state bucket versioned. Restore drill documented once staging is up.

### 12. App work required before or during staging

| Gap | Why it matters on AWS | Task |
|---|---|---|
| CV storage is disk-only | Fargate disk is ephemeral; CVs would be lost on every deploy | T7 S3 CV adapter |
| `ses` mailer rejected | No real email from staging | T8 SES adapter + domain identity (needs domain) |
| In-memory rate limits | With 2 tasks each limit is per task (×2 effective) | Accept in staging, note; shared store later |
| Email sender in every task | Verify the DB-lock claim so two tasks never double-send | T3 check |
| Integration tests read `DATABASE_URL` (15 files) | They can write to whatever DB `.env` points to | T3 |

## Tasks

| ID | Specs | Task | Route | Commit |
|---|---|---|---|---|
| T1 | S1–S6 | This design document | inline | f7e4aac7 |
| T2 | S1, S6 | Backend Dockerfile (api, migrate, purges; distroless, multi-arch) + local smoke | inline | 55759816 |
| T3 | S6 | Integration tests on disposable DB only; `make test-integration-ci`; single-sender lock verified (SKIP LOCKED + lease) | worker | 2b283643 |
| T3b | S6 | Closure gate DB checks bound to `DRAFT_TEST_DATABASE_URL` | worker | ab314405 |
| T4 | S4, S6 | `.github/workflows/ci.yml` (backend, integration, frontend, e2e informational, image build) | inline | 38bd5db6 |
| T5 | S1–S5 | `infra/` bootstrap + modules + `envs/staging`, offline-validated; verify fixes | worker | 154d4854, 500018e8 |
| T6 | S3, S4, S6 | `deploy-staging.yml` CD + `infra/README.md` runbook; fork/tag hardening | inline | 2bdc0c53, eb3ca894 |
| T7 | S1 | S3 adapter for CV storage (`CV_STORAGE=s3`), on in staging | worker | f19a018f |
| T10 | S6 | Safe startup failure classification in API logs; purge failure stages | worker | c99853c1 |
| T8 | S1 | SES mailer adapter (after domain). **Done** (L16): adapter + SES identity/configuration set (PR #8, 504b4efc), API send rate + postal address config (PR #17, 32ca7c74), Cognito through SES (PR #18, 60748bff). Staging sends through SES since 2026-12-02 (L17). Bounce/complaint ingestion stays open (infra/README §9e) | worker | 1157ef9d, 00ae1154, 100202d8 |
| T9 | S3 | User applies bootstrap → staging (guided, user runs commands). **Done**: bootstrap applied (L9), first deploy on main succeeded (L15, run 46384665213) | user | 9b7bb0b5 (PR #1) |
| T12 | S4, S6 | Speed up the CI frontend unit job (~25 min today: 729 files / ~12.6k tests run serially with `--no-file-parallelism` on a 4-core runner): shard with `vitest --shard=i/5` across a 5-job matrix (files stay serial inside each shard); target 5–7 min | inline | (this commit) |
| T13 | S6 | Make `TestPublicGeoSearchIndexCapability` (cmd/api, from d47b1772) deterministic: on a near-empty disposable DB the planner may pick `vacancy_public_company_idx` instead of the asserted state/municipality index (seen in CI run 46375624274, passed in run 46355931464 and locally), so the plan-shape assertion is flaky | inline | (this commit) |
| T14 | S4, S6 | Move Playwright e2e from ci.yml to its own e2e.yml so deploy-staging (workflow_run on ci) never waits for it | inline | (this commit) |
| T11 | S1–S6 | Full staging documentation once the first automatic deploy works: architecture, runbooks, CI/CD flow, operations, cost, learning notes. `docs/aws/` drafted (L16) and updated with Amplify, geo catalog, SES, CI races and push/PR/merge flow (L17) | inline | (this commit) |

## Log

- **L1** (2026-11-29, user): «HOla hermano, continuemos con AWS por favor.»
- **L2** (user answers): executor «Yo en consola/CLI, ustedes guían y escriben Terraform»; environments «Si, staging/pruebas pero no
  necesariamente tiene que ser "minimo", quiero que sea lo mas parecido a produccion, para eso es staging.»; CI/CD «GitHub Actions +
  OIDC a AWS (Recommended)»; test industries «Marcar active=false (Recommended)» (done in dev DB).
- **L3** (user): budget «Hasta ~USD 100/mes». Domain: «el dominio se compro en hostinger, y se quiere usar ese mismo, el tema es que ese
  dominio ahora mismo esta siendo usado por un sistema de gestion interna […] 1. quitarle el dominio peopleflow.tech al sistema de
  gestion interna que lo esta usando actualmente. 2. poner el sistema de gestion interna con un subdominio de trustpeoplel.company
  (app.trustpeople.company) que actualmente esta comprado en siteground […] no importa si por el momento no tenemos ese dominio, si es
  que podemos ocupar otro provisionalmente y no es un problema, vamos directamente a esa opcion y mas adelante en unos dias hacemos esa
  configuracion».
- **L4** (user): provisional domain «si hermano, me parece bien, la primera opcion.. pero aun no esta decidido.. el tema del dominio lo
  podemos seguir platicando manana??». Working overnight from the phone: only terminal replies and commands, no browser.
- **L5** (agent): deploy-readiness map (explorer task mx1n5sry-1-vev0): no Dockerfile, no workflows, no infra; CVs disk-only; SES
  rejected; in-memory rate limits; 15 integration test files read `DATABASE_URL`; `make test-integration` sources `backend/.env`.
- **L6** (agent, overnight 2026-11-29): image smoke found staging Terraform missing `IDENTITY_JWT_CACHE_TTL` / `IDENTITY_JWT_FETCH_TIMEOUT` (API would not start) → fixed in 55759816; the startup log hid the cause → T10. Independent verify of T5/T6 (risk item 2) found a fork-deploy blocker in `deploy-staging.yml` and an over-broad deploy role → fixed (eb3ca894, 500018e8). Still OPEN for the user: D1 egress (default `public_subnets`), provisional domain (S5). Nothing applied to AWS; workflows never ran on GitHub.
- **L7** (2026-11-29, user): internal app moved to `app.trustpeople.company` and `peopleflow.tech` freed for this project
  («ese era todo el motivo de "liberar" el dominio peopleflow.tech para usarlo aqui en este proyecto»). DNS of `peopleflow.tech`
  is on Cloudflare today (registrar Hostinger). Layout chosen: «Zona raíz aparte + subzona staging» (user: «Si la opcion que me
  recomiendas es la mejor opcion considerando las mejores practicas que se usan, entonces si»): root zone `peopleflow.tech` in
  `infra/bootstrap` (prevent_destroy), staging zone `staging.peopleflow.tech` delegated automatically from it; hosts
  `app.staging.peopleflow.tech` / `api.staging.peopleflow.tech`. S5 is no longer OPEN. User wants console steps one at a time.
- **L8** (2026-11-29, user asked «no deberia ser la rama main la rama de produccion?? y tener otra rama para staging?? […] dime las
  mejores practicas usadas en equipos de software engineering»): agent explained trunk-based + build once / promote the same
  artifact vs environment branches; user agreed («Perfecto hermano») and asked to record it → §Design 7b.
- **L9** (2026-11-29, user): D1 egress decided — «la vdd creo que lo mejor es tener lo mas parecido a produccion, vamos con la
  opcion de NAT GATEWAY por favor.» → `egress_mode = "nat_gateway"` (tasks in private subnets, one NAT). This knowingly exceeds
  the S2 ceiling: ~USD 109/mo fixed + ~USD 2–5 usage, before tax. Bootstrap applied, its state migrated to the bucket, and
  `peopleflow.tech` delegated to Route 53. GitHub environment `staging` created (deployment branches: `main` only).
- **L10** (2026-11-29, user): «cuando terminemos esto y tengamos por primera vez staging funcionando, vamos a tener que documentar
  todo esto de una muy buena forma.» → T11. Staging API live (api.staging.peopleflow.tech), PR #1 opened to bring the workflows to main.
- **L11** (2026-11-29, user): CI frontend `pnpm test` took 20+ min on PR #1; agent proposed CI-only parallelism + sharding; user:
  «Si, esta bien, dejalo anotado para hacerlo despues.» → T12.
- **L12** (2026-11-30, user): «ahora no tengo tanto tiempo, puedes implementar esa mejora de velocidad en los tests del frontend
  para este deploy por favor?» → T12 done now: `frontend` job keeps lint/typecheck/build, new `frontend-unit` matrix (5 shards).
- **L13** (2026-11-30, agent): CI run 46375624274 — 5 frontend shards took 3–6.5 min (was ~28 min serial); T12 verified.
  `backend-integration` failed only on the pre-existing plan-shape test `TestPublicGeoSearchIndexCapability` (planner chose
  `vacancy_public_company_idx`); failed job re-run once as a known flake, root fix tracked as T13.
- **L14** (2026-11-30, agent): T13 root cause corrected — not the Postgres minor: when autoanalyze runs on the (empty) projection
  table, every estimate clamps to rows=1 and `vacancy_public_company_idx` ties/beats the state index (reproduced on 16.14 and
  16.16). Fix: the test seeds 256 projections in its rolled-back tx and ANALYZEs, so the asserted index wins on cost; assertion
  unchanged. CI Postgres pinned to `postgres:16.16` for deliberate upgrades (staging RDS is engine "16" with auto minor upgrades).
- **L15** (2026-11-30): PR #1 merged (9b7bb0b5). The ci run on main waited 18+ min on the informational e2e job, so it was
  cancelled after every required job had passed and deploy-staging was dispatched on main: run 46384665213 succeeded (OIDC,
  build/push, task def, migrate, rolling deploy, smoke 200); the workflow_run deploy from the cancelled ci was skipped as
  designed. User: «Si hermano, adelante» → T14.
- **L16** (2026-12-03, agent, backlog cleanup): shipped on main since L15 (merge commits from `git log origin/main`):
  PR #12 (5335d085, 0b8c9676) idempotent `infra/ops/remove-dev-seed.sql` + infra/README §10 to soft-delete the dev-only
  `00008_jobs_seed.sql` catalog in deployed environments (run in staging 2026-12-01, see L17; production
  still pending); PR #16 (5fbc7dcd, c2c40d52) raised the Node heap for the Amplify `next build` (OOM on the Standard build
  host); PR #17 (32ca7c74, 00ae1154) postal address and SES send rate for the API (`notifications_mailer_environment`,
  infra/envs/staging/main.tf:93); PR #18 (60748bff, 100202d8) Cognito verification emails through SES in Spanish
  (`cognito_email_via_ses`, infra/modules/cognito/main.tf:46-72); PRs #20–#22 (5621721f, 623643b2, fb16ba26) Cognito custom
  message Lambda with the notification email design, the PeopleFlow logo in every email header and the stale-zip fix
  (`odd/tasks/cognito-custom-message.md`; forgot-password email verified in staging there, L9/L11). T8 and T9 closed.
- **L17** (2026-12-03, parent, live evidence from the staging session): the dev seed was soft-deleted in staging
  with `infra/ops/remove-dev-seed.sql` through the db-admin task (exit 0; user confirmed `/vacantes` empty,
  2026-12-01). The API sends through SES in staging: `enable_ses_sending = true` applied 2026-12-02 and both API
  tasks logged `"msg":"notifications email","mailer":"ses","deliveries":true`. Cognito sends through SES with the
  custom message Lambda (`cognito_custom_message_enabled = true`, applied 2026-12-02/03). Local worktrees
  ses/geo/race2/landing-mobile and 20 merged local branches removed.
- **L18** (2026-11-30, agent, recorded late from docs/staging-guide): T14 verified. After merging PR #2 (2ca4bab7) the ci run on main finished in ~9 min without e2e,
  and deploy-staging started by itself (`workflow_run`, run 46390016119) and succeeded while e2e.yml was still running;
  /readyz 200. First fully automatic deploy. Overnight drafts on branches: docs/staging-guide (T11), feat/amplify-prep
  (Amplify build hardening), feat/ses-mailer (T8, separate worktree).
- **L19** (2026-12-01, agent, recorded late from docs/staging-guide): staging is complete. Frontend live on Amplify at https://app.staging.peopleflow.tech (app
  `d1bx36059ypj0t`, WEB_COMPUTE, Next.js SSR) after PR #3 (build hardening, 86063829) and PR #5 (8d8761f7): Amplify owns
  its Route 53 records (`manage_dns_records = false`), null access token after creation, `repository` drift ignored, and the
  documented order — install the Amplify GitHub App first; creating the app first left it on SSH deploy-key cloning
  («Permission denied (publickey)»), `update-app --access-token` does not migrate it, so it was recreated with
  `terraform apply -replace='module.amplify[0].aws_amplify_app.this'` (classic PAT, `admin:repo_hook` only, revoked).
  Deploy role narrowed to `apps/d1bx36059ypj0t` (bootstrap `staging_amplify_app_id`). Login on the staging Cognito pool
  works. PR #6 (a5db63c4): image ships `/app/geoimport` + `/app/db/geo`, one-off `geo_import_command`; staging catalog
  loaded (249 countries, 32 states, 2,478 municipalities, 31,867 postal codes); SEPOMEX redistribution notice and the
  public-repo risk are a user decision still OPEN. PR #8 (504b4efc): SES identity `staging.peopleflow.tech` verified
  (DKIM, MAIL FROM, DMARC p=none), production access requested (PENDING), sending off (`enable_ses_sending = false`) →
  T8 partially done. CI races on slow runners fixed in PR #3/#4/#7 (13-assertion sweep) and #10 (PDF canvas); rule: after
  findBy*/render assert effect-driven work with `await waitFor(...)`; a failed ci run on main skips the deploy, and
  re-running it green triggers deploy-staging via workflow_run; Amplify does not wait for CI, so only green PRs are merged.
  PR #9 (3e385d8f, landing mobile layout) was the first UI change through the full PR → CI → merge → Amplify flow.
  T11: `docs/aws/` updated with all of the above (status, Amplify/SES/geo architecture, push/PR/merge flow, runbooks,
  incidents 12–18).
- **L20** (user, 2027-01-02) The bill of December was 2,908.80 MXN. Told that the NAT of staging is about 700 MXN a month with taxes, that
  he had chosen it to be like production, and that it may be left out while there are no real clients: «Lo de AWS, si tu lo recomiendeas
  esta bien, solo hay que dejarlo bien documentado para que en produccion tengamos la infra correcta.» → D1 for staging becomes Option B;
  production must have `nat_gateway`. Written, not applied: he runs it. Found while writing it: the deploy runs the migrations with the network
  of two variables of the GitHub environment (`ECS_SUBNETS`, `ECS_ASSIGN_PUBLIC_IP`), that have to change with it.
