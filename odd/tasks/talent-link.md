# Link to the PeopleFlow talent base

Candidate-facing link back to talento (the PeopleFlow talent base), so both sites feel like one. Agreed by the owner
with the talento session. Branch `feat/talent-link` from `main` (fa55189e).

## Specs

- **S1** (talento session, owner's decision, verbatim) «Enlace de vuelta a talento, con el texto "Deja tu CV en la base de
  talento" (o el que ustedes vean mejor), en dos lugares: la columna «Tu perfil» del footer de candidatos; la tarjeta de
  visitante del dashboard, como enlace secundario igual a «¿Eres empresa? Publica vacantes». Si les parece, también en
  la navbar de /candidatos.»
- **S2** (verbatim) «Que abra en la misma pestaña, porque la idea es que se sienta un solo sitio.»
- **S3** (verbatim) «La URL tiene que salir de una variable por entorno, por ejemplo `NEXT_PUBLIC_TALENT_URL`: staging:
  `https://talento.staging.peopleflow.tech`; prod: todavía no definido. Si la variable no está, el enlace no se
  muestra.»

## Tasks

| Task | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 Talent URL from `NEXT_PUBLIC_TALENT_URL` (validated https origin, hidden when unset/invalid), link in the candidate footer «Tu perfil», the visitor card and the /candidatos navbar; staging Amplify variable documented — Risk: item 5 (new build-time environment variable) | S1–S3 | worker, test-first | |

## Log

- **L1** (user, 2026-12-14) «Si hermano, sigamos con eso x fav.» after the talento session's request (S1–S3).
- **L2** Evidence: footer `frontend/src/components/marketing/EmployerLanding.tsx:1131-1164` (`CANDIDATE_FOOTER_COLUMNS`,
  `CANDIDATE_FOOTER_HREFS`, plain `<a>`); navbar `components/navigation/PeopleFlowNavbar.tsx:80,93`
  (`CANDIDATE_MARKETING_NAV_LINKS`, `MarketingAnchor` routes non-`#` hrefs through Next `<Link>`); visitor card
  `components/candidate-dashboard/candidate-visitor.tsx:35`; server env is `server-only` (`lib/env/server.ts`), the only
  `NEXT_PUBLIC_*` today is a feature flag. Amplify variables: `infra/envs/staging/main.tf:319`
  (`amplify_environment_variables`, non-secret; module ignores later changes, so the user sets the value on the
  Amplify branch and redeploys).
