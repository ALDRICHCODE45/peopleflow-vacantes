import { beforeEach, expect, it, vi } from "vitest";

vi.mock("@/features/company-site/direct-upload", async importOriginal => ({ ...await importOriginal<typeof import("@/features/company-site/direct-upload")>(), directUpload: vi.fn() }));
vi.mock("@/features/company-site/upload", async importOriginal => ({ ...await importOriginal<typeof import("@/features/company-site/upload")>(), uploadMedia: vi.fn(), uploadMediaMultipart: vi.fn() }));
import { directUpload } from "@/features/company-site/direct-upload";
import { uploadMedia, uploadMediaMultipart } from "@/features/company-site/upload";
import { checkLogoDimensions, checkLogoFile, logoIssueText, uploadLogo } from "./logo-upload";

const media = { id: "12345678-1234-4123-8123-123456789abc", kind: "logo", url: "/api/company/site/media/x", width: 512, height: 212, content_type: "image/png" } as const;
const file = (name: string, type: string, bytes = 1024) => new File([new Uint8Array(bytes)], name, { type });
beforeEach(() => { vi.resetAllMocks(); });

it("accepts PNG and WebP up to 5 MB and names the failed requirement otherwise", () => {
  expect(checkLogoFile(file("logo.png", "image/png"))).toBeNull();
  expect(checkLogoFile(file("logo.webp", "image/webp"))).toBeNull();
  expect(checkLogoFile(file("logo-aldrich.jpg", "image/jpeg"))).toEqual({ kind: "type", format: "JPG" });
  expect(checkLogoFile(file("logo.svg", "image/svg+xml"))).toEqual({ kind: "type", format: "SVG" });
  const big = file("logo.png", "image/png", 7.8 * 1024 * 1024);
  expect(checkLogoFile(big)).toEqual({ kind: "big", bytes: big.size });
});

it("needs at least 64 px per side and at most 6000 px", () => {
  expect(checkLogoDimensions({ width: 64, height: 64 })).toBeNull();
  expect(checkLogoDimensions({ width: 512, height: 48 })).toEqual({ kind: "small", width: 512, height: 48 });
  expect(checkLogoDimensions({ width: 6001, height: 300 })).toEqual({ kind: "huge", width: 6001, height: 300 });
});

it("explains each issue with what failed and what is allowed", () => {
  expect(logoIssueText("logo-aldrich.jpg", { kind: "type", format: "JPG" })).toEqual({ title: "«logo-aldrich.jpg» es JPG.", detail: "Sube tu logo en PNG o WebP para conservar el fondo transparente." });
  expect(logoIssueText("a.png", { kind: "big", bytes: 7.8 * 1024 * 1024 })).toEqual({ title: "La imagen pesa 7.8 MB.", detail: "El máximo es 5 MB. Expórtala en WebP o redúcela e inténtalo de nuevo." });
  expect(logoIssueText("a.png", { kind: "small", width: 48, height: 48 })).toEqual({ title: "La imagen mide 48 × 48 px.", detail: "Sube una de al menos 64 px por lado; se ve mejor desde 256 px." });
  expect(logoIssueText("a.png", { kind: "unreadable" }).detail).toBe("Elige otro archivo PNG o WebP.");
});

it("uploads directly with real progress and returns the media", async () => {
  vi.mocked(directUpload).mockImplementation(async (_kind, _type, _file, options) => { options.onProgress?.(0.5); options.onProgress?.(1); return { type: "done", data: media }; });
  const onProgress = vi.fn();
  const controller = new AbortController();
  const logo = file("logo.png", "image/png");
  await expect(uploadLogo(logo, { onProgress, signal: controller.signal })).resolves.toEqual({ kind: "done", media });
  expect(directUpload).toHaveBeenCalledWith("logo", "image/png", logo, expect.objectContaining({ signal: controller.signal, timeoutMs: 60_000 }));
  expect(onProgress.mock.calls.map(call => call[0])).toEqual([0.5, 1]);
});

it("falls back to the multipart-only upload (never the direct upload again) without inventing progress", async () => {
  vi.mocked(directUpload).mockResolvedValue({ type: "fallback" });
  vi.mocked(uploadMediaMultipart).mockResolvedValue({ ok: true, data: media });
  const onProgress = vi.fn();
  await expect(uploadLogo(file("logo.png", "image/png"), { onProgress })).resolves.toEqual({ kind: "done", media });
  expect(onProgress).toHaveBeenLastCalledWith(null);
  expect(directUpload).toHaveBeenCalledTimes(1);
  expect(uploadMedia).not.toHaveBeenCalled();
  vi.mocked(uploadMediaMultipart).mockResolvedValue({ ok: false, message: "Sin conexión." });
  await expect(uploadLogo(file("logo.png", "image/png"), { onProgress })).resolves.toEqual({ kind: "failed", message: "Sin conexión." });
});

it("reports cancelled, failed and uncertain uploads without backend text", async () => {
  vi.mocked(directUpload).mockResolvedValueOnce({ type: "cancelled" });
  await expect(uploadLogo(file("logo.png", "image/png"), {})).resolves.toEqual({ kind: "cancelled" });
  vi.mocked(directUpload).mockResolvedValueOnce({ type: "failed", step: "complete", status: 422, value: { code: "image_too_small", error: "backend text" } });
  await expect(uploadLogo(file("logo.png", "image/png"), {})).resolves.toEqual({ kind: "failed", message: "El logo es demasiado pequeño. Usa al menos 64 px por lado." });
  vi.mocked(directUpload).mockResolvedValueOnce({ type: "failed", step: "create", status: 415, value: { code: "unsupported_media_type" } });
  await expect(uploadLogo(file("logo.png", "image/png"), {})).resolves.toEqual({ kind: "failed", message: "Usa un logo PNG o WebP. Así conserva su fondo transparente." });
  vi.mocked(directUpload).mockResolvedValueOnce({ type: "uncertain" });
  const uncertain = await uploadLogo(file("logo.png", "image/png"), {});
  expect(uncertain.kind).toBe("failed");
  vi.mocked(directUpload).mockRejectedValueOnce(new Error("boom"));
  expect((await uploadLogo(file("logo.png", "image/png"), {})).kind).toBe("failed");
});
