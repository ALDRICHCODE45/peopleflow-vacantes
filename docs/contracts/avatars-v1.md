# Avatars v1

The face each member of a company chose. Candidates never have one, and the client's portal and the emails never show it.

## Rules

- **A1** Whoever works in the company (owner, recruiter, stakeholder) chooses only their own. Nobody chooses for another.
- **A2** Without a choice there is no row: the pages show the initials.
- **A3** A choice is one face of the gallery (`face`, a file of the pages) or one made by pieces (`recipe` and `picture`), and one of eight backgrounds: `lilac`, `blue`, `mint`, `lime`, `yellow`, `peach`, `pink`, `sand`.
- **A4** The server does not know the gallery: it checks the shape of the name. A face the pages do not know is shown as the initials.
- **A5** The picture is a transparent PNG of 256 × 256. The size is read before decoding, and it is written again: what is kept is only pixels.
- **A6** `version` changes with the picture, so the browser may keep it for ever.
- **A7** An owner or a recruiter reads the faces of their company. A stakeholder reads only their own, as they do not read who works there.
- **A8** Whoever leaves the company takes their face with them; it goes with the account.
- **A9** It is not audited: it is a personal taste.

## Routes

All behind the session and the owner / recruiter / stakeholder gate; `Cache-Control: no-store`.

### `GET /v2/me/company/avatars` → 200

```json
{
  "mine": { "background": "blue", "face": null, "version": "9f2c…", "recipe": { "t": "tM", "tone": 4 } },
  "people": [{ "user_id": "…", "name": "Rafa", "background": "blue", "face": null, "version": "9f2c…" }]
}
```

`mine` is `null` with the initials. `people` carries only who has a face, also oneself; empty for a stakeholder. `name` lets a page that only has the name of somebody find their face; it is `null` when two people of the company have the same one (also if only one of them chose), and such a page shows the initials.

### `GET /v2/me/company/avatars/{user_id}/picture` → 200 `image/png`

Only of a made one. `ETag` is the version. 404 `not_found` for another company, a face of the gallery, or an odd id.

### `PUT /v2/me/company/avatar` → 200, one's own as in `mine`

`{ "background", "face" }` or `{ "background", "recipe", "picture" }` (`picture` in base64, body up to 512 KiB). `recipe` is flat: up to 20 pieces, each one word or a whole number, 1 KiB. It replaces the one before.

400 `validation_error` with `background`, `face`, `recipe` or `picture` (`required`, `invalid`); 400 `invalid_request`; 413 `payload_too_large`.

### `DELETE /v2/me/company/avatar` → 204

Back to the initials, also when there was nothing.
