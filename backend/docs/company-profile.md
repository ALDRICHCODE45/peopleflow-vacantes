# Company profile API

Company locations use catalog codes instead of free-text `city`/`country`.
Migration 00032 and an imported geo catalog are required; see [G3](geo-profiles.md).

## Create and read

Authenticated recruiter `POST /companies` still creates the company and founding
owner atomically. Existing name, RFC, industry and optional profile rules remain.
Location is optional; omitted/null starts without a location.

```json
{"name":"Acme SA de CV","rfc":"AAA010101AAA","industry_id":"tech",
 "location":{"country":"MX","state":"14","municipality":"14039","postal_code":"44100"}}
```

Public `GET /companies/{id}` retains its tombstone visibility and RFC/status
redaction. Both create and public read return location as the expanded
[catalog read shape](geo-profiles.md), with a label, or null. A country-only
international location is valid. Only MX currently supports subdivisions/postal.
Public `GET /companies/{id}` does **not** expose `updated_at`.
It always includes `site_slug: string | null`: the current published site's slug
(`company_sites.published_slug` when `published IS NOT NULL`), or `null` when
there is no site or it is unpublished. Draft and retired slugs are not returned;
after unpublishing this field is `null`. For example, `"site_slug":"acme"`
becomes `"site_slug":null` after unpublish. This additive field is public-read
only; create, member summary and owner editor responses are unchanged.

## Member company summary

Authenticated `GET /me/company` adds `company.location` (the same five-key read
shape or null) and `company.updated_at`. These fields are visible to **every
member**, owner or recruiter; owner-only PATCH authorization is unchanged.
All existing summary fields remain present.

`company.updated_at` is UTC RFC3339Nano, preserving fractional seconds. Send the
**exact string** as `If-Unmodified-Since` when PATCHing; it represents the same
value as the PATCH editor view's `updated_at`. A successful save advances the
token; reusing the previous one returns 409 with current editor data. Do not
truncate it to seconds or convert it through a millisecond-only timestamp.

## Owner editing

Owner-only `PATCH /me/company` keeps its existing RFC3339 `If-Unmodified-Since`
parser (including RFC3339Nano fractional seconds) and audit co-write. Location has three states:

| PATCH body | Effect |
| --- | --- |
| `{}` | Keep the complete current location |
| `{"location":null}` | Clear every stored location code |
| `{"location":{"country":"US"}}` | Replace the whole object; remove previous state, municipality and postal |

Success returns the editor DTO with the new `updated_at` token and expanded
location. Missing, malformed or stale CAS → 409 `conflict`, with the same editor
shape in `data`; the submitted location is not applied. Immutable fields and
redaction are unchanged. Post-read lost races retain existing conflict behavior.

Country is required within an object; child levels require valid matching
parents. Postal code is optional, five digits and must map to the municipality.
Autocomplete is editable, not a lock. Unknown nested keys → 400 `invalid_request`;
consistency errors → 422 `invalid_location` with `location.*` field/reason details.

Precedence: JSON decoding happens first (unknown nested keys/wrong types → 400,
including with a stale token). For a well-formed body, CAS precedes location
consistency validation: stale token + unknown country → **409**, not 422. With a
current token that same invalid location returns 422. Neither rejection writes.

Catalog validation and all name expansion for success/conflict responses happen
**before persistence**. A catalog reader error or missing reference row fails
closed with a generic 500 and no company write; no success response performs a
post-write catalog lookup.

Review create/reload, absent/null/object PATCH, postal mismatch after changing
municipality, and two-tab conflicts. See [G3 test map and migration risks](geo-profiles.md).

## Profile URLs

`POST /companies` and `PATCH /me/company` validate every URL they receive. The
stored value is exactly the one sent; nothing is trimmed or completed.

| Fields | Accepted |
| --- | --- |
| `website`, `linkedin_url`, `instagram_url`, `facebook_url`, `twitter_url` | Absolute `https://` or `http://` URL |
| `logo_url`, `cover_image_url` | Absolute `https://` URL only |

All of them need a host, a port up to 65535 if present, no credentials, no
whitespace, control characters or backslashes, and at most 2048 characters. On PATCH, absent
keeps the value and `null` clears it; on POST both mean no value. An empty string
is `invalid`, not a clear.

A rejected write changes nothing and answers 400 with every bad URL at once, in
this order: `website`, `logo_url`, `linkedin_url`, `instagram_url`,
`facebook_url`, `twitter_url`, `cover_image_url`. The per-field code is `invalid`
or `too_long`:

```json
{"error":"validation failed","code":"validation_error",
 "fields":[{"field":"website","code":"invalid"},{"field":"logo_url","code":"invalid"}]}
```

On PATCH, URLs are checked last: a stale token (409), an invalid location (422)
and the other profile rules (400 `invalid_request`) answer first. Rows stored
before this rule are not modified, and a PATCH that does not send a URL never
re-checks it.

## Company logo

Owner-only `PUT /v2/me/company/logo` and `DELETE /v2/me/company/logo`
(odd/tasks/company-logo-upload.md S5–S7). Both sit behind `NoStore` →
`requireAuth` → `requireOwner` (tombstone gate included), so every answer,
gate rejections too, is `Cache-Control: no-store`; recruiters and stakeholders
get 403 `forbidden`.

`PUT` takes exactly `{"media_id":"<uuid>"}`. Precedence and answers:

| Case | Answer |
| --- | --- |
| Body not exactly one object with the single key `media_id` holding a string (unknown, duplicate or differently cased keys, other types, trailing data, empty) | 400 `invalid_request` (`"invalid JSON body"`) |
| Body over 4 KiB | 413 `payload_too_large` |
| `media_id` not a 36-char UUID (any letter case; stored canonical lowercase) | 400 `validation_error` (as below), checked before the base URL |
| `APP_BASE_URL` unset or not an absolute http(s) origin (https in production) | 503 `service_unavailable`, nothing read or written |
| `media_id` a UUID but not a `company_site_media` row of kind `logo` of the caller's company (unknown, foreign and other-kind ids look the same) | 400 `{"error":"validation failed","code":"validation_error","fields":[{"field":"media_id","code":"invalid"}]}`, nothing written |
| Success | 200 `{"logo_url":"<APP_BASE_URL>/media/sitios/<media_id>","logo_media_id":"<uuid>","updated_at":"<RFC3339Nano UTC>"}` |

Success writes `logo_media_id` and `logo_url` in **one** UPDATE under a row lock
and records `CompanyUpdated` (entity `company`, metadata `{}` — no profile
values) in the same transaction. Re-setting the stored media is a no-op: same
200 body, same `updated_at`, no audit row. `updated_at` is the company's CAS
token: a change advances it, so an open `PATCH /me/company` editor gets 409 and
reloads.

`DELETE` (body ignored) clears both columns — including a `logo_url` written
earlier through `PATCH /me/company` — and answers 204 with an empty body,
audited like PUT; when both are already NULL it is a no-op 204 without an audit
row. It does not need `APP_BASE_URL`.

`APP_BASE_URL` is read once at startup (`runtimeconfig.LoadAppBaseURL`, same rules
as the notifications mailer). It is **optional** for the API: a missing or
invalid value logs `company logo base URL unavailable` (static reason, never the
value) and only `PUT` fails closed. The media check is SQL in the companies
repository (no import of the companysites feature). A `logo_url` sent
through `PATCH /me/company` follows [Profile URLs](#profile-urls) instead.
