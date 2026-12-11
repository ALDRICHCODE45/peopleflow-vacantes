import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkHeroVideo, uploadHeroVideo } from "./video-upload";

const MB = 1024 * 1024;
const mp4 = (size = 1024, name = "fondo.mp4", type = "video/mp4") => {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
};
type VideoStub = { duration: number; onloadedmetadata: (() => void) | null; onerror: (() => void) | null; src: string; removeAttribute: (name: string) => void; load: () => void; preload: string; muted: boolean };
let metadata: "load" | "error" | "never" = "load";
let duration = 12;
const videos: VideoStub[] = [];
const createElement = document.createElement.bind(document);
beforeEach(() => {
  metadata = "load"; duration = 12; videos.length = 0;
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:video"), revokeObjectURL: vi.fn() }));
  vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
    if (tag !== "video") return createElement(tag);
    const video: VideoStub = {
      duration: NaN, onloadedmetadata: null, onerror: null, preload: "", muted: false, removeAttribute: vi.fn(), load: vi.fn(),
      set src(value: string) {
        if (!value) return;
        queueMicrotask(() => {
          if (metadata === "load") { video.duration = duration; video.onloadedmetadata?.(); }
          if (metadata === "error") video.onerror?.();
        });
      },
      get src() { return ""; },
    };
    videos.push(video);
    return video as unknown as HTMLElement;
  }) as typeof document.createElement);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("checkHeroVideo (client pre-checks before any upload)", () => {
  it("accepts an MP4 up to 20 MB and 30 seconds, reading only its metadata", async () => {
    duration = 30;
    expect(await checkHeroVideo(mp4(20 * MB))).toBeNull();
    expect(videos[0].preload).toBe("metadata");
    expect(videos[0].muted).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:video");
  });
  it("accepts a .mp4 file the browser didn't type", async () => {
    expect(await checkHeroVideo(mp4(MB, "fondo.MP4", ""))).toBeNull();
  });
  it.each([
    ["a MOV", mp4(MB, "fondo.mov", "video/quicktime")],
    ["a WebM", mp4(MB, "fondo.webm", "video/webm")],
    ["an image named .mp4", mp4(MB, "foto.mp4", "image/png")],
    ["an untyped file without .mp4", mp4(MB, "fondo", "")],
  ])("rejects %s with «Sube un video MP4.»", async (_label, file) => {
    expect(await checkHeroVideo(file)).toBe("Sube un video MP4.");
    expect(videos).toHaveLength(0);
  });
  it("rejects an empty (0-byte) file with «Sube un video MP4.» before reading it", async () => {
    expect(await checkHeroVideo(mp4(0))).toBe("Sube un video MP4.");
    expect(await checkHeroVideo(mp4(0, "fondo.mp4", ""))).toBe("Sube un video MP4.");
    expect(videos).toHaveLength(0);
  });
  it("rejects more than 20 MB before reading it", async () => {
    expect(await checkHeroVideo(mp4(20 * MB + 1))).toBe("El video pesa más de 20 MB.");
    expect(videos).toHaveLength(0);
  });
  it("rejects more than 30 seconds", async () => {
    duration = 30.5;
    expect(await checkHeroVideo(mp4())).toBe("El video dura más de 30 segundos.");
  });
  it.each([["an error", "error"], ["an unknown duration", "load"]] as const)("reports an unreadable video on %s", async (_label, mode) => {
    metadata = mode; duration = mode === "load" ? Infinity : 0;
    expect(await checkHeroVideo(mp4())).toBe("No pudimos leer el video. Expórtalo como MP4 normal con \"inicio rápido\" (faststart).");
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });
  it("gives up after the metadata timeout", async () => {
    vi.useFakeTimers();
    metadata = "never";
    const result = checkHeroVideo(mp4(), { timeoutMs: 500 });
    await vi.advanceTimersByTimeAsync(500);
    expect(await result).toBe("No pudimos leer el video. Expórtalo como MP4 normal con \"inicio rápido\" (faststart).");
    expect(videos[0].removeAttribute).toHaveBeenCalledWith("src");
  });
});

type Listener = (event: { loaded: number; total: number; lengthComputable: boolean }) => void;
class FakeXhr {
  static all: FakeXhr[] = [];
  static get last() { return FakeXhr.all[FakeXhr.all.length - 1]; }
  static respond: (xhr: FakeXhr) => void = xhr => xhr.finish(201, created);
  method = ""; url = ""; headers: Record<string, string> = {}; body: unknown = null; status = 0; responseText = ""; timeout = 0;
  withCredentials = false; onload: (() => void) | null = null; onerror: (() => void) | null = null; ontimeout: (() => void) | null = null; onabort: (() => void) | null = null;
  upload = { onprogress: null as Listener | null };
  abort = vi.fn(() => this.onabort?.());
  constructor() { FakeXhr.all.push(this); }
  open(method: string, url: string) { this.method = method; this.url = url; }
  setRequestHeader(name: string, value: string) { this.headers[name] = value; }
  send(body: unknown) { this.body = body; queueMicrotask(() => FakeXhr.respond(this)); }
  finish(status: number, value: unknown) { this.status = status; this.responseText = value === undefined ? "" : JSON.stringify(value); this.onload?.(); }
}
const id = "12345678-1234-4123-8123-123456789abc";
const uploadId = "0f8fad5b-d9cb-469f-a165-70867728950e";
const created = { id, kind: "hero_video", url: `/v2/company-sites/media/${id}`, width: null, height: null, duration_ms: 12000, content_type: "video/mp4" };
const presignedUrl = "https://media-bucket.s3.us-east-1.amazonaws.com/pending/abc?X-Amz-Signature=deadbeef";
const presigned = { upload_id: uploadId, method: "PUT", url: presignedUrl, headers: { "Content-Type": "video/mp4" }, expires_at: "2026-12-11T10:15:00Z" };
const uncertain = { ok: false, message: "No pudimos confirmar la subida. Revisa tu conexión e inténtalo de nuevo." };
const CREATE = "/api/company/site/media/uploads";
const COMPLETE = `/api/company/site/media/uploads/${uploadId}/complete`;
type Answer = Response | Error | ((init?: RequestInit) => Promise<Response>);
let answers: Record<string, Answer[]> = {};
const json = (value: unknown, status: number) => Response.json(value, { status });
const answer = (path: string, ...values: Answer[]) => { answers[path] = values; };
const calls = () => vi.mocked(fetch).mock.calls.map(([input]) => String(input));
/** S3 answers 200 with an empty body; the legacy route answers like before. */
const s3Then = (legacy: (xhr: FakeXhr) => void = xhr => xhr.finish(201, created)) => (xhr: FakeXhr) => xhr.method === "PUT" ? xhr.finish(200, undefined) : legacy(xhr);
beforeEach(() => {
  FakeXhr.all = [];
  FakeXhr.respond = s3Then();
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  answers = { [CREATE]: [json(presigned, 201)], [COMPLETE]: [json(created, 201)] };
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const queue = answers[String(input)] ?? [];
    const next = queue.length > 1 ? queue.shift()! : queue[0];
    if (!next) throw new Error(`unexpected fetch ${String(input)}`);
    if (next instanceof Error) throw next;
    return typeof next === "function" ? next(init) : next.clone();
  }));
});

describe("uploadHeroVideo — direct upload to storage (S4)", () => {
  it("creates the upload, PUTs the raw file with only the returned headers, then completes", async () => {
    const progress = vi.fn();
    FakeXhr.respond = xhr => { xhr.upload.onprogress?.({ loaded: 50, total: 100, lengthComputable: true }); xhr.finish(200, undefined); };
    const file = mp4(100);
    expect(await uploadHeroVideo(file, { onProgress: progress })).toEqual({ ok: true, data: created });
    expect(calls()).toEqual([CREATE, COMPLETE]);
    const [, createInit] = vi.mocked(fetch).mock.calls[0];
    expect(createInit?.method).toBe("POST");
    expect(JSON.parse(String(createInit?.body))).toEqual({ kind: "hero_video", content_type: "video/mp4", size: 100 });
    expect(new Headers(createInit?.headers).get("content-type")).toBe("application/json");
    expect(vi.mocked(fetch).mock.calls[1][1]?.method).toBe("POST");
    expect(vi.mocked(fetch).mock.calls[1][1]?.body).toBeUndefined();
    expect(FakeXhr.all).toHaveLength(1);
    expect(FakeXhr.last.method).toBe("PUT");
    expect(FakeXhr.last.url).toBe(presignedUrl);
    expect(FakeXhr.last.headers).toEqual({ "Content-Type": "video/mp4" });
    expect(FakeXhr.last.withCredentials).toBe(false);
    expect(FakeXhr.last.body).toBe(file);
    expect(progress).toHaveBeenCalledWith(0.5);
  });
  it("sends video/mp4 for an untyped .mp4 file", async () => {
    await uploadHeroVideo(mp4(100, "fondo.MP4", ""), {});
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body)).content_type).toBe("video/mp4");
    expect(FakeXhr.last.headers).toEqual({ "Content-Type": "video/mp4" });
  });
  it("a replayed complete (200) is a success", async () => {
    answer(COMPLETE, json(created, 200));
    expect(await uploadHeroVideo(mp4(), {})).toEqual({ ok: true, data: created });
  });
  it("gives the PUT at least 180 s", async () => {
    await uploadHeroVideo(mp4(), {});
    expect(FakeXhr.last.timeout).toBeGreaterThanOrEqual(180_000);
  });
  it.each([
    [413, "payload_too_large", "El video pesa más de 20 MB."],
    [415, "unsupported_media_type", "Sube un video MP4."],
    [401, "unauthenticated", "Inicia sesión para subir imágenes."],
    [403, "forbidden", "No tienes permiso para subir imágenes."],
    [502, "unrecognized_response", uncertain.message],
    [503, "no_response", uncertain.message],
  ])("maps a create %s %s to «%s» without uploading", async (status, code, message) => {
    answer(CREATE, json({ error: code, code }, status));
    expect(await uploadHeroVideo(mp4(), {})).toEqual({ ok: false, message });
    expect(FakeXhr.all).toHaveLength(0);
  });
  it("a malformed create answer is uncertain", async () => {
    answer(CREATE, json({ ...presigned, method: "POST" }, 201));
    expect(await uploadHeroVideo(mp4(), {})).toEqual(uncertain);
    expect(FakeXhr.all).toHaveLength(0);
  });
  it("a create answer signed for another Content-Type is uncertain and never PUT", async () => {
    answer(CREATE, json({ ...presigned, headers: { "Content-Type": "image/png" } }, 201));
    expect(await uploadHeroVideo(mp4(), {})).toEqual(uncertain);
    expect(FakeXhr.all).toHaveLength(0);
  });
  it("storage that refuses the PUT (S3 403) is uncertain and never falls back", async () => {
    FakeXhr.respond = xhr => { xhr.status = 403; xhr.responseText = "<Error><Code>SignatureDoesNotMatch</Code></Error>"; xhr.onload?.(); };
    expect(await uploadHeroVideo(mp4(), {})).toEqual(uncertain);
    expect(FakeXhr.all).toHaveLength(1);
    expect(calls()).toEqual([CREATE]);
  });
  it.each([
    [413, "payload_too_large", "El video pesa más de 20 MB."],
    [415, "unsupported_media_type", "Sube un video MP4."],
    [422, "video_too_long", "El video dura más de 30 segundos."],
    [422, "video_invalid", "No pudimos leer el video. Expórtalo como MP4 normal con \"inicio rápido\" (faststart)."],
    [422, "media_limit_reached", "Alcanzaste el límite de 300 imágenes."],
  ])("maps a complete %s %s to «%s»", async (status, code, message) => {
    answer(COMPLETE, json({ error: code, code }, status));
    expect(await uploadHeroVideo(mp4(), {})).toEqual({ ok: false, message });
  });
  it("a complete 404 asks to start over, and the next attempt starts over", async () => {
    answer(COMPLETE, json({ error: "not_found", code: "not_found" }, 404), json(created, 201));
    const file = mp4();
    expect(await uploadHeroVideo(file, {})).toEqual({ ok: false, message: "La subida venció. Vuelve a subir el video." });
    expect(await uploadHeroVideo(file, {})).toEqual({ ok: true, data: created });
    expect(calls()).toEqual([CREATE, COMPLETE, CREATE, COMPLETE]);
    expect(FakeXhr.all).toHaveLength(2);
  });
  it.each([
    ["a 500 internal_error", json({ error: "internal_error", code: "internal_error" }, 500)],
    ["a 503 no_response", json({ error: "no_response", code: "no_response" }, 503)],
    ["a network error", new TypeError("Failed to fetch")],
    ["a malformed success", json({ ...created, kind: "cover" }, 201)],
  ] as const)("after %s on complete, retrying the same file calls complete again without a new PUT", async (_label, failure) => {
    answer(COMPLETE, failure, json(created, 201));
    const file = mp4();
    const progress = vi.fn();
    expect(await uploadHeroVideo(file, {})).toEqual(uncertain);
    expect(await uploadHeroVideo(file, { onProgress: progress })).toEqual({ ok: true, data: created });
    expect(calls()).toEqual([CREATE, COMPLETE, COMPLETE]);
    expect(FakeXhr.all).toHaveLength(1);
    expect(progress).toHaveBeenCalledWith(1);
  });
  it("another file never reuses a pending upload", async () => {
    answer(COMPLETE, json({ error: "internal_error", code: "internal_error" }, 500), json(created, 201));
    await uploadHeroVideo(mp4(), {});
    await uploadHeroVideo(mp4(), {});
    expect(calls()).toEqual([CREATE, COMPLETE, CREATE, COMPLETE]);
  });
  it("cancelling during the PUT aborts it", async () => {
    const controller = new AbortController();
    FakeXhr.respond = () => controller.abort();
    expect(await uploadHeroVideo(mp4(), { signal: controller.signal })).toEqual({ ok: false, message: null });
    expect(FakeXhr.last.abort).toHaveBeenCalled();
    expect(calls()).toEqual([CREATE]);
  });
  it("cancelling during create or complete aborts the request", async () => {
    for (const path of [CREATE, COMPLETE]) {
      vi.mocked(fetch).mockClear();
      const controller = new AbortController();
      answer(path, init => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        controller.abort();
      }));
      expect(await uploadHeroVideo(mp4(), { signal: controller.signal })).toEqual({ ok: false, message: null });
      answers = { [CREATE]: [json(presigned, 201)], [COMPLETE]: [json(created, 201)] };
    }
  });
  it("an already aborted signal does nothing", async () => {
    const controller = new AbortController(); controller.abort();
    expect(await uploadHeroVideo(mp4(), { signal: controller.signal })).toEqual({ ok: false, message: null });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("uploadHeroVideo — legacy multipart fallback", () => {
  const legacyOnly = () => { answer(CREATE, json({ error: "cv_storage_unavailable", code: "cv_storage_unavailable" }, 503)); };
  it("falls back when storage is local disk (503 cv_storage_unavailable)", async () => {
    legacyOnly();
    const progress = vi.fn();
    FakeXhr.respond = xhr => { xhr.upload.onprogress?.({ loaded: 50, total: 100, lengthComputable: true }); xhr.finish(201, created); };
    const file = mp4(100);
    expect(await uploadHeroVideo(file, { onProgress: progress })).toEqual({ ok: true, data: created });
    expect(FakeXhr.all).toHaveLength(1);
    expect(FakeXhr.last.method).toBe("POST");
    expect(FakeXhr.last.url).toBe("/api/company/site/media?kind=hero_video");
    expect(FakeXhr.last.headers).toEqual({ "content-type": "video/mp4" });
    expect(FakeXhr.last.body).toBe(file);
    expect(progress).toHaveBeenCalledWith(0.5);
    expect(calls()).toEqual([CREATE]);
  });
  it("falls back when the PUT fails at the network level (CORS before the bucket is configured)", async () => {
    FakeXhr.respond = s3Then();
    const put = FakeXhr.respond;
    FakeXhr.respond = xhr => xhr.method === "PUT" ? xhr.onerror?.() : put(xhr);
    const file = mp4();
    expect(await uploadHeroVideo(file, {})).toEqual({ ok: true, data: created });
    expect(FakeXhr.all.map(xhr => xhr.method)).toEqual(["PUT", "POST"]);
    expect(FakeXhr.all[1].url).toBe("/api/company/site/media?kind=hero_video");
    expect(FakeXhr.all[1].body).toBe(file);
    expect(calls()).toEqual([CREATE]);
  });
  it.each([
    ["503 direct_upload_unavailable (backend without the uploads route)", () => json({ error: "direct_upload_unavailable", code: "direct_upload_unavailable" }, 503)],
    ["a network error", () => new TypeError("Failed to fetch")],
    ["a non-JSON answer", () => new Response("<html>", { status: 502 })],
  ])("falls back on a create %s", async (_label, failure) => {
    answer(CREATE, failure());
    const file = mp4();
    expect(await uploadHeroVideo(file, {})).toEqual({ ok: true, data: created });
    expect(FakeXhr.all.map(xhr => [xhr.method, xhr.url])).toEqual([["POST", "/api/company/site/media?kind=hero_video"]]);
    expect(calls()).toEqual([CREATE]);
  });
  it("a create 415 for the video still shows the type message, without falling back", async () => {
    answer(CREATE, json({ error: "unsupported_media_type", code: "unsupported_media_type" }, 415));
    expect(await uploadHeroVideo(mp4(), {})).toEqual({ ok: false, message: "Sube un video MP4." });
    expect(FakeXhr.all).toHaveLength(0);
  });
  it("gives the legacy upload at least 180 s (the backend's own read/write deadline is 2 min)", async () => {
    legacyOnly();
    await uploadHeroVideo(mp4(), {});
    expect(FakeXhr.last.timeout).toBeGreaterThanOrEqual(180_000);
  });
  it.each([
    [415, "unsupported_media_type", "Sube un video MP4."],
    [413, "payload_too_large", "El video pesa más de 20 MB."],
    [422, "video_too_long", "El video dura más de 30 segundos."],
    [422, "some_new_code", "El video dura más de 30 segundos."],
    [422, "video_invalid", "No pudimos leer el video. Expórtalo como MP4 normal con \"inicio rápido\" (faststart)."],
    [422, "media_limit_reached", "Alcanzaste el límite de 300 imágenes."],
    [401, "unauthenticated", "Inicia sesión para subir imágenes."],
  ])("maps a backend %s %s to «%s»", async (status, code, message) => {
    legacyOnly();
    FakeXhr.respond = xhr => xhr.finish(status, { error: code, code });
    expect(await uploadHeroVideo(mp4(), {})).toEqual({ ok: false, message });
  });
  it("a network error, a malformed success or another kind is uncertain", async () => {
    legacyOnly();
    FakeXhr.respond = xhr => xhr.onerror?.();
    expect(await uploadHeroVideo(mp4(), {})).toEqual(uncertain);
    FakeXhr.respond = xhr => xhr.finish(201, { ...created, kind: "cover" });
    expect(await uploadHeroVideo(mp4(), {})).toEqual(uncertain);
    FakeXhr.respond = xhr => { xhr.status = 201; xhr.responseText = "<html>"; xhr.onload?.(); };
    expect(await uploadHeroVideo(mp4(), {})).toEqual(uncertain);
  });
  it("can be aborted", async () => {
    legacyOnly();
    const controller = new AbortController();
    FakeXhr.respond = () => controller.abort();
    expect(await uploadHeroVideo(mp4(), { signal: controller.signal })).toEqual({ ok: false, message: null });
    expect(FakeXhr.last.abort).toHaveBeenCalled();
  });
});
