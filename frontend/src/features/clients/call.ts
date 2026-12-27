import "server-only";
import type { z } from "zod";
import { requestJson } from "@/lib/api/server";
import type { Readable } from "@/lib/api/unknown-keys";
import { envelopeSchema, type Failure, type Result } from "./model";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const areIds = (ids: readonly string[]) => ids.every(id => UUID.test(id));
export const invalid: Failure = { ok: false, code: "invalid_request", reference: {} };

type Write = { method?: "POST" | "PUT"; body?: object; status: number; timeoutMs?: number };

/** One request to the company's own routes: a read, or a write when it says which status means done. */
export async function call<T>(token: string, path: string, ids: string[], schema: z.ZodType<T, z.ZodTypeDef, unknown>, write?: Write, readable?: Readable): Promise<Result<T>> {
  if (!token.trim()) return { ok: false, code: "unauthenticated", reference: {} };
  if (!areIds(ids)) return invalid;
  const { serverEnv } = await import("@/lib/env/server");
  const result = await requestJson(new URL(`/v2/me/company/${path}`, serverEnv.apiBaseUrl).toString(), {
    unknownKeys: "ignore", readable,
    method: write ? write.method ?? "POST" : "GET", headers: { authorization: `Bearer ${token.trim()}` }, ...(write?.body ? { body: write.body } : {}), expectedStatus: write?.status ?? 200,
    redirect: "error", timeoutMs: write?.timeoutMs ?? serverEnv.apiTimeoutMs, maxErrorBodyBytes: 16384, decoder: value => schema.parse(value), errorDecoder: value => envelopeSchema.parse(value),
  });
  if (result.ok) return { ok: true, data: result.data };
  const status = "status" in result.error ? result.error.status : undefined;
  const { code, fields, data } = result.envelope ?? {};
  // Without an answer nobody knows whether a write arrived.
  return { ok: false, code: status === undefined || status >= 500 ? "uncertain" : code ?? "unrecognized", fields, rejected: data?.items, reference: { status, code } };
}

/** A write answered by a bodyless 204, which the JSON transport does not read. */
export async function noContent(token: string, path: string, method: "PUT" | "DELETE", body?: object): Promise<Result<null>> {
  if (!token.trim()) return { ok: false, code: "unauthenticated", reference: {} };
  const { serverEnv } = await import("@/lib/env/server");
  let answer: Response;
  try {
    answer = await fetch(new URL(`/v2/me/company/${path}`, serverEnv.apiBaseUrl), {
      method, headers: { authorization: `Bearer ${token.trim()}`, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(serverEnv.apiTimeoutMs),
    });
  } catch {
    return { ok: false, code: "uncertain", reference: {} };
  }
  void answer.body?.cancel().catch(() => {});
  if (answer.status === 204) return { ok: true, data: null };
  const code = answer.status === 401 ? "unauthenticated" : answer.status === 403 ? "forbidden" : answer.status === 404 ? "not_found" : answer.status >= 500 ? "uncertain" : "unrecognized";
  return { ok: false, code, reference: { status: answer.status } };
}
