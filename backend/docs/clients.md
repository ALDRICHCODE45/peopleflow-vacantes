# Clients and contacts

Implementation reference for the clients feature (client-approval-v1 §5.1).
A client is a requester from the existing catalog (`job_draft_requesters`)
that has at least one contact. Contacts are the people who will receive
candidates for review.

## Data

Migration **00075** creates `clients` and `client_contacts`.

- `clients.requester_id` is a FK to `job_draft_requesters`. The row is created
  lazily with the first contact; there is no `POST /clients`.
- `client_contacts` enforces one active email per client via a partial unique
  index on `(client_id, email_normalized) WHERE disabled_at IS NULL`.
- A company-consistent composite FK prevents a contact from pointing to
  another company's client.

## Routes

All under `/v2/me/company/…`.

| Method | Path | Permission | Response |
|--------|------|------------|----------|
| GET | `…/clients` | owner, recruiter | `200 {items, next_cursor}` |
| GET | `…/clients/{id}` | owner, recruiter | `200 Client` |
| GET | `…/clients/{id}/contacts` | owner, recruiter | `200 {items}` |
| POST | `…/clients/{id}/contacts` | owner, recruiter | `201 Contact` |
| PUT | `…/clients/{id}/contacts/{cid}` | owner, recruiter | `200 Contact` |
| DELETE | `…/clients/{id}/contacts/{cid}` | owner, recruiter | `204` (soft disable) |

Every route uses `requireRecruiter`: a stakeholder gets 403, also on reads, because contacts are personal data of
people outside the company. Each write checks again, inside its transaction, that the user is live, the company is
active and the member is still an owner or a recruiter.

The contact list also says `email_bounced` and `reminders_off`, so the agency knows whom to call.

The screen is `/empresa/clientes` (`frontend/src/features/clients`). Its form is the same one that the send dialog uses. It has no
«create client»: a client appears when a vacancy says who asked for it.

## Email rules

- Validated on creation with the shared email value object. One plain address only: no display name, no second address.
- Stored as typed plus `email_normalized` (`lower(trim(email))`).
- Immutable after creation; create a new contact instead.
- A second active contact with the same normalized email on the same client
  returns `409 contact_email_duplicate`.
- Disabling a contact frees the email for reuse.

## Audit events

| Event | Entity | Metadata |
|-------|--------|----------|
| `ClientCreated` | `client` | `{requester_id}` |
| `ClientContactCreated` | `client_contact` | `{client_id, contact_id, can_decide}` |
| `ClientContactUpdated` | `client_contact` | `{contact_id, field_changed}` |
| `ClientContactDisabled` | `client_contact` | `{contact_id, client_id}` |

All written in the same transaction as the data change.

## Tests

```sh
make test PKG='./internal/features/clients/...'
```
