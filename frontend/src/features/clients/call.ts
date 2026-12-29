import "server-only";
import type { z } from "zod";
import { requestJson } from "@/lib/api/server";
import type { Readable } from "@/lib/api/unknown-keys";
import { envelopeSchema, type Failure, type Result } from "./model";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const areIds = (ids: readonly string[]) => ids.every(id => UUID.test(id));
export const invalid: Failure = { ok: false, code: "invalid_request", reference: {} };

type Write = { method?: "POST" | "PUT" | "PATCH"; body?: object; status: number | readonly number[]; timeoutMs?: number };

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
  return { ok: false, code: status === undefined || status >= 500 ? "uncertain" : code ?? "unrecognized", fields, rejected: data?.items, data, reference: { status, code } };
}

/** A write answered without a body (204, 201 for what is written, or 202 for what is done later), which the JSON transport does not read. */
export async function noContent(token: string, path: string, method: "POST" | "PUT" | "DELETE", body?: object, known: readonly string[] = []): Promise<Result<null>> {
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
  if (answer.status === 409 && known.length) {
    // Only the conflicts the caller names, with what they bring and nothing of their text.
    const said = envelopeSchema.safeParse(await answer.json().catch(() => null));
    if (said.success && known.includes(said.data.code)) return { ok: false, code: said.data.code, data: said.data.data, reference: { status: 409, code: said.data.code } };
  }
  void answer.body?.cancel().catch(() => {});
  if ([201, 202, 204].includes(answer.status)) return { ok: true, data: null };
  const code = answer.status === 401 ? "unauthenticated" : answer.status === 403 ? "forbidden" : answer.status === 404 ? "not_found" : answer.status >= 500 ? "uncertain" : "unrecognized";
  return { ok: false, code, reference: { status: answer.status } };
}
