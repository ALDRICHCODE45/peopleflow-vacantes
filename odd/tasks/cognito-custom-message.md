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
- **S5** Notification email output stays byte-identical (existing design tests keep passing).
- **S6** Infra: Lambda function, permission for Cognito, `lambda_config` custom message trigger on the
  staging pool behind a switch; the pool must update in-place, never be replaced.
- **S7** Build and deploy the Lambda through the existing CI/CD (arm64), with tests per template.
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
| T3 | S1, S4, S7, S9 | worker: Lambda handler (cmd + adapter) + tests + build target | in progress | — |
| T4 | S6 | Terraform: function, permission, trigger switch | pending | — |
| T5 | S7 | CI/CD build + deploy | pending | — |
| T6 | S1, S6 | user: plan/apply, test each email in staging | pending | — |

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
