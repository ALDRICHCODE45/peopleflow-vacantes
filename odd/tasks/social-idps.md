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
| T1 Custom domain `auth.staging.peopleflow.tech` (ACM us-east-1, pool domain, Route 53 alias, `COGNITO_DOMAIN`) | S5, S8 | inline; user applies | |
| T2 Google IdP (Terraform IdP + attribute mapping, client supported IdPs, switch, `AUTH_SOCIAL_GOOGLE`); user creates the Google OAuth client | S6, S7, S8 | inline; user applies | |
| T3 PreSignUp linker Lambda (Go, TDD) + Makefile target + Terraform wiring/IAM — Risk: item 2 | S1–S3, S8 | inline + independent verify | |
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
