import { z } from "zod";
import { mediaSchema } from "./api/model";
export const MEDIA_MAX_BYTES = 5 * 1024 * 1024;
export const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const mediaKindSchema = z.enum(["cover", "gallery", "portrait", "story"]);
export type MediaKind = z.infer<typeof mediaKindSchema>;
/** Sections v2 upload kinds: `logo` (logos block) needs backend slice A (migration 00066); the
 * upload route keeps `mediaKindSchema` until SECTIONS_V2_ENABLED is switched on. */
export const mediaKindSchemaV2 = z.enum([...mediaKindSchema.options, "logo"]);
export type MediaKindV2 = z.infer<typeof mediaKindSchemaV2>;
/** Logos keep their transparency, so only alpha-capable formats; smaller minimum side than photos. */
export const LOGO_MEDIA_TYPES = ["image/png", "image/webp"] as const;
export const LOGO_MIN_PX = 64;

// ---------------------------------------------------------------------------
// Slice B: «Fondo en movimiento» background video (backend-confirmed 2026-11-26;
// names and limits live only here). Same multipart endpoint with kind=hero_video.
// ---------------------------------------------------------------------------
export const HERO_VIDEO_KIND = "hero_video" as const;
export const HERO_VIDEO_TYPE = "video/mp4" as const;
/** 20 MB = 20971520 bytes. */
export const HERO_VIDEO_MAX_BYTES = 20 * 1024 * 1024;
export const HERO_VIDEO_MAX_MS = 30_000;
/** How long the browser may take to read the file's duration before we give up. */
export const HERO_VIDEO_METADATA_TIMEOUT_MS = 10_000;
/** The backend's read/write deadline for a hero video upload is 2 min: the route waits longer for
 * the backend, and the browser longer than the route, so the backend's answer always arrives. */
export const HERO_VIDEO_BACKEND_TIMEOUT_MS = 150_000;
export const HERO_VIDEO_BROWSER_TIMEOUT_MS = 180_000;
/** Same-origin upload route; the video path streams a raw `video/mp4` body. */
export const HERO_VIDEO_UPLOAD_PATH = `/api/company/site/media?kind=${HERO_VIDEO_KIND}`;
export const HERO_VIDEO_MESSAGES = Object.freeze({
  type: "Sube un video MP4.",
  size: "El video pesa más de 20 MB.",
  duration: "El video dura más de 30 segundos.",
  // Also a fragmented MP4 (no faststart moov, zero mvhd duration) → backend 422 video_invalid.
  unreadable: 'No pudimos leer el video. Expórtalo como MP4 normal con "inicio rápido" (faststart).',
  // Direct upload: the pending upload is gone (expired, unknown) → the whole upload starts again.
  expired: "La subida venció. Vuelve a subir el video.",
});
/** Backend codes for hero_video failures (415 / 413 reuse the image codes; 422 `video_too_long`
 * also carries {max_ms, duration_ms}, `video_invalid` = no moov/mvhd, zero duration, malformed). */
export const HERO_VIDEO_ERROR_CODES = Object.freeze({ type: "unsupported_media_type", size: "payload_too_large", duration: "video_too_long", unreadable: "video_invalid" });
/** Every upload kind the route accepts with sections v2 (images plus the background video). */
export const uploadKindSchemaV2 = z.enum([...mediaKindSchemaV2.options, HERO_VIDEO_KIND]);
export type UploadKindV2 = z.infer<typeof uploadKindSchemaV2>;
/** Spanish copy for a hero_video upload failure: 415/413/422 map to the pre-check messages. */
export function heroVideoMessage(status: number, value: unknown): string {
  const code = z.object({ code: z.string() }).safeParse(value).data?.code;
  if (status === 415) return HERO_VIDEO_MESSAGES.type;
  if (status === 413) return HERO_VIDEO_MESSAGES.size;
  if (status === 422 && code === HERO_VIDEO_ERROR_CODES.unreadable) return HERO_VIDEO_MESSAGES.unreadable;
  if (status === 422 && code !== "media_limit_reached") return HERO_VIDEO_MESSAGES.duration;
  return mediaMessage(status, value);
}

export const uploadedMediaSchema = mediaSchema.extend({ content_type: z.enum([...MEDIA_TYPES, HERO_VIDEO_TYPE]) });
export type UploadedMedia = z.infer<typeof uploadedMediaSchema>;

// ---------------------------------------------------------------------------
// Direct uploads, every kind (backend/docs/site-media.md «Direct uploads (every kind)»): create a
// presigned PUT, the browser PUTs the raw file to storage, then complete. Behind Amplify a request
// body above ~4–6 MB never reaches Next, so neither the 20 MB video nor a 5 MB image can cross the BFF.
// ---------------------------------------------------------------------------
/** Same-origin relays (create; `${path}/${id}/complete`). */
export const DIRECT_UPLOADS_PATH = "/api/company/site/media/uploads";
export const directUploadCompletePath = (uploadId: string) => `${DIRECT_UPLOADS_PATH}/${uploadId}/complete`;
/** Upload ids are UUIDs; anything else is never forwarded. */
export const UPLOAD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Storage in disk mode (local dev): no presigned PUT, use the multipart route instead. */
export const DIRECT_UPLOAD_UNAVAILABLE = "cv_storage_unavailable";
/** The relay's answer when the backend has no direct uploads for this kind yet (frontend deployed
 * first: no uploads route at all, or a video-only one): use the multipart route instead. */
export const DIRECT_UPLOAD_MISSING = "direct_upload_unavailable";
/** What the backend issues a presigned PUT for: exact content types and the size limit per kind. */
export const DIRECT_UPLOAD_LIMITS: Readonly<Record<UploadKindV2, { types: readonly string[]; maxBytes: number }>> = Object.freeze({
  cover: { types: MEDIA_TYPES, maxBytes: MEDIA_MAX_BYTES },
  gallery: { types: MEDIA_TYPES, maxBytes: MEDIA_MAX_BYTES },
  portrait: { types: MEDIA_TYPES, maxBytes: MEDIA_MAX_BYTES },
  story: { types: MEDIA_TYPES, maxBytes: MEDIA_MAX_BYTES },
  logo: { types: LOGO_MEDIA_TYPES, maxBytes: MEDIA_MAX_BYTES },
  hero_video: { types: [HERO_VIDEO_TYPE], maxBytes: HERO_VIDEO_MAX_BYTES },
});
const directUploadBodySchema = z.object({ kind: z.string(), content_type: z.string(), size: z.number().int() }).strict();
export type DirectUploadRequest = { kind: UploadKindV2; content_type: string; size: number };
/**
 * Validates a create body in the backend's order: malformed → 400 invalid_request; unknown kind →
 * 400; content type not accepted for the kind → 415; over the kind's limit → 413; size < 1 → 400.
 * `kinds` narrows the accepted kinds (pre-v2: no logo, no hero video).
 */
export function checkDirectUploadRequest(value: unknown, kinds: readonly string[] = uploadKindSchemaV2.options): { ok: true; data: DirectUploadRequest } | { ok: false; status: number; code: string } {
  const body = directUploadBodySchema.safeParse(value);
  if (!body.success) return { ok: false, status: 400, code: "invalid_request" };
  const kind = uploadKindSchemaV2.safeParse(body.data.kind);
  if (!kind.success || !kinds.includes(kind.data)) return { ok: false, status: 400, code: "invalid_request" };
  const limits = DIRECT_UPLOAD_LIMITS[kind.data];
  if (!limits.types.includes(body.data.content_type)) return { ok: false, status: 415, code: "unsupported_media_type" };
  if (body.data.size > limits.maxBytes) return { ok: false, status: 413, code: "payload_too_large" };
  if (body.data.size < 1) return { ok: false, status: 400, code: "invalid_request" };
  return { ok: true, data: { kind: kind.data, content_type: body.data.content_type, size: body.data.size } };
}
/** A created media whose content type is one its kind accepts (a JPEG logo or an image hero video is not). */
export function isConsistentMedia(media: UploadedMedia): boolean {
  return DIRECT_UPLOAD_LIMITS[media.kind].types.includes(media.content_type);
}
const absoluteHttpUrl = z.string().max(8192).refine(value => {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
  } catch { return false; }
});
/** Create answer: only the PUT to storage, signed with exactly `{"Content-Type": <declared content type>}`. */
export const directUploadSchema = (contentType: string) => z.object({
  upload_id: z.string().regex(UPLOAD_ID_PATTERN), method: z.literal("PUT"), url: absoluteHttpUrl,
  headers: z.object({ "Content-Type": z.literal(contentType) }).strict(), expires_at: z.string().min(1),
});
export type DirectUpload = { upload_id: string; method: "PUT"; url: string; headers: { "Content-Type": string }; expires_at: string };
export const mediaErrorStatuses: Record<string, number> = {
  invalid_request: 400, unauthenticated: 401, forbidden: 403, company_inactive: 403,
  payload_too_large: 413, unsupported_media_type: 415, image_too_small: 422,
  image_too_large: 422, media_limit_reached: 422,
  [HERO_VIDEO_ERROR_CODES.duration]: 422, [HERO_VIDEO_ERROR_CODES.unreadable]: 422,
};
export const MEDIA_UNCERTAIN = "No pudimos confirmar la subida. Revisa tu conexión e inténtalo de nuevo.";
const messages: Record<string, string> = {
  invalid_request: "No pudimos subir la imagen. Revisa el archivo.",
  unauthenticated: "Inicia sesión para subir imágenes.",
  forbidden: "No tienes permiso para subir imágenes.",
  company_inactive: "No tienes permiso para subir imágenes.",
  payload_too_large: "El archivo pesa más de 5 MB.",
  unsupported_media_type: "Usa una imagen JPEG, PNG o WebP.",
  image_too_small: "La imagen es demasiado pequeña. Usa al menos 200 px por lado.",
  image_too_large: "La imagen es demasiado grande. Usa hasta 6000 px por lado.",
  media_limit_reached: "Alcanzaste el límite de 300 imágenes.",
  unavailable: "La subida de imágenes no está disponible ahora.",
  [HERO_VIDEO_ERROR_CODES.duration]: HERO_VIDEO_MESSAGES.duration,
  [HERO_VIDEO_ERROR_CODES.unreadable]: HERO_VIDEO_MESSAGES.unreadable,
};
export function mediaMessage(status: number, value: unknown): string {
  const parsed = z.object({ code: z.string() }).safeParse(value);
  if (!parsed.success) return MEDIA_UNCERTAIN;
  const code = parsed.data.code;
  if (code === "unavailable" && status === 503) return messages.unavailable;
  return mediaErrorStatuses[code] === status ? messages[code] : MEDIA_UNCERTAIN;
}
