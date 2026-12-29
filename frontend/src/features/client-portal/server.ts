import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import type { z } from "zod";
import { requestJson } from "@/lib/api/server";
import { auditForwardHeaders, parseAuditForwardEnv } from "@/lib/audit/forward";
import { mineListSchema } from "./interviews";
import { batchListSchema, entrySchema, groupSchema, meSchema } from "./model";
import { homeSchema, vacancyDetailSchema } from "./vacancies";

/**
 * The portal's only door to the API (client-approval-v1 §6.1). The link and the session live in `HttpOnly` cookies
 * limited to `/portal` and travel to the API in headers; no page, response or log of this server carries them.
 */
export const LINK_COOKIE = "pf_portal";
export const SESSION_COOKIE = "pf_portal_session";
/** 32 random bytes in base64url. A shape check only: whether it is real is the API's answer. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/portal" } as const;

export type Failure = { ok: false; reason: "missing" | "unknown" | "rate_limited" | "unavailable" };
type Result<T> = { ok: true; data: T } | Failure;

const loadEnv = async () => (await import("@/lib/env/server")).serverEnv;

/** Address of the API plus the headers that identify the reader and, for the limits, the reader's own address. */
export async function portalRequest(path: string, credential: { link?: string; session?: string }, incoming: Headers) {
  const env = await loadEnv();
  const outgoing = new Headers();
  const forward = parseAuditForwardEnv(process.env);
  if (forward) {
    const config = { ...forward, apiOrigin: new URL(env.apiBaseUrl).origin };
    for (const [name, value] of Object.entries(auditForwardHeaders(config, incoming))) outgoing.set(name, value);
  }
  if (credential.link) outgoing.set("x-pf-portal-link", credential.link);
  if (credential.session) outgoing.set("x-pf-portal-session", credential.session);
  return { url: new URL(`/v2/portal${path}`, env.apiBaseUrl).toString(), headers: outgoing, timeoutMs: env.apiTimeoutMs };
}

async function read<T>(path: string, cookie: typeof LINK_COOKIE | typeof SESSION_COOKIE, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<Result<T>> {
  const token = (await cookies()).get(cookie)?.value;
  if (!token || !TOKEN_PATTERN.test(token)) return { ok: false, reason: "missing" };
  const target = await portalRequest(path, cookie === LINK_COOKIE ? { link: token } : { session: token }, await headers());
  const result = await requestJson(target.url, { unknownKeys: "ignore", decoder: value => schema.parse(value), headers: target.headers, expectedStatus: 200, redirect: "error", timeoutMs: target.timeoutMs });
  if (result.ok) return { ok: true, data: result.data };
  const status = "status" in result.error ? result.error.status : 0;
  return { ok: false, reason: status === 401 || status === 404 ? "unknown" : status === 429 ? "rate_limited" : "unavailable" };
}

export const readEntry = cache(() => read("/entry", LINK_COOKIE, entrySchema));
export const readMe = cache(() => read("/me", SESSION_COOKIE, meSchema));
export const readBatches = cache(() => read("/batches", SESSION_COOKIE, batchListSchema));
export const readMine = cache(() => read("/interviews", SESSION_COOKIE, mineListSchema));
export const readGroup = cache((batch: string) => read(`/batches/${encodeURIComponent(batch)}/submissions`, SESSION_COOKIE, groupSchema));
export const readHome = cache(() => read("/home", SESSION_COOKIE, homeSchema));
export const readVacancy = cache((id: string) => read(`/vacancies/${encodeURIComponent(id)}`, SESSION_COOKIE, vacancyDetailSchema));
