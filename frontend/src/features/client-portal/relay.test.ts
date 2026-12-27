// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => jar.has(name) ? { name, value: jar.get(name) } : undefined }), headers: async () => new Headers() }));
vi.mock("@/lib/env/server", () => ({ serverEnv: { apiBaseUrl: "http://api.test", apiTimeoutMs: 1000 } }));
vi.mock("@/lib/http/same-origin", () => ({ isSameOriginRequest: (request: Request) => request.headers.get("origin") !== "https://evil.test" }));

import { GET as openLink } from "@/app/(public)/portal/[token]/route";
import { GET as openStop, POST as oneClickStop } from "@/app/(public)/portal/[token]/recordatorios/route";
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

const form = (body: string) => ({ body, headers: { "content-type": "application/x-www-form-urlencoded" } });

describe("asking for a new link", () => {
  it("uses the link of this device and does not send an address", async () => {
    jar.set("pf_portal", LINK);
    calls.mockResolvedValue(new Response(null, { status: 202 }));
    expect((await ask("POST", "renew", form(""))).headers.get("location")).toBe("/portal?enviado=enlace");
    expect(sent()).toMatchObject({ url: "http://api.test/v2/portal/renew", method: "POST" });
    expect(sent().headers.get("x-pf-portal-link")).toBe(LINK);
    expect(calls.mock.calls[0][1].body).toBeUndefined();
  });

  it("uses a typed address before the link of this device", async () => {
    jar.set("pf_portal", LINK);
    calls.mockResolvedValue(new Response(null, { status: 202 }));
    expect((await ask("POST", "renew", form("email=+laura%2Bx%40cerroalto.mx+"))).headers.get("location")).toBe("/portal?enviado=correo");
    expect(sent().headers.get("x-pf-portal-link")).toBeNull();
    expect(JSON.parse(String(calls.mock.calls[0][1].body))).toEqual({ email: "laura+x@cerroalto.mx" });
  });

  it.each([[400, "correo"], [429, "espera"], [500, "enlace"]])("explains a %i", async (status, error) => {
    calls.mockResolvedValue(Response.json({ code: "x" }, { status }));
    expect((await ask("POST", "renew", form("email=a%40b.mx"))).headers.get("location")).toBe(`/portal?error=${error}`);
  });

  it("asks nothing without a link or an address, from another site, or with too much text", async () => {
    expect((await ask("POST", "renew", form(""))).headers.get("location")).toBe("/portal?error=correo");
    expect((await ask("POST", "renew", form(`email=${"x".repeat(3000)}`))).headers.get("location")).toBe("/portal?error=correo");
    expect((await ask("POST", "renew", { ...form("email=a%40b.mx"), headers: { origin: "https://evil.test" } })).status).toBe(403);
    expect(calls).not.toHaveBeenCalled();
  });
});

describe("stopping reminders", () => {
  const params = (token: string) => ({ params: Promise.resolve({ token }) });
  const address = `https://app.test/portal/${LINK}/recordatorios`;

  it("changes nothing when the link is only opened", async () => {
    const response = await openStop(new Request(address), params(LINK));
    expect([response.status, response.headers.get("location")]).toEqual([303, "/portal/recordatorios"]);
    expect(response.headers.get("set-cookie")).toContain(`pf_portal=${LINK}`);
    expect(calls).not.toHaveBeenCalled();
  });

  it.each([[204, "?listo=1"], [404, "?error=enlace"], [500, "?error=1"]])("asks the API and explains a %i", async (status, search) => {
    jar.set("pf_portal", LINK);
    calls.mockResolvedValue(new Response(null, { status }));
    expect((await ask("POST", "reminders")).headers.get("location")).toBe(`/portal/recordatorios${search}`);
    expect(sent()).toMatchObject({ url: "http://api.test/v2/portal/reminders/stop", method: "POST" });
    expect(sent().headers.get("x-pf-portal-link")).toBe(LINK);
  });

  it("lets a mail program do it with only the address of the link", async () => {
    calls.mockResolvedValue(new Response(null, { status: 204 }));
    expect((await oneClickStop(new Request(address, { method: "POST", ...form("List-Unsubscribe=One-Click") }), params(LINK))).status).toBe(200);
    expect(sent().headers.get("x-pf-portal-link")).toBe(LINK);
    expect((await oneClickStop(new Request(address, { method: "POST" }), params("x"))).status).toBe(404);
    expect(calls).toHaveBeenCalledOnce();
  });

  it("refuses the page's own button from another site", async () => {
    jar.set("pf_portal", LINK);
    expect((await ask("POST", "reminders", { headers: { origin: "https://evil.test" } })).status).toBe(403);
    expect(calls).not.toHaveBeenCalled();
  });
});

describe("relaying", () => {
  beforeEach(() => jar.set("pf_portal_session", SESSION));
  const json = { headers: { "content-type": "application/json" }, body: "{}" };

  it.each([["GET", "me"], ["GET", `submissions/${ID}/answer`], ["PUT", `submissions/${ID}/messages`], ["GET", `submissions/${ID}/../../me/company`], ["GET", "submissions/x"], ["POST", "entry"], ["POST", "interviews"], ["GET", `interviews/${ID}/confirm`], ["POST", `interviews/${ID}/cancel`], ["POST", "interviews/x/confirm"]])("does not know %s %s", async (method, path) => {
    expect((await relay(new Request("https://app.test/portal/api/x", { method, ...(method === "GET" ? {} : json) }), path)).status).toBe(404);
    expect(calls).not.toHaveBeenCalled();
  });

  it.each([["GET", "interviews"], ["POST", `interviews/${ID}/confirm`], ["POST", `interviews/${ID}/decline`]])("asks for their interviews: %s %s", async (method, path) => {
    calls.mockResolvedValue(Response.json({ items: [] }));
    expect((await ask(method, path, method === "GET" ? {} : json)).status).toBe(200);
    expect(sent()).toMatchObject({ url: `http://api.test/v2/portal/${path}`, method });
    expect(sent().headers.get("x-pf-portal-session")).toBe(SESSION);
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
