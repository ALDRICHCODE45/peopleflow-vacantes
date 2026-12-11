"use client";
import {
  DIRECT_UPLOADS_PATH, DIRECT_UPLOAD_MISSING, DIRECT_UPLOAD_UNAVAILABLE, HERO_VIDEO_KIND, directUploadCompletePath, directUploadSchema, uploadedMediaSchema,
  type DirectUpload, type UploadKindV2, type UploadedMedia,
} from "./media";

/**
 * Outcome of a direct upload (create a presigned PUT → PUT the raw file to storage → complete).
 * `fallback`: direct uploads are unavailable (local disk storage, a backend without them, no answer
 * to create, or the bucket CORS rule not applied yet) and the caller should use its multipart route. `failed`: a relay answered with an error the
 * caller maps to its own copy. `uncertain`: no usable answer.
 */
export type DirectUploadOutcome =
  | { type: "done"; data: UploadedMedia }
  | { type: "fallback" }
  | { type: "cancelled" }
  | { type: "uncertain" }
  | { type: "failed"; step: "create" | "complete"; status: number; value: unknown };
export type DirectUploadOptions = { onProgress?: (fraction: number) => void; signal?: AbortSignal; timeoutMs: number };

/**
 * Files whose bytes already reached storage but whose complete didn't succeed (500, network, …):
 * retrying with the same File (and the same kind) only completes again, no new PUT.
 */
const FALLBACK_CODES: readonly (string | undefined)[] = [DIRECT_UPLOAD_UNAVAILABLE, DIRECT_UPLOAD_MISSING];
const stored = new WeakMap<File, { uploadId: string; kind: UploadKindV2 }>();

export async function directUpload(kind: UploadKindV2, contentType: string, file: File, { onProgress, signal, timeoutMs }: DirectUploadOptions): Promise<DirectUploadOutcome> {
  if (signal?.aborted) return { type: "cancelled" };
  const pending = stored.get(file);
  let uploadId = pending?.kind === kind ? pending.uploadId : undefined;
  if (uploadId) onProgress?.(1);
  else {
    stored.delete(file);
    const created = await postJson(DIRECT_UPLOADS_PATH, { kind, content_type: contentType, size: file.size }, timeoutMs, signal);
    if (created === "aborted") return { type: "cancelled" };
    // Create has no side effect besides a presign: on no usable answer (network, timeout, not JSON),
    // or when direct uploads aren't available (local disk storage, a backend deployed before them),
    // the multipart route gives the authoritative answer.
    if (created === "failed") return { type: "fallback" };
    if (created.status === 503 && FALLBACK_CODES.includes(codeOf(created.value))) return { type: "fallback" };
    // The type was pre-checked for this image kind, so a 415 here is a backend without image direct uploads.
    if (kind !== HERO_VIDEO_KIND && created.status === 415) return { type: "fallback" };
    if (created.status !== 201) return { type: "failed", step: "create", ...created };
    // Storage must be signed for exactly the content type we declared.
    const upload = directUploadSchema(contentType).safeParse(created.value);
    if (!upload.success) return { type: "uncertain" };
    const put = await putToStorage(upload.data, file, { onProgress, signal, timeoutMs });
    if (put === "aborted") return { type: "cancelled" };
    if (put === "network") return { type: "fallback" };
    if (put !== "ok") return { type: "uncertain" };
    uploadId = upload.data.upload_id;
    stored.set(file, { uploadId, kind });
  }
  const completed = await postJson(directUploadCompletePath(uploadId), undefined, timeoutMs, signal);
  if (completed === "aborted") return { type: "cancelled" };
  if (completed === "failed") return { type: "uncertain" };
  if (completed.status === 201 || completed.status === 200) {
    const parsed = uploadedMediaSchema.safeParse(completed.value);
    if (!parsed.success || parsed.data.kind !== kind) return { type: "uncertain" };
    stored.delete(file);
    return { type: "done", data: parsed.data };
  }
  // 5xx (incl. 500 internal_error: the object is kept): retrying completes again. 4xx is final.
  if (completed.status < 500) stored.delete(file);
  return { type: "failed", step: "complete", ...completed };
}

export function codeOf(value: unknown): string | undefined {
  return typeof value === "object" && value !== null && "code" in value && typeof value.code === "string" ? value.code : undefined;
}

/** Same-origin JSON POST to a relay route; `failed` = no answer or not JSON (uncertain). */
async function postJson(path: string, body: unknown, timeoutMs: number, signal?: AbortSignal): Promise<{ status: number; value: unknown } | "aborted" | "failed"> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timer = setTimeout(cancel, timeoutMs);
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const response = await fetch(path, {
      method: "POST", cache: "no-store", credentials: "same-origin", signal: controller.signal,
      headers: body === undefined ? { accept: "application/json" } : { accept: "application/json", "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, value: await response.json() };
  } catch { return signal?.aborted ? "aborted" : "failed"; }
  finally { clearTimeout(timer); signal?.removeEventListener("abort", cancel); }
}

/** XHR (fetch has no upload progress) PUT of the raw file with exactly the signed headers, no cookies. */
function putToStorage(upload: DirectUpload, file: File, { onProgress, signal, timeoutMs }: DirectUploadOptions): Promise<"ok" | "network" | "rejected" | "aborted"> {
  return new Promise(resolve => {
    const xhr = new XMLHttpRequest();
    const settle = (result: "ok" | "network" | "rejected" | "aborted") => { signal?.removeEventListener("abort", cancel); resolve(result); };
    const cancel = () => xhr.abort();
    xhr.open(upload.method, upload.url);
    for (const [name, value] of Object.entries(upload.headers)) xhr.setRequestHeader(name, value);
    xhr.timeout = timeoutMs;
    xhr.upload.onprogress = event => { if (event.lengthComputable && event.total > 0) onProgress?.(event.loaded / event.total); };
    xhr.onload = () => settle(xhr.status >= 200 && xhr.status < 300 ? "ok" : "rejected");
    // A CORS refusal looks exactly like a network error (status 0).
    xhr.onerror = () => settle("network");
    xhr.ontimeout = () => settle("rejected");
    xhr.onabort = () => settle("aborted");
    if (signal?.aborted) { settle("aborted"); return; }
    signal?.addEventListener("abort", cancel, { once: true });
    xhr.send(file);
  });
}
