// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/features/company-site/sections-v2", () => ({ SECTIONS_V2_ENABLED: true, TALENT_CTA_ENABLED: false }));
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
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.mocked(getActionAccessToken).mockResolvedValue("server-token"); });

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
    ["another kind", { ...body, kind: "cover" }, 400, "invalid_request"],
    ["a missing size", { kind: "hero_video", content_type: "video/mp4" }, 400, "invalid_request"],
    ["a fractional size", { ...body, size: 1.5 }, 400, "invalid_request"],
    ["a zero size", { ...body, size: 0 }, 400, "invalid_request"],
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
