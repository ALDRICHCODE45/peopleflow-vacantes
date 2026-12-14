import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const env = vi.hoisted(() => ({ reads: 0 }));
vi.mock("@/lib/env/server", () => ({ get serverEnv() { env.reads++; return { apiBaseUrl: "https://api.example.test", apiTimeoutMs: 50 }; } }));
import { removeCompanyLogo, setCompanyLogo } from "./logo-client";

const mediaId = "12345678-1234-4123-8123-123456789abc";
const logo = { logo_url: `https://app.staging.peopleflow.tech/media/sitios/${mediaId}`, logo_media_id: mediaId, updated_at: "2026-12-12T10:00:00.123456Z" };
const fetchMock = vi.fn();
beforeEach(() => { env.reads = 0; fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it("PUTs exactly {media_id} to /v2/me/company/logo with the bearer token, no CAS header, no redirects", async () => {
  fetchMock.mockResolvedValue(Response.json({ ...logo, extra: "dropped" }));
  expect(await setCompanyLogo({ token: " secret ", mediaId })).toEqual({ ok: true, data: logo });
  const [url, init] = fetchMock.mock.calls[0];
  expect(String(url)).toBe("https://api.example.test/v2/me/company/logo");
  expect(init.method).toBe("PUT");
  expect(init.body).toBe(JSON.stringify({ media_id: mediaId }));
  expect(init.redirect).toBe("error"); expect(init.cache).toBe("no-store");
  const headers = new Headers(init.headers);
  expect(headers.get("authorization")).toBe("Bearer secret");
  expect(headers.get("if-unmodified-since")).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it.each([
  ["a relative logo_url", { ...logo, logo_url: `/media/sitios/${mediaId}` }],
  ["a non-http logo_url", { ...logo, logo_url: "javascript:alert(1)" }],
  ["a missing logo_url", { logo_media_id: mediaId, updated_at: logo.updated_at }],
  ["a malformed media id", { ...logo, logo_media_id: "../x" }],
  ["a malformed updated_at", { ...logo, updated_at: "ayer" }],
])("rejects a 200 with %s", async (_label, body) => {
  fetchMock.mockResolvedValue(Response.json(body));
  expect(await setCompanyLogo({ token: "secret", mediaId })).toMatchObject({ ok: false, error: { kind: "invalid_response" } });
});
it("treats another success status as an invalid response", async () => {
  fetchMock.mockResolvedValue(Response.json(logo, { status: 201 }));
  expect(await setCompanyLogo({ token: "secret", mediaId })).toMatchObject({ ok: false, error: { kind: "invalid_response" } });
});
it("decodes the validation_error envelope with its fields, keeping only code and fields", async () => {
  fetchMock.mockResolvedValue(Response.json({ error: "pq: secret", code: "validation_error", fields: [{ field: "media_id", code: "invalid" }], token: "secret" }, { status: 400 }));
  const result = await setCompanyLogo({ token: "secret", mediaId });
  expect(result).toEqual({ ok: false, error: { kind: "status", status: 400, retryable: false }, envelope: { code: "validation_error", fields: [{ field: "media_id", code: "invalid" }] } });
  expect(JSON.stringify(result)).not.toContain("secret");
});
it.each([401, 403, 503])("passes status %s through without retrying", async status => {
  fetchMock.mockResolvedValue(Response.json({ error: "x", code: "c" }, { status }));
  expect(await setCompanyLogo({ token: "secret", mediaId })).toEqual({ ok: false, error: { kind: "status", status, retryable: false }, envelope: { code: "c" } });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it("DELETEs /v2/me/company/logo without a body and accepts only 204", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(Response.json({}, { status: 200 }));
  expect(await removeCompanyLogo({ token: " secret " })).toEqual({ ok: true, data: null });
  const [url, init] = fetchMock.mock.calls[0];
  expect(String(url)).toBe("https://api.example.test/v2/me/company/logo");
  expect(init.method).toBe("DELETE"); expect(init.body).toBeUndefined();
  expect(init.redirect).toBe("error"); expect(init.cache).toBe("no-store");
  expect(new Headers(init.headers).get("authorization")).toBe("Bearer secret");
  expect(await removeCompanyLogo({ token: "secret" })).toEqual({ ok: false, error: { kind: "invalid_response", retryable: false } });
});
it.each([401, 403, 503])("DELETE passes status %s through", async status => {
  fetchMock.mockResolvedValue(Response.json({ error: "secret", code: "c" }, { status }));
  const result = await removeCompanyLogo({ token: "secret" });
  expect(result).toEqual({ ok: false, error: { kind: "status", status, retryable: false } });
});
it("classifies network failures and timeouts without retrying", async () => {
  fetchMock.mockRejectedValue(new TypeError("redirect"));
  expect(await setCompanyLogo({ token: "secret", mediaId })).toEqual({ ok: false, error: { kind: "network", retryable: false } });
  expect(await removeCompanyLogo({ token: "secret" })).toEqual({ ok: false, error: { kind: "network", retryable: false } });
  vi.useFakeTimers();
  fetchMock.mockImplementation((_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(new Error("abort")))));
  // One at a time: concurrent dynamic imports of the mocked env module race in vite-node.
  const put = setCompanyLogo({ token: "secret", mediaId });
  await vi.advanceTimersByTimeAsync(60);
  expect(await put).toEqual({ ok: false, error: { kind: "timeout", retryable: false } });
  const del = removeCompanyLogo({ token: "secret" });
  await vi.advanceTimersByTimeAsync(60);
  expect(await del).toEqual({ ok: false, error: { kind: "timeout", retryable: false } });
});
it.each([undefined, "", "  "])("fails closed before env for token %s", async token => {
  expect(await setCompanyLogo({ token: token as string, mediaId })).toEqual({ ok: false, error: { kind: "missing_token", retryable: false } });
  expect(await removeCompanyLogo({ token: token as string })).toEqual({ ok: false, error: { kind: "missing_token", retryable: false } });
  expect(env.reads).toBe(0); expect(fetchMock).not.toHaveBeenCalled();
});
