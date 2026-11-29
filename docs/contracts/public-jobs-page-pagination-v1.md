# Public vacancy listing: page numbers v1

Status: **implemented by the backend** (branch `fix/public-jobs-page-pagination`, not merged). Additive to
`GET /v2/jobs`. Feature document: `odd/tasks/public-jobs-page-pagination.md` (S1–S3). Full backend contract:
`backend/docs/public-jobs-v2.md` § «Page numbers».

## Request

New optional, single-valued query key on `GET /v2/jobs`; every existing key (filters, `sort`, `limit`) is unchanged and
combines with it.

| Key | Value |
| --- | --- |
| `page` | Decimal integer ≥ 1 (no sign, leading zero, decimals or spaces). Absent = first page |
| `limit` | Unchanged: 1–50, default 20. The page-size selector sends 10, 20 or 50 |

- `page` and `cursor` are exclusive: both → `400 {"error":"invalid request","code":"invalid_request"}`.
- Cap: `page ≤ ceil(1000 / limit)` with the **received** `limit` (default 20 when absent):

  | `limit` | last allowed `page` |
  | --- | --- |
  | 10 | 100 |
  | 20 (or absent) | 50 |
  | 50 | 20 |

  Above the cap → the same `400 invalid_request`.
- `page=0`, negative, non-numeric, blank or repeated (`page=1&page=2`, even identical) → the same `400 invalid_request`.
- Order is the same as the selected `sort` (`recent`, `salary_desc`, `salary_asc`, rank first with `q`), with a stable
  final tie-break by source and id: consecutive pages never repeat or skip a vacancy.

## Response

Unchanged: `{items, next_cursor, total}`.

- `page` N returns items `(N−1)·limit + 1 … N·limit`. `page=1` is identical to omitting `page`.
- `total` is the filtered total (`{"count", "capped"}`), independent of `page`; with `capped: false` the page count is
  `ceil(count / limit)`. With `capped: true` (more than 1000 matches) only the pages up to the cap are reachable.
- A page within the cap but after the last real page → `200 {"items": [], "next_cursor": null, "total": {…}}`.
- `next_cursor` still comes back (from the page's last row; null on the last page). It may be ignored.
- Pages are computed per request: if vacancies are published or removed between two requests, later pages shift.

## Examples

```text
GET /v2/jobs?limit=10&page=2        → 200, items 11–20, total {"count":31,"capped":false}
GET /v2/jobs?limit=10&page=4        → 200, 1 item (last partial page), next_cursor null
GET /v2/jobs?limit=10&page=100      → 200 {"items":[],"next_cursor":null,"total":{"count":31,"capped":false}}
GET /v2/jobs?limit=10&page=101      → 400 invalid_request
GET /v2/jobs?limit=50&page=21       → 400 invalid_request
GET /v2/jobs?page=2&cursor=…        → 400 invalid_request
```
