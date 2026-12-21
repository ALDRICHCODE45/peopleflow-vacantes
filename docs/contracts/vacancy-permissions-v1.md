# Vacancy permissions v1 (internal, employer-only)

Status: **implemented (2026-12-16)**, backend branch `feat/vacancy-permissions`. Task document:
`odd/tasks/vacancy-permissions.md` (S1–S6). Consumer: the public job board of the frontend session
(`odd/tasks/public-board-chrome.md`, T1/S3), which shows in-place management shortcuts only on the vacancies the
signed-in recruiter may manage. Related contracts: `vacancy-team-v1.md` (the owner-or-active-tramo rule),
`backend/docs/vacancy-lifecycle.md` and `replacement-processes-v1.md` (`allowed_actions`).

## Route

`GET /v2/me/company/vacancy-permissions?ids=<uuid>,<uuid>,…`

- Group: `NoStore + requireAuth + requireRecruiter`, the private vacancy-draft group. `NoStore` runs before both gates.
- **Every** answer, success or error (gates included), carries `Cache-Control: no-store`.
- Read-only: no lock beyond the shared live-gate locks, no audit, no idempotency, no ETag.

## Query

The query string has exactly one key, `ids`, given exactly once.

- `ids` is a non-empty comma-separated list of **canonical lowercase UUIDs** (`8-4-4-4-12`, the spelling every API
  response uses, e.g. the public `items[].id`). Uppercase, braces, `urn:uuid:`, missing hyphens, surrounding spaces and
  empty elements (`a,,b`, a leading or trailing comma) are malformed. A percent-encoded comma (`%2C`) is a comma.
- Duplicates collapse to their first occurrence.
- At most **50 distinct** ids. Duplicates do not count against the cap.
- Every element is validated before the cap is counted: a malformed element in an over-long list is `invalid_request`.

## Response 200

```json
{ "items": [ { "id": "0192a000-0000-7000-8000-00000000000a", "allowed_actions": ["pause", "close"] } ] }
```

- `items` holds exactly the requested ids that are a **schema-2 `job_draft` of the caller's company** that the caller
  may manage: the company **owner** (every vacancy of the company, unassigned ones included), or a member with an
  **active tramo** on the vacancy's team (`vacancy_assignments.ended_at IS NULL`). This is the rule of `draftstore`
  `authorized()` and of the draft list (`visibleV2Drafts`), evaluated against the live membership.
- Omitted, indistinguishably (no error, no marker): ids of another company, unknown ids, legacy `jobs.id` values (they are
  never a `job_draft`), schema-1 drafts, vacancies on which the caller holds no tramo or only ended tramos.
- Each item has exactly two keys. `allowed_actions` is always an array (possibly empty) and is **exactly** the
  `allowed_actions` of `GET /v2/me/company/job-drafts/{id}/lifecycle` for the same vacancy at the same moment: the store
  builds the same lifecycle view (`readLifecycle`, replacement keys included). Values: `publish`, `pause`, `resume`,
  `close`, `finish_process`, `reopen`. For example: never published → `["publish"]`; published → `["pause","close"]`;
  paused → `["resume","close"]`; a private replacement adds `publish`; closed with an active process →
  `["finish_process","reopen"]` unless a replacement rule removes `reopen`.
- **Order**: the order of first occurrence in `ids`. Omitted ids leave no gap.
- No match: `{"items":[]}`.
- All items come from one `REPEATABLE READ` snapshot taken after the live gates.

## Errors

| Status | Code | When |
| --- | --- | --- |
| 400 | `invalid_request` | `ids` missing, empty or repeated; any other key; a malformed query string (bad `%` escape, `;`); any malformed element. Body `{"error":"invalid request","code":"invalid_request"}`. |
| 400 | `validation_error` | More than 50 distinct ids. Body `{"error":"validation failed","code":"validation_error","fields":[{"field":"ids","code":"too_many"}]}` (the shape of the pool's batch cap, `candidates`/`too_many`). |
| 401 | `unauthenticated` | No or invalid session (`requireAuth`), or the user is gone when the store re-checks. Checked before the query. |
| 403 | `forbidden` | Candidate account, stakeholder, or no membership (`requireRecruiter`, body `{"error":"insufficient role","code":"forbidden"}`), or the membership vanished when the store re-checks. Checked before the query. |
| 403 | `company_inactive` / `company_not_active` | The company is tombstoned / not active (gate or store re-check). |
| 500 | `internal_error` | Unexpected failure. |

There is no 404: an id the caller cannot manage is simply omitted.

## Client notes

- Send the ids of the rows on screen (≤ 50 per request; chunk otherwise). Legacy rows may be sent: they never match.
- `allowed_actions` is advisory for showing shortcuts; every write still re-checks authorization, state, `If-Match` and
  idempotency on its own route.
