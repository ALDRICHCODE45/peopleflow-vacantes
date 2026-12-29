# Client approval v1 (delivery 1: approval by link)

Status: **agreed (2026-12-24)**. Feature document: `odd/tasks/client-approval.md` (S1–S9).
Architecture: `docs/architecture/procesos-portal-y-automatizaciones.md` §3.2–§3.4, §6, §7.
Design: `design/client-approval/`. Style follows `notifications-v2.md` and `vacancy-checklist-v1.md`.
Every `path:line` is under `backend/` at the base of `origin/main` unless noted.
Next migration: **00075** (last is `00074_companies_logo_media.sql`).

## Purpose

Let an agency send candidates to a client for approval; the client answers from a phone without a
password; on approval the candidate advances automatically and the move can be undone. Delivery 1 is
the smallest slice that proves the loop end to end: send, view, answer, advance, undo. No rules
engine, no work items, no events infrastructure.

## One-screen summary

| Area | Decision |
|------|----------|
| Access | Link by email, no password; GET never consumes the link; session cookie for the portal (S1, S2, D2) |
| Answer window | 10-minute `effective_at` delay; answers given together produce one recruiter notice (S2a, §2.1) |
| First answer wins | With several contacts, the first decision on a submission counts (S4) |
| Stage on send | All-or-nothing: candidates move to a chosen stage at send time, or the whole batch fails (S2c, S3) |
| Auto-advance | On approval the candidate moves to the next stage, never into Placement; delivery counts (D1, §7) |
| Undo | A system move can be undone if nothing changed after it (§3.7 point 6) |
| Checklist snapshot | Criteria and recruiter-chosen notes frozen at send time; evaluation in the frontend (§7.1) |
| CV as pages | PDF pages with pdf.js, already in the frontend; DOCX as download only. See §7 |
| Emails | Six templates (§8); at most two reminders; client emails never name a candidate (S5) |
| Privacy gate | `CLIENT_SUBMISSIONS_ENABLED` env switch; disabled in production until legal review (§4) |
| System actor | New `actor_kind = 'system'` in stage history; LEFT JOIN replaces INNER JOIN on users; undo is a backward `move`, not `recovery` |
| Audit | `actor_type = 'client_contact'` added to `audit_events` CHECK (§6) |

## Decisions

| # | Source | Decision |
|---|--------|----------|
| D1 | S1, §7 | On approval the candidate advances to the next progression stage. Never into Placement (DEL-4). If the move fails (vacancy paused, candidate already moved, stage removed), the approval is stored and the recruiter sees the reason. |
| D2 | S1, §3.3 | Portal access via single-use link → cookie session. GET renders the entry page without consuming the link; POST on "Enter" consumes it. Expired links offer renewal to the registered email, responding identically whether the contact exists or not. |
| D3 | S2a | A decision is stored immediately. `effective_at = decided_at + 10 min`. The system move and recruiter notification fire at `effective_at`. Only the deciding contact can change the answer; changing resets `effective_at`. After `effective_at` the answer is final. Withdraw is allowed before `effective_at`. |
| D4 | S2b | A client can send a question (`submission_messages`) without deciding, leaving the submission open. |
| D5 | S2c, S3 | Sending is **all-or-nothing**: every candidate’s move is validated; if any fails, nothing is written. Without an explicit `target_stage_id`, each advances to their own next stage; whoever is already in a column with purpose `client_approval` stays there, because it is where they wait for the answer. |
| D6 | S4 | First contact to decide wins. Others see who answered. A second decision on the same submission is refused with 409. |
| D7 | S2a, S5 | A recruiter notice fires when a batch has effective decisions not yet notified and no other decision is still inside its window. Later answers produce later notices. At most two client reminders per recipient. |
| D8 | S5 | Client emails never contain candidate names. Names are visible only inside the portal. |
| D9 | S6 | After answering, the client taps available interview days and may add a note (`availability_days` and `client_note` on the batch, one of each for the whole group). |
| D10 | §4 | `consent_basis` (`candidate_informed` or `explicit_consent`) is mandatory. A server-side `CLIENT_SUBMISSIONS_ENABLED` switch keeps sending disabled in production until legal review. |
| D11 | S9, §5 | Code lives in `backend/internal/features/submissions/` (send, withdraw, frozen disclosure) and `backend/internal/features/submissions/clientportal/` (portal routes). `archguard` rules added in first PR. |

## Sections

1. [Data model](#1-data-model)
2. [State machine and 10-minute window](#2-state-machine-and-10-minute-window)
3. [Stage on send](#3-stage-on-send)
4. [Advance on approval and undo](#4-advance-on-approval-and-undo)
5. [Employer endpoints](#5-employer-endpoints)
6. [Portal endpoints and security](#6-portal-endpoints-and-security)
7. [Checklist snapshot and CV](#7-checklist-snapshot-and-cv)
8. [Emails and reminders](#8-emails-and-reminders)
9. [Privacy gate](#9-privacy-gate)
10. [Audit events](#10-audit-events)
11. [Acceptance tests](#11-acceptance-tests)
12. [Open product questions](#12-open-product-questions)

---

## 1. Data model

Every query is scoped by company, directly or through its parent row. Migrations start at **00075**; each task adds its own.

### 1.1 Clients and contacts

```text
clients             requester_id PK → job_draft_requesters   -- extends the existing catalog (§3.2)
                    company_id   UUID NOT NULL FK companies
                    created_at   TIMESTAMPTZ NOT NULL

client_contacts     id UUID PK
                    company_id  UUID NOT NULL FK companies
                    client_id   UUID NOT NULL FK clients(requester_id)
                    full_name   TEXT NOT NULL CHECK (1..120)
                    email       TEXT NOT NULL CHECK (1..320)
                    email_normalized TEXT NOT NULL  -- lower(btrim(email)), like company_candidates (00036:27-30)
                    phone       TEXT NULL CHECK (1..30)
                    can_decide  BOOLEAN NOT NULL DEFAULT true
                    disabled_at TIMESTAMPTZ NULL
                    reminder_unsubscribed_at TIMESTAMPTZ NULL
                    created_at  TIMESTAMPTZ NOT NULL
                    UNIQUE (client_id, email_normalized) WHERE disabled_at IS NULL
```

`job_draft_requesters` already exists (`00012`, `00058`). `clients.requester_id` is a FK to it.
The `clients` row is **created lazily** with the first contact; there is no `POST /clients`.
The requester’s `kind` (`internal_area` / `client`) lives in `job_draft_requesters`; `clients`
does not duplicate it. There are no per-client settings in v1.

### 1.2 Access links and sessions

```text
client_access_links    id UUID PK
                       contact_id    UUID NOT NULL FK client_contacts
                       token_sha256  BYTEA NOT NULL UNIQUE CHECK (octet_length = 32)
                       purpose       TEXT NOT NULL CHECK ('submission_batch')
                       batch_id      UUID NOT NULL   -- (batch_id, contact_id) FK client_batch_recipients: only recipients get links
                       expires_at    TIMESTAMPTZ NOT NULL
                       consumed_at   TIMESTAMPTZ NULL   -- POST "Enter", not GET
                       revoked_at    TIMESTAMPTZ NULL
                       created_at    TIMESTAMPTZ NOT NULL
                       CHECK (consumed_at IS NULL OR revoked_at IS NULL)

client_portal_sessions id UUID PK
                       contact_id    UUID NOT NULL FK client_contacts
                       link_id       UUID NOT NULL FK client_access_links
                       token_sha256  BYTEA NOT NULL UNIQUE CHECK (octet_length = 32)
                       expires_at    TIMESTAMPTZ NOT NULL  -- absolute: created_at + 90 days
                       last_seen_at  TIMESTAMPTZ NOT NULL
                       idle_deadline TIMESTAMPTZ NOT NULL  -- last_seen_at + 30 days
                       revoked_at    TIMESTAMPTZ NULL
                       created_at    TIMESTAMPTZ NOT NULL
```

`client_email_deliveries` (migration 00081) holds one row per email to a contact: `id` (also the Message-ID), `company_id`,
`(batch_id, contact_id)` FK `client_batch_recipients`, `kind` (`invitation`, `reminder`, `renewal`, `reply`), `dedupe_key` UNIQUE,
`status` (`pending`, `sent`, `skipped`, `failed`), `skip_reason`, `due_at`, `lease_until`, `attempts`. `notification_email_deliveries`
cannot carry them: it belongs to `users` and a contact is not one. Neither the address nor the link is stored; the link is created
while the email is written, so each email has its own.

Token format: 32 random bytes → base64url (no padding); SHA-256 stored. Same pattern as
stakeholder invitations (`00057:18-20`) and psychometric links (`00050:22`).
Link expiry: **14 days** (the due date is often a week away). Session: **30-day idle**,
**90-day absolute**. Every request checks again that the contact is active and its
company is live and active, so disabling a contact cuts its links and sessions at once without a second write.

The token is set as an `HttpOnly` cookie by the entry route handler (same pattern as
`frontend/src/app/(public)/evaluacion/[token]/route.ts:14-19`): the GET redirects and sets
the cookie; the POST on the entry page reads the cookie and creates the session. The raw
token never appears in a response body or query string.

### 1.3 Batches and submissions

```text
client_batches       id UUID PK      -- client-generated (UUID v7)
                     company_id      UUID NOT NULL FK companies
                     vacancy_id      UUID NOT NULL FK job_drafts(id)
                     client_id       UUID NOT NULL FK clients(requester_id)
                     message         TEXT NOT NULL CHECK (1..2000)
                     due_at          TIMESTAMPTZ NULL
                     availability_days DATE[] NULL  -- set by the client after approving, for the whole group
                     client_note     TEXT NULL CHECK (1..500)  -- «¿Algo más?», about the whole group
                     content_hash    BYTEA NOT NULL CHECK (octet_length = 32)  -- SHA-256 of the normalized request
                     notice_seq      INTEGER NOT NULL DEFAULT 0  -- recruiter notices already sent (§2.1)
                     sent_by         UUID NOT NULL FK users(id)
                     sent_at         TIMESTAMPTZ NOT NULL
                     created_at      TIMESTAMPTZ NOT NULL

client_batch_recipients  batch_id UUID FK client_batches, contact_id UUID FK client_contacts
                         PK (batch_id, contact_id)
                         first_viewed_at    TIMESTAMPTZ NULL
                         reminders_sent     INTEGER NOT NULL DEFAULT 0 CHECK (0..2)
                         last_reminded_at   TIMESTAMPTZ NULL

client_submissions   id UUID PK
                     company_id        UUID NOT NULL FK companies
                     vacancy_id        UUID NOT NULL FK job_drafts(id)
                     client_id         UUID NOT NULL FK clients(requester_id)
                     participation_id  UUID NOT NULL FK process_participations(id)
                     batch_id          UUID NOT NULL FK client_batches(id)
                     purpose           TEXT NOT NULL CHECK ('approval')
                     status            TEXT NOT NULL CHECK ('sent','approved','rejected','withdrawn')
                     disclosed         JSONB NOT NULL  -- frozen typed VALUES shown to the client (§7)
                     checklist_snapshot JSONB NULL      -- frozen checklist results (§7)
                     cv_source         TEXT NULL CHECK ('candidate','company')  -- which table cv_version_ref points to
                     cv_version_ref    UUID NULL        -- candidate_cv_versions or company_candidate_cvs; NULL iff cv_source is NULL
                     recruiter_note    TEXT NULL CHECK (1..2000)
                     consent_basis     TEXT NOT NULL CHECK ('candidate_informed','explicit_consent')
                     position          INTEGER NOT NULL DEFAULT 0  -- the recruiter's order, which the client sees
                     sent_from_stage   UUID NOT NULL   -- stage BEFORE the send-time move
                     awaiting_stage_id UUID NOT NULL   -- stage AFTER the send-time move
                     decided_by_contact UUID NULL FK client_contacts(id)
                     decided_at        TIMESTAMPTZ NULL
                     effective_at      TIMESTAMPTZ NULL -- decided_at + 10 min
                     decision_reason_code TEXT NULL CHECK
                       ('lacks_experience','wrong_profile','location_availability',
                        'already_have_someone','other')
                     decision_comment  TEXT NULL CHECK (1..500)
                     outcome           JSONB NULL -- written by the poller at effective_at
                     notified_at       TIMESTAMPTZ NULL -- included in a recruiter notice (§2.1)
                     version           BIGINT NOT NULL DEFAULT 1 CHECK (version > 0)
                     created_at, updated_at TIMESTAMPTZ
                     UNIQUE (participation_id, client_id, purpose) WHERE status = 'sent'

client_submission_views   submission_id FK, contact_id FK, viewed_at TIMESTAMPTZ
                          PK (submission_id, contact_id)

client_submission_messages id UUID PK
                           submission_id UUID NOT NULL FK client_submissions
                           author_kind   TEXT NOT NULL CHECK ('client_contact','recruiter')
                           author_id     UUID NOT NULL  -- contact or user id (no FK, like audit)
                           body          TEXT NOT NULL CHECK (1..2000)
                           created_at    TIMESTAMPTZ NOT NULL
```

The `UNIQUE` partial index enforces one open submission per participation, client and purpose.
`sent_from_stage` records where the candidate was before the send-time move.
`awaiting_stage_id` records where the candidate landed after the send-time move; the poller
checks the candidate is still there before advancing (§4).
`disclosed` stores the frozen typed values shown to the client—not a field allowlist—so later
profile edits do not change what was sent. No CV copy (DOC-8); only `cv_version_ref`.
`decision_reason_code` uses the closed enum from the design (`REASONS` in `views.js`).
`consent_basis`: see §9 for the corrected values.

**Retention**: submissions are the record of a personal-data transfer (LFPDPPP art. 24); they
live as long as their participation. Only `client_access_links` and `client_portal_sessions`
are purged: **30 days** after they expire or are revoked (a link, once no session points to it). Emails are purged after 180 days.

## 2. State machine and 10-minute window

```text
[*] ── send ──▶ sent ── client approves ──▶ approved
                  ├── client rejects  ──▶ rejected
                  └── recruiter withdraws ▶ withdrawn
                  approved / rejected / withdrawn ─▶ [*]
```

Withdraw is allowed from `sent`, and from `approved`/`rejected` while `now() < effective_at`.

### What is stored at once

1. The client taps approve/reject. In the **same transaction**: `status` → `approved`/`rejected`,
   `decided_by_contact`, `decided_at = now()`, `effective_at = decided_at + interval '10 minutes'`,
   `version` incremented. An audit event is written.
2. No stage move or recruiter notification happens yet.

### What waits for `effective_at`

A **poller** (same `SKIP LOCKED` pattern as `notifications/fanout/loop.go:17-86`) runs every
**5 seconds** in every instance. It claims one submission per iteration:

```sql
SELECT id FROM client_submissions
 WHERE effective_at <= now() AND status IN ('approved','rejected') AND outcome IS NULL
 ORDER BY effective_at, id
 FOR UPDATE SKIP LOCKED LIMIT 1
```

Inside the same transaction:

- **Approved**: attempt to move the candidate to the next stage (§4). Write `outcome`:
  `{"moved":true,"to_stage":"..."}` or `{"moved":false,"reason":"..."}` (§4).
- **Rejected**: no pipeline action (PIPE-12: the client rejection does not discard). Write
  `outcome: {"moved":false,"reason":"rejected"}`.
- The recruiter notice is a **separate step** of the same loop (§2.1), not a side effect of the claim: a withdrawal can close the
  last open window without any submission left to claim.

### 2.1 Recruiter notice timing

Rule (D7): when a batch has effective decisions (`outcome IS NOT NULL AND notified_at IS NULL`)
**and** no other decision in the batch is still inside its window (`effective_at > now()`), send
one notice covering them. If a later answer arrives (second contact, or changed answer that reset
the window), it produces a later notice once its own window closes. Dedupe key:
`client_result:{batch_id}:{notice_seq}`. The step (`Effects.Notify`, every 5 s in every instance) locks the batch, stamps
`notified_at` on what it covers, increments `notice_seq` and writes `SubmissionAnswersNotified`, all in one transaction; the
notifications feature turns that event into the notice. A group that fails is retried after a minute and never holds up the others.
The notice names who made the latest answer it covers, and goes to who sent the group or, when they can no longer open the vacancy,
to its responsible. An advance undone before the notice does not change what the client said.

### Changing an answer within the window

While `now() < effective_at`, **only the contact who decided** may change their decision:
`status` toggles between `approved`/`rejected`, `decided_at` and `effective_at` are reset,
`version` incremented. After `effective_at` the answer is final; the portal shows
«Daniela ya recibió tu respuesta».

### Concurrent edge cases

| Event during window | Behavior |
|---------------------|----------|
| Recruiter withdraws before `effective_at` | `status` → `withdrawn`. Poller skips. Portal: «ya no está disponible». |
| Recruiter moves the candidate | Candidate leaves `awaiting_stage_id`. At `effective_at` the poller records `{"moved":false,"reason":"already_moved"}`. Approval stored. |
| Vacancy pauses | Nothing changes: the process goes on and the candidate advances. |
| Process finishes | Poller records `{"moved":false,"reason":"vacancy_closed"}`. Approval stored. |
| Recruiter discards the candidate | Poller records `{"moved":false,"reason":"candidate_discarded"}`. |
| Two contacts answer at once | The row lock serialises them and the first one wins. The second gets `409 already_decided`. Portal shows «ya respondió otra persona» (D6). |

## 3. Stage on send

When the recruiter sends candidates, each candidate moves to a stage at send time (D5, S3).

### Request shape

The send body includes an optional `target_stage_id`. When omitted, each candidate already in a
`client_approval` column stays there, and the others advance to
the stage after its own current stage. When present, the explicit target must be valid for **all**
candidates. Staying in the current stage is expressed by passing the current stage id explicitly.

Each candidate is validated independently using `ValidateMove` (`board/movement.go:280-303`):

- Next stage or go back: **allowed**.
- Stay (`target = current`): **allowed**, but no move is written. `ValidateMove` refuses equal stages, so the service skips it.
- Skip a required stage (`target > current + 1`): **blocked** with `ErrStageSkip` (PIPE-11).
- Into Placement: **blocked** (D1, DEL-4).

### Failure behavior: all-or-nothing

The recruiter’s message addresses the group («ya hablé con los tres»), so silently leaving one
candidate out is worse than an error before anything is sent. If **any** candidate fails
validation, the entire send is rejected with `422`, returning one `{participation_id, reason}`
per failing candidate. Nothing is written. The recruiter resolves the issues and retries.

### What happens at send time

**All in one transaction**:

1. Validate every candidate’s move. On any failure → abort.
2. Create the `client_batches` and `client_batch_recipients` rows.
3. For each candidate:
   a. Record `sent_from_stage` = current stage.
   b. Unless it stays, move the candidate via the board store (`store.go:342`), `actor_kind = 'recruiter'`,
      `event_kind = 'move'`. Record `awaiting_stage_id` = the target.
   c. Create the `client_submissions` row with frozen `disclosed` and `checklist_snapshot` (§7).
4. Create the client emails (C1) in the same transaction (§8).
5. Record the `SubmissionSent` audit event.

## 4. Advance on approval and undo

### Advance

At `effective_at`, if `status = 'approved'`, the poller attempts a **system move**:

- **Target** = the progression stage immediately after `awaiting_stage_id`.
- The candidate must still be in `awaiting_stage_id`; otherwise record
  `{"moved":false,"reason":"already_moved"}`.
- **Never into Placement** (D1, DEL-4). If the next stage is Placement, record
  `{"moved":false,"reason":"next_is_placement"}` and notify the recruiter.
- If the advance reaches the delivery cutoff stage, that counts as delivery (DEL-1).
- **Never block the client's answer**: if the move fails for any reason, the approval is kept.

### System actor in stage history

The `participation_stage_history` insert uses:

```text
actor_kind = 'system', actor_id = NULL, event_kind = 'move'
```

The system actor only needs `move` (not `recovery`; that means leaving `Descartados`).

**Migration 00080** adds `'system'` to `actor_kind`, lets `actor_id` be null exactly for it, and allows it only two kinds of row:
`move` without hire or departure, and the `substate` row that clears a substage when the candidate leaves its stage. The board
history answers it as `{"kind":"system","id":null,"full_name":"Sistema"}`.

The system does not enter through the recruiter's door: `board.Store.MutateAsSystem` takes the same locks in the same order
(vacancy, process, participation) without authorizing a person. A request without a user still goes through `Mutate`, which
refuses it. The step reads which answers are due without a lock and looks again once it holds the vacancy, so it can never
deadlock with a withdrawal.

`outcome` is `{"moved":true,"from_stage_id","to_stage_id","history_id"}`, or `{"moved":false,"reason"}` with `rejected`,
`already_moved`, `candidate_discarded`, `next_is_placement`, `vacancy_closed`, `manual` or `undone`. A batch with
`auto_advance = false` (T12, S13b) produces `{"moved":false,"reason":"manual"}` instead of moving the candidate: no history
row, no advance audit event. The notice to the recruiter is unchanged. Undo of a `manual` outcome is refused
(`undo_not_possible`). A **paused** vacancy still advances its candidates: pausing stops new applications, not the process,
and the recruiter can move cards too. Only a finished process stops it. An answer that fails is retried after a minute
and never holds up the others.

### Undo

A system move can be undone by the recruiter if **nothing changed after it**:

1. The candidate is still in the stage the system moved them to.
2. No further history entries exist after the system move.
3. No substage change, no discard, no further move.

Undo is a normal backward **`move`** by the recruiter (not `recovery`, which means leaving
`Descartados`). The submission’s `outcome` becomes `{"moved":false,"reason":"undone"}` with both stages; a second undo
answers the same and records nothing. Undoing does **not** erase a delivery that was recorded
when the advance reached the cutoff stage (DEL-2). If conditions are not met, `409 undo_not_possible`.

## 5. Employer endpoints

All under `/v2/me/company/…`, behind `NoStore, requireAuth, requireRecruiter` (owner and recruiter). **A stakeholder gets `403`
on every route, also on reads**: contacts and submissions are personal data, and that role already has no access to the board
or the requester catalog (`cmd/api/stakeholder_gate_integration_test.go`). Submission routes also require the vacancy team.
Every write checks again, inside its transaction, that the user is live, the company is active and the membership still allows
it. `404` for a foreign company, client or vacancy.

### 5.1 Clients and contacts

The `clients` row is created lazily when the first contact is added. There is no `POST /clients`.

| Method | Path | Body | Response | Permission |
|--------|------|------|----------|------------|
| GET | `…/clients` | — | `200 {items, next_cursor}` | owner, recruiter |
| GET | `…/clients/{id}` | — | `200 Client` | owner, recruiter |
| GET | `…/clients/{id}/contacts` | — | `200 {items}` | owner, recruiter |
| POST | `…/clients/{id}/contacts` | `{full_name, email, phone?, can_decide}` | `201 Contact` | owner, recruiter |
| PUT | `…/clients/{id}/contacts/{cid}` | `{full_name, phone?, can_decide}` | `200 Contact` | owner, recruiter |
| DELETE | `…/clients/{id}/contacts/{cid}` | — | `204` (soft: sets `disabled_at`) | owner, recruiter |

The contact list, and only the list, also says `email_bounced` (the address is in `email_suppressions`) and `reminders_off`.

Email is immutable after creation (create a new contact instead). Disabling cuts portal access at once (§6.4).

### 5.2 Submissions (send, withdraw, reply)

| Method | Path | Body | Response | Permission |
|--------|------|------|----------|------------|
| POST | `…/job-drafts/{id}/submissions` | `SendBatch` (below) | `201 Batch` | vacancy team |
| GET | `…/job-drafts/{id}/submissions` | — | `200 {items: [Submission], client: {id, kind, name}\|null, sending_enabled}` | vacancy team |
| GET | `…/job-drafts/{id}/submissions/preview?participation_id=…` | — | `200 {items: [{participation_id, disclosed, has_cv}]}`: what a send would freeze if everything were shared, read through the same code. 1 to 50 ids; the ones that cannot be sent are left out. Writes nothing | vacancy team |
| GET | `…/job-drafts/{id}/submissions/{sid}` | — | `200 Submission` | vacancy team |
| POST | `…/job-drafts/{id}/submissions/{sid}/withdraw` | — | `200 Submission` | vacancy team |
| POST | `…/job-drafts/{id}/submissions/{sid}/undo-advance` | — | `200 Submission` | vacancy team |
| GET | `…/job-drafts/{id}/submissions/{sid}/messages` | — | `200 {items: [Message]}` | vacancy team |
| POST | `…/job-drafts/{id}/submissions/{sid}/messages` | `{body}` | `201 Message` | vacancy team |

```jsonc
// SendBatch
{ "batch_id": "uuid", "client_id": "uuid", "contact_ids": ["uuid"], "message": "…", "due_at": null,
  "target_stage_id": null, "consent_basis": "candidate_informed",
  "share": { "cv": true, "salary": false, "contact": false },
  "auto_advance": true,                                         // optional, absent means true (T12, S13b)
  "candidates": [ { "participation_id": "uuid", "recruiter_note": "…", "checklist": [ { "id": "uuid", "result": "met", "share_note": false } ] | null,
                    "can_start": "in 2 weeks" | null,                       // typed by the recruiter, 1..60
                    "expected_salary": { "amount": 3200000, "currency": "MXN", "period": "monthly" } | null } ] }  // cents
```

**The request never carries candidate data.** `share` says what to show; the server reads the values from its own records in the
send transaction and freezes them in `disclosed`. What is not shared, or not known, has no key in the row. Three things do come
from the recruiter, because they learned them by talking to the person and no recruiter-side record holds them: the note,
`can_start` and `expected_salary` (dropped when `share.salary` is false). `share.salary = true` requires at least one
`expected_salary`. Checklist items name a criterion; its label, importance and note are always the vacancy's own (§7).

```jsonc
// 201
{ "batch_id": "uuid", "submissions": [ { "id": "uuid", "participation_id": "uuid", "status": "sent",
                                         "sent_from_stage_id": "uuid", "awaiting_stage_id": "uuid" } ] }
```

Reasons in `send_validation_failed` (`data.items: [{participation_id, reason}]`, every failing candidate at once): `not_found`,
`discarded`, `submission_open` (already with this client), `stage_skip`, `placement`, `invalid_stage`, `checklist_changed`,
`own_contact` (an active chosen contact has the same address as this candidate; S12).

`POST …/submissions` is idempotent on `batch_id` (client-generated, carried in the body;
`409 batch_exists` if the id was used with other content, or anywhere else). `client_batches.content_hash` tells a retry from a reuse.
The send is **all-or-nothing**: if any candidate fails validation the whole batch is rejected (§3).

The list returns the latest 500, newest first, without `disclosed`, the checklist or the note. Each item carries the candidate
name, who sent it and when, due date, recipients with their first view, the earliest `first_viewed_at`, who decided and why,
`effective_at`, `outcome`, `has_unanswered_messages` (the last message is the client's), and what the client said about the whole
group (`availability_days`, `client_note`). Each item also carries `auto_advance` from its batch (T12, S13b). `client` is who
asked for the vacancy; `null` means that the vacancy does not say it and nothing can be sent. A message is 1 to 2000 characters after
trimming; a withdrawn submission accepts none (`409 submission_withdrawn`). Reads work on a finished process; writes do not.

Withdraw: allowed when `status = 'sent'`, or `approved`/`rejected` while `now() < effective_at`.
Sets `withdrawn` and revokes portal access to that submission; it never moves the candidate. Otherwise
`409 withdraw_not_allowed`. A second withdrawal answers the same and records nothing.
Undo-advance: see §4; `409 undo_not_possible` if conditions not met.

### Error codes (employer)

| Status | Code | When |
|--------|------|------|
| 400 | `validation_error` | Missing/invalid fields; `fields[]` names per entry |
| 403 | `forbidden` | Stakeholder, on any route |
| 409 | `contact_email_duplicate` | An active contact of this client already has that email |
| 404 | — | Foreign vacancy, client, participation or submission |
| 409 | `withdraw_not_allowed` | The answer already took effect |
| 409 | `submission_withdrawn` | Message on a withdrawn submission |
| 409 | `batch_exists` | Duplicate `batch_id` with different content |
| 409 | `undo_not_possible` | Candidate moved or substage changed since system advance |
| 422 | `send_validation_failed` | One or more candidates failed; `data.items:[{participation_id,reason}]` |
| 409 | `vacancy_not_published` | Vacancy has no process |
| 409 | `process_finished` | The process is finished; `data.lifecycle` as on the board |
| 409 | `team_access_ended` | The recruiter left the vacancy's team |
| 422 | `submissions_disabled` | `CLIENT_SUBMISSIONS_ENABLED` is off (§9) |

## 6. Portal endpoints and security

All under `/v2/portal/…`. Own middleware group; a portal session never works on employer routes and
vice versa (§3.3). Every response: `Cache-Control: no-store`, `Referrer-Policy: no-referrer`,
`X-Robots-Tag: noindex`. A foreign resource returns `404`, never `403`.

### 6.1 Token and session flow

Follows the assessment precedent (`frontend/src/app/(public)/evaluacion/[token]/route.ts:14-19`):

1. Email link: `{APP_BASE_URL}/portal/{token}` (a Next route handler, not a backend path).
2. The **frontend route handler** validates the token shape, sets `pf_portal` as an `HttpOnly`,
   `Secure`, `SameSite=Lax`, `Path=/portal` cookie, and redirects to `/portal`. The raw token
   never appears in a response body. The redirect sets `no-store` and `no-referrer`.
3. **The browser never calls the backend, and the backend never sets a cookie.** Next server code sends the link token in
   `X-PF-Portal-Link` and the session token in `X-PF-Portal-Session`; both are read only from headers, never from a path, query
   or body. `POST /v2/portal/entry` answers the session token once, to the Next server, which stores it as `pf_portal_session`
   (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/portal`) and drops `pf_portal`. No response to the browser carries either token.
4. The same-origin check (`frontend/src/lib/http/same-origin.ts:12-21`) guards every portal write in the Next server (CSRF).
5. For rate limits, Next forwards `X-PF-Proxy-Secret` and `X-PF-Client-IP`, as the notification unsubscribe does.

Opening an already-consumed link with a **live session** goes straight in (the portal page detects
the session cookie). Without a session, the entry page shows the masked email and offers renewal.

Renewal accepts: (a) the expired token from the cookie, or (b) an email typed by the contact.
Same `202` response in every case; a new link is sent only if the contact is active.

### 6.2 Endpoints

A session belongs to a **contact**, not a batch: the contact sees every batch they received.

| Method | Path | Auth | Effect |
|--------|------|------|--------|
| GET | `/v2/portal/entry` | link token | Data of the entry screen, **without consuming the link**: `200 {state: "valid"\|"expired"\|"consumed", batch_id, contact_first_name, recruiter_name, agency_name, vacancy_title, count, masked_email}`. Unknown token, disabled contact, inactive company or a batch with nothing left to show: the same `404`. |
| POST | `/v2/portal/entry` | link token | Consume the link and create a session: `201 {session_token, expires_at, batch_id}`. `409 link_unavailable` when it was used, expired or revoked. |
| POST | `/v2/portal/renew` | link token, or none | With the link in its header, no body; without it, `{email}`. Always `202` with no body, whether or not there is anybody to write to. For an address, one email per active contact with it (5 at most), for their newest group. At most one every two minutes per contact: a second request waits for its turn. |
| POST | `/v2/portal/reminders/stop` | link token | `204`, also when they were already off. Any link of the contact works, also a used or expired one. `404` for an unknown one. |
| GET | `/v2/portal/batches` | session | `200 {items: [Batch]}`, newest first: `{id, vacancy_id, vacancy_title, recruiter_name, message, sent_at, due_at, total, answered, candidate_names, availability_days, client_note}`. `candidate_names`: the first three not withdrawn, in the recruiter's order, as they were sent. A batch with everything withdrawn is not listed. |
| GET | `/v2/portal/batches/{bid}/submissions` | session | `200 {batch, items: [PortalSubmission]}`, in the recruiter's order. Sets `first_viewed_at` of this recipient the first time. |
| GET | `/v2/portal/submissions/{sid}` | session | `200 PortalSubmission`. Records a view. |
| PUT | `/v2/portal/batches/{bid}/closing` | session | `{days: ["2027-01-07"], note}` → `200 Batch`. 0 to 10 different dates, today or later in `America/Mexico_City`. Replaces both. Days need an approved submission in the batch (`409 nothing_approved`); a note does not. `403` when the contact cannot decide. |
| PUT | `/v2/portal/submissions/{sid}/answer` | session | `{decision, reason_code?, comment?}` → `200 PortalSubmission`. The first contact to answer decides. The same answer again changes nothing and does not restart the window, so a retry is safe at any time. `reason_code` is required to reject; an approval carries neither reason nor comment. `403` when the contact cannot decide; `409 already_decided`, `answer_final` or `submission_withdrawn`. |
| POST | `/v2/portal/submissions/{sid}/messages` | session | `{body}` → `201 PortalSubmission`, with the message in it. Also for a contact who cannot decide. |
| GET | `/v2/portal/submissions/{sid}/cv` | session | `200` with the exact file that was sent: `inline` for PDF, `attachment` for DOCX, named after the candidate. `404` when there is none; `503 cv_storage_unavailable`. |
| GET | `/v2/portal/me` | session | `200 {contact_name, agency_name, can_decide}`. |
| POST | `/v2/portal/logout` | session | Revokes the session. `204`, also when it was already over. |

### 6.3 Portal response allowlist

`PortalSubmission` returns **only** these fields, all from the frozen `disclosed` snapshot:

| Field | Source | Conditional |
|-------|--------|-------------|
| `id` | submission id | always |
| `candidate_name` | `disclosed.full_name` | always |
| `candidate_role` | `disclosed.professional_title` (effective title, `board/movement.go:119`) | when known |
| `candidate_current_employer` | `disclosed.current_company` (company record of a manual candidate; the organic snapshot has none) | when known |
| `candidate_city` | `disclosed.location` | when known |
| `candidate_experience_years` | `disclosed.years_of_experience` | when known |
| `candidate_can_start` | `disclosed.can_start`, typed by the recruiter | when given |
| `candidate_salary` | `disclosed.salary` | only when recruiter toggled pay on |
| `candidate_phone` | `disclosed.phone` | only when recruiter toggled tel on |
| `candidate_email` | `disclosed.email` | only when recruiter toggled email on |
| `recruiter_note` | `recruiter_note` column | always |
| `checklist` | frozen `checklist_snapshot` (§7) | when included |
| `has_cv`, `cv_type` | the CV that was sent; the type tells a PDF, shown as pages, from a DOCX, downloaded | always |
| `status`, `decided_by` (name), `decided_by_me`, `decided_at`, `effective_at` | submission state | always |
| `can_change` | the reader decided and the window is open, by the server's clock | always |
| `withdrawn_at` | when it was withdrawn | withdrawn only |
| `batch_id`, `vacancy_title`, `recruiter_name` | context | always |
| `messages` | `[{author_kind, author_name, mine, body, created_at}]`, oldest first | always |

**A withdrawn submission** keeps only `id`, `batch_id`, `vacancy_title`, `recruiter_name`, `status`, `candidate_name` and
`withdrawn_at`, so the screen can say who is no longer there. Every other value is empty in the response, not hidden by the screen.

A value that is not known is `null`, and the screen hides its row: it never shows an empty label or an invented value.

**Work experience list** (`xp` in the design): neither the application snapshot nor the company record holds structured positions.
v1 hides that section; the CV covers it. If it is added later, it enters through `disclosed`.

**Never returned**: candidate id, participation id, stage names, pipeline structure, checklist
`params`, internal notes not marked for sharing, raw profile.

An integration test asserts field-by-field that the portal response contains exactly this list.

### 6.4 Security

| Concern | Rule |
|---------|------|
| Token storage | SHA-256 of 32 random bytes; raw token only in an `HttpOnly` cookie of the Next server |
| GET safety | `GET` never consumes a link; email prefetch scanners cannot waste them |
| Link expiry | **14 days** (the due date is often a week away) |
| Session | `HttpOnly`, `Secure`, `SameSite=Lax` cookie; **30-day idle**, **90-day absolute** |
| CSRF | `SameSite=Lax` + Origin check (`same-origin.ts`) + `Content-Type: application/json` |
| Rate limits | In-process per-instance, every 10 minutes: **30 unknown tokens per client address** (links or sessions), then `429` before the database is asked; **300 requests per real token**; **10 new links asked per client address**. Counting only the unknown ones keeps an office behind one address from locking itself out |
| Foreign resources | `404`, not `403` |
| Revocation | Every request re-checks the contact and the company; a disabled contact is out on its next request |
| No-store | Every response; `X-Robots-Tag: noindex` |

## 7. Checklist snapshot and CV

### Checklist

The vacancy checklist (`vacancy-checklist-v1.md`) is evaluated in the frontend today, so the send form names each criterion and
its result. The server builds the snapshot:

1. Every criterion must be in the vacancy's current checklist; otherwise that candidate fails with `checklist_changed`.
2. `result` is `met`, `not_met` or `unknown`. **A recruiter's mark wins** over the result the request carries.
3. The note is the stored mark's note, included only with `share_note: true`. The request never carries note text.
4. `{id, label, importance, result, note}` is frozen in `client_submissions.checklist_snapshot`, in the vacancy's order.

The client sees only `label`, `importance`, `result` and the recruiter-chosen `note`. The `params`
(thresholds, question ids) are never sent to the portal.

### CV

`cv_version_ref` references the CV version at send time:
- Organic candidates: `candidate_cv_versions.id` (`00022`, board item CV).
- Manual candidates: `company_candidate_cvs.id` (`00038`, `pool/cv.go:82`).

The portal serves the CV file from the existing storage adapter (`board.Storage.Open`).

**Gap: CV as pages inside the portal.** The architecture says «el CV se muestra como páginas»
(§7.1). No server-side PDF-to-image or DOCX-to-HTML renderer exists. Options:

| Option | Effort | Quality |
|--------|--------|---------|
| A. Embed PDF via `<object>` / `<iframe>` | Minimal | Poor on mobile; DOCX unsupported |
| B. Client-side pdf.js + mammoth.js | Medium | Good for PDF; DOCX lossy |
| C. Server-side rendering (pdf-to-image, docx-to-html) | High | Best; new dependency |

**v1 recommendation**: option **B**, PDF only: client-side `pdf.js` for PDF pages inside the
portal. DOCX is served as a download (no `mammoth.js`: it adds a dependency and an HTML injection
surface). `pdfjs-dist` is **already a dependency** (`frontend/package.json:46`) and draws page 1 of the candidate's
own CVs (`frontend/src/features/candidate/cvs/pdf-page.ts`); the portal extends that loader to every page. The backend serves the raw file via the existing storage adapter.

## 8. Emails and reminders

Six email/notice templates, using the existing `Mailer` port and `NOTIFICATIONS_MAILER` switch
(`notifications-v2.md` §Mailer). Client emails use a separate template namespace `client_`.

### Templates

| # | Trigger | To | Subject (Spanish, verbatim) | Once per |
|---|---------|----|-----------------------------|----------|
| C1 `invitation` | Batch sent | Each recipient | `{count} candidatos para {vacancy_title}` | batch and contact |
| C2 `reminder` | Its morning | Recipients who can decide, while somebody waits for an answer | `Te faltan {remaining} por responder` | batch, contact and number (1 or 2) |
| C3 | Batch window closed (§2.1) | Sending recruiter | `{contact} respondió por {count} candidatos de {vacancy_title}` | `client_result:{batch_id}:{notice_seq}` |
| C4 `renewal` | Asked on the entry page | The contact | `Tu enlace nuevo para {agency}` | contact and two minutes |
| C5 | Client sends a question | Sending recruiter (in-app + email via existing notification types) | `{contact} tiene una pregunta sobre {vacancy_title}` | message |
| C6 `reply` | Recruiter writes | Who wrote in that conversation, or everybody when the recruiter wrote first | `{recruiter} te respondió sobre {vacancy_title}` | message and contact |

### Rules

- **Voice**: signed by the recruiter and the agency (`From: "Daniela Ríos, Altavista Talento"` at the configured address), with the
  agency instead of the PeopleFlow logo. `Reply-To` is the recruiter's address, so that answering the email reaches a person.
- **No candidate is ever named**, and the text of a question or a reply is not in the email (D8, D14).
- **C1** is queued in the transaction of the send and carries the recruiter's message as typed.
- **C2**, at 9:00 in Mexico City: two days after the send, and the day before `due_at` (without a date, the fifth day). When both fall
  on the same day or in the wrong order only the one before `due_at` goes, and none on the day of the send. One that could not go
  within twelve hours is dropped. It carries `List-Unsubscribe` (RFC 8058).
- **C6** waits a minute, so that several messages in a row make one email.
- **Checked again when it leaves**: disabled contact or inactive company, bounced address (`email_suppressions`), nothing left to show,
  more than three days late; for a reminder also answered, reminders off, and process finished. The row keeps the reason.
- **Sending**: every 5 s in every instance, a two-minute lease per email, 8 attempts with 1 min to 1 h between them. All emails of an
  instance share one pace (`NOTIFICATIONS_EMAIL_MAX_PER_SECOND`). With `NOTIFICATIONS_MAILER=off` nothing leaves.
- **When it does not arrive** the recruiter sees it: `recipients[].undelivered` in the submission list is true while the invitation
  failed or the address bounced and that person has not come in.

### In-app notices

`client_answered` (C3) and `client_question` (C5) are notification types (migration 00082, `notifications-v1.md` and
`notifications-v2.md`), on by default in the app and by email, and each recruiter can turn them off. They open the candidate's
«Cliente» tab (`?candidato={id}&ver=cliente`), or the pipeline when the notice covers several.

### Footer

All client emails: «Este enlace es solo para ti. No lo reenvíes: abre datos personales.
{agency_name}, con PeopleFlow. Dejar de recibir recordatorios.»
«Dejar de recibir recordatorios» goes in C1 and C2. It stops reminders for the contact, not invitations, replies or new links. Its
address is `/portal/{token}/recordatorios`: opening it asks first, because mail filters open every link; its `POST` is the one-click
of mail programs.

## 9. Privacy gate

### `consent_basis` values

| Value | Meaning | When |
|-------|---------|------|
| `candidate_informed` | The recruiter confirms that the candidate knows their data will be shared (artboard 06 checkbox) | Default for all submissions |
| `explicit_consent` | The recruiter confirms the candidate gave explicit written consent | Required when disclosing financial data (salary), per LFPDPPP art. 7 |

`consent_basis` is mandatory on every `client_submissions` row. The send endpoint validates that
`explicit_consent` is set when salary is included in `disclosed`.

**This contract does not state that any legal requirement is satisfied.** It records what the
system stores so a lawyer can confirm it meets the LFPDPPP before the privacy gate is opened.

### What is recorded on disclosure

Each submission stores: `consent_basis`, `disclosed` (frozen typed values), `cv_version_ref`,
`recruiter_note`, `sent_by` (via batch), `sent_at`, `client_id`, each `contact_id` who viewed
it (via `client_submission_views`). Whether this satisfies LFPDPPP arts. 2 XX, 35 and 36 is
for the lawyer to confirm.

### Server-side switch

`CLIENT_SUBMISSIONS_ENABLED` environment variable, loaded by a new
`internal/runtime/config/client_submissions.go` (same style as `notifications_email.go:28,173`):

- **`off`** (default): `POST …/submissions` returns `422 submissions_disabled`. All read endpoints
  work. The portal works for existing submissions. No new data is shared.
- **`on`**: sending is allowed.

This follows the `NOTIFICATIONS_MAILER` precedent: the feature is built and tested with the switch
off; flipping to `on` **in production** requires the privacy notice to be published, candidate
acceptance recorded, and a lawyer’s sign-off (§4 blocker). Staging may turn it on before that, with
invented candidates only (user, 2026-12-25). No code change is needed to enable it.

## 10. Audit events

**Migration 00075** adds `'client_contact'` to the `audit_events.actor_type` CHECK
(`00011:29-31`), so portal actions can be attributed to a contact.

| Event type | Entity | Actor | Metadata (ids and enums only) |
|------------|--------|-------|-------------------------------|
| `ClientCreated` | `client` | user | `{requester_id}` |
| `ClientContactCreated` | `client_contact` | user | `{client_id, contact_id, can_decide}` |
| `ClientContactUpdated` | `client_contact` | user | `{contact_id, field_changed}` |
| `ClientContactDisabled` | `client_contact` | user | `{contact_id, client_id}` |
| `SubmissionSent` | `client_submission` | user | `{batch_id, vacancy_id, client_id, participation_ids, consent_basis, target_stage_id}` |
| `SubmissionWithdrawn` | `client_submission` | user | `{submission_id, batch_id}` |
| `SubmissionDecided` | `client_submission` | client_contact | `{submission_id, decision: approved/rejected, contact_id}` |
| `SubmissionDecisionChanged` | `client_submission` | client_contact | `{submission_id, previous_decision, new_decision, contact_id}` |
| `SubmissionAdvanced` | `process_participation` | system | `{submission_id, participation_id, from_stage, to_stage}` |
| `SubmissionAdvanceUndone` | `process_participation` | user | `{submission_id, participation_id, from_stage, to_stage}` |
| `SubmissionReturned`, `SubmissionReturnUndone` | `process_participation` | system, user | the same, for a rejection (`column-questions-v1.md`) |
| `SubmissionAnswersNotified` | `client_batch` | system | `{batch_id, vacancy_id, recipient_user_id, contact_id, approved, rejected, participation_id?}` |
| `SubmissionMessageSent` | `client_submission` | client_contact or user | `{submission_id, author_kind}`; by the contact also `{vacancy_id, participation_id, recipient_user_id, contact_id}` |
| `ClientAccessLinkCreated` | `client_access_link` | system | `{contact_id, purpose}` |
| `ClientSessionCreated` | `client_portal_session` | client_contact | `{contact_id}` |
| `ClientReminderUnsubscribed` | `client_contact` | client_contact | `{contact_id}` |

Metadata never contains names, emails, message text or personal data (same rule as `capture.go:5-8`).

## 11. Acceptance tests

### Portal allowlist (field-by-field)

| Response field | Present | Absent (must NOT appear) |
|----------------|---------|-------------------------|
| `candidate_name` | ✓ | |
| `candidate_role` | ✓ | |
| `candidate_current_employer` | ✓ | |
| `candidate_city` | ✓ | |
| `candidate_experience_years` | ✓ | |
| `candidate_can_start` | ✓ | |
| `candidate_salary` | ✓ (only when recruiter toggled on) | |
| `candidate_phone` | ✓ (only when recruiter toggled on) | |
| `candidate_email` | ✓ (only when recruiter toggled on) | |
| `recruiter_note` | ✓ | |
| `checklist` | ✓ (if included) | |
| `has_cv`, `cv_type`, `can_change`, `withdrawn_at` | ✓ | |
| `status`, `decided_by`, `decided_at`, `effective_at` | ✓ | |
| `batch_id`, `vacancy_title`, `recruiter_name` | ✓ | |
| `messages` | ✓ | |
| | | `candidate_id` |
| | | `participation_id` |
| | | `stage_id`, `stage_name` |
| | | `internal_notes` |
| | | `checklist.params` |
| | | `profile` (raw) |
| | | `experience_entries` (not in backend) |

### State machine and concurrency

| Test | Expected |
|------|----------|
| Approve within window, then change to reject | `effective_at` resets; final status = rejected |
| Approve, wait past `effective_at`, try to change | `409`; status stays approved |
| Contact B tries to change contact A’s answer | `409`; only the deciding contact can change |
| Two contacts answer at the same instant | The row lock lets one decide, the other gets `409 already_decided`; portal shows «ya respondió otra persona» |
| Approve, recruiter withdraws before `effective_at` | `status = withdrawn`; poller skips |
| Recruiter withdraws after `effective_at` | `409` (status no longer changeable) |
| Approve, recruiter moves candidate before `effective_at` | Poller checks `awaiting_stage_id`, records `already_moved`; approval stored |
| Approve, vacancy closes before `effective_at` | Poller records `vacancy_closed`; approval stored |
| Approve, next stage is Placement | Poller records `next_is_placement`; no move; recruiter notified |
| Approve, advance reaches delivery cutoff | Delivery counted (DEL-1) |
| Undo a system advance | Candidate returns to `awaiting_stage_id`; `move` event (not `recovery`) in history |
| Undo after a further recruiter move | `409 undo_not_possible` |
| Undo does not erase delivery | DEL-2: delivery record preserved |
| Send: one candidate would skip a stage | Entire batch rejected `422`; nothing written |
| Send with `target = current` | No history row; `awaiting_stage_id` = current stage |
| Send body with candidate values (name, phone, label) | `400`: unknown keys rejected |
| Two overlapping sends at once | One wins; the others get `submission_open`; nobody moves twice |
| The last write of a send fails | No row, move or audit event remains |
| Unknown employer, role or start date | `null` in the response; the row is hidden |
| Reject without `reason_code` | `400` |
| Contact with `can_decide = false` answers | `403`; can still ask a question |

### Recruiter notices

| Test | Expected |
|------|----------|
| 3 candidates, all answered, windows all closed | One notice covering all 3 |
| 3 candidates, 2 answered and effective, 1 never answered | One notice covering the 2 |
| 2 effective, 1 still in its window | No notice yet; it fires when that window closes |
| 2 effective, the third withdrawn inside its window | One notice covering the 2 |
| Two instances run the notice step at once | One notice |
| Contact answers 2, another contact answers the 3rd later | Two notices: first after the first batch of windows close, second after the last |

### Session and batches

| Test | Expected |
|------|----------|
| Contact received 2 batches, logs in | `GET /batches` returns both |
| Open consumed link with live session | Goes straight in (session cookie detected) |
| Open consumed link without session | Entry page shows masked email, renewal button |

### Messages

| Test | Expected |
|------|----------|
| Client asks a question | Recruiter gets in-app notification + C5 email |
| Recruiter replies | Contact gets C6 email (no candidate name) |

### Reminders

| Test | Expected |
|------|----------|
| Batch sent, 2 days pass, submissions unanswered | C2 reminder sent with fresh link |
| Contact unsubscribed from reminders | No reminder sent |
| Vacancy closes before reminder | No reminder sent |
| All submissions withdrawn | Remaining reminders cancelled |

### Security

| Test | Expected |
|------|----------|
| Frontend route sets `pf_portal` cookie, redirects | Cookie is `HttpOnly`, `Secure`, `SameSite=Lax` |
| POST `/v2/portal/entry` with a valid link token | `201` with the session token, link consumed; the backend sets no cookie |
| POST entry with same consumed token, no session | 409 |
| GET portal submission of another client | 404 |
| 31 unknown tokens from one address | 429 on the 31st, for links and sessions |
| 40 reads of a real link | All answered |
| The database fails while a session is read | `500`, never `401`: the Next server must not drop a good session |
| Disabled contact tries to use existing session | 401 (revoked) |
| POST renew with expired token from cookie | 202 (same response), new link sent if contact active |
| POST renew with unknown email | 202 (same response), no email sent |
| POST without Origin check / wrong Content-Type | 403 |

## 12. Settled questions and remaining gaps

### Settled (adopted as decisions)

| # | Question | Settled as |
|---|----------|------------|
| Q1 | Reminder schedule | 2 days after send, then 1 day before `due_at` (if set; otherwise day 5). Adopted in D7 and §8. |
| Q2 | Re-send after withdrawal | Yes: a new submission with a new `batch_id`; partial unique index allows it. |
| Q3 | Availability days format | ISO date strings on the batch. Frontend renders a week grid. |
| Q4 | Who can send | Vacancy team (responsible + collaborators); owner always; stakeholders cannot. |
| Q7 | Work experience list | Hidden in v1: there is no structured data. The CV covers it. |
| Q5 | Salary disclosure | Requires `consent_basis = 'explicit_consent'`; server validates. |

### Remaining human decisions

None.

### Gaps found in the code

| Gap | Impact | Location |
|-----|--------|----------|
| `participation_stage_history.actor_kind` CHECK `('candidate','recruiter')` | Blocks system moves | `00023:8`, `00028:11-14`, `00038:22-35` |
| `participation_stage_history.actor_id` is `NOT NULL` | System has no user id | `00022:22` |
| History query `JOIN users` drops system rows | System moves invisible | `store.go:393` |
| `audit_events.actor_type` CHECK `('user','system')` | Cannot attribute to a contact | `00011:29-31` |
| `job_draft_requesters` has no FK from `job_drafts.requester_id` | `clients.requester_id` FK needs it | `00058` comment, §3.2 |
| The PDF loader draws page 1 only | The portal needs every page | `frontend/src/features/candidate/cvs/pdf-page.ts` |
| No structured work experience, start availability or recruiter-side salary | Section hidden; the other two are typed when sending | `board/filter_data.go:14-25`, `candidate_profiles` (`00006`) |
| No `NOTIFICATIONS_MAILER`-style switch for submissions | Need `CLIENT_SUBMISSIONS_ENABLED` | New config loader |

## Out of scope (v1)

- Process events / facts infrastructure (delivery 2).
- Work items / pending actions (delivery 2).
- Rules engine and process templates (delivery 4–5).
- Interviews and calendar (delivery 3).
- View without personal data (§4 «Vista sin datos personales»).
- Structured work experience entries (Q7).
