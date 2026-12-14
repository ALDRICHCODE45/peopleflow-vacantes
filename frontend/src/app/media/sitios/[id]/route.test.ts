// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/media/sitios/[id]/route";
vi.mock("@/lib/env/server", () => ({ serverEnv: { apiBaseUrl: "http://localhost:8080", apiTimeoutMs: 30 } }));
const id = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d94";
const call = (value = id) => GET(new Request("http://localhost/media/sitios/" + value, { headers: { cookie: "session=private", authorization: "Bearer private" } }), { params: Promise.resolve({ id: value }) });
afterEach(() => vi.unstubAllGlobals());
it("invalid UUID gives 404 without fetching", async () => {
  vi.stubGlobal("fetch", vi.fn()); expect((await call("nope")).status).toBe(404); expect(fetch).not.toHaveBeenCalled();
});
it.each(["image/jpeg", "image/png", "image/webp"])("streams %s and only safe response headers without cookie/auth", async type => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("image bytes", { headers: { "content-type": type, "cache-control": "public, max-age=31536000, immutable", "set-cookie": "secret=value" } })));
  const response = await call(); expect(response.status).toBe(200); expect(await response.text()).toBe("image bytes");
  expect(response.headers.get("content-type")).toBe(type); expect(response.headers.get("cache-control")).toContain("immutable"); expect(response.headers.get("x-content-type-options")).toBe("nosniff"); expect(response.headers.has("set-cookie")).toBe(false);
  const outbound = vi.mocked(fetch).mock.calls[0][0] as Request;
  expect(outbound.url).toBe(`http://localhost:8080/v2/company-sites/media/${id}`);
  expect(outbound.redirect).toBe("error"); expect(outbound.credentials).toBe("omit"); expect(outbound.signal).toBeInstanceOf(AbortSignal);
  expect(outbound.headers.has("cookie")).toBe(false); expect(outbound.headers.has("authorization")).toBe(false);
});
it.each(["text/html", "image/svg+xml", "application/octet-stream", ""])("rejects content type %s", async type => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("unsafe", { headers: { "content-type": type } })));
  expect((await call()).status).toBe(502);
});
it.each([404, 403, 500, 302, 204])("handles upstream status %s without leaking its body", async status => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(status === 204 ? null : "private upstream error", { status })));
  const response = await call(); expect(response.status).toBe(status === 404 ? 404 : 502); expect(response.headers.get("x-content-type-options")).toBe("nosniff"); expect(await response.text()).not.toContain("private upstream");
});
it("preserves upstream cache policy for a 404 without forwarding its JSON body", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"error":"missing"}', { status: 404, headers: { "cache-control": "public, max-age=60", "content-type": "application/json" } })));
  const response = await call();
  expect(response.status).toBe(404); expect(response.headers.get("cache-control")).toBe("public, max-age=60"); expect(await response.text()).toBe("");
});
it("handles network errors and an upstream timeout", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline"))); expect((await call()).status).toBe(502);
  vi.stubGlobal("fetch", vi.fn((request: Request) => new Promise((_resolve, reject) => request.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))))); expect((await call()).status).toBe(502);
});

// Slice B: the hero background video is served with Range/206 so browsers can seek and stream it.
const ranged = (range?: string) => GET(new Request("http://localhost/media/sitios/" + id, { headers: { cookie: "session=private", ...(range ? { range } : {}) } }), { params: Promise.resolve({ id }) });
it("an image 200 is unchanged and never forwards a Range it wasn't sent", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("image bytes", { headers: { "content-type": "image/png", "content-length": "11" } })));
  const response = await ranged();
  expect(response.status).toBe(200); expect(await response.text()).toBe("image bytes");
  expect(response.headers.get("content-length")).toBe("11");
  expect((vi.mocked(fetch).mock.calls[0][0] as Request).headers.has("range")).toBe(false);
});
it("forwards Range and passes back a 206 video/mp4 with its range headers", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("0123", { status: 206, headers: {
    "content-type": "video/mp4", "content-range": "bytes 0-3/2000000", "accept-ranges": "bytes", "content-length": "4", "cache-control": "public, max-age=31536000, immutable", "set-cookie": "a=b", "etag": "\"x\"",
  } })));
  const response = await ranged("bytes=0-3");
  const outbound = vi.mocked(fetch).mock.calls[0][0] as Request;
  expect(outbound.headers.get("range")).toBe("bytes=0-3");
  expect(outbound.headers.has("cookie")).toBe(false);
  expect(response.status).toBe(206);
  expect(await response.text()).toBe("0123");
  expect(response.headers.get("content-type")).toBe("video/mp4");
  expect(response.headers.get("content-range")).toBe("bytes 0-3/2000000");
  expect(response.headers.get("accept-ranges")).toBe("bytes");
  expect(response.headers.get("content-length")).toBe("4");
  expect(response.headers.get("cache-control")).toContain("immutable");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.has("set-cookie")).toBe(false);
});
// Amplify WEB_COMPUTE refuses large responses (413, empty body): a video is never passed through whole.
const CHUNK = 2 * 1024 * 1024;
it("never passes a whole video/mp4 200 through: re-asks for the first chunk and answers its 206", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(new Response("whole video", { headers: { "content-type": "video/mp4", "accept-ranges": "bytes", "content-length": "11" } }))
    .mockResolvedValueOnce(new Response("first", { status: 206, headers: { "content-type": "video/mp4", "content-range": `bytes 0-${CHUNK - 1}/14900000`, "accept-ranges": "bytes", "content-length": "5" } })));
  const response = await ranged();
  const calls = vi.mocked(fetch).mock.calls.map(([request]) => (request as Request).headers.get("range"));
  expect(calls).toEqual([null, `bytes=0-${CHUNK - 1}`]);
  expect(response.status).toBe(206); expect(await response.text()).toBe("first");
  expect(response.headers.get("content-range")).toBe(`bytes 0-${CHUNK - 1}/14900000`);
  expect(response.headers.get("accept-ranges")).toBe("bytes"); expect(response.headers.get("content-length")).toBe("5");
});
it.each([
  ["bytes=0-", `bytes=0-${CHUNK - 1}`],
  ["bytes=5000000-", `bytes=5000000-${5000000 + CHUNK - 1}`],
  ["bytes=0-14899999", `bytes=0-${CHUNK - 1}`],
  [`bytes=10-${10 + CHUNK - 1}`, `bytes=10-${10 + CHUNK - 1}`],
  ["bytes=100-199", "bytes=100-199"],
  [`bytes=-${CHUNK + 1}`, `bytes=-${CHUNK}`],
  ["bytes=-500", "bytes=-500"],
])("clamps the range %s to at most one 2 MiB chunk upstream (%s)", async (range, sent) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("x", { status: 206, headers: { "content-type": "video/mp4", "content-range": "bytes 0-0/14900000" } })));
  const response = await ranged(range);
  expect(response.status).toBe(206); expect(response.headers.get("content-range")).toBe("bytes 0-0/14900000");
  expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  expect((vi.mocked(fetch).mock.calls[0][0] as Request).headers.get("range")).toBe(sent);
});
it("passes back 416 with its Content-Range and no body", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("nope", { status: 416, headers: { "content-range": "bytes */2000", "content-type": "text/plain" } })));
  const response = await ranged("bytes=5000-");
  expect(response.status).toBe(416); expect(response.headers.get("content-range")).toBe("bytes */2000"); expect(await response.text()).toBe("");
  expect(response.headers.get("cache-control")).toBe("no-store"); expect(response.headers.get("x-content-type-options")).toBe("nosniff");
});
it("a 416 is never cacheable, even if the upstream said otherwise", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 416, headers: { "content-range": "bytes */2000", "cache-control": "public, max-age=31536000, immutable" } })));
  expect((await ranged("bytes=2000-")).headers.get("cache-control")).toBe("no-store");
});
it.each(["bytes=-0", "bytes=9-3"])("forwards the single-range-looking %s and turns the upstream's whole-video 200 into the first chunk", async range => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(new Response("whole video", { headers: { "content-type": "video/mp4", "accept-ranges": "bytes", "content-length": "11" } }))
    .mockResolvedValueOnce(new Response("whole video", { status: 206, headers: { "content-type": "video/mp4", "content-range": "bytes 0-10/11", "content-length": "11" } })));
  const response = await ranged(range);
  expect((vi.mocked(fetch).mock.calls[0][0] as Request).headers.get("range")).toBe(range);
  expect((vi.mocked(fetch).mock.calls[1][0] as Request).headers.get("range")).toBe(`bytes=0-${CHUNK - 1}`);
  expect(response.status).toBe(206); expect(await response.text()).toBe("whole video");
  expect(response.headers.get("content-range")).toBe("bytes 0-10/11"); expect(response.headers.get("content-length")).toBe("11");
});
it("answers 502 when the upstream still sends a whole video after the first-chunk request", async () => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response("whole video", { headers: { "content-type": "video/mp4" } })));
  expect((await ranged()).status).toBe(502);
  expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
});
it.each(["items=0-3", "bytes=0-3,5-9", "bytes=0-3, 5-9", "bytes=abc", "bytes=", "bytes=-", `bytes=0-${"9".repeat(40)}`])("drops a malformed or multi Range %s instead of forwarding it", async range => {
  // An image keeps its whole-file 200 (a video 200 is re-asked as its first chunk, covered above).
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("image", { headers: { "content-type": "image/jpeg" } })));
  expect((await ranged(range)).status).toBe(200);
  expect((vi.mocked(fetch).mock.calls[0][0] as Request).headers.has("range")).toBe(false);
});
it.each(["video/quicktime", "video/webm", "text/html", "multipart/byteranges; boundary=x"])("a 206 of %s is still blocked", async type => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("x", { status: 206, headers: { "content-type": type, "content-range": "bytes 0-0/10" } })));
  expect((await ranged("bytes=0-0")).status).toBe(502);
});
it("a 206 without a valid Content-Range is refused", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("x", { status: 206, headers: { "content-type": "video/mp4", "content-range": "garbage" } })));
  expect((await ranged("bytes=0-0")).status).toBe(502);
});

// The API timeout bounds the response headers; a video body may legitimately take minutes to stream.
const slowVideo = (after: number) => vi.fn((request: Request) => Promise.resolve(new Response(new ReadableStream<Uint8Array>({
  start(controller) {
    controller.enqueue(new TextEncoder().encode("head-"));
    const timer = setTimeout(() => { controller.enqueue(new TextEncoder().encode("tail")); controller.close(); }, after);
    request.signal.addEventListener("abort", () => { clearTimeout(timer); controller.error(new DOMException("aborted", "AbortError")); });
  },
}), { status: 206, headers: { "content-type": "video/mp4", "content-range": "bytes 0-8/9" } })));
it("does not cut a video body that streams for longer than 2 minutes", async () => {
  vi.useFakeTimers();
  try {
    vi.stubGlobal("fetch", slowVideo(150_000));
    const response = await ranged("bytes=0-");
    expect(response.status).toBe(206);
    const text = response.text();
    await vi.advanceTimersByTimeAsync(150_000);
    expect(await text).toBe("head-tail");
    expect((vi.mocked(fetch).mock.calls[0][0] as Request).signal.aborted).toBe(false);
  } finally { vi.useRealTimers(); }
});
it("an image body keeps the short API deadline", async () => {
  vi.useFakeTimers();
  try {
    vi.stubGlobal("fetch", vi.fn((request: Request) => Promise.resolve(new Response(new ReadableStream<Uint8Array>({
      start(controller) { request.signal.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError"))); },
    }), { headers: { "content-type": "image/png" } }))));
    const response = await ranged();
    const text = response.text().then(() => "done", () => "aborted");
    await vi.advanceTimersByTimeAsync(30);
    expect(await text).toBe("aborted");
  } finally { vi.useRealTimers(); }
});
