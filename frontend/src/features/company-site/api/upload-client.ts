import "server-only";
import { boundedJson } from "@/features/candidate-cvs/bounded-body";
import {
  DIRECT_UPLOAD_MISSING, DIRECT_UPLOAD_UNAVAILABLE, HERO_VIDEO_BACKEND_TIMEOUT_MS, HERO_VIDEO_ERROR_CODES, HERO_VIDEO_KIND, UPLOAD_ID_PATTERN,
  directUploadSchema, isConsistentMedia, mediaErrorStatuses, uploadedMediaSchema, type DirectUpload, type DirectUploadRequest, type UploadedMedia,
} from "../media";

export type UploadBackendResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; code: string };
const BASE_PATH = "/v2/me/company/site/media/uploads";
/** A presigned URL (SigV4 query, maybe a session token) is longer than a media answer. */
const MAX_ANSWER_BYTES = 16_384;
/** Create: only codes the editor already knows (`validation_error` is a bad body, like invalid_request). */
const CREATE_CODES: Record<string, [number, string]> = {
  invalid_request: [400, "invalid_request"], validation_error: [400, "invalid_request"], unauthenticated: [401, "unauthenticated"],
  forbidden: [403, "forbidden"], company_inactive: [403, "company_inactive"], payload_too_large: [413, "payload_too_large"],
  unsupported_media_type: [415, "unsupported_media_type"], [DIRECT_UPLOAD_UNAVAILABLE]: [503, DIRECT_UPLOAD_UNAVAILABLE],
};
/** Complete answers like POST /media for every kind (images: 415, 422 image_too_small/image_too_large/
 * media_limit_reached), plus the direct-upload outcomes (404 start over, 500 retry complete). */
const COMPLETE_CODES: Record<string, number> = { ...mediaErrorStatuses, not_found: 404, internal_error: 500, [DIRECT_UPLOAD_UNAVAILABLE]: 503 };
/** Same as the multipart video path: an unknown 413/415/422 still means size/type/duration (the
 * browser, which knows the kind, never shows the video copy for an image). */
const VIDEO_FALLBACK_CODES: Record<number, string> = { 413: HERO_VIDEO_ERROR_CODES.size, 415: HERO_VIDEO_ERROR_CODES.type, 422: HERO_VIDEO_ERROR_CODES.duration };

/** A backend deployed before direct uploads: the route is missing (404 in any shape), or not routed for POST. */
const MISSING_ROUTE_STATUSES = new Set([404, 405, 501]);
/** A video-only direct-upload backend refusing an image kind: 400 validation_error on `kind` (or 415). */
function refusesKind(status: number, code: string | null, value: unknown): boolean {
  if (status === 415 && code === "unsupported_media_type") return true;
  if (status !== 400 || code !== "validation_error" || typeof value !== "object" || value === null || !("fields" in value) || !Array.isArray(value.fields)) return false;
  return value.fields.some(field => typeof field === "object" && field !== null && "field" in field && field.field === "kind");
}

type Call<T> = {
  path: string; body?: unknown; timeoutMs?: number; success: (status: number, value: unknown) => T | null;
  failure: (status: number, code: string | null, value: unknown) => [number, string] | null;
  /** Also map an error answer whose body isn't JSON (by default only a 503 is). */
  mapUnreadableFailures?: boolean;
};
/** Only a fresh server-session authorization header crosses this boundary; never the backend's text. */
async function post<T>(token: string, call: Call<T>): Promise<UploadBackendResult<T>> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { serverEnv } = await import("@/lib/env/server");
    timer = setTimeout(() => controller.abort(), Math.max(serverEnv.apiTimeoutMs, call.timeoutMs ?? 0));
    const base = new URL(serverEnv.apiBaseUrl);
    const endpoint = new URL(call.path, base);
    // Only the configured server API origin and the literal endpoint are allowed.
    if (!["http:", "https:"].includes(base.protocol) || endpoint.origin !== base.origin || endpoint.pathname !== call.path || endpoint.username || endpoint.password) throw new Error("Invalid API endpoint");
    const headers = new Headers({ authorization: `Bearer ${token}`, accept: "application/json" });
    if (call.body !== undefined) headers.set("content-type", "application/json");
    const response = await fetch(new Request(endpoint, {
      method: "POST", headers, cache: "no-store", redirect: "error", signal: controller.signal,
      ...(call.body !== undefined ? { body: JSON.stringify(call.body) } : {}),
    }));
    let value: unknown;
    try { value = await boundedJson(response, MAX_ANSWER_BYTES, controller.signal); }
    catch {
      if (controller.signal.aborted) return { ok: false, status: 503, code: "no_response" };
      const mapped = response.status === 503 || (call.mapUnreadableFailures && (response.status < 200 || response.status >= 300)) ? call.failure(response.status, null, undefined) : null;
      return mapped ? { ok: false, status: mapped[0], code: mapped[1] } : { ok: false, status: 502, code: "unrecognized_response" };
    }
    if (response.status >= 200 && response.status < 300) {
      const data = call.success(response.status, value);
      return data === null ? { ok: false, status: 502, code: "unrecognized_response" } : { ok: true, status: response.status, data };
    }
    const code = typeof value === "object" && value !== null && "code" in value && typeof value.code === "string" ? value.code : null;
    const mapped = call.failure(response.status, code, value);
    return mapped ? { ok: false, status: mapped[0], code: mapped[1] } : { ok: false, status: 502, code: "unrecognized_response" };
  } catch { return { ok: false, status: 503, code: "no_response" }; }
  finally { if (timer) clearTimeout(timer); }
}

/** Creates a presigned PUT for an already validated request (body rebuilt here, never the browser's). */
export function createDirectUpload(token: string, request: DirectUploadRequest): Promise<UploadBackendResult<DirectUpload>> {
  return post(token, {
    path: BASE_PATH,
    body: { kind: request.kind, content_type: request.content_type, size: request.size },
    success: (status, value) => {
      // Storage must be signed for exactly the declared content type, nothing else.
      const parsed = directUploadSchema(request.content_type).safeParse(value);
      return status === 201 && parsed.success ? parsed.data : null;
    },
    mapUnreadableFailures: true,
    failure: (status, code, value) => {
      // Deployed before the backend: let the browser use the multipart route, which answers authoritatively.
      if (MISSING_ROUTE_STATUSES.has(status)) return [503, DIRECT_UPLOAD_MISSING];
      if (request.kind !== HERO_VIDEO_KIND && refusesKind(status, code, value)) return [503, DIRECT_UPLOAD_MISSING];
      const known = code ? CREATE_CODES[code] : undefined;
      if (known && known[0] === status) return known;
      return status === 503 ? [503, "unavailable"] : null;
    },
  });
}

/**
 * Completes an upload of any kind: 201 new media, 200 replay of the same media. `uploadId` must
 * already be a UUID. Only the backend knows the upload's kind; the browser checks it is the one it asked for.
 */
export function completeDirectUpload(token: string, uploadId: string): Promise<UploadBackendResult<UploadedMedia>> {
  if (!UPLOAD_ID_PATTERN.test(uploadId)) return Promise.resolve({ ok: false, status: 404, code: "not_found" });
  return post(token, {
    path: `${BASE_PATH}/${uploadId}/complete`,
    // Complete inspects and copies the video on the backend; outlast its deadline like the multipart path.
    timeoutMs: HERO_VIDEO_BACKEND_TIMEOUT_MS,
    success: (status, value) => {
      const parsed = uploadedMediaSchema.safeParse(value);
      return (status === 201 || status === 200) && parsed.success && isConsistentMedia(parsed.data) ? parsed.data : null;
    },
    failure: (status, code) => {
      if (code && COMPLETE_CODES[code] === status) return [status, code];
      const fallback = VIDEO_FALLBACK_CODES[status];
      return fallback ? [status, fallback] : status === 503 ? [503, "unavailable"] : null;
    },
  });
}
