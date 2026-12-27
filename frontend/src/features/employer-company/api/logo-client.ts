import "server-only";
import { z } from "zod";
import { requestJson } from "@/lib/api/server";
import type { RequestJsonError } from "@/lib/api/server";
import { companyLogoUrlSchema, companyTimestampSchema } from "./company-client";

/*
 * Company logo (owner only): PUT /v2/me/company/logo with a `kind:"logo"` media id, DELETE to remove it.
 * No If-Unmodified-Since: both writes are idempotent. Never retried automatically.
 */
const LOGO_PATH = "/v2/me/company/logo";
const companyMediaIdSchema = z.string().uuid();
const logoSchema = z.object({ logo_url: companyLogoUrlSchema, logo_media_id: companyMediaIdSchema, updated_at: companyTimestampSchema });
// Only the code and the offending fields cross this boundary: backend text never reaches the UI.
const errorSchema = z.object({ code: z.string(), fields: z.array(z.object({ field: z.string(), code: z.string() })).optional() });
export type CompanyLogo = z.infer<typeof logoSchema>;
type WithoutRetry<T> = T extends RequestJsonError ? Omit<T, "retryable"> & { retryable: false } : never;
export type LogoFailure = { ok: false; error: WithoutRetry<RequestJsonError> | { kind: "missing_token"; retryable: false }; envelope?: z.infer<typeof errorSchema> };
export type LogoResult<T> = { ok: true; data: T } | LogoFailure;

const missing: LogoFailure = { ok: false, error: { kind: "missing_token", retryable: false } };

export async function setCompanyLogo({ token, mediaId }: { token: string; mediaId: string }): Promise<LogoResult<CompanyLogo>> {
  if (typeof token !== "string" || !token.trim()) return missing;
  const { serverEnv } = await import("@/lib/env/server");
  const result = await requestJson(new URL(LOGO_PATH, serverEnv.apiBaseUrl).toString(), {
    unknownKeys: "ignore",
    method: "PUT", body: { media_id: mediaId },
    headers: { authorization: `Bearer ${token.trim()}` },
    expectedStatus: 200, redirect: "error", maxErrorBodyBytes: 8192, timeoutMs: serverEnv.apiTimeoutMs,
    decoder: value => logoSchema.parse(value), errorDecoder: value => errorSchema.parse(value),
  });
  if (result.ok) return { ok: true, data: result.data };
  return { ...result, error: { ...result.error, retryable: false } };
}

/** DELETE answers 204 without a body, which the JSON-only transport cannot read (same as the team client). */
export async function removeCompanyLogo({ token }: { token: string }): Promise<LogoResult<null>> {
  if (typeof token !== "string" || !token.trim()) return missing;
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { serverEnv } = await import("@/lib/env/server");
    timer = setTimeout(() => { timedOut = true; controller.abort(); }, serverEnv.apiTimeoutMs);
    const base = new URL(serverEnv.apiBaseUrl);
    const url = new URL(LOGO_PATH, base);
    // Only the configured backend origin is allowed.
    if (url.origin !== base.origin || !["https:", "http:"].includes(url.protocol)) return { ok: false, error: { kind: "invalid_response", retryable: false } };
    const response = await fetch(url, {
      method: "DELETE", headers: { authorization: `Bearer ${token.trim()}` },
      cache: "no-store", redirect: "error", signal: controller.signal,
    });
    void response.body?.cancel().catch(() => {});
    if (response.status === 204) return { ok: true, data: null };
    return { ok: false, error: response.ok ? { kind: "invalid_response", retryable: false } : { kind: "status", status: response.status, retryable: false } };
  } catch {
    return { ok: false, error: { kind: timedOut ? "timeout" : "network", retryable: false } };
  } finally { if (timer !== undefined) clearTimeout(timer); }
}
