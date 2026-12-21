// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mediaFailureMessage, uploadMedia, uploadMediaMultipart } from "@/features/company-site/upload";
import { FakeXhr, stubDirectUpload } from "@/features/company-site/direct-upload.fixture";
afterEach(() => vi.unstubAllGlobals());
const file = () => new File(["image"], "photo.png", { type: "image/png" });
const id = "12345678-1234-4123-8123-123456789abc";
const uploadId = "0f8fad5b-d9cb-469f-a165-70867728950e";
const data = { id, kind: "cover", url: `/v2/company-sites/media/${id}`, width: 800, height: 600, content_type: "image/png" };
const presignedUrl = "https://media-bucket.s3.us-east-1.amazonaws.com/pending/abc?X-Amz-Signature=deadbeef";
const presigned = (contentType = "image/png") => ({ upload_id: uploadId, method: "PUT", url: presignedUrl, headers: { "Content-Type": contentType }, expires_at: "2026-12-11T10:15:00Z" });
const CREATE = "/api/company/site/media/uploads";
const COMPLETE = `/api/company/site/media/uploads/${uploadId}/complete`;
const LEGACY = "/api/company/site/media";
const UNCERTAIN = "No pudimos confirmar la subida. Revisa tu conexión e inténtalo de nuevo.";
const json = (value: unknown, status: number) => Response.json(value, { status });
const directUnavailable = () => json({ error: "cv_storage_unavailable", code: "cv_storage_unavailable" }, 503);
let stub: ReturnType<typeof stubDirectUpload>;
beforeEach(() => { stub = stubDirectUpload({ [CREATE]: [json(presigned(), 201)], [COMPLETE]: [json(data, 201)] }); });

it.each([
  [new File([new Uint8Array(5 * 1024 * 1024 + 1)], "large.png", { type: "image/png" }), "El archivo pesa más de 5 MB."],
  [new File(["x"], "bad.gif", { type: "image/gif" }), "Usa una imagen JPEG, PNG o WebP."],
])("prevalidates unsupported or oversized files without a request", async (image, message) => {
  expect(await uploadMedia("cover", image)).toEqual({ ok: false, message }); expect(fetch).not.toHaveBeenCalled();
});

describe("direct upload to storage (create → PUT → complete)", () => {
  it.each([["cover", "image/png"], ["gallery", "image/jpeg"], ["portrait", "image/webp"], ["story", "image/jpeg"]] as const)("uploads a %s %s straight to storage with exactly the declared Content-Type", async (kind, type) => {
    const image = new File(["image"], "photo", { type });
    const media = { ...data, kind, content_type: type };
    stub.reset({ [CREATE]: [json(presigned(type), 201)], [COMPLETE]: [json(media, 201)] });
    expect(await uploadMedia(kind, image)).toEqual({ ok: true, data: media });
    expect(stub.calls()).toEqual([CREATE, COMPLETE]);
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body))).toEqual({ kind, content_type: type, size: image.size });
    expect(vi.mocked(fetch).mock.calls[1][1]?.body).toBeUndefined();
    expect(FakeXhr.all).toHaveLength(1);
    expect(FakeXhr.last).toMatchObject({ method: "PUT", url: presignedUrl, headers: { "Content-Type": type }, withCredentials: false });
    expect(FakeXhr.last.body).toBe(image);
  });
  it("a replayed complete (200) is a success", async () => {
    stub.answer(COMPLETE, json(data, 200));
    expect(await uploadMedia("cover", file())).toEqual({ ok: true, data });
  });
  it("a presigned PUT signed for another Content-Type is uncertain and never sent", async () => {
    stub.answer(CREATE, json(presigned("image/jpeg"), 201));
    expect(await uploadMedia("cover", file())).toEqual({ ok: false, message: UNCERTAIN });
    expect(FakeXhr.all).toHaveLength(0);
  });
  it("storage that refuses the PUT (S3 403) is uncertain and never falls back", async () => {
    FakeXhr.respond = xhr => { xhr.status = 403; xhr.onload?.(); };
    expect(await uploadMedia("cover", file())).toEqual({ ok: false, message: UNCERTAIN });
    expect(stub.calls()).toEqual([CREATE]);
  });
  it.each([
    [400, "invalid_request", "No pudimos subir la imagen. Revisa el archivo."],
    [401, "unauthenticated", "Inicia sesión para subir imágenes."],
    [403, "forbidden", "No tienes permiso para subir imágenes."],
    [413, "payload_too_large", "El archivo pesa más de 5 MB."],
    [503, "unavailable", "La subida de imágenes no está disponible ahora."],
    [502, "unrecognized_response", UNCERTAIN],
  ])("maps a create %s %s to Spanish without uploading", async (status, code, message) => {
    stub.answer(CREATE, json({ error: code, code }, status));
    expect(await uploadMedia("cover", file())).toEqual({ ok: false, message });
    expect(FakeXhr.all).toHaveLength(0);
  });
  it.each([
    [415, "unsupported_media_type", "Usa una imagen JPEG, PNG o WebP."],
    [422, "image_too_small", "La imagen es demasiado pequeña. Usa al menos 200 px por lado."],
    [422, "image_too_large", "La imagen es demasiado grande. Usa hasta 6000 px por lado."],
    [422, "media_limit_reached", "Alcanzaste el límite de 300 imágenes."],
    [404, "not_found", UNCERTAIN],
    [500, "internal_error", UNCERTAIN],
    [503, "unavailable", "La subida de imágenes no está disponible ahora."],
    [503, "no_response", UNCERTAIN],
    [422, "video_too_long", UNCERTAIN],
    [422, "video_invalid", UNCERTAIN],
  ])("maps a complete %s %s to Spanish", async (status, code, message) => {
    stub.answer(COMPLETE, json({ error: code, code }, status));
    expect(await uploadMedia("cover", file())).toEqual({ ok: false, message });
  });
  it.each([
    ["a 500 internal_error", json({ error: "internal_error", code: "internal_error" }, 500)],
    ["a network error", new TypeError("Failed to fetch")],
  ] as const)("after %s on complete, retrying the same file only completes again", async (_label, failure) => {
    stub.answer(COMPLETE, failure, json(data, 201));
    const image = file();
    expect(await uploadMedia("cover", image)).toEqual({ ok: false, message: UNCERTAIN });
    expect(await uploadMedia("cover", image)).toEqual({ ok: true, data });
    expect(stub.calls()).toEqual([CREATE, COMPLETE, COMPLETE]);
    expect(FakeXhr.all).toHaveLength(1);
  });
  it("a complete 404 starts over on the next attempt", async () => {
    stub.answer(COMPLETE, json({ error: "not_found", code: "not_found" }, 404), json(data, 201));
    const image = file();
    await uploadMedia("cover", image);
    expect(await uploadMedia("cover", image)).toEqual({ ok: true, data });
    expect(stub.calls()).toEqual([CREATE, COMPLETE, CREATE, COMPLETE]);
  });
  it("a pending upload is never completed for another kind", async () => {
    stub.answer(COMPLETE, json({ error: "internal_error", code: "internal_error" }, 500), json({ ...data, kind: "gallery" }, 201));
    const image = file();
    await uploadMedia("cover", image);
    await uploadMedia("gallery", image);
    expect(stub.calls()).toEqual([CREATE, COMPLETE, CREATE, COMPLETE]);
  });
  it.each([
    ["another kind", { ...data, kind: "gallery" }],
    ["a malformed body", { url: "secret" }],
  ])("a complete success with %s is uncertain", async (_label, value) => {
    stub.answer(COMPLETE, json(value, 201));
    expect(await uploadMedia("cover", file())).toEqual({ ok: false, message: UNCERTAIN });
  });
});

describe("multipart fallback (local disk storage or the bucket CORS not applied yet)", () => {
  beforeEach(() => stub.answer(CREATE, directUnavailable()));
  it.each([
    [400, "invalid_request", "No pudimos subir la imagen. Revisa el archivo."],
    [401, "unauthenticated", "Inicia sesión para subir imágenes."],
    [403, "forbidden", "No tienes permiso para subir imágenes."],
    [403, "company_inactive", "No tienes permiso para subir imágenes."],
    [413, "payload_too_large", "El archivo pesa más de 5 MB."],
    [415, "unsupported_media_type", "Usa una imagen JPEG, PNG o WebP."],
    [422, "image_too_small", "La imagen es demasiado pequeña. Usa al menos 200 px por lado."],
    [422, "image_too_large", "La imagen es demasiado grande. Usa hasta 6000 px por lado."],
    [422, "media_limit_reached", "Alcanzaste el límite de 300 imágenes."],
    [503, "unavailable", "La subida de imágenes no está disponible ahora."],
    [503, "no_response", UNCERTAIN],
  ])("maps %s %s to Spanish", async (status, code, message) => {
    stub.answer(LEGACY, json({ code }, status));
    expect(await uploadMedia("cover", file())).toEqual({ ok: false, message });
  });
  it("network failure is uncertain and never retried", async () => {
    stub.answer(LEGACY, new Error("offline"));
    expect(await uploadMedia("cover", file())).toEqual({ ok: false, message: UNCERTAIN });
    expect(stub.calls()).toEqual([CREATE, LEGACY]);
  });
  it("posts exactly kind and file to the fixed same-origin route", async () => {
    stub.answer(LEGACY, json(data, 201));
    expect(await uploadMedia("cover", file())).toEqual({ ok: true, data });
    expect(fetch).toHaveBeenLastCalledWith(LEGACY, expect.objectContaining({ credentials: "same-origin", redirect: "error", method: "POST" }));
    expect([...((vi.mocked(fetch).mock.calls[1][1]!.body) as FormData).keys()]).toEqual(["kind", "file"]);
    expect(FakeXhr.all).toHaveLength(0);
  });
  it("rejects malformed success without displaying raw data", async () => {
    stub.answer(LEGACY, json({ url: "secret" }, 201));
    expect(await uploadMedia("cover", file())).toMatchObject({ ok: false });
  });
  it("also falls back when the PUT fails at the network level (CORS)", async () => {
    stub.answer(CREATE, json(presigned(), 201));
    stub.answer(LEGACY, json(data, 201));
    FakeXhr.respond = xhr => xhr.onerror?.();
    const image = file();
    expect(await uploadMedia("cover", image)).toEqual({ ok: true, data });
    expect(stub.calls()).toEqual([CREATE, LEGACY]);
    expect(((vi.mocked(fetch).mock.calls[1][1]!.body) as FormData).get("file")).toBeInstanceOf(File);
  });
  it.each([
    ["503 direct_upload_unavailable (backend without the uploads route)", () => json({ error: "direct_upload_unavailable", code: "direct_upload_unavailable" }, 503)],
    ["415 unsupported_media_type (video-only backend)", () => json({ error: "unsupported_media_type", code: "unsupported_media_type" }, 415)],
    ["a network error", () => new TypeError("Failed to fetch")],
    ["a non-JSON answer", () => new Response("<html>", { status: 502 })],
  ])("falls back on a create %s and returns the multipart result", async (_label, answer) => {
    stub.answer(CREATE, answer());
    stub.answer(LEGACY, json(data, 201));
    expect(await uploadMedia("cover", file())).toEqual({ ok: true, data });
    expect(stub.calls()).toEqual([CREATE, LEGACY]);
    expect(FakeXhr.all).toHaveLength(0);
    stub.answer(CREATE, answer());
    stub.answer(LEGACY, json({ code: "image_too_small" }, 422));
    expect(await uploadMedia("cover", file())).toEqual({ ok: false, message: "La imagen es demasiado pequeña. Usa al menos 200 px por lado." });
  });
});

describe("multipart only (callers that already tried the direct upload)", () => {
  it("posts once to the multipart route, never the direct-upload create or a PUT", async () => {
    stub.answer(LEGACY, json(data, 201));
    expect(await uploadMediaMultipart("cover", file())).toEqual({ ok: true, data });
    expect(stub.calls()).toEqual([LEGACY]);
    expect(FakeXhr.all).toHaveLength(0);
  });
  it("prevalidates and maps failures like uploadMedia, with the logo copy for logos", async () => {
    expect(await uploadMediaMultipart("logo", new File(["x"], "a.jpg", { type: "image/jpeg" }))).toEqual({ ok: false, message: "Usa un logo PNG o WebP. Así conserva su fondo transparente." });
    expect(fetch).not.toHaveBeenCalled();
    stub.answer(LEGACY, json({ code: "image_too_small" }, 422));
    expect(await uploadMediaMultipart("logo", file())).toEqual({ ok: false, message: "El logo es demasiado pequeño. Usa al menos 64 px por lado." });
    stub.answer(LEGACY, new Error("offline"));
    expect(await uploadMediaMultipart("logo", file())).toEqual({ ok: false, message: UNCERTAIN });
    expect(mediaFailureMessage("cover", 422, { code: "video_too_long" })).toBe(UNCERTAIN);
  });
});
