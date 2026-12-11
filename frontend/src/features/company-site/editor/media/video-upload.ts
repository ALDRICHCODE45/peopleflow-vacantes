"use client";
import {
  HERO_VIDEO_BROWSER_TIMEOUT_MS, HERO_VIDEO_KIND, HERO_VIDEO_MAX_BYTES, HERO_VIDEO_MAX_MS, HERO_VIDEO_MESSAGES, HERO_VIDEO_METADATA_TIMEOUT_MS,
  HERO_VIDEO_TYPE, HERO_VIDEO_UPLOAD_PATH, HERO_VIDEO_UPLOADS_PATH, DIRECT_UPLOAD_UNAVAILABLE, MEDIA_UNCERTAIN, directUploadSchema, heroVideoCompletePath,
  heroVideoMessage, uploadedMediaSchema, type DirectUpload, type UploadedMedia,
} from "../../media";

/** MP4 by MIME type, or an untyped file named `.mp4` (some systems don't type videos). */
export function isMp4(file: File): boolean {
  return file.type === HERO_VIDEO_TYPE || (file.type === "" && /\.mp4$/i.test(file.name));
}

/** Reads the duration (seconds) from a detached, muted <video> that only loads metadata. */
export function readVideoDuration(file: File, timeoutMs = HERO_VIDEO_METADATA_TIMEOUT_MS): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const done = (result: () => void) => {
      clearTimeout(timer);
      video.onloadedmetadata = null; video.onerror = null;
      video.removeAttribute("src"); video.load();
      URL.revokeObjectURL(url);
      result();
    };
    const timer = setTimeout(() => done(() => reject(new Error("timeout"))), timeoutMs);
    video.onloadedmetadata = () => { const seconds = video.duration; done(() => resolve(seconds)); };
    video.onerror = () => done(() => reject(new Error("unreadable")));
    video.preload = "metadata";
    video.muted = true;
    video.src = url;
  });
}

/** The first limit the file breaks (Spanish copy), or null when it can be uploaded. */
export async function checkHeroVideo(file: File, { timeoutMs }: { timeoutMs?: number } = {}): Promise<string | null> {
  // An empty file can't be an MP4 (the backend answers 415).
  if (!isMp4(file) || file.size === 0) return HERO_VIDEO_MESSAGES.type;
  if (file.size > HERO_VIDEO_MAX_BYTES) return HERO_VIDEO_MESSAGES.size;
  let seconds: number;
  try { seconds = await readVideoDuration(file, timeoutMs); } catch { return HERO_VIDEO_MESSAGES.unreadable; }
  if (!Number.isFinite(seconds) || seconds <= 0) return HERO_VIDEO_MESSAGES.unreadable;
  return seconds * 1000 > HERO_VIDEO_MAX_MS ? HERO_VIDEO_MESSAGES.duration : null;
}

/** `message: null` = the person cancelled; nothing to show. */
export type HeroVideoUploadResult = { ok: true; data: UploadedMedia } | { ok: false; message: string | null };
type Options = { onProgress?: (fraction: number) => void; signal?: AbortSignal };
const CANCELLED: HeroVideoUploadResult = { ok: false, message: null };
const UNCERTAIN: HeroVideoUploadResult = { ok: false, message: MEDIA_UNCERTAIN };
/**
 * Files whose bytes already reached storage but whose complete didn't succeed (500, network, …):
 * «Reintentar subida» hands the same File back, so only the complete is retried, no new PUT.
 */
const stored = new WeakMap<File, string>();

/**
 * Hero video upload. Direct: create a presigned PUT → PUT the raw MP4 to storage → complete (the
 * video never crosses Next, whose host caps request bodies far below 20 MB). Falls back to the
 * multipart route when storage is local disk (503 cv_storage_unavailable) or the PUT fails at the
 * network level (bucket CORS not configured yet).
 */
export async function uploadHeroVideo(file: File, { onProgress, signal }: Options): Promise<HeroVideoUploadResult> {
  if (signal?.aborted) return CANCELLED;
  let uploadId = stored.get(file);
  if (uploadId) onProgress?.(1);
  else {
    const created = await postJson(HERO_VIDEO_UPLOADS_PATH, { kind: HERO_VIDEO_KIND, content_type: HERO_VIDEO_TYPE, size: file.size }, signal);
    if (created === "aborted") return CANCELLED;
    if (created === "failed") return UNCERTAIN;
    if (created.status === 503 && codeOf(created.value) === DIRECT_UPLOAD_UNAVAILABLE) return uploadMultipart(file, { onProgress, signal });
    if (created.status !== 201) return { ok: false, message: heroVideoMessage(created.status, created.value) };
    const upload = directUploadSchema.safeParse(created.value);
    if (!upload.success) return UNCERTAIN;
    const put = await putToStorage(upload.data, file, { onProgress, signal });
    if (put === "aborted") return CANCELLED;
    if (put === "network") return uploadMultipart(file, { onProgress, signal });
    if (put !== "ok") return UNCERTAIN;
    uploadId = upload.data.upload_id;
    stored.set(file, uploadId);
  }
  const completed = await postJson(heroVideoCompletePath(uploadId), undefined, signal);
  if (completed === "aborted") return CANCELLED;
  if (completed === "failed") return UNCERTAIN;
  if (completed.status === 201 || completed.status === 200) {
    const parsed = uploadedMediaSchema.safeParse(completed.value);
    if (!parsed.success || parsed.data.kind !== HERO_VIDEO_KIND) return UNCERTAIN;
    stored.delete(file);
    return { ok: true, data: parsed.data };
  }
  // 5xx (incl. 500 internal_error: the object is kept): retrying completes again. 4xx is final.
  if (completed.status < 500) stored.delete(file);
  if (completed.status === 404) return { ok: false, message: HERO_VIDEO_MESSAGES.expired };
  return { ok: false, message: heroVideoMessage(completed.status, completed.value) };
}

function codeOf(value: unknown): string | undefined {
  return typeof value === "object" && value !== null && "code" in value && typeof value.code === "string" ? value.code : undefined;
}

/** Same-origin JSON POST to a relay route; `failed` = no answer or not JSON (uncertain). */
async function postJson(path: string, body: unknown, signal?: AbortSignal): Promise<{ status: number; value: unknown } | "aborted" | "failed"> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timer = setTimeout(cancel, HERO_VIDEO_BROWSER_TIMEOUT_MS);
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
function putToStorage(upload: DirectUpload, file: File, { onProgress, signal }: Options): Promise<"ok" | "network" | "rejected" | "aborted"> {
  return new Promise(resolve => {
    const xhr = new XMLHttpRequest();
    const settle = (result: "ok" | "network" | "rejected" | "aborted") => { signal?.removeEventListener("abort", cancel); resolve(result); };
    const cancel = () => xhr.abort();
    xhr.open(upload.method, upload.url);
    for (const [name, value] of Object.entries(upload.headers)) xhr.setRequestHeader(name, value);
    xhr.timeout = HERO_VIDEO_BROWSER_TIMEOUT_MS;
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

/** Multipart fallback: raw MP4 body to the same-origin route, which streams it to the backend. */
function uploadMultipart(file: File, { onProgress, signal }: Options): Promise<HeroVideoUploadResult> {
  return new Promise(resolve => {
    const xhr = new XMLHttpRequest();
    const settle = (result: HeroVideoUploadResult) => { signal?.removeEventListener("abort", cancel); resolve(result); };
    const cancel = () => xhr.abort();
    xhr.open("POST", HERO_VIDEO_UPLOAD_PATH);
    xhr.setRequestHeader("content-type", HERO_VIDEO_TYPE);
    xhr.timeout = HERO_VIDEO_BROWSER_TIMEOUT_MS;
    xhr.upload.onprogress = event => { if (event.lengthComputable && event.total > 0) onProgress?.(event.loaded / event.total); };
    xhr.onload = () => {
      let value: unknown;
      try { value = JSON.parse(xhr.responseText); } catch { settle(UNCERTAIN); return; }
      if (xhr.status !== 201) { settle({ ok: false, message: heroVideoMessage(xhr.status, value) }); return; }
      const parsed = uploadedMediaSchema.safeParse(value);
      settle(parsed.success && parsed.data.kind === HERO_VIDEO_KIND ? { ok: true, data: parsed.data } : UNCERTAIN);
    };
    xhr.onerror = xhr.ontimeout = () => settle(UNCERTAIN);
    xhr.onabort = () => settle(CANCELLED);
    if (signal?.aborted) { settle(CANCELLED); return; }
    signal?.addEventListener("abort", cancel, { once: true });
    xhr.send(file);
  });
}
