# Recruiter invitations by link

Owners invite recruiters with the existing stakeholder invitation link, now carrying a role. Backend here
(branch `feat/recruiter-invitations`); frontend in the peopleflow-vacantes-frontend session. Needed live for the
partners demo on 2026-12-11 (staging).

## Specs

- **S1** Create accepts an optional `role`: `"stakeholder"` | `"recruiter"`; absent or `null` → `"stakeholder"`. Any
  other value (`"owner"` included) → 400 `{ "error":"validation failed", "code":"validation_error",
  "fields":[{"field":"role","code":"invalid"}] }` and writes nothing. 201 response adds `"role"`.
- **S2** List items add `"role"`.
- **S3** Accept creates the company member with the invitation's role and answers `{ company_id, member_id, role }`;
  a replay by the same user answers the same and writes nothing. Existing errors unchanged (401 no account, 403
  `candidate_account`, 409 `already_company_member`, invalid/expired/used/revoked token).
- **S4** The `CompanyMemberAdded` audit row records the real role.
- **S5** Existing stakeholder behavior is unchanged (rows created before the migration are stakeholder invitations).
- **S6** Frontend: role picker in the invite dialog, role in the list, recruiter branch on the accept page; signup
  from an invitation link returns to it and creates only the employer account (`POST /v2/me/employer-account`), not a
  company.

## Tasks

| Task | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 Backend: migration 00071 `role`, queries/sqlc, entity, service, repository, handler, audit; tests first — Risk: item 2 | S1–S5 | inline + independent verify | `f10b136b` (one slice: 839 lines incl. tests, docs, sqlc output) |
| T2 Backend docs: contract `stakeholder-metrics-v1.md` §1.3, `backend/docs/stakeholder-invitations.md` | S1–S3 | inline | `f10b136b` |
| T3 Frontend (other session) | S6 | frontend session | |

## Log

<!-- newest decisions appended at the end -->

- **L1** (user, 2026-12-10): «Aunque es riesgoso, y de hecho es un error mio al no tenerlo en cuenta antes, si hay que
  construir la feature nueva de invitacion del reclutador.» Then: «Coordinate con la sesion del frontend (que esta en su
  propio worktree) para poder hacer trabajo en conjunto sobre esta nueva feature, tu trabajando en el backend y esa
  sesion trabajando en el frontend, por favor.» Plan approved («Aprobado, arranquen»).
- **L2** Exploration: `company_members` role CHECK already allows `recruiter` (00057); accept hardcodes stakeholder at
  repo `:149`, `:166`, handler `:198`, query `StakeholderMembershipExists`. A recruiter sees vacancies only via vacancy
  team. Bearer link risk accepted (7 days, single use, revocable, audited). Accept does not create the employer
  account; frontend uses existing `POST /v2/me/employer-account`.
- **L3** T1/T2 implemented (uncommitted). Role parsing is exact-match (`"stakeholder"`/`"recruiter"`, no trim or case
  folding); when `note` and `role` are both invalid only one of them is reported (verify: a non-string role wins over invalid note content). Audit `StakeholderInvitationCreated` and
  `StakeholderInvitationAccepted` gain `role`. Replay check compares the member role to the invitation's role. Unit
  tests, build and vet green.
- **L4** Integration run against the disposable DB: `cmd/api` invitation/stakeholder pattern 20/20, migration 00071 4/4.
  One fixture defect fixed: the recruiter accept test now calls `shReadableCompany` (the shared fixture RFC is invalid
  and `GET /me/company` rehydrates the company), as the stakeholder accept test already did.
- **L6** (user, 2026-12-10): «cambio de planes, me acaban de decir que ya reunion no es manana, vamos hacerlo tranquilos, sin prisa.»
  The partners demo is no longer on 2026-12-11; no deadline. Same scope, normal pace (full suite, review, then merge).
- **L7** Full suite (disposable DB): `make test` 140 packages ok; `make test-integration` 142 ok, 1 FAIL
  `TestRun_StartsOnlyWithValidExplicitMode` ("IDENTITY_JWT_CLIENT_ID is only supported in jwks mode"): pre-existing
  environment leak, not this change. The test sets IDENTITY_JWT_* but not IDENTITY_JWT_CLIENT_ID, which the Makefile
  sources from the developer's local env file; this diff touches no startup or identity code. Independent verify:
  S1-S5 PASS, no blockers; its notes 1-2 fixed; sqlc regeneration identical.
