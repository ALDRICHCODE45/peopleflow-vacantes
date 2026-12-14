// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FakeXhr, stubDirectUpload } from "@/features/company-site/direct-upload.fixture";
import { uploadLogo } from "./logo-upload";

// The real transport (no module mocks): one upload path, never the direct upload twice.
afterEach(() => vi.unstubAllGlobals());
const id = "12345678-1234-4123-8123-123456789abc";
const uploadId = "0f8fad5b-d9cb-469f-a165-70867728950e";
const media = { id, kind: "logo", url: `/v2/company-sites/media/${id}`, width: 512, height: 212, content_type: "image/png" };
const CREATE = "/api/company/site/media/uploads";
const COMPLETE = `/api/company/site/media/uploads/${uploadId}/complete`;
const LEGACY = "/api/company/site/media";
const presigned = { upload_id: uploadId, method: "PUT", url: "https://bucket.s3.amazonaws.com/pending/abc?X-Amz-Signature=x", headers: { "Content-Type": "image/png" }, expires_at: "2026-12-11T10:15:00Z" };
const json = (value: unknown, status: number) => Response.json(value, { status });
const logo = () => new File([new Uint8Array(256)], "logo.png", { type: "image/png" });
let stub: ReturnType<typeof stubDirectUpload>;
beforeEach(() => { stub = stubDirectUpload({ [CREATE]: [json(presigned, 201)], [COMPLETE]: [json(media, 201)] }); });

it("direct: one create, one PUT, one complete", async () => {
  expect(await uploadLogo(logo(), {})).toEqual({ kind: "done", media });
  expect(stub.calls()).toEqual([CREATE, COMPLETE]);
  expect(FakeXhr.all).toHaveLength(1);
});

it("direct uploads unavailable: falls back to multipart without a second create", async () => {
  stub.answer(CREATE, json({ code: "cv_storage_unavailable", error: "x" }, 503));
  stub.answer(LEGACY, json(media, 201));
  const onProgress = vi.fn();
  expect(await uploadLogo(logo(), { onProgress })).toEqual({ kind: "done", media });
  expect(stub.calls()).toEqual([CREATE, LEGACY]);
  expect(FakeXhr.all).toHaveLength(0);
  expect(onProgress).toHaveBeenLastCalledWith(null);
});

it("PUT fails at the network level (CORS): multipart once, never a second PUT", async () => {
  stub.answer(LEGACY, json(media, 201));
  FakeXhr.respond = xhr => xhr.onerror?.();
  expect(await uploadLogo(logo(), {})).toEqual({ kind: "done", media });
  expect(stub.calls()).toEqual([CREATE, LEGACY]);
  expect(FakeXhr.all).toHaveLength(1);
});

it("maps a multipart logo refusal to the logo copy", async () => {
  stub.answer(CREATE, json({ code: "cv_storage_unavailable", error: "x" }, 503));
  stub.answer(LEGACY, json({ code: "image_too_small", error: "backend text" }, 422));
  expect(await uploadLogo(logo(), {})).toEqual({ kind: "failed", message: "El logo es demasiado pequeño. Usa al menos 64 px por lado." });
});
