// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => jar.has(name) ? { name, value: jar.get(name) } : undefined }), headers: async () => new Headers() }));
vi.mock("@/lib/env/server", () => ({ serverEnv: { apiBaseUrl: "http://api.test", apiTimeoutMs: 1000 } }));
vi.mock("@/lib/http/same-origin", () => ({ isSameOriginRequest: (request: Request) => request.headers.get("origin") !== "https://evil.test" }));

import { GET as openLink } from "@/app/(public)/portal/[token]/route";
import { metadata } from "@/app/(public)/portal/layout";
import { relay } from "./relay";

const LINK = "L".repeat(43), SESSION = "S".repeat(43), FRESH = "F".repeat(43);
const ID = "11111111-1111-4111-8111-111111111111";
const calls = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const ask = (method: string, path: string, init: RequestInit = {}) => relay(new Request(`https://app.test/portal/api/${path}`, { method, ...init }), path);
const sent = (index = 0) => ({ url: calls.mock.calls[index][0], method: calls.mock.calls[index][1].method, headers: new Headers(calls.mock.calls[index][1].headers) });

beforeEach(() => { jar.clear(); calls.mockReset(); vi.stubGlobal("fetch", calls); });
afterEach(() => vi.unstubAllGlobals());

describe("the link of the email", () => {
  it("moves the token to a cookie nobody can read and leaves the address", async () => {
    const response = await openLink(new Request(`https://app.test/portal/${LINK}`), { params: Promise.resolve({ token: LINK }) });
    expect([response.status, response.headers.get("location")]).toEqual([303, "/portal"]);
    expect(response.headers.get("set-cookie")).toMatch(new RegExp(`^pf_portal=${LINK}; Path=/portal;.*HttpOnly; SameSite=lax`, "i"));
    expect(calls).not.toHaveBeenCalled(); // a mail filter spends nothing
  });

  it("keeps the good link when a broken one is opened", async () => {
    const response = await openLink(new Request("https://app.test/portal/x"), { params: Promise.resolve({ token: "x" }) });
    expect([response.status, response.headers.get("set-cookie")]).toEqual([303, null]);
  });

  it("lets browsers name this site on its own forms", () => {
    // With "no-referrer" they send `Origin: null` and nobody can enter.
    expect(metadata.referrer).toBe("same-origin");
  });
});

describe("entering", () => {
  it("trades the link for a session that only this server holds", async () => {
    jar.set("pf_portal", LINK);
    calls.mockResolvedValue(Response.json({ session_token: FRESH, expires_at: "2027-04-01T00:00:00Z", batch_id: ID }, { status: 201 }));
    const response = await ask("POST", "enter");
    expect(sent().url).toBe("http://api.test/v2/portal/entry");
    expect(sent().headers.get("x-pf-portal-link")).toBe(LINK);
    expect([response.status, response.headers.get("location")]).toEqual([303, `/portal/envios/${ID}`]);
    const cookies = response.headers.getSetCookie();
    expect(cookies.find(cookie => cookie.startsWith(`pf_portal_session=${FRESH}`))).toMatch(/Path=\/portal;.*Expires=Thu, 01 Apr 2027.*HttpOnly/);
    expect(cookies.find(cookie => cookie.startsWith("pf_portal=;"))).toContain("Max-Age=0");
    expect(await response.text()).toBe("");
  });

  it.each([[409, "/portal"], [404, "/portal"], [429, "/portal"], [500, "/portal?error=1"]])("sends a %i back to the page that explains it", async (status, location) => {
    jar.set("pf_portal", LINK);
    calls.mockResolvedValue(Response.json({ code: "x" }, { status }));
    const response = await ask("POST", "enter");
    expect(response.headers.get("location")).toBe(location);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("refuses another site", async () => {
    jar.set("pf_portal", LINK);
    expect((await ask("POST", "enter", { headers: { origin: "https://evil.test" } })).status).toBe(403);
    expect(calls).not.toHaveBeenCalled();
  });
});

describe("relaying", () => {
  beforeEach(() => jar.set("pf_portal_session", SESSION));
  const json = { headers: { "content-type": "application/json" }, body: "{}" };

  it.each([["GET", "me"], ["GET", `submissions/${ID}/answer`], ["PUT", `submissions/${ID}/messages`], ["GET", `submissions/${ID}/../../me/company`], ["GET", "submissions/x"], ["POST", "entry"]])("does not know %s %s", async (method, path) => {
    expect((await relay(new Request("https://app.test/portal/api/x", { method, ...(method === "GET" ? {} : json) }), path)).status).toBe(404);
    expect(calls).not.toHaveBeenCalled();
  });

  it("passes an answer with the session in its header, and only the code of an error", async () => {
    calls.mockResolvedValue(Response.json({ code: "already_decided", error: "internal detail" }, { status: 409 }));
    const response = await ask("PUT", `submissions/${ID}/answer`, json);
    expect(sent()).toMatchObject({ url: `http://api.test/v2/portal/submissions/${ID}/answer`, method: "PUT" });
    expect(sent().headers.get("x-pf-portal-session")).toBe(SESSION);
    expect([response.status, await response.json()]).toEqual([409, { code: "already_decided" }]);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("guards writes: another site, another type, no session, too large", async () => {
    const path = `submissions/${ID}/answer`;
    expect((await ask("PUT", path, { ...json, headers: { ...json.headers, origin: "https://evil.test" } })).status).toBe(403);
    expect((await ask("PUT", path, { body: "{}", headers: { "content-type": "text/plain" } })).status).toBe(415);
    expect((await ask("PUT", path, { ...json, body: "x".repeat(17 * 1024) })).status).toBe(413);
    jar.clear();
    expect((await ask("PUT", path, json)).status).toBe(401);
    expect(calls).not.toHaveBeenCalled();
  });

  it("says that nothing answered instead of failing", async () => {
    calls.mockRejectedValue(new TypeError("fetch failed"));
    const response = await ask("GET", `submissions/${ID}`);
    expect([response.status, await response.json()]).toEqual([504, { code: "unavailable" }]);
  });

  it("hands the CV over in a box where it cannot run", async () => {
    calls.mockResolvedValue(new Response("%PDF", { headers: { "content-type": "application/pdf", "content-disposition": "inline; filename=x", "x-internal": "no" } }));
    const response = await ask("GET", `submissions/${ID}/cv`);
    expect(await response.text()).toBe("%PDF");
    expect(response.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
    expect([response.headers.get("x-content-type-options"), response.headers.get("x-internal")]).toEqual(["nosniff", null]);
  });

  it("forgets this device on leaving, even when the API is down", async () => {
    calls.mockRejectedValue(new TypeError("fetch failed"));
    const response = await ask("POST", "leave");
    expect(response.headers.get("location")).toBe("/portal?salir=1");
    expect(response.headers.getSetCookie().filter(cookie => cookie.includes("Max-Age=0"))).toHaveLength(2);
  });
});
