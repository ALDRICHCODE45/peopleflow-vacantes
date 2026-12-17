# Apply gate and resuming the pending application — research (2026-12-16)

User (verbatim): «3. Bueno, eso pasa seguido, y me parece que tambien amerita una investigacion sobre como se resuelve en
plataformas de todo tipo de banguardia, el proceso tiene que hacer que el usuario quiera crear su cuenta o ingrsar a su cuenta en
el caso de que ya la tenga, en mi experiencia, te lleva al proceso de postulacion, y te dice que para postular necesitas crear la
cuetna, una vez creada, te regresa directamente al proceso que dejaste pendiente para continuar, me sigues? investiga eso de todos
modos.»

## Today (path:line, frontend/src)
- Entry: features/jobs/components/public-apply-link.tsx:16-24 — recruiter sees «Las postulaciones son para cuentas de candidato».
- (a) visitor at /postular: features/candidate-applications/wizard.tsx:263 gate «Ingresa para postularte».
  - «Ingresar como candidato» → signIn("cognito", callbackUrl /postular): skips /candidato/ingresar (role creation).
  - «Crear cuenta» → /candidato/ingresar?next → candidate-entry.tsx:16 → LOGIN, not sign-up.
  - Return after login works (CandidateAuthControls.tsx:27 → candidate-entry.tsx:16; features/identity/return-to.ts:11-45 strict).
  - Return after SIGN-UP is broken: LoginScreen.tsx:55 static «Crea tu perfil»; LoginScreen.tsx:86-92 return path employers only;
    candidato/registro/page.tsx:12 no callbackUrl; SignUpForm/VerifyForm/withCallback use safeEmployerReturnPath
    (components/auth/sign-in/return-path.ts:13-16,33-36, /empresa only); VerifyForm → bare /candidato/login → dashboard. Job lost.
- (b) recruiter at /postular: wizard.tsx:264 «Ir a mi panel» + logout → /api/auth/cognito/logout?to=candidato, job lost.
  CandidateAuthControls.tsx:66-75 has «Cerrar sesión y entrar como candidato», also loses next. feedback.ts:9 «Una cuenta tiene un
  solo rol…».
- (c) no role: wizard.tsx:266 → /candidato/ingresar without next → dashboard, job lost. No CV: cv-picker.tsx:86-87 inline upload
  (good). No draft persistence.

## Evidence
- NN/g login walls (nngroup.com/articles/login-walls/): gate only where the user benefits; browse freely, log in to act.
- Baymard delayed account creation / guest checkout (baymard.com/research-articles/delayed-account-creation,
  …/make-guest-checkout-prominent): interrupting mid-flow causes abandonment. (The «35% abandon» stat is untraceable: don't cite.)
- LinkedIn Easy Apply requires account (linkedin.com/help/linkedin/answer/a507985); Indeed separate employer/job-seeker accounts.
- Welcome to the Jungle: sign-up form appears on «Postuler», Google/LinkedIn in two clicks, then follow status in your space.
- Greenhouse guest apply, optional MyGreenhouse; Ashby/Lever guest only, no status.
- Upwork/Fiverr switch roles in one account; PeopleFlow is one role per email (like Indeed) → honest «cerrar sesión y entrar como
  candidato», keeping next.
- NN/g: disabled buttons without a reason hurt; explain nearby.
- OWASP redirects cheat sheet; Clerk: configure redirects for both sign-in and sign-up; NextAuth same-origin default.
- INEGI ENDUTIH 2024: 97.2% via smartphone → expect switching to the mail app for the code (new tab: sessionStorage lost).
- LFPDPPP: privacy notice at collection; extra purposes (reuse CV) separate.

## Principles
1. Say why the account helps before asking (follow status, reuse CV).
2. Never lose the job on any auth branch (login, sign-up, verify, recover, social, onboarding, role conflict).
3. At most one screen between «account confirmed» and the application step.
4. One validator per audience: candidate next → safeReturnTo, never safeEmployerReturnPath.
5. Re-check the job on return (closed, already applied, role).
6. Explain unavailable actions; no bare disabled buttons.

## Proposed copy (México, tú)
(a) «Crea tu perfil para postularte» / «Así sigues el estado de tu postulación y reutilizas tu CV en otras vacantes. Te traemos de
vuelta aquí al terminar.» / «Crear perfil y continuar» / «Ya tengo perfil · Ingresar». Verify eyebrow «Último paso para postularte a
{puesto}». Arrival toast «Listo, {nombre}. Continúa con tu postulación.» Closed meanwhile: «Esta vacante cerró mientras creabas tu
perfil. Tu cuenta ya está lista.» + «Ver vacantes similares».
(b) «Tu sesión es de empresa» / «Para postularte necesitas una cuenta de candidato con otro correo. Una cuenta de empresa no puede
postularse a vacantes.» / «Cerrar sesión y postularme como candidato» (keeps next) / «Ir a mi panel de empresa».
(c) «Completa tu cuenta para postularte · Solo falta confirmar tu nombre; después sigues con {puesto}.» / «Completar y continuar».

## Open
- Auto sign-in after confirmSignUp (password deliberately not carried today).
- Backend guest/progressive applications (larger change).
- Pending email in sessionStorage is per tab.
