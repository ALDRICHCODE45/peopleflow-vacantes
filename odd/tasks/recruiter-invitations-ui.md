# Recruiter invitations by link — frontend

Frontend half of `odd/tasks/recruiter-invitations.md` (backend session, branch `feat/recruiter-invitations`), task T3 / S6.
Branch `feat/recruiter-invitations-ui` from `main` (dcbc610f). Partners demo on staging 2026-12-11.

## Specs

- **S6** (shared spec, verbatim) «Frontend: role picker in the invite dialog, role in the list, recruiter branch on the
  accept page; signup from an invitation link returns to it and creates only the employer account
  (`POST /v2/me/employer-account`), not a company.»
- **S6a** Contract (backend draft, verbatim): create body `{ "note"?: string|null, "role"?: "stakeholder"|"recruiter" }`;
  «Si `role` falta o es `null`, vale `"stakeholder"`»; other values → 400 `{ "error":"validation failed",
  "code":"validation_error", "fields":[{"field":"role","code":"invalid"}] }`. 201 and list items add `"role"`. Accept
  answers `{ company_id, member_id, role }`. Errors unchanged: 401 no account, 403 `candidate_account`, 409
  `already_company_member`, invalid/expired/used token. Pending cap of 20 shared across roles.
- **S6b** Schemas work with the old and the new backend: `role` optional on create and list (stakeholder when absent),
  enum with stakeholder default on accept.
- **S6c** Before accepting the role is unknown: the invitation page uses neutral copy («Te invitaron a unirte a
  {empresa}…» o similar).
- **S6d** After accepting, a recruiter goes to `/empresa/dashboard` with a notice like «Tu acceso está listo; verás las
  vacantes cuando te asignen a una».
- **S6e** Audit labels come from metadata `role` (stakeholder when absent): «Invitó a un reclutador» / «Invitó a un
  stakeholder».
- **S6f** Signup from the link keeps the invitation through registro → verificar → login, and back on
  `/empresa/invitacion/<token>` without an account calls `POST /v2/me/employer-account` and then accept, without
  `/empresa/registro/empresa`. Fixes stakeholders too.

## Tasks

| Task | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 Role in invitations: schemas, client, actions, dialog picker, list, link warning, accept recruiter branch, audit labels — Risk: none | S6, S6a–S6e | worker (context backstop), test-first; related 410/410, typecheck, eslint green | (this commit) |
| T2 Signup from invitation link: callbackUrl through registro/verificar/login/recuperar, create employer account then accept — Risk: item 2 (auth flow) | S6, S6f | worker (context backstop), test-first + independent verify; related 508/508, typecheck, eslint green | (this commit) |

## Log

- **L1** (user, via backend session and confirmed here 2026-12-10): plan approved («Aprobado, arranquen»); scope chosen
  here: «Todo: rol + registro desde la liga».
- **L2** Exploration: invitation schemas `.strict()` in `features/stakeholder-invitations/model.ts:16-20`; signup link
  drops callbackUrl (`components/auth/LoginScreen.tsx:122`, `verify/VerifyForm.tsx:195`); recruiter can create
  vacancies (backend), so the dashboard empty state is fine.
- **L3** T1 design decisions (parent, all in `frontend/src/features/stakeholder-invitations/` unless noted):
  - `model.ts`: `INVITATION_ROLES = ["stakeholder","recruiter"]`, `InvitationRole`; `role` on create and pending schemas is
    `z.enum(INVITATION_ROLES).nullable().optional()` (no default, so types and fixtures stay); helper
    `invitationRole(x) => x.role ?? "stakeholder"`; accept schema `role: z.enum(INVITATION_ROLES).optional().default("stakeholder")`;
    `AcceptInvitationResult` ok adds `role`. Role labels: «Stakeholder» / «Reclutador».
  - `client.ts`/`actions.ts`: create action input `{ note?, role? }`; an unknown role → `invalid_request` without calling
    the API; the request body carries `role` only for `"recruiter"` (stakeholder sends what it sends today: no body, or
    `{note}`), so the old backend keeps working. Accept action returns `role`.
  - `create-invitation-dialog.tsx`: a `ChoiceList` (`@/components/ui/choice-list`, single) with legend «Rol» above the
    note, default `stakeholder`; options «Stakeholder» — «Ve Métricas y los documentos de las vacantes en solo lectura.»
    and «Reclutador» — «Crea vacantes y trabaja las que le asignes.» `onSubmit({ role, note })`; the card always calls
    the action with `role` (and `note` when filled).
  - `invitations-card.tsx`: title «Invitar por enlace»; description «Invita a reclutadores, que trabajan las vacantes
    que les asignes, o a stakeholders, que ven Métricas y los documentos de las vacantes en solo lectura.»; empty state
    «Aún no invitas a nadie» / «Crea un enlace para un reclutador o un stakeholder y envíaselo.» (same condition as
    today); a «Rol» column with a Badge; revoke aria-label and confirm title name the role («Revocar invitación de
    reclutador del …», «¿Revocar la invitación de reclutador del …?»); footer drops the stakeholder-only sentence
    («Quitar a alguien se hace desde «Acciones» en la lista de miembros.»). Keep `data-pf-stakeholder-invitations` and
    the component/action names (no renames).
  - `invite-link-dialog.tsx`: `role` prop; recruiter warning «Quien use este enlace se unirá como reclutador: podrá
    crear vacantes y verá los candidatos de las vacantes a las que lo asignes.»; stakeholder text unchanged.
  - `accept-page.tsx`: NoSession neutral — «Te invitaron a unirte a una empresa en PeopleFlow» / «Inicia sesión o crea
    una cuenta de empresa para aceptar. Al terminar volverás aquí y la invitación se confirmará sola.»; joined outcome
    for `state.role === "recruiter"`: «Te uniste a {empresa}» / «Tu acceso está listo; verás las vacantes cuando te
    asignen a una.» with «Ir al dashboard» → `/empresa/dashboard`; default card «Para unirte a una empresa necesitas el
    enlace que te envió la persona dueña de la cuenta.»
  - `features/audit-log/model.ts`: `eventLabel(type, metadata?)` returns «Invitó a un reclutador» / «Aceptó una
    invitación de reclutador» when `metadata.role === "recruiter"` for the Created/Accepted events; callers in
    `audit-cards.tsx`, `audit-columns.tsx`, `audit-detail.tsx` pass `event.metadata`.
  - Update `features/employer-team/team-workspace.test.tsx` headings accordingly.
- **L4** (backend, 2026-12-10) `POST /v2/me/employer-account`: strict body `{"full_name"}` (required, same name rule as
  candidate-account); requireAuth, no role gate; response like `GET /v2/me` `{role, user}`; same subject with a recruiter
  account → 200 with the existing account, nothing written; candidate account → 409 `account_exists`; 422
  `email_not_verified`; 503 `identity_unavailable`. Creates only the user row (audit `EmployerAccountCreated`).
- **L5** T2 design decisions (parent, from exploration; paths under `frontend/src/`):
  - Return path: move `employerReturnPath` (`components/auth/EmployerAuthControls.tsx:20-23`) to a shared
    `components/auth/sign-in/return-path.ts` plus a `null`-on-unsafe variant and `withCallback(path, cb)`. The registro,
    verificar and login pages read `searchParams` (props, not `useSearchParams`), validate once and pass `callbackUrl?` to
    `LoginScreen` (sign-up footer link), `SignUpForm` (auto-confirm → login, → verify, email-taken login link) and
    `VerifyForm` (→ login, «Cambiar correo», «Volver a ingresar»). On login, the signed-in «Ir a mi panel» uses the
    callback when present. Login keeps validating on its own. Never echo a raw parameter.
  - With an invitation callback, the registro header must not say «Registra tu empresa · Paso 1 de 3»: use «Crea tu
    cuenta» / «Después volverás a tu invitación.» (minimal copy, invitee only).
  - Token in auth URLs: `middleware.ts` adds the same `Referrer-Policy: no-referrer` + `no-store` it sets for
    `/empresa/invitacion*` to `/empresa/login`, `/empresa/registro`, `/empresa/verificar` (headers only).
  - New server action `acceptInvitationAsNewEmployerAction(invitationToken, fullName)` in
    `features/stakeholder-invitations/actions.ts`: validate the name with the existing rule, call the existing
    employer-account client (`features/identity/employer-account-client.ts`), continue on 200/201, then run the existing
    accept logic. Mapping: 409 `account_exists` → `candidate_account`; 422 `email_not_verified` → `cuenta-no-lista`
    outcome; 503/network → retryable `no_response`; invalid name → no API call, a name form.
  - `accept-page.tsx`: when `identity.result.data.role === null`, call the new action with `identity.name` when valid,
    otherwise show a «Nombre completo» form first; never via `/empresa/registro/empresa`. Do not add role to the effect
    deps (a refresh must not re-run accept); refresh identity/membership after success.
  - Tests: Vitest for return-path, pages/forms carrying callbackUrl, middleware headers, the new action and accept page
    branches. No e2e (the Playwright fixture has no invitation endpoint) — note as a gap.
- **L6** (user, via backend 2026-12-10 17:57): the partners meeting is no longer tomorrow; same scope, no rush and no
  shortcuts (full tests, review, then merge). Backend independent verify PASS S1–S5.
- **L7** T2 also closes invitee gaps (user: «sin prisa y sin atajos»): verify eyebrow «Acceso empresas», registro tab
  title «Crea tu cuenta» (generateMetadata), password reset (`/empresa/recuperar`) carries the callback and gets the same
  no-referrer/no-store headers. Gap kept: no e2e (fixture has no invitation endpoint). Slice boundary: T1 073b055c
  (~420 lines), T2 its own commit (auth, item 2).
- **L8** Independent verify of T2 (8aab3263): S6 signup part PASS, S6f PASS; related 508/508, typecheck 0, eslint 0.
  Low follow-ups: (1) if the account is created but accept then fails, the client identity stays «no account» until a
  reload; (2) account 409 `email_in_use` shows a retry that cannot help; (3) «Ir a mi panel» label when the callback is
  an invitation; (4) a 401 from the account API shows the sign-in card (pre-existing behavior). Not run: e2e, Node 22.
- **L9** Full suite on 8aab3263: 730 files passed, 1 skipped; 13852 tests passed, 2 skipped; `pnpm lint` exit 0 (13
  pre-existing warnings, none in changed files: eslint on the branch's changed files is clean). Ready for PR.
