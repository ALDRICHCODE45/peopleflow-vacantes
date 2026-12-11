// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const flags = vi.hoisted(() => ({ v2: true }));
vi.mock("@/features/company-site/sections-v2", () => ({ get SECTIONS_V2_ENABLED() { return flags.v2; }, TALENT_CTA_ENABLED: false }));
vi.mock("@/lib/auth/action-session", () => ({ getActionAccessToken: vi.fn().mockResolvedValue("server-token") }));
vi.mock("@/lib/env/server", () => ({ serverEnv: { apiBaseUrl: "http://localhost:8080", apiTimeoutMs: 50 } }));
import { getActionAccessToken } from "@/lib/auth/action-session";
import { POST } from "@/app/api/company/site/media/uploads/[id]/complete/route";
import { INTERNAL_URL, PUBLIC_ORIGIN, stubPublicOrigin } from "@/lib/http/same-origin.fixture";

const uploadId = "0f8fad5b-d9cb-469f-a165-70867728950e";
const mediaId = "12345678-1234-4123-8123-123456789abc";
const created = { id: mediaId, kind: "hero_video", url: `/v2/company-sites/media/${mediaId}`, width: null, height: null, duration_ms: 12000, content_type: "video/mp4" };
const complete = (id = uploadId, headers: Record<string, string> = {}, base = "http://localhost") =>
  POST(new Request(`${base}/api/company/site/media/uploads/${id}/complete`, { method: "POST", headers }), { params: Promise.resolve({ id }) });
const backendCall = () => {
  const [input, init] = vi.mocked(fetch).mock.calls[0];
  return new Request(input as RequestInfo, init);
};
beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async () => Response.json(created, { status: 201 }))); });
afterEach(() => { flags.v2 = true; vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.mocked(getActionAccessToken).mockResolvedValue("server-token"); });

describe("POST /api/company/site/media/uploads/[id]/complete", () => {
  it("completes with the session token, no body, and passes the 201 media through", async () => {
    const response = await complete();
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(created);
    const backend = backendCall();
    expect(backend.url).toBe(`http://localhost:8080/v2/me/company/site/media/uploads/${uploadId}/complete`);
    expect(backend.method).toBe("POST");
    expect(backend.headers.get("authorization")).toBe("Bearer server-token");
    expect(backend.redirect).toBe("error");
    expect(await backend.text()).toBe("");
  });
  it("a replay (200) is also a success, kept as 200", async () => {
    vi.mocked(fetch).mockResolvedValue(Response.json(created, { status: 200 }));
    const response = await complete();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(created);
  });
  it("accepts the public Origin when request.url reports the internal host (Amplify)", async () => {
    stubPublicOrigin();
    expect((await complete(uploadId, { origin: PUBLIC_ORIGIN }, INTERNAL_URL)).status).toBe(201);
  });
  it("refuses a cross-site request with 403 and a missing token with 401, before the backend", async () => {
    stubPublicOrigin();
    expect((await complete(uploadId, { origin: "https://evil.example" })).status).toBe(403);
    vi.mocked(getActionAccessToken).mockResolvedValueOnce(null as unknown as string);
    const response = await complete();
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthenticated", code: "unauthenticated" });
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each(["not-a-uuid", "..%2F..%2Fadmin", "0f8fad5b-d9cb-469f-a165-70867728950", `${uploadId}x`])("refuses the id %s with 404 not_found before the backend", async id => {
    const response = await complete(id);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not_found", code: "not_found" });
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([
    [404, "not_found", 404, "not_found"],
    [422, "video_invalid", 422, "video_invalid"],
    [422, "video_too_long", 422, "video_too_long"],
    [422, "media_limit_reached", 422, "media_limit_reached"],
    [422, "some_new_code", 422, "video_too_long"],
    [415, "unsupported_media_type", 415, "unsupported_media_type"],
    [413, "payload_too_large", 413, "payload_too_large"],
    [500, "internal_error", 500, "internal_error"],
    [500, "panic", 502, "unrecognized_response"],
    [401, "unauthenticated", 401, "unauthenticated"],
    [403, "forbidden", 403, "forbidden"],
    [503, "cv_storage_unavailable", 503, "cv_storage_unavailable"],
    [409, "conflict", 502, "unrecognized_response"],
  ])("maps a backend %s %s to %s %s without echoing its text", async (status, code, expectedStatus, expectedCode) => {
    vi.mocked(fetch).mockResolvedValue(Response.json({ error: "pq: secret at /srv/media", code, data: { max_ms: 30000, duration_ms: 45000 } }, { status }));
    const response = await complete();
    const text = await response.text();
    expect(response.status).toBe(expectedStatus);
    expect(JSON.parse(text)).toEqual({ error: expectedCode, code: expectedCode });
    expect(text).not.toContain("secret");
  });
  it.each([
    ["another kind", { ...created, kind: "cover" }],
    ["a missing id", { ...created, id: undefined }],
    ["an image content type", { ...created, content_type: "text/html" }],
    ["an image content type on the video", { ...created, content_type: "image/png" }],
    ["a JPEG logo", { ...created, kind: "logo", width: 64, height: 64, duration_ms: undefined, content_type: "image/jpeg" }],
  ])("treats a success with %s as an unrecognized response", async (_label, value) => {
    vi.mocked(fetch).mockResolvedValue(Response.json(value, { status: 201 }));
    const response = await complete();
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "unrecognized_response", code: "unrecognized_response" });
  });
  it("a backend that cannot be reached is 503 no_response", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("fetch failed"));
    const response = await complete();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "no_response", code: "no_response" });
  });
});

describe("POST /api/company/site/media/uploads/[id]/complete — image kinds (L14)", () => {
  const image = (kind: string, contentType: string) => ({ id: mediaId, kind, url: `/v2/company-sites/media/${mediaId}`, width: 800, height: 600, content_type: contentType });
  it.each([
    ["cover", "image/jpeg", 201], ["gallery", "image/png", 201], ["portrait", "image/webp", 200], ["story", "image/jpeg", 201], ["logo", "image/webp", 201], ["logo", "image/png", 200],
  ] as const)("passes a completed %s %s (%s) through", async (kind, contentType, status) => {
    vi.mocked(fetch).mockResolvedValue(Response.json(image(kind, contentType), { status }));
    const response = await complete();
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual(image(kind, contentType));
  });
  it.each([
    [415, "unsupported_media_type"], [422, "image_too_small"], [422, "image_too_large"], [422, "media_limit_reached"],
    [404, "not_found"], [500, "internal_error"],
  ])("forwards the image error %s %s", async (status, code) => {
    vi.mocked(fetch).mockResolvedValue(Response.json({ error: "secret", code }, { status }));
    const response = await complete();
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: code, code });
  });
  it("a backend 503 is unavailable", async () => {
    vi.mocked(fetch).mockResolvedValue(Response.json({ error: "secret", code: "maintenance" }, { status: 503 }));
    const response = await complete();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "unavailable", code: "unavailable" });
  });
  it("completes images with sections v2 off (only the backend knows the upload's kind)", async () => {
    flags.v2 = false;
    vi.mocked(fetch).mockResolvedValue(Response.json(image("cover", "image/png"), { status: 201 }));
    expect((await complete()).status).toBe(201);
  });
});
