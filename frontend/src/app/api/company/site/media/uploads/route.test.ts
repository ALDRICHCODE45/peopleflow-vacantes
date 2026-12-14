// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const flags = vi.hoisted(() => ({ v2: true }));
vi.mock("@/features/company-site/sections-v2", () => ({ get SECTIONS_V2_ENABLED() { return flags.v2; }, TALENT_CTA_ENABLED: false }));
vi.mock("@/lib/auth/action-session", () => ({ getActionAccessToken: vi.fn().mockResolvedValue("server-token") }));
vi.mock("@/lib/env/server", () => ({ serverEnv: { apiBaseUrl: "http://localhost:8080", apiTimeoutMs: 50 } }));
import { getActionAccessToken } from "@/lib/auth/action-session";
import { POST } from "@/app/api/company/site/media/uploads/route";
import { INTERNAL_URL, PUBLIC_ORIGIN, stubPublicOrigin } from "@/lib/http/same-origin.fixture";

const MB = 1024 * 1024;
const uploadId = "0f8fad5b-d9cb-469f-a165-70867728950e";
const presigned = {
  upload_id: uploadId, method: "PUT",
  url: "https://media-bucket.s3.us-east-1.amazonaws.com/pending/abc?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=deadbeef",
  headers: { "Content-Type": "video/mp4" }, expires_at: "2026-12-11T10:15:00Z",
};
const body = { kind: "hero_video", content_type: "video/mp4", size: 14_766_410 };
const create = (payload: unknown = body, headers: Record<string, string> = {}, target = "http://localhost/api/company/site/media/uploads") =>
  new Request(target, { method: "POST", body: typeof payload === "string" ? payload : JSON.stringify(payload), headers: { "content-type": "application/json", ...headers } });
const backendCall = () => {
  const [input, init] = vi.mocked(fetch).mock.calls[0];
  return new Request(input as RequestInfo, init);
};
beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async () => Response.json(presigned, { status: 201 }))); });
afterEach(() => { flags.v2 = true; vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.mocked(getActionAccessToken).mockResolvedValue("server-token"); });

describe("POST /api/company/site/media/uploads (create a presigned hero video upload)", () => {
  it("forwards the strict body with the session token and passes the validated 201 through", async () => {
    const response = await POST(create());
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(presigned);
    const backend = backendCall();
    expect(backend.url).toBe("http://localhost:8080/v2/me/company/site/media/uploads");
    expect(backend.method).toBe("POST");
    expect(backend.headers.get("authorization")).toBe("Bearer server-token");
    expect(backend.headers.get("content-type")).toBe("application/json");
    expect(await backend.text()).toBe(JSON.stringify(body));
  });
  it("accepts the public Origin when request.url reports the internal host (Amplify)", async () => {
    stubPublicOrigin();
    expect((await POST(create(body, { origin: PUBLIC_ORIGIN }, `${INTERNAL_URL}/api/company/site/media/uploads`))).status).toBe(201);
  });
  it("refuses a cross-site request with 403 forbidden before the backend", async () => {
    stubPublicOrigin();
    const response = await POST(create(body, { origin: "https://evil.example" }));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "forbidden", code: "forbidden" });
    expect((await POST(create(body, { "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("answers 401 unauthenticated without a session token", async () => {
    vi.mocked(getActionAccessToken).mockResolvedValueOnce(null as unknown as string);
    const response = await POST(create());
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthenticated", code: "unauthenticated" });
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([
    ["an extra field", { ...body, filename: "x.mp4" }, 400, "invalid_request"],
    ["an unknown kind", { ...body, kind: "banner" }, 400, "invalid_request"],
    ["an empty kind", { ...body, kind: "" }, 400, "invalid_request"],
    ["a non-string kind", { ...body, kind: 1 }, 400, "invalid_request"],
    ["a null content type", { ...body, content_type: null }, 400, "invalid_request"],
    ["a missing size", { kind: "hero_video", content_type: "video/mp4" }, 400, "invalid_request"],
    ["a fractional size", { ...body, size: 1.5 }, 400, "invalid_request"],
    ["a zero size", { ...body, size: 0 }, 400, "invalid_request"],
    ["a negative size", { ...body, size: -1 }, 400, "invalid_request"],
    ["an image content type for the video", { ...body, content_type: "image/png" }, 415, "unsupported_media_type"],
    ["not JSON", "{oops", 400, "invalid_request"],
    ["another content type", { ...body, content_type: "video/quicktime" }, 415, "unsupported_media_type"],
    ["more than 20 MB", { ...body, size: 20 * MB + 1 }, 413, "payload_too_large"],
  ])("refuses %s before the backend", async (_label, payload, status, code) => {
    const response = await POST(create(payload));
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: code, code });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("lets exactly 20 MB through", async () => {
    expect((await POST(create({ ...body, size: 20 * MB }))).status).toBe(201);
  });
  it("refuses an oversized request body with 413 before reading it", async () => {
    const response = await POST(create(JSON.stringify({ ...body, pad: "x".repeat(8192) })));
    expect(response.status).toBe(413);
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([
    [400, "invalid_request", 400, "invalid_request"],
    [400, "validation_error", 400, "invalid_request"],
    [401, "unauthenticated", 401, "unauthenticated"],
    [403, "forbidden", 403, "forbidden"],
    [403, "company_inactive", 403, "company_inactive"],
    [413, "payload_too_large", 413, "payload_too_large"],
    [415, "unsupported_media_type", 415, "unsupported_media_type"],
    [503, "cv_storage_unavailable", 503, "cv_storage_unavailable"],
    [503, "something_else", 503, "unavailable"],
    [500, "internal_error", 502, "unrecognized_response"],
    [418, "teapot", 502, "unrecognized_response"],
  ])("maps a backend %s %s to %s %s without echoing its text", async (status, code, expectedStatus, expectedCode) => {
    vi.mocked(fetch).mockResolvedValue(Response.json({ error: "pq: secret at /srv/media", code, data: { path: "/srv" } }, { status }));
    const response = await POST(create());
    const text = await response.text();
    expect(response.status).toBe(expectedStatus);
    expect(JSON.parse(text)).toEqual({ error: expectedCode, code: expectedCode });
    expect(text).not.toContain("secret");
  });
  it.each([
    ["a relative url", { ...presigned, url: "/pending/abc" }],
    ["a non-http url", { ...presigned, url: "javascript:alert(1)" }],
    ["a url with credentials", { ...presigned, url: "https://user:pw@bucket.example/pending/abc" }],
    ["another method", { ...presigned, method: "POST" }],
    ["extra headers", { ...presigned, headers: { "Content-Type": "video/mp4", "x-amz-acl": "public-read" } }],
    ["another content type header", { ...presigned, headers: { "Content-Type": "text/html" } }],
    ["a malformed upload id", { ...presigned, upload_id: "../../etc" }],
    ["a missing expires_at", { upload_id: uploadId, method: "PUT", url: presigned.url, headers: presigned.headers }],
  ])("treats a 201 with %s as an unrecognized response", async (_label, value) => {
    vi.mocked(fetch).mockResolvedValue(Response.json(value, { status: 201 }));
    const response = await POST(create());
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "unrecognized_response", code: "unrecognized_response" });
  });
  it("drops unknown fields of a valid 201", async () => {
    vi.mocked(fetch).mockResolvedValue(Response.json({ ...presigned, bucket: "internal-bucket" }, { status: 201 }));
    expect(await (await POST(create())).json()).toEqual(presigned);
  });
  it("a backend that cannot be reached is 503 no_response", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("fetch failed"));
    const response = await POST(create());
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "no_response", code: "no_response" });
  });
  it("never follows a backend redirect", async () => {
    await POST(create());
    expect(backendCall().redirect).toBe("error");
  });
});

describe("POST /api/company/site/media/uploads — image kinds (L14)", () => {
  const image = (kind: string, contentType: string, size = 1024) => ({ kind, content_type: contentType, size });
  const presignedFor = (contentType: string) => ({ ...presigned, headers: { "Content-Type": contentType } });
  it.each([
    ["cover", "image/jpeg"], ["cover", "image/png"], ["cover", "image/webp"],
    ["gallery", "image/jpeg"], ["portrait", "image/png"], ["story", "image/webp"],
    ["logo", "image/png"], ["logo", "image/webp"],
  ])("forwards a %s %s and passes the presigned PUT through", async (kind, contentType) => {
    vi.mocked(fetch).mockResolvedValue(Response.json(presignedFor(contentType), { status: 201 }));
    const response = await POST(create(image(kind, contentType)));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(presignedFor(contentType));
    expect(await backendCall().text()).toBe(JSON.stringify(image(kind, contentType)));
  });
  it("lets exactly 5 MB through", async () => {
    vi.mocked(fetch).mockResolvedValue(Response.json(presignedFor("image/png"), { status: 201 }));
    expect((await POST(create(image("cover", "image/png", 5 * MB)))).status).toBe(201);
  });
  it.each([
    ["a JPEG logo", image("logo", "image/jpeg"), 415, "unsupported_media_type"],
    ["a GIF cover", image("cover", "image/gif"), 415, "unsupported_media_type"],
    ["an MP4 gallery", image("gallery", "video/mp4"), 415, "unsupported_media_type"],
    ["an image over 5 MB", image("story", "image/jpeg", 5 * MB + 1), 413, "payload_too_large"],
    ["a logo over 5 MB", image("logo", "image/png", 5 * MB + 1), 413, "payload_too_large"],
    // Same order as the backend: kind → content_type → size over the limit → size < 1.
    ["an unknown kind with a bad type", image("banner", "image/gif"), 400, "invalid_request"],
    ["a bad type over the limit", image("cover", "image/gif", 6 * MB), 415, "unsupported_media_type"],
    ["a bad type with a zero size", image("cover", "image/gif", 0), 415, "unsupported_media_type"],
    ["a zero-byte image", image("cover", "image/png", 0), 400, "invalid_request"],
  ])("refuses %s before the backend", async (_label, payload, status, code) => {
    const response = await POST(create(payload));
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: code, code });
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([
    ["the video type", { "Content-Type": "video/mp4" }],
    ["another image type", { "Content-Type": "image/jpeg" }],
    ["an extra header", { "Content-Type": "image/png", "x-amz-acl": "public-read" }],
    ["no header", {}],
  ])("treats a 201 signed with %s instead of the declared type as unrecognized", async (_label, headers) => {
    vi.mocked(fetch).mockResolvedValue(Response.json({ ...presigned, headers }, { status: 201 }));
    const response = await POST(create(image("cover", "image/png")));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "unrecognized_response", code: "unrecognized_response" });
  });
  it("with sections v2 off, the photo kinds and the company logo are accepted, the hero video is not (S5)", async () => {
    flags.v2 = false;
    for (const payload of [image("cover", "image/png"), image("logo", "image/png")]) {
      vi.mocked(fetch).mockResolvedValue(Response.json(presignedFor("image/png"), { status: 201 }));
      expect((await POST(create(payload))).status).toBe(201);
    }
    expect(JSON.parse(await backendCall().text())).toMatchObject({ kind: "cover" });
    expect(JSON.parse(await new Request(vi.mocked(fetch).mock.calls[1][0] as RequestInfo, vi.mocked(fetch).mock.calls[1][1]).text())).toMatchObject({ kind: "logo" });
    vi.mocked(fetch).mockClear();
    const response = await POST(create(body));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_request", code: "invalid_request" });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("POST /api/company/site/media/uploads — backend without direct uploads (deployed before it)", () => {
  const unavailable = { error: "direct_upload_unavailable", code: "direct_upload_unavailable" };
  const cover = { kind: "cover", content_type: "image/png", size: 1024 };
  it.each([
    ["a 404 non-JSON (route missing)", () => new Response("404 page not found\n", { status: 404, headers: { "content-type": "text/plain" } })],
    ["a 404 JSON not-found envelope", () => Response.json({ error: "not found", code: "not_found" }, { status: 404 })],
    ["a 404 JSON without code", () => Response.json({ message: "Not Found" }, { status: 404 })],
    ["a 405", () => new Response("method not allowed", { status: 405 })],
    ["a 405 JSON", () => Response.json({ code: "method_not_allowed" }, { status: 405 })],
    ["a 501", () => new Response("", { status: 501 })],
  ])("answers %s with 503 direct_upload_unavailable, for images and the video", async (_label, answer) => {
    for (const payload of [cover, body]) {
      vi.mocked(fetch).mockResolvedValue(answer());
      const response = await POST(create(payload));
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual(unavailable);
    }
  });
  it.each([
    ["415 unsupported_media_type", () => Response.json({ error: "unsupported", code: "unsupported_media_type" }, { status: 415 })],
    ["400 validation_error on kind", () => Response.json({ error: "validation failed", code: "validation_error", fields: [{ field: "kind", code: "invalid" }] }, { status: 400 })],
  ])("for an image, a video-only backend's %s means direct uploads are unavailable", async (_label, answer) => {
    vi.mocked(fetch).mockResolvedValue(answer());
    const response = await POST(create(cover));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual(unavailable);
  });
  it("for the video, a backend 415 stays 415 and a validation_error stays invalid_request", async () => {
    vi.mocked(fetch).mockResolvedValue(Response.json({ code: "unsupported_media_type" }, { status: 415 }));
    expect(await (await POST(create())).json()).toEqual({ error: "unsupported_media_type", code: "unsupported_media_type" });
    vi.mocked(fetch).mockResolvedValue(Response.json({ code: "validation_error", fields: [{ field: "kind", code: "invalid" }] }, { status: 400 }));
    expect(await (await POST(create())).json()).toEqual({ error: "invalid_request", code: "invalid_request" });
  });
  it("for an image, a validation_error on another field stays invalid_request", async () => {
    vi.mocked(fetch).mockResolvedValue(Response.json({ code: "validation_error", fields: [{ field: "size", code: "invalid" }] }, { status: 400 }));
    const response = await POST(create(cover));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_request", code: "invalid_request" });
  });
});
