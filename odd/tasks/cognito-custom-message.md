# Cognito account emails with the PeopleFlow design (stage 2)

Cognito already sends through SES in Spanish (stage 1, PR #18). This feature adds a Custom Message
Lambda trigger (Go) that renders each Cognito account email with the notification email design.

## Specs

- **S1** One email per Cognito event with its own copy: sign-up verification, resend code, password
  reset, email change/verification, admin invitation. User: «esos correos (cambio de contrasena,
  registros, etc.. ) son correos que le llegaran a los usuarios recurrentemente y deben tener nuestro
  diseno, deben verse profesional».
- **S2** Reuse the notification email design («03 · Centrada»). User chose «Reusar el de notificaciones
  (recomendado)»: "Mismo estilo «03 · Centrada» que ya tiene la API: coherencia de marca y menos trabajo.
  Te muestro un ejemplo antes de programar."
- **S3** Show the user a rendered example before implementing the trigger (S2 quote).
- **S4** Spanish (Mexican «tú» product copy), `lang="es"` in the HTML (Gmail flagged the stage-1 text
  as English). The code stays readable without images.
- **S5** Notification email output stays byte-identical except the header change of S10 (L9): the
  regenerated notification goldens differ from the previous ones only in the wordmark/logo lines.
- **S6** Infra: Lambda function, permission for Cognito, `lambda_config` custom message trigger on the
  staging pool behind a switch; the pool must update in-place, never be replaced.
- **S7** Build and deploy the Lambda through the existing CI/CD (arm64), with tests per template.
- **S10** Every email (account and notification) shows the real PeopleFlow logo as a PNG image in the
  header instead of the text wordmark. User: «el tema es que peopleFlow no es el logo, es texto.. cuando me
  diste la propuesta pense que eso se iba a remplazar por el logo.» Chose «En todos los emails
  (recomendado)». Images may be blocked: the alt text keeps reading «peopleflow»; PNG, not WebP (Outlook).
- **S11** The legal line must not repeat the brand: staging postal address value becomes «Ciudad de México,
  México» (the renderer already prefixes «PeopleFlow · »).
- **S9** The trigger never blocks a user: unknown trigger sources (e.g. MFA/authentication) and any
  render failure return the event unchanged, so Cognito falls back to the stage-1 Spanish template.
  The code and username come from the event's `codeParameter` / `usernameParameter`. No event data
  (emails, names, codes) in logs or errors.
- **S8** Copy (approved by the user on the S3 example, L4). Code placeholder
  `{####}` (and `{username}` for the invitation) must appear literally in the HTML; Cognito replaces them.
  - Sign-up (`CustomMessage_SignUp`): subject «Confirma tu cuenta de PeopleFlow»; heading «Confirma tu
    correo»; line «Escribe este código en PeopleFlow para activar tu cuenta.»; note «El código vence en 24
    horas. Si no creaste una cuenta, ignora este correo.»
  - Resend (`CustomMessage_ResendCode`): subject «Tu nuevo código de PeopleFlow»; heading «Tu nuevo
    código»; line «Escribe este código en PeopleFlow para confirmar tu correo.»; note «El código vence en
    24 horas. Los códigos anteriores ya no funcionan.»
  - Password reset (`CustomMessage_ForgotPassword`): subject «Restablece tu contraseña de PeopleFlow»;
    heading «Restablece tu contraseña»; line «Escribe este código en PeopleFlow para crear una contraseña
    nueva.»; note «El código vence en 1 hora. Si no lo pediste, ignora este correo: tu contraseña no
    cambia.»
  - Email change (`CustomMessage_UpdateUserAttribute`, `CustomMessage_VerifyUserAttribute`): subject
    «Confirma tu nuevo correo de PeopleFlow»; heading «Confirma tu nuevo correo»; line «Escribe este
    código en PeopleFlow para confirmar el cambio de correo de tu cuenta.»; note «Si no pediste este
    cambio, ignora este correo y cambia tu contraseña.»
  - Invitation (`CustomMessage_AdminCreateUser`): subject «Te invitaron a PeopleFlow»; heading «Tu cuenta
    está lista»; line «Tu usuario es {username}. Entra con esta contraseña temporal; te pediremos
    cambiarla.»; note «La contraseña temporal vence en 7 días.»
  - All: eyebrow «Tu cuenta»; no button, no «Mis preferencias», no unsubscribe link; footer line «Recibes
    este correo porque alguien usó esta dirección en PeopleFlow.»

## Tasks

| ID | Specs | Route | Status | Commit |
|---|---|---|---|---|
| T1 | S2, S5 | explore renderer + Lambda patterns | done (explore mx6v8f89) | — |
| T2 | S1–S5, S8 | worker: `email/account.go` seam + goldens + preview for the user | done (approved L4) | d88e20b9 |
| T3 | S1, S4, S7, S9 | worker: Lambda handler (cmd + adapter) + tests + build target | done | 2c1dec43, 90c278ad |
| T4 | S6, S7 | worker: Terraform function (code from the Makefile zip), permission, trigger switch + CI build of the zip | done | d368986c |
| T5 | S7 | merged into T4 (Terraform owns the code; CI builds and tests the zip) | — | — |
| T6 | S1, S6 | user: plan/apply, test each email in staging | done for forgot password (logo + design); sign-up, resend, email change still to try | — |
| T7 | S5, S10 | worker: logo image in the shared header + PNG asset + goldens | done (PR #21) | 4a17652e |
| T8 | S11 | user: postal address value in staging.tfvars, plan/apply, API redeploy | done | 45075a99 (zip fix) |

## Log

- **L1** (2026-12-02) User, after the stage-1 email arrived: «el tema es el diseno, se puede mejorar
  tanto como queramos?» and earlier «Si, preparalo ahora, y creo que vale la pena porque esos correos
  (cambio de contrasena, registros, etc.. ) son correos que le llegaran a los usuarios recurrentemente y
  deben tener nuestro diseno, deben verse profesional.. me sigues??». Chose plan «Etapas 1 y 2
  (recomendado)» and design «Reusar el de notificaciones (recomendado)».
- **L2** (2026-12-02) Explore: reuse via `RenderAccount` in `notifications/email/account.go` running the
  same layout with `{{if}}` blocks (button, preferences, code); goldens `testdata/*.html` guard S5
  (pass without `-update`). Lambda code may live in `cmd/` or under `features/notifications/...`
  (archguard forbids other features importing notifications; no literal `"code"` in feature files;
  no `deploy`/`worker`/`outbox` path segments). No Lambda build/infra precedent (postconfirmation
  unprovisioned). Notification HTML ~14k chars vs Cognito ~20k message limit (unverified): add a size
  test. Copy for 5 of 6 events did not exist → S8 drafted.
- **L3** (2026-12-02) T2 worker: `RenderAccount` + `AccountEmails` (5 kinds, S8 verbatim), optional
  code/note/button/preferences blocks in the shared layout; notification goldens untouched (verified),
  `make gate-arch` pass; HTML 12.7–12.8k chars. Tone brand purple, seal «@» («+» invitation).
  Previews /tmp/pf-account-emails/*.html (placeholder postal address; the Lambda gets the real one).
- **L4** (2026-12-02) User approved the previews (copy, «@»/«+» seal, design): «Ok.»
- **L5** (2026-12-02) T3: adapter + cmd + `make lambda-custommessage` (zip 3.1 MiB, arm64), tests and
  `make gate-arch` pass (stale local receipt removed by the parent). Parent fix 90c278ad: invalid config no
  longer exits at init; it starts a pass-through handler (S9: never block sign-up/reset).
- **L6** (2026-12-02) Decision (parent): Terraform owns the Lambda code (zip built by `make
  lambda-custommessage` before plan, `source_code_hash`), no CD deploy: copy changes are rare and this
  avoids widening the GitHub deploy role (bootstrap IAM). CI builds the zip and runs the tests.
- **L7** (2026-12-02) T4: `infra/modules/lambda_function` + `envs/staging/custom_message.tf` behind
  `cognito_custom_message_enabled` (default false); role logs-only on its own group; permission scoped to
  the pool ARN + account; pool gets a dynamic `lambda_config` (must plan in-place); CI builds the zip;
  README §9e. fmt/validate pass (also with the zip missing); tflint runs in CI.
- **L8** (2026-12-02) Checks: backend `make test` full suite pass; independent verify (mx6wrgx3) S1–S9
  pass (plan and staging delivery unverified, T6). Native review lineage review-5fe2cdb43d51a6d3
  approved (risk, resilience, reliability) with 7 advisory findings. Parent fix 3309ac15 for three of
  them: trigger attached through the permission (permission source_arn `userpool/*` in account+region,
  no transient AccessDenied on enable/disable), reproducible zip (no VCS stamp/build id, fixed mtime;
  two builds → same sha), corrected `main` exit comment. Open advisory follow-ups: size-guard test,
  fallback outcomes at WARN + metric alarm.
- **L9** (2026-12-02) T6: user applied (5 add, 1 in-place change); forgot-password email arrived in the inbox
  with the design. User: «Todo bien hermano: el tema es que peopleFlow no es el logo, es texto.. cuando me
  diste la propuesta pense que eso se iba a remplazar por el logo.» Chose «En todos los emails
  (recomendado)». Screenshot also showed «PeopleFlow · PeopleFlow · Ciudad de México, México» (agent gave a
  postal value that already included the brand) → S11.
- **L10** (2026-12-02) T7: PNG logos (light 6.5 KB, dark 7.7 KB) in frontend/public/brand; header `<img>`
  with alt «peopleflow»; dark swap via prefers-color-scheme/[data-ogsc] (Apple Mail, Outlook Mac/iOS/.com,
  Thunderbird), Outlook desktop light only, Gmail light only. 10 HTML goldens regenerated, each diff only
  the header line + 2 dark-mode style lines (script-checked); account HTML ~13.2k chars; notifications
  tests and gate-arch pass.
- **L11** (2026-12-03) First plan after PR #21 showed no `source_code_hash` change: `zip -FS` kept the old
  bootstrap (fixed 1980 mtime + identical 8,323,198 B size). Fix 45075a99 recreates the zip. User applied
  (API task def + Lambda code/env), redeployed the API: «listo hermano, ahora si me llega con el logo.»
