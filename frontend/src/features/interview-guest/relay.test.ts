// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => jar.has(name) ? { name, value: jar.get(name) } : undefined }), headers: async () => new Headers() }));
vi.mock("@/lib/env/server", () => ({ serverEnv: { apiBaseUrl: "http://api.test", apiTimeoutMs: 1000 } }));
vi.mock("@/lib/http/same-origin", () => ({ isSameOriginRequest: (request: Request) => request.headers.get("origin") !== "https://evil.test" }));

import { metadata } from "@/app/(public)/entrevista/layout";
import { GET as openLink } from "@/app/(public)/entrevista/[token]/route";
import { relay } from "./relay";
import { cookieName, linkId, readInterview } from "./server";
import { interview } from "./testing";

const TOKEN = "T".repeat(43), OTHER = "O".repeat(43), ID = linkId(TOKEN);
const calls = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const open = (token: string, search = "") => openLink(new Request(`https://inner.test/entrevista/${token}${search}`), { params: Promise.resolve({ token }) });
const ask = (method: string, path: string, body?: string, headers: Record<string, string> = { "content-type": "application/json" }) => relay(new Request(`https://app.test/entrevista/api/${path}`, { method, body, headers }), path.split("/"));

beforeEach(() => { jar.clear(); calls.mockReset(); vi.stubGlobal("fetch", calls); });
afterEach(() => vi.unstubAllGlobals());

it("moves the secret to a cookie of its own and answers nothing", async () => {
  const response = await open(TOKEN, "?respuesta=si");
  expect([response.status, response.headers.get("location")]).toEqual([303, `/entrevista?enlace=${ID}&respuesta=si`]);
  expect(response.headers.get("location")).not.toContain(TOKEN);
  expect(response.headers.get("set-cookie")).toMatch(new RegExp(`^${cookieName(ID)}=${TOKEN}; Path=/entrevista;.*HttpOnly; SameSite=lax`, "i"));
  expect(calls).not.toHaveBeenCalled(); // a mail filter that opens «Confirmo» confirms nobody
  expect((await open(TOKEN, "?respuesta=<x>")).headers.get("location")).toBe(`/entrevista?enlace=${ID}`);
  expect((await open("x")).headers.get("set-cookie")).toBeNull();
  // With "no-referrer" browsers send `Origin: null` and no answer would be accepted.
  expect(metadata.referrer).toBe("same-origin");
});

it("answers for the link of its own tab, never for the last one opened", async () => {
  jar.set(cookieName(ID), TOKEN).set(cookieName(linkId(OTHER)), OTHER);
  calls.mockImplementation(async () => Response.json(interview()));
  await ask("POST", `${ID}/confirm`, '{"sequence":1}');
  expect(calls.mock.calls[0][0]).toBe("http://api.test/v2/interview/confirm");
  expect(new Headers(calls.mock.calls[0][1].headers).get("x-pf-interview-link")).toBe(TOKEN);
  await ask("GET", `${linkId(OTHER)}/now`);
  expect(calls.mock.calls[1][0]).toBe("http://api.test/v2/interview/");
  expect(new Headers(calls.mock.calls[1][1].headers).get("x-pf-interview-link")).toBe(OTHER);
});

it("refuses what the page never asks", async () => {
  jar.set(cookieName(ID), TOKEN);
  for (const [method, path] of [["GET", `${ID}/confirm`], ["POST", `${ID}/now`], ["GET", ID], ["GET", `${ID}/now/x`], ["GET", `${linkId(OTHER)}/now`], ["GET", "../now"]]) expect([path, (await ask(method, path)).status]).toEqual([path, 404]);
  expect((await ask("POST", `${ID}/confirm`, "{}", { "content-type": "application/json", origin: "https://evil.test" })).status).toBe(403);
  expect((await ask("POST", `${ID}/confirm`, "x", { "content-type": "text/plain" })).status).toBe(415);
  expect((await ask("POST", `${ID}/decline`, "x".repeat(9000))).status).toBe(413);
  expect(calls).not.toHaveBeenCalled();
});

it("passes the reason of a refusal and nothing else, and says when nobody answered", async () => {
  jar.set(cookieName(ID), TOKEN);
  calls.mockResolvedValueOnce(Response.json({ error: "interview changed", code: "interview_changed", data: { secret: 1 } }, { status: 409, headers: { "retry-after": "5" } }));
  const refused = await ask("POST", `${ID}/confirm`, '{"sequence":1}');
  expect([refused.status, await refused.json(), refused.headers.get("retry-after")]).toEqual([409, { code: "interview_changed" }, "5"]);
  calls.mockRejectedValueOnce(new Error("down"));
  expect((await ask("GET", `${ID}/now`)).status).toBe(504);
});

it("hands over the calendar file to download", async () => {
  jar.set(cookieName(ID), TOKEN);
  calls.mockResolvedValue(new Response("BEGIN:VCALENDAR", { headers: { "content-type": "text/calendar" } }));
  const file = await ask("GET", `${ID}/calendar`);
  expect([file.headers.get("content-type"), file.headers.get("content-disposition"), file.headers.get("cache-control"), await file.text()]).toEqual(["text/calendar; charset=utf-8", 'attachment; filename="entrevista.ics"', "no-store", "BEGIN:VCALENDAR"]);
});

it("reads nothing without the cookie of that link", async () => {
  jar.set(cookieName(ID), OTHER);
  expect(await readInterview(ID)).toEqual({ ok: false, reason: "missing" });
  expect(calls).not.toHaveBeenCalled();
});
