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

## Tasks

| ID | Specs | Route | Status | Commit |
|---|---|---|---|---|
| T1 | S2, S5 | explore renderer + Lambda patterns | in progress | — |
| T2 | S1–S5 | templates + renderer seam + example for the user | pending | — |
| T3 | S1, S4, S7 | Lambda handler (cmd) + tests | pending | — |
| T4 | S6 | Terraform: function, permission, trigger switch | pending | — |
| T5 | S7 | CI/CD build + deploy | pending | — |
| T6 | S1, S6 | user: plan/apply, test each email in staging | pending | — |

## Log

- **L1** (2026-12-02) User, after the stage-1 email arrived: «el tema es el diseno, se puede mejorar
  tanto como queramos?» and earlier «Si, preparalo ahora, y creo que vale la pena porque esos correos
  (cambio de contrasena, registros, etc.. ) son correos que le llegaran a los usuarios recurrentemente y
  deben tener nuestro diseno, deben verse profesional.. me sigues??». Chose plan «Etapas 1 y 2
  (recomendado)» and design «Reusar el de notificaciones (recomendado)».
