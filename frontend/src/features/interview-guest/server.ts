import "server-only";
import { createHash } from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { TOKEN_PATTERN } from "@/features/client-portal/server";
import { requestJson } from "@/lib/api/server";
import { auditForwardHeaders, parseAuditForwardEnv } from "@/lib/audit/forward";
import { interviewSchema, type Interview } from "./model";

/**
 * The only door of the page `/entrevista` to the API (interviews-v1 §3). The secret of the email lives in an `HttpOnly`
 * cookie limited to that page. There is one cookie per link: somebody with two interviews open in two tabs must never
 * answer for the other one. The page names its link by `linkId`, which opens nothing.
 */
export const LINK_ID = /^[A-Za-z0-9_-]{16}$/;
export const linkId = (token: string) => createHash("sha256").update(`interview-link:${token}`).digest("base64url").slice(0, 16);
export const cookieName = (id: string) => `pf_entrevista_${id}`;
/** Longer than any link is useful between two visits; the email opens it again. */
export const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/entrevista", maxAge: 7 * 24 * 60 * 60 } as const;

export async function readToken(id: string): Promise<string | null> {
  if (!LINK_ID.test(id)) return null;
  const token = (await cookies()).get(cookieName(id))?.value;
  return token && TOKEN_PATTERN.test(token) && linkId(token) === id ? token : null;
}

/** Address of the API plus the secret and, for the limits, the reader's own address. */
export async function interviewRequest(path: string, token: string, incoming: Headers) {
  const env = (await import("@/lib/env/server")).serverEnv;
  const outgoing = new Headers();
  const forward = parseAuditForwardEnv(process.env);
  if (forward) for (const [name, value] of Object.entries(auditForwardHeaders({ ...forward, apiOrigin: new URL(env.apiBaseUrl).origin }, incoming))) outgoing.set(name, value);
  outgoing.set("x-pf-interview-link", token);
  return { url: new URL(`/v2/interview${path}`, env.apiBaseUrl).toString(), headers: outgoing, timeoutMs: env.apiTimeoutMs };
}

export type Reading = { ok: true; data: Interview } | { ok: false; reason: "missing" | "unknown" | "rate_limited" | "unavailable" };

export const readInterview = cache(async (id: string): Promise<Reading> => {
  const token = await readToken(id);
  if (!token) return { ok: false, reason: "missing" };
  const target = await interviewRequest("/", token, await headers());
  const result = await requestJson(target.url, { unknownKeys: "ignore", decoder: value => interviewSchema.parse(value), headers: target.headers, expectedStatus: 200, redirect: "error", timeoutMs: target.timeoutMs });
  if (result.ok) return { ok: true, data: result.data };
  const status = "status" in result.error ? result.error.status : 0;
  return { ok: false, reason: status === 404 ? "unknown" : status === 429 ? "rate_limited" : "unavailable" };
});
