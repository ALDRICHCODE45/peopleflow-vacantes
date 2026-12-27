import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/server", async () => await import("@/lib/api/requestJson"));
vi.mock("@/lib/env/server", () => ({ serverEnv: { apiBaseUrl: "http://localhost:8080/api/v1/", apiTimeoutMs: 8000 } }));
import { getInbox, getInboxCount } from "./client";
import { candidate, inboxItem, inboxOf } from "./testing";

afterEach(() => vi.unstubAllGlobals());
const asked = { view: "todo", type: null, client: null, search: "" } as const;
const item = inboxItem({ id: `question:${candidate(1, "Ana").participation_id}`, candidates: [candidate(1, "Ana")] });

it("keeps the inbox when one matter is of a kind that the page does not know, and counts it", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...inboxOf([item]), items: [item, { ...item, kind: "interview" }] })));
  const result = await getInbox("token", asked);
  expect(result).toMatchObject({ ok: true, data: { unreadable_items: 1 } });
  expect(result.ok && result.data.items.map(entry => entry.id)).toEqual([item.id]);
});

it("refuses an inbox whose counts are wrong: they are not guessed", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...inboxOf([item]), counts: { todo: "many" } })));
  expect(await getInbox("token", asked)).toMatchObject({ ok: false });
});

it("reads an API that does not know of interviews yet", async () => {
  const old = { ...item, interview: undefined }, types = { ...inboxOf([item]).types, interview: undefined };
  vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL) => Response.json(String(url instanceof Request ? url.url : url).includes("count") ? { todo: 3 } : { ...inboxOf([item]), types, items: [old] })));
  expect(await getInbox("token", asked)).toMatchObject({ ok: true, data: { types: { interview: 0 }, items: [{ interview: null }] } });
  expect(await getInboxCount("token")).toEqual({ ok: true, data: { todo: 3, next_interview: null } });
});
