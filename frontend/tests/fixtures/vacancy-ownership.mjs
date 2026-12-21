// Vacancies the signed-in recruiter may manage (odd/tasks/public-board-chrome.md S2/S3), for the e2e stack.
//
// - GET  /__vacancy-ownership?ids=<uuid>,…&delay=<ms>  arms the owned ids (empty = none) and a response delay (0–5000 ms)
// - GET  /v2/me/company/job-drafts/{id}/lifecycle      200 + `"vl-<id>-v1"` ETag for an owned id, else 404 not_found
// - GET  /v2/me/company/vacancy-permissions?ids=…      contract vacancy-permissions-v1: only key `ids`, once; canonical
//                                                     lowercase UUIDs; ≤50 distinct; 200 {items} in first-appearance order
// Any bearer counts as the recruiter (the app only asks for a recruiter); no bearer is 401. Every answer is no-store.
const CANONICAL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LIFECYCLE = /^\/v2\/me\/company\/job-drafts\/([^/]+)\/lifecycle$/;

export function createVacancyOwnershipFixture() {
  const state = { owned: new Set(), delay: 0 };
  const reset = () => { state.owned.clear(); state.delay = 0; };
  const send = (response, status, body, headers = {}) => {
    const write = () => { response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers }); response.end(JSON.stringify(body)); };
    if (state.delay > 0 && !response.req?.url?.startsWith("/__")) setTimeout(write, state.delay); else write();
  };
  const lifecycle = { publication: "published", process: "active", version: "1", published_at: "2026-10-16T18:00:00Z", paused_at: null, closed_at: null, close_reason: null, close_reason_note: null, process_finished_at: null, allowed_actions: ["pause", "close"] };

  function permissions(response, url) {
    const keys = [...url.searchParams.keys()];
    const raw = url.searchParams.get("ids");
    if (keys.length !== 1 || keys[0] !== "ids" || !raw) return send(response, 400, { error: "invalid request", code: "invalid_request" });
    const ids = raw.split(",");
    if (!ids.every((id) => CANONICAL_ID.test(id))) return send(response, 400, { error: "invalid request", code: "invalid_request" });
    const unique = [...new Set(ids)];
    if (unique.length > 50) return send(response, 400, { error: "validation failed", code: "validation_error", fields: [{ field: "ids", code: "too_many" }] });
    return send(response, 200, { items: unique.filter((id) => state.owned.has(id)).map((id) => ({ id, allowed_actions: lifecycle.allowed_actions })) });
  }

  function handle(request, response, url) {
    if (url.pathname === "/__vacancy-ownership") {
      const delay = Number(url.searchParams.get("delay") ?? "0");
      const ids = (url.searchParams.get("ids") ?? "").split(",").filter(Boolean);
      if (!Number.isInteger(delay) || delay < 0 || delay > 5000 || !ids.every((id) => CANONICAL_ID.test(id))) {
        send(response, 400, { error: "bad ownership control" });
        return true;
      }
      state.owned = new Set(ids);
      state.delay = delay;
      send(response, 200, { ok: true, ids, delay });
      return true;
    }
    const lifecycleId = LIFECYCLE.exec(url.pathname)?.[1];
    if (url.pathname !== "/v2/me/company/vacancy-permissions" && lifecycleId === undefined) return false;
    if (request.method !== "GET") { send(response, 405, { error: "method not allowed", code: "invalid_request" }); return true; }
    if (!request.headers.authorization?.startsWith("Bearer ")) { send(response, 401, { error: "unauthenticated", code: "unauthenticated" }); return true; }
    if (lifecycleId === undefined) { permissions(response, url); return true; }
    const id = lifecycleId.toLowerCase();
    if (!state.owned.has(id)) send(response, 404, { error: "not found", code: "not_found" });
    else send(response, 200, lifecycle, { etag: `"vl-${id}-v${lifecycle.version}"` });
    return true;
  }
  return { handle, reset };
}
