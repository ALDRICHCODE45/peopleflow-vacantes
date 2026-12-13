"use client";
import { HERO_VIDEO_ERROR_CODES, LOGO_MEDIA_TYPES, LOGO_MIN_PX, MEDIA_MAX_BYTES, MEDIA_TYPES, MEDIA_UNCERTAIN, mediaMessage, uploadedMediaSchema, type MediaKindV2, type UploadedMedia } from "./media";
import { codeOf, directUpload } from "./direct-upload";
export type MediaUploadResult = { ok: true; data: UploadedMedia } | { ok: false; message: string };
/** Logos keep their transparency: only alpha-capable formats (the route enforces the same). */
export const mediaTypesFor = (kind: MediaKindV2): readonly string[] => kind === "logo" ? LOGO_MEDIA_TYPES : MEDIA_TYPES;
const LOGO_MESSAGES: Record<string, string> = {
  unsupported_media_type: "Usa un logo PNG o WebP. Así conserva su fondo transparente.",
  image_too_small: `El logo es demasiado pequeño. Usa al menos ${LOGO_MIN_PX} px por lado.`,
};
/** The complete relay names an unknown 422 like a video failure; an image never shows the video copy. */
const VIDEO_CODES: readonly (string | undefined)[] = [HERO_VIDEO_ERROR_CODES.duration, HERO_VIDEO_ERROR_CODES.unreadable];
/** Same budget as the multipart image upload, for each step of the direct upload. */
const IMAGE_TIMEOUT_MS = 60_000;
/** Logos answer with their own limits (PNG/WebP, 64 px); every other code keeps the shared copy. Never backend text. */
export function mediaFailureMessage(kind: MediaKindV2, status: number, value: unknown): string {
  if (VIDEO_CODES.includes(codeOf(value))) return MEDIA_UNCERTAIN;
  const message = mediaMessage(status, value);
  if (kind !== "logo" || message === MEDIA_UNCERTAIN) return message;
  const code = (value as { code?: unknown }).code;
  return typeof code === "string" && LOGO_MESSAGES[code] ? LOGO_MESSAGES[code] : message;
}
/**
 * Image upload, direct like the hero video (shared client): create a presigned PUT → PUT the raw
 * image to storage → complete, because the host caps request bodies around the 5 MB image limit.
 * No progress UI. After a failed complete, retrying the same File only completes again; a 404 (the
 * pending upload expired) starts over. Falls back to the multipart route when direct uploads are
 * unavailable (local disk storage, or the PUT fails at the network level: bucket CORS not applied).
 */
export async function uploadMedia(kind: MediaKindV2, file: File): Promise<MediaUploadResult> {
  const invalid = prevalidate(kind, file);
  if (invalid) return invalid;
  const outcome = await directUpload(kind, file.type, file, { timeoutMs: IMAGE_TIMEOUT_MS });
  switch (outcome.type) {
    case "done": return { ok: true, data: outcome.data };
    case "failed": return { ok: false, message: mediaFailureMessage(kind, outcome.status, outcome.value) };
    case "fallback": return uploadMultipart(kind, file);
    default: return { ok: false, message: MEDIA_UNCERTAIN };
  }
}
function prevalidate(kind: MediaKindV2, file: File): MediaUploadResult | null {
  if (file.size > MEDIA_MAX_BYTES) return { ok: false, message: mediaMessage(413, { code: "payload_too_large" }) };
  if (!mediaTypesFor(kind).includes(file.type)) return { ok: false, message: mediaFailureMessage(kind, 415, { code: "unsupported_media_type" }) };
  return null;
}
/**
 * Multipart only, for a caller that already ran its own direct upload (with progress) and got `fallback`: one POST to the
 * multipart route, never a second create or PUT. Same prevalidation and copy as `uploadMedia`.
 */
export async function uploadMediaMultipart(kind: MediaKindV2, file: File): Promise<MediaUploadResult> {
  return prevalidate(kind, file) ?? uploadMultipart(kind, file);
}
/** Multipart fallback, mirrors CV uploads: fixed same-origin fetch, no automatic replay or invented progress events. */
async function uploadMultipart(kind: MediaKindV2, file: File): Promise<MediaUploadResult> {
  const body = new FormData(); body.append("kind", kind); body.append("file", file);
  try {
    const response = await fetch("/api/company/site/media", { method: "POST", body, cache: "no-store", credentials: "same-origin", redirect: "error", signal: AbortSignal.timeout(60_000) });
    const value: unknown = await response.json();
    if (response.status !== 201) return { ok: false, message: mediaFailureMessage(kind, response.status, value) };
    const parsed = uploadedMediaSchema.safeParse(value);
    return parsed.success && parsed.data.kind === kind ? { ok: true, data: parsed.data } : { ok: false, message: MEDIA_UNCERTAIN };
  } catch { return { ok: false, message: MEDIA_UNCERTAIN }; }
}
