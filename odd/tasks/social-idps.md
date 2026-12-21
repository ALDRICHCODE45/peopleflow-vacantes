# Social sign-in on Cognito (Google, LinkedIn, Microsoft) with account linking

Staging Cognito gets federated identity providers behind the existing frontend flags (`AUTH_SOCIAL_*`), a custom
OAuth domain, and a PreSignUp Lambda that links a social identity to an existing verified native account.
The user runs every AWS/Terraform command; agents never touch AWS. Branch `feat/social-idps`.

## Specs

- **S1** Existing email → link automatically. User chose «Vincular automáticamente (Recomendado)»: "Lambda PreSignUp
  une la cuenta social a la existente, solo si ambos emails están verificados. Reemplaza la decisión L6."
- **S2** Linking only when the native user is CONFIRMED with `email_verified=true` **and** the provider asserts a
  verified email. Otherwise no link (no account takeover); the existing «Ese correo ya tiene cuenta. Entra con tu
  contraseña.» path stays.
- **S3** The PreSignUp trigger acts only on `PreSignUp_ExternalProvider`; native sign-ups pass through unchanged.
- **S4** After a link, the first federated sign-in fails by Cognito design; the user sees a clear message asking to
  try again instead of a generic callback error.
- **S5** OAuth domain. User chose «auth.staging.peopleflow.tech (Recomendado)»: "Dominio propio: cert ACM en
  us-east-1 + alias Route 53, sin costo extra. No hay que volver a tocar las 3 consolas al ir a producción con
  marca."
- **S6** Provider order. User chose «Google, luego LinkedIn, Microsoft al final (Recomendado)»: "Google es nativo y
  simple; LinkedIn es OIDC con email_verified; Microsoft queda tras investigar el issuer multi-tenant."
- **S7** A new social user with no account goes through the existing candidate/employer onboarding
  (`POST /v2/me/candidate-account`, `/v2/me/employer-account`); onboarding's `EmailVerified` check must pass for
  federated users (attribute mapping of `email_verified`).
- **S8** Each provider and the trigger sit behind a staging switch; the user pool updates in place, never replaced.
- **S9** Cost note given to the user: social-native (Google) MAU count toward the 10,000 free; OIDC (LinkedIn,
  Microsoft) have a 50 MAU free tier, then $0.015/MAU.

## Tasks

| ID | Specs | Route | Commit |
|----|-------|-------|--------|
| T1 Custom domain `auth.staging.peopleflow.tech` (ACM us-east-1, pool domain, Route 53 alias, `COGNITO_DOMAIN`) | S5, S8 | inline; user applies | `8d8b6ec3` (applied, verified L9) |
| T2 Google IdP (Terraform IdP + attribute mapping, client supported IdPs, switch, `AUTH_SOCIAL_GOOGLE`); user creates the Google OAuth client | S6, S7, S8 | inline; user applies | |
| T3 PreSignUp linker Lambda (Go, TDD) + Makefile target + Terraform wiring/IAM — Risk: item 2 | S1–S3, S8 | worker + independent verify (PASS) | see Log L6 |
| T3b Review follow-ups before enabling T3 (Log L7) | S1–S4, S8 | worker | see Log L8 |
| T4 Frontend: retry notice after link on the callback; confirm social sign-up lands on onboarding | S4, S7 | inline | |
| T5 LinkedIn IdP (OIDC, `email_verified` mapping) | S2, S6, S7 | inline; user applies | |
| T6 Microsoft: research multi-tenant issuer with Cognito, then IdP | S6 | research, then inline | |
| T7 Docs: infra/README Cognito section, supersede L6 in `embedded-auth.md` | S1, S5 | inline | |

## Log

- **L1** (user, 2026-12-06): «Si hermano, dame los comandos para pushear esa rama y seguimos con tus proximos pasos
  recomendados, una duda, esto agrega costo al ambiente staging?» (next step recommended: social IdPs + PreSignUp).
- **L2** Exploration (gentle-ai-explore): frontend buttons/flags already built (`lib/auth/social.ts`,
  `SignInForm.tsx`); pool has prefix domain only (`infra/modules/cognito/main.tf:107-110`), client
  `supported_identity_providers = ["COGNITO"]` (`:127`), only `custom_message` trigger (`:57-63`); lambda module has no
  extra-policy input; PreSignUp IAM on the pool ARN would cycle (use `userpool/*` or a separate policy); backend keyed
  by `cognito_sub` + unique email; aws-emulator does not run Cognito triggers (L7 of embedded-auth).
- **L3** User decisions S1, S5, S6 (2026-12-06).
- **L4** T1 plan reviewed by the user: 3 to add (parent A, pool custom domain, alias), Amplify `COGNITO_DOMAIN` in
  place, pool and client untouched. Apply + Amplify rebuild after the domain answers.
- **L5** T3 design (parent): RED tests written in
  `backend/internal/features/identity/application/accountlink/linker_test.go` (they are the contract).
  - Pure `accountlink.Linker` over a `Directory` port (`FindByEmail(ctx, poolID, email) ([]NativeUser, error)`,
    `Link(ctx, poolID, nativeUsername, provider, subject) error`); `NewLinker(dir, providers)` with the allow-listed
    IdP names (env `PRESIGNUP_LINK_PROVIDERS`, e.g. `Google,LinkedIn`), canonical case, matched case-insensitively
    on the `UserName` prefix before the first `_`; the subject is the rest.
  - Pass-through (nil error, Cognito continues): non-`PreSignUp_ExternalProvider`, provider email missing/unverified
    or containing `"`/`\`, unknown provider, no single CONFIRMED native user with `email_verified=true`.
  - Link → return `ErrLinked` (`account_linked`) so this sign-up stops and no duplicate user is created; the user
    retries and signs in as the native user (S4). Lookup/link failure → `ErrUnavailable`
    (`account_link_unavailable`), never pass-through (an orphan federated user could never be linked later).
    These two strings are the contract with the frontend notice (T4).
  - Cognito adapter on `github.com/aws/aws-sdk-go-v2/service/cognitoidentityprovider` **v1.53.0** (requires the core
    v1.36.3 already in go.mod; newer versions bump the core). ListUsers filter `email = "<email>"`; link with
    destination `Cognito`/native username and source provider/`Cognito_Subject`/subject.
  - Logs: trigger source, provider and outcome only; never email, username or subject.
  - Infra: `aws_lambda_permission` + pool `pre_sign_up` like `custom_message.tf`; IAM `cognito-idp:ListUsers`,
    `cognito-idp:AdminLinkProviderForUser` on `userpool/*` of the account/region (the pool ARN would cycle).
- **L6** T3 implemented by gentle-ai-worker (identity tests 680 pass, cmd/presignup 19, vet, build, reproducible
  zip, terraform validate, archguard pass). Independent gentle-ai-verify: S1 PASS, S2 PASS, S3 PASS, S8 PASS, no
  blockers. Extra beyond L5: degraded mode on bad env/AWS config (native pass, external `account_link_unavailable`,
  cannot link); ListUsers capped at 3 pages, fails closed. Follow-ups: T2/T5 must map `email_verified` (without it
  the trigger always passes through, no link); ListUsers matches email case-sensitively, so a provider email with
  different case than the stored native email passes through (safe, no link) — check during T4. Not verified until
  staging: real event username casing, `AdminLinkProviderForUser` with the native username, the callback error format.
- **L7** T3 committed `4384170f` (+ `4d743ac3` ignore bare `tfplan`). Native review (lineage review-4a2084894c41e660,
  lenses risk/resilience/reliability) APPROVED and acknowledged; 9 advisory findings, none blocking. T3b takes:
  (a) R3/R4-timeout-budget: per-call deadlines from the remaining Lambda budget so the handler always returns its
  static token before Cognito's 5 s limit; (b) R4-link-retry-not-idempotent: no SDK retry on
  AdminLinkProviderForUser, and an "already linked to this native user" response counts as linked; (c)
  R4-degraded-silent: one log line per invocation with outcome `degraded`; (d) R4-providers-unvalidated-in-tf:
  Terraform validation of `cognito_link_providers` mirroring the binary rules, plus R1-002 warning that a provider
  may be allow-listed only when its mapped `email_verified` proves ownership (multi-tenant Entra does not); (e)
  R3-adapter-link-failure-coverage: adapter test for the link-failure path. Deferred: R1-001 pin pool id (single
  pool today); R3-email-case-orphan handled in T4 (check frontend/native email normalization).
- **L8** T3b done by gentle-ai-worker, L7 (a)–(e): per-call deadlines (invocation deadline − 500 ms → ErrUnavailable),
  AdminLinkProviderForUser sent once with "already linked" (InvalidParameterException, narrow match) counted as linked,
  degraded handler logs outcome `degraded` per invocation, Terraform validation of `cognito_link_providers` (also no
  commas: the list is joined with ","), email_verified warning in variables.tf and README §9g, adapter link-failure
  test. RED observed for (a)–(c); (e) passed first run (behavior already correct). identity 702 pass, cmd/presignup 22,
  vet, build, archguard, terraform validate pass; go.mod unchanged. Confirm the real "already linked" wording in staging.
- **L9** T1 verified live (2026-12-06): user applied, Amplify redeployed (d7f99a4d), employer created with a real
  inbox (RFC EKU9003173C9), password login/logout OK, `https://auth.staging.peopleflow.tech/oauth2/authorize` serves
  the Cognito login for the web client. T2 starts: user creates the Google OAuth client.
- **L10** (user, 2026-12-08): «No, no tenemos, esto lo dejamos pausado mientras tanto..» — no Google Workspace; T2 paused
  until there is a company-owned Google account for the Cloud project (recommended: Workspace admin account or a
  dedicated PeopleFlow Gmail with 2FA, plus a second project Owner). T4 (frontend notice) can proceed without it.
- **L11** (user, 2026-12-14, relayed by the frontend session) «Si, esta bien, adelatne con la recomendacion, login con
  google casi seguro que si, pero pausada por el momento, la opcion 1 esta bien.» Foundation brought to main on branch
  `feat/social-idps-foundation`: cherry-picks of 8d8b6ec3, 4384170f, 4d743ac3, 76e44e66, 2f55f991 (without the #24
  backlog docs), both flags default false. Checks: make build/vet ok, make test 144 ok, terraform fmt ok, terraform
  validate (fresh init, no backend) ok. Gate before merge: the user's full `terraform plan` from this branch must show
  no destroy and nothing for the PreSignUp Lambda. Google (T2) stays paused.
