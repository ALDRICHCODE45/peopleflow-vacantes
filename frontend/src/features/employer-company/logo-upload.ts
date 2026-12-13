"use client";

import { directUpload } from "@/features/company-site/direct-upload";
import { HERO_VIDEO_ERROR_CODES, LOGO_MEDIA_TYPES, LOGO_MIN_PX, MEDIA_MAX_BYTES, MEDIA_UNCERTAIN, mediaMessage, type UploadedMedia } from "@/features/company-site/media";
import { uploadMedia } from "@/features/company-site/upload";

/** The logo requirements said before the pick (L2) and checked before any upload. */
export const LOGO_BEST_PX = 256;
export const LOGO_MAX_PX = 6000;
export const LOGO_ACCEPT = LOGO_MEDIA_TYPES.join(",");

export type LogoIssue =
  | { kind: "type"; format: string }
  | { kind: "big"; bytes: number }
  | { kind: "small" | "huge"; width: number; height: number }
  | { kind: "unreadable" };

const FORMATS: Record<string, string> = { "image/jpeg": "JPG", "image/gif": "GIF", "image/svg+xml": "SVG", "image/avif": "AVIF", "image/heic": "HEIC", "image/bmp": "BMP", "image/tiff": "TIFF" };
function formatOf(file: File): string {
  if (FORMATS[file.type]) return FORMATS[file.type];
  const extension = /\.([a-z0-9]{1,5})$/i.exec(file.name)?.[1];
  return extension ? extension.toUpperCase() : "otro formato";
}

/** Format and weight, known before reading the pixels. */
export function checkLogoFile(file: File): LogoIssue | null {
  if (!(LOGO_MEDIA_TYPES as readonly string[]).includes(file.type)) return { kind: "type", format: formatOf(file) };
  if (file.size > MEDIA_MAX_BYTES) return { kind: "big", bytes: file.size };
  return null;
}

export function checkLogoDimensions({ width, height }: { width: number; height: number }): LogoIssue | null {
  if (width < LOGO_MIN_PX || height < LOGO_MIN_PX) return { kind: "small", width, height };
  if (width > LOGO_MAX_PX || height > LOGO_MAX_PX) return { kind: "huge", width, height };
  return null;
}

const megabytes = (bytes: number) => (bytes / (1024 * 1024)).toLocaleString("es-MX", { maximumFractionDigits: 1 });
const TYPE_DETAIL = "Sube tu logo en PNG o WebP para conservar el fondo transparente.";

/** What failed (bold) and what is allowed, never backend text. */
export function logoIssueText(name: string, issue: LogoIssue): { title: string; detail: string } {
  switch (issue.kind) {
    case "type": return { title: `«${name}» es ${issue.format}.`, detail: TYPE_DETAIL };
    case "big": return { title: `La imagen pesa ${megabytes(issue.bytes)} MB.`, detail: "El máximo es 5 MB. Expórtala en WebP o redúcela e inténtalo de nuevo." };
    case "small": return { title: `La imagen mide ${issue.width} × ${issue.height} px.`, detail: `Sube una de al menos ${LOGO_MIN_PX} px por lado; se ve mejor desde ${LOGO_BEST_PX} px.` };
    case "huge": return { title: `La imagen mide ${issue.width} × ${issue.height} px.`, detail: `Sube una de hasta ${LOGO_MAX_PX} px por lado.` };
    case "unreadable": return { title: `No pudimos leer «${name}».`, detail: "Elige otro archivo PNG o WebP." };
  }
}

/** Reads the natural size of a local image (object URL). */
export function readLogoImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => { image.onload = null; image.onerror = null; resolve(image); };
    image.onerror = () => { image.onload = null; image.onerror = null; reject(new Error("unreadable")); };
    image.src = url;
  });
}

export type LogoUploadResult = { kind: "done"; media: UploadedMedia } | { kind: "cancelled" } | { kind: "failed"; message: string };
/** `null` = the transport gives no progress events (multipart fallback): the bar turns indeterminate instead of inventing figures. */
export type LogoUploadOptions = { onProgress?: (fraction: number | null) => void; signal?: AbortSignal };

const VIDEO_CODES: readonly (string | undefined)[] = [HERO_VIDEO_ERROR_CODES.duration, HERO_VIDEO_ERROR_CODES.unreadable];
const LOGO_CODES: Record<string, string> = {
  unsupported_media_type: TYPE_DETAIL,
  image_too_small: `La imagen mide menos de ${LOGO_MIN_PX} px por lado. Sube una más grande.`,
};
const codeOf = (value: unknown) => typeof value === "object" && value !== null && "code" in value && typeof value.code === "string" ? value.code : undefined;
function failureMessage(status: number, value: unknown): string {
  const code = codeOf(value);
  if (VIDEO_CODES.includes(code)) return MEDIA_UNCERTAIN;
  const message = mediaMessage(status, value);
  return message !== MEDIA_UNCERTAIN && code && LOGO_CODES[code] ? LOGO_CODES[code] : message;
}

/**
 * Uploads the logo as `kind:"logo"` media without touching the company: the direct upload reports the real PUT progress; when it is
 * unavailable the shared multipart route answers (no progress events). Saving it as the logo is a separate, explicit step.
 */
export async function uploadLogo(file: File, { onProgress, signal }: LogoUploadOptions): Promise<LogoUploadResult> {
  try {
    const outcome = await directUpload("logo", file.type, file, { onProgress, signal, timeoutMs: 60_000 });
    switch (outcome.type) {
      case "done": return { kind: "done", media: outcome.data };
      case "cancelled": return { kind: "cancelled" };
      case "failed": return { kind: "failed", message: failureMessage(outcome.status, outcome.value) };
      case "uncertain": return { kind: "failed", message: MEDIA_UNCERTAIN };
      case "fallback": {
        onProgress?.(null);
        const result = await uploadMedia("logo", file);
        if (signal?.aborted) return { kind: "cancelled" };
        return result.ok ? { kind: "done", media: result.data } : { kind: "failed", message: result.message };
      }
    }
  } catch {
    return signal?.aborted ? { kind: "cancelled" } : { kind: "failed", message: MEDIA_UNCERTAIN };
  }
}
