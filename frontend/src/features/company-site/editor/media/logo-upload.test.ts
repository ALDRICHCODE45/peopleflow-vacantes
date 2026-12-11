// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { uploadMedia } from "../../upload";
import { FakeXhr, stubDirectUpload } from "../../direct-upload.fixture";
afterEach(() => vi.unstubAllGlobals());
const file = (type: string) => new File(["image"], "logo", { type });
const uploadId = "0f8fad5b-d9cb-469f-a165-70867728950e";
const CREATE = "/api/company/site/media/uploads";
const COMPLETE = `/api/company/site/media/uploads/${uploadId}/complete`;
const LEGACY = "/api/company/site/media";
const data = { id: "12345678-1234-4123-8123-123456789abc", kind: "logo", url: "/v2/company-sites/media/12345678-1234-4123-8123-123456789abc", width: 128, height: 64, content_type: "image/webp" };
const presigned = (type: string) => Response.json({ upload_id: uploadId, method: "PUT", url: "https://bucket.example/pending/abc?X-Amz-Signature=x", headers: { "Content-Type": type }, expires_at: "2026-12-11T10:15:00Z" }, { status: 201 });
const directUnavailable = () => Response.json({ code: "cv_storage_unavailable" }, { status: 503 });
let stub: ReturnType<typeof stubDirectUpload>;
beforeEach(() => { stub = stubDirectUpload({ [CREATE]: [presigned("image/png")], [COMPLETE]: [Response.json(data, { status: 201 })] }); });

it("refuses a JPEG logo before any request: logos keep their transparency", async () => {
  expect(await uploadMedia("logo", file("image/jpeg"))).toEqual({ ok: false, message: "Usa un logo PNG o WebP. Así conserva su fondo transparente." });
  expect(fetch).not.toHaveBeenCalled();
});
it.each([
  [415, "unsupported_media_type", "Usa un logo PNG o WebP. Así conserva su fondo transparente."],
  [422, "image_too_small", "El logo es demasiado pequeño. Usa al menos 64 px por lado."],
  [422, "media_limit_reached", "Alcanzaste el límite de 300 imágenes."],
])("explains the backend logo answer %s %s in Spanish (complete and multipart fallback)", async (status, code, message) => {
  stub.answer(COMPLETE, Response.json({ code }, { status }));
  expect(await uploadMedia("logo", file("image/png"))).toEqual({ ok: false, message });
  stub.reset({ [CREATE]: [directUnavailable()], [LEGACY]: [Response.json({ code }, { status })] });
  expect(await uploadMedia("logo", file("image/png"))).toEqual({ ok: false, message });
});
it("a create 415 for a logo falls back to multipart, whose answer keeps the logo copy", async () => {
  stub.answer(CREATE, Response.json({ code: "unsupported_media_type" }, { status: 415 }));
  stub.answer(LEGACY, Response.json({ code: "unsupported_media_type" }, { status: 415 }));
  expect(await uploadMedia("logo", file("image/png"))).toEqual({ ok: false, message: "Usa un logo PNG o WebP. Así conserva su fondo transparente." });
  expect(vi.mocked(fetch).mock.calls.map(([input]) => String(input))).toEqual([CREATE, LEGACY]);
});
it("keeps the photo copy for every other kind", async () => {
  stub.answer(COMPLETE, Response.json({ code: "image_too_small" }, { status: 422 }));
  expect(await uploadMedia("portrait", file("image/png"))).toEqual({ ok: false, message: "La imagen es demasiado pequeña. Usa al menos 200 px por lado." });
});
it("uploads a logo directly with kind logo and accepts the logo it gets back", async () => {
  stub.answer(CREATE, presigned("image/webp"));
  expect(await uploadMedia("logo", file("image/webp"))).toEqual({ ok: true, data });
  expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body))).toMatchObject({ kind: "logo", content_type: "image/webp" });
  expect(FakeXhr.last.headers).toEqual({ "Content-Type": "image/webp" });
});
it("posts kind logo on the multipart fallback and accepts the logo it gets back", async () => {
  stub.reset({ [CREATE]: [directUnavailable()], [LEGACY]: [Response.json(data, { status: 201 })] });
  expect(await uploadMedia("logo", file("image/webp"))).toEqual({ ok: true, data });
  expect(((vi.mocked(fetch).mock.calls[1][1]!.body) as FormData).get("kind")).toBe("logo");
});
