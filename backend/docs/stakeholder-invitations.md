# Stakeholder invitations

A company owner invites a read-only **stakeholder** or a **recruiter** with a
copyable single-use link; no email is involved. The routes, the table and the
event names keep the stakeholder name for both roles. Contract:
[`stakeholder-metrics-v1.md`](../../docs/contracts/stakeholder-metrics-v1.md) §1.3.
Roles and the gate: [company-members.md](company-members.md).

## Routes

| Route | Guard | Success |
| --- | --- | --- |
| `POST /v2/me/company/stakeholder-invitations` optional body `{"note", "role"}` | Owner; live company | 201 `{id, url_token, expires_at, created_at, note, role}` |
| `GET /v2/me/company/stakeholder-invitations` | Owner; live company | 200 `{items: [{id, created_at, created_by, expires_at, note, role}]}` |
| `DELETE /v2/me/company/stakeholder-invitations/{id}` | Owner; live company | 204 |
| `POST /v2/me/stakeholder-invitations/accept` body `{"token"}` | Any signed-in user | 200 `{company_id, member_id, role}` (the invitation's role) |

Every response is `Cache-Control: no-store`. Times are RFC 3339 UTC with
microseconds; `created_by` is the creator's user id.

- **Token.** 32 random bytes, base64url without padding, returned **once** by
  the create. The table `stakeholder_invitations` (migration `00057`) stores
  only its SHA-256. The frontend builds `/empresa/invitacion/<url_token>`.
- **Expiry and limit.** 7 days. At most 20 pending (not revoked, not used, not
  expired) per company: the 21st create returns 422 `invitation_limit_reached`.
  The create locks the company row, so two creates cannot both pass the limit.
- **Note** (audit gap D11). Optional label, column `stakeholder_invitations.note`
  (migration `00065`, nullable, `CHECK (char_length(note) BETWEEN 1 AND 80)`; its
  Down refuses while any note exists). `valueobjects.ParseInvitationNote` trims,
  applies NFC and accepts 1..80 code points without control characters; absent,
  `null`, empty or blank is `null`. No body and `{}` still create without a note.
  Invalid note (too long, control character, non-string): 400
  `validation_error` with `fields: [{field: "note", code: "invalid"}]`, nothing
  written. A body that is not one JSON object: 400 `invalid_request`; over 1 MiB:
  413 `payload_too_large`. Returned by the create and the list (`null` when
  none); never in audit metadata.
- **Role** (recruiter invitations). Column `stakeholder_invitations.role`
  (migration `00071`, `TEXT NOT NULL DEFAULT 'stakeholder'`,
  `CONSTRAINT stakeholder_invitations_role_check CHECK (role IN ('stakeholder', 'recruiter'))`;
  rows created before it are stakeholder invitations; its Down refuses while any
  recruiter invitation exists). `valueobjects.ParseInvitationRole`: absent or
  `null` is `"stakeholder"`; only the exact strings `"stakeholder"` and
  `"recruiter"` are accepted. Anything else (`"owner"` included, other case,
  padding, non-string): 400 `validation_error` with
  `fields: [{field: "role", code: "invalid"}]`, nothing written; `note` is
  checked first for content, but a non-string `role` is caught while decoding, so a body with both invalid reports
  only one of them. Returned by
  the create and the list. A recruiter who joins sees vacancies only once added
  to a vacancy team (contract
  [`vacancy-team-v1.md`](../../docs/contracts/vacancy-team-v1.md)).
- **List.** Pending invitations only, newest first, never a token.
- **Revoke.** 204 for a pending invitation (audited) and also, writing nothing,
  for an already used, expired, revoked, unknown or other-company invitation.
  A malformed id is 400 `invalid_request`.

## Accept

One transaction with `FOR UPDATE` on the invitation row; two accepts of one
token yield one member.

| Case | Answer |
| --- | --- |
| Pending token, employer account without membership | 200; membership created with the invitation's role, invitation marked used |
| Same user again while that membership exists with that role (replay) | 200 with the same body; nothing written, no audit row |
| Unknown, malformed, expired or revoked token; used by another user; membership removed since | 404 `invitation_invalid` (one code, no oracle) |
| Candidate account (checked before the token) | 403 `candidate_account` |
| Caller already belongs to a company (any company, any role) | 409 `already_company_member` |
| Missing/empty/non-string token, invalid JSON | 400 `invalid_request` |
| No or invalid bearer token | 401 `unauthenticated` |

A soft-deleted company's invitation is `invitation_invalid` too.

## Audit

`StakeholderInvitationCreated {invitation_id, expires_at, role}` (never the
note) and `StakeholderInvitationRevoked {invitation_id}` (actor: owner);
`StakeholderInvitationAccepted {invitation_id, member_user_id, role}` plus
`CompanyMemberAdded {member_user_id, role}` with the invitation's role (actor:
the new member). Each commits with its write. See [audit-capture.md](audit-capture.md).

## Code map

- `companies/application/usecases/stakeholderInvitationService.go`: token, hash,
  clock, TTL, limit, candidate check.
- `companies/infrastructure/postgres/stakeholderInvitationRepository.go` and
  `db/queries/stakeholder_invitations.sql`: transactions, locks, audit.
- `companies/infrastructure/http/stakeholderInvitationHandler.go`; routes in
  `cmd/api/router.go`.

## Tests

Run from `backend/` with `DRAFT_TEST_DATABASE_URL` set to the isolated loopback
`draft_test` database (the harness applies migrations and cleans its fixtures):

```sh
make test-integration PKG=./cmd/api RUN='^(TestStakeholderInvitations_|TestRecruiterInvitations_)'
make test-integration PKG=./db/migrations RUN='^TestMigration00071'
make test PKG='./internal/shared/httpjson/ ./internal/features/audit_events/domain/entities/ ./internal/features/companies/...'
```

`cmd/api/stakeholder_invitations_integration_test.go` covers create and list,
the pending limit, idempotent revoke, owner-only access, accept and replay,
every rejection (with invitations, members and audit unchanged) and the
concurrent accept. `cmd/api/stakeholder_invitation_note_integration_test.go`
covers the note (stored, returned by create and list, absent from audit,
every invalid form rejected without writes);
`db/migrations/migration_00065_integration_test.go` the column, its CHECK and
the guarded Down; `cmd/api/recruiter_invitation_integration_test.go` the role
(stored, returned by create and list, audited, invalid forms rejected without
writes, recruiter accept and replay, accept rejections);
`db/migrations/migration_00071_integration_test.go` the role column, its
default for existing rows, its CHECK and the guarded Down; unit tests
`invitationNote_test.go`, `invitationRole_test.go` and
`stakeholderInvitationService_test.go`.
