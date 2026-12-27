import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/server", async () => await import("@/lib/api/requestJson"));
const env = vi.hoisted(() => ({ reads: 0 }));
vi.mock("@/lib/env/server", () => ({ get serverEnv() { env.reads++; return { apiBaseUrl: "http://localhost:8080/api/v1/", apiTimeoutMs: 8000 }; } }));
const id = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e";
const candidates = { total: 4, in_process: 2, discarded: 1, by_stage: [{ id, kind: "new", name: "Nuevos", count: 1 }, { id, kind: "custom", name: "Prueba", count: 2 }] };
const row = { close_reason: null, close_reason_note: null, candidates: null, paused_at: null, closed_at: null, process_finished_at: null, id, status: "draft", process: null, published_at: null, title: "Analista", work_mode: null, work_schedule: null, requester: { kind: "client", id, name: "Acme" }, team: { mode: "with_responsible", responsible: { id, name: "Ana" }, members_count: 1, viewer_function: "responsible" }, version: "9007199254740993", created_at: "2026-10-15T12:00:00Z", updated_at: "2026-10-15T06:30:00-06:00" };
function response(body: unknown, status = 200) { const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })); vi.stubGlobal("fetch", fetch); return fetch; }
afterEach(() => { vi.unstubAllGlobals(); env.reads = 0; });
it.each([null, "filled", "cancelled", "other"])("accepts close reason %s in company list", async reason => {
 const { listDrafts } = await import("./client");
 response({ items: [{ ...row, close_reason: reason, close_reason_note: reason === "other" ? "Cambio" : null }], next_cursor: null });
 expect(await listDrafts({ token: "x" })).toMatchObject({ ok: true });
});
it.each([{ close_reason: "bad" }, { close_reason: 1 }, { close_reason_note: 2 }, { close_reason: undefined }, { close_reason_note: undefined }])("rejects wrong close keys %j", async patch => {
 const { listDrafts } = await import("./client");
 response({ items: [{ ...row, close_reason: null, close_reason_note: null, ...patch }], next_cursor: null });
 expect(await listDrafts({ token: "x" })).toMatchObject({ ok: false });
});
it.each([
 row, { ...row, candidates, status: "published", process: "active", paused_at: "2026-10-16T12:00:00.123456Z", closed_at: "2026-10-17T12:00:00Z", process_finished_at: "2026-10-18T12:00:00Z" }, { ...row, candidates: { total: 0, in_process: 0, discarded: 0, by_stage: ["new", "screening", "screening_ok", "custom", "in_process", "placement"].map(kind => ({ id, kind, name: kind, count: 0 })) }, status: "published", process: "active" }, { ...row, candidates, status: "paused", process: "active" }, { ...row, candidates, status: "closed", process: "active" }, { ...row, candidates, status: "closed", process: "finished" }, { ...row, candidates, status: "published", process: "active", published_at: "2026-10-16T12:00:00Z" }, ...["onsite", "remote", "hybrid"].map(work_mode => ({ ...row, work_mode })),
 ...["full_time", "part_time"].map(work_schedule => ({ ...row, work_schedule })), { ...row, title: null }, { ...row, requester: null },
 { ...row, requester: { kind: "internal_area", id: null, name: null } },
 { ...row, team: { ...row.team, responsible: { id, name: null } } },
 { ...row, team: { mode: "shared", responsible: null, members_count: 3, viewer_function: "member" } },
 ...[null, "responsible", "collaborator", "member"].map(viewer_function => ({ ...row, team: { ...row.team, viewer_function } })),
])("accepts S2 row %# without rewriting", async item => {
 const { listDrafts } = await import("./client");
 response({ items: [item], next_cursor: null });
 expect(await listDrafts({ token: "secret" })).toEqual({ ok: true, data: { items: [item], next_cursor: null } });
});
it.each([
 ...["candidates", "paused_at", "closed_at", "process_finished_at"].map(key => ({ ...row, [key]: undefined })),
 ...["paused_at", "closed_at", "process_finished_at"].map(key => ({ ...row, [key]: "bad" })),
 { ...row, candidates },
 { ...row, status: "published", process: "active", candidates: null },
 ...[
   { ...candidates, total: -1 }, { ...candidates, in_process: 0.5 }, { ...candidates, discarded: "1" },
   { ...candidates, by_stage: null },
   ...[{ id: "bad" }, { kind: "discarded" }, { name: null }, { count: -1 }, { count: 0.5 }, { count: undefined }].map(patch => ({ ...candidates, by_stage: [{ ...candidates.by_stage[0], ...patch }] })),
 ].map(candidates => ({ ...row, status: "published", process: "active", candidates })),
 { ...row, status: undefined }, { ...row, status: "paused" },
 { ...row, process: undefined }, { ...row, process: "active" }, { ...row, status: "published", process: "finished" },
 { ...row, status: "paused", process: "finished" }, { ...row, status: "closed", process: null }, { ...row, published_at: undefined }, { ...row, published_at: "bad" },
 { ...row, requester: { kind: "client", id, name: null } },
 { ...row, work_mode: undefined }, { ...row, work_schedule: undefined },
 { ...row, work_mode: "elsewhere" }, { ...row, work_schedule: "contract" },
 { ...row, id: "bad" },
 { ...row, team: undefined },
 { ...row, team: undefined, principal_recruiter: { id, name: "Ana" } },
 ...[null, {},
   ...Object.keys(row.team).map(key => ({ ...row.team, [key]: undefined })),
   { ...row.team, mode: "principal" },
   { ...row.team, responsible: { id: "bad", name: null } },
   { ...row.team, responsible: { id } },
   ...[-1, 1.5, "2"].map(members_count => ({ ...row.team, members_count })),
   { ...row.team, viewer_function: "owner" },
 ].map(team => ({ ...row, team })),
 { ...row, version: "0" }, { ...row, version: "01" }, { ...row, version: 1 },
 { ...row, created_at: "2026-10-15" }, { ...row, updated_at: "not a date" },
 { ...row, id: `${id}\n` }, { ...row, version: "7\n" },
])("rejects malformed row %#", async item => {
 const { listDrafts } = await import("./client"); response({ items: [item], next_cursor: null });
 expect(await listDrafts({ token: "secret" })).toMatchObject({ ok: false, error: { kind: "invalid_response" } });
});
it("passes opaque cursor encoded, limit, Bearer only and no-store to the v2 root", async () => {
 const { listDrafts } = await import("./client"); const cursor = " a+/=&?ñ ";
 const fetch = response({ items: [], next_cursor: cursor });
 expect(await listDrafts({ token: " secret ", cursor, limit: 50 })).toMatchObject({ ok: true, data: { next_cursor: cursor } });
 expect(fetch).toHaveBeenCalledTimes(1);
 const [url, init] = fetch.mock.calls[0];
 expect(url).toBe(`http://localhost:8080/v2/me/company/job-drafts?limit=50&cursor=${new URLSearchParams({ cursor }).toString().slice(7)}`);
 expect(init).toMatchObject({ redirect: "error", cache: "no-store" });
 expect(Object.fromEntries(new Headers(init.headers))).toEqual({ accept: "application/json", authorization: "Bearer secret" });
});
it.each([{ token: " " }, { token: "x", limit: 0 }, { token: "x", limit: 51 }, { token: "x", limit: 1.5 }])("guards before env/fetch %#", async input => {
 const { listDrafts } = await import("./client"); const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
 expect((await listDrafts(input)).ok).toBe(false); expect(fetch).not.toHaveBeenCalled(); expect(env.reads).toBe(0);
});
it.each([
 [{ ...row, extra: true, principal_recruiter: { id, name: "Ana" } }, row],
 [{ ...row, requester: { ...row.requester, extra: true }, team: { ...row.team, extra: true, responsible: { ...row.team.responsible, extra: true } } }, row],
 [{ ...row, status: "published", process: "active", candidates: { ...candidates, extra: true, by_stage: candidates.by_stage.map(stage => ({ ...stage, extra: true })) }, coverage: { covered: 1, required: 1, extra: 1 } },
  { ...row, status: "published", process: "active", candidates, coverage: { covered: 1, required: 1 } }],
])("leaves out the keys it does not know, wherever they are %#", async (sent, read) => {
 const { listDrafts } = await import("./client"); response({ items: [sent], next_cursor: null, extra: true });
 expect(await listDrafts({ token: "x" })).toEqual({ ok: true, data: { items: [read], next_cursor: null } });
});
it.each([[400,"invalid_request"], [401,"unauthenticated"], [403,"forbidden"], [403,"company_inactive"], [409,"company_not_active"], [500,"internal_error"]] as const)("preserves %s %s without retry", async (status, code) => {
 const { listDrafts } = await import("./client"); const fetch = response({ error: "Unsafe", code }, status);
 expect(await listDrafts({ token: "x" })).toMatchObject({ ok: false, error: { status, retryable: false }, envelope: { code } }); expect(fetch).toHaveBeenCalledTimes(1);
});

const replacementKeys = { kind: "replacement", sequence: 1, replacement_of: id, root_process_id: id, visibility: "private" };
it.each([
 { ...row, ...replacementKeys, status: "published", process: "active", candidates },
 { ...row, kind: "original", sequence: null, replacement_of: null, root_process_id: id, visibility: null },
 { ...row, kind: "original", sequence: null, replacement_of: null, root_process_id: id, visibility: "public", candidates, status: "closed", process: "finished" },
])("accepts the replacement keys %# on a list row", async item => {
 const { listDrafts } = await import("./client");
 response({ items: [item], next_cursor: null });
 expect(await listDrafts({ token: "x" })).toEqual({ ok: true, data: { items: [item], next_cursor: null } });
});
it("still accepts the old row without the replacement keys", async () => {
 const { listDrafts } = await import("./client");
 response({ items: [row], next_cursor: null });
 expect(await listDrafts({ token: "x" })).toMatchObject({ ok: true });
});
it.each([{ kind: "clone" }, { sequence: 0 }, { sequence: "1" }, { replacement_of: "bad" }, { root_process_id: null }, { root_process_id: "bad" }, { visibility: "hidden" }])("rejects bad replacement keys %j", async patch => {
 const { listDrafts } = await import("./client");
 response({ items: [{ ...row, ...replacementKeys, ...patch }], next_cursor: null });
 expect(await listDrafts({ token: "x" })).toMatchObject({ ok: false });
});
it("sends root_process_id as a canonical UUID filter and rejects anything else without a request", async () => {
 const { listDrafts } = await import("./client");
 const fetch = response({ items: [], next_cursor: null });
 expect(await listDrafts({ token: "x", rootProcessId: id, limit: 50 })).toMatchObject({ ok: true });
 expect(String(fetch.mock.calls[0][0])).toContain(`root_process_id=${id}`);
 fetch.mockClear();
 expect(await listDrafts({ token: "x", rootProcessId: "not-a-uuid" })).toMatchObject({ ok: false, error: { kind: "invalid_request" } });
 expect(fetch).not.toHaveBeenCalled();
});
it("accepts the optional replacement keys on a row and still accepts rows without them", async () => {
 const { listDrafts } = await import("./client");
 const keys = { kind: "replacement", sequence: 1, replacement_of: id, root_process_id: id, visibility: "private" };
 response({ items: [{ ...row, ...keys }, row], next_cursor: null });
 expect(await listDrafts({ token: "x" })).toEqual({ ok: true, data: { items: [{ ...row, ...keys }, row], next_cursor: null } });
});
it.each([
 [{ ...row }, "absent (older backend)"],
 [{ ...row, coverage: null }, "null on a draft"],
 [{ ...row, candidates, status: "closed", process: "finished", close_reason: "filled", coverage: { covered: 0, required: 1 } }, "live coverage"],
 [{ ...row, candidates, status: "published", process: "active", coverage: { covered: 2, required: null } }, "no required places"],
])("accepts the row coverage %#: %s", async (item, _label) => {
 void _label;
 const { listDrafts } = await import("./client");
 response({ items: [item], next_cursor: null });
 const result = await listDrafts({ token: "x" });
 expect(result).toMatchObject({ ok: true });
 if (result.ok) expect(result.data.items[0].coverage).toEqual((item as { coverage?: unknown }).coverage);
});
it.each([{ covered: -1, required: 1 }, { covered: 1, required: 0 }, { covered: 1 }])("rejects a malformed row coverage %j", async coverage => {
 const { listDrafts } = await import("./client");
 response({ items: [{ ...row, coverage }], next_cursor: null });
 expect(await listDrafts({ token: "x" })).toMatchObject({ ok: false });
});
