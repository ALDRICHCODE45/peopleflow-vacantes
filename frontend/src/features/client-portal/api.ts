import type { z } from "zod";
import type { Decline } from "@/features/interview-guest/api";
import { mineListSchema, mineSchema } from "./interviews";
import { batchSchema, groupSchema, submissionSchema } from "./model";

/** What the browser asks to this app's own routes; the session travels in a cookie it cannot read. */
export type Decision = { decision: "approved" } | { decision: "rejected"; reason_code: string; comment: string | null };
export type PortalFailure = { ok: false; code: string };
export type PortalResult<T> = { ok: true; data: T } | PortalFailure;

const TIMEOUT_MS = 15_000;

async function call<T>(method: "GET" | "PUT" | "POST", path: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>, body?: object): Promise<PortalResult<T>> {
  try {
    const response = await fetch(`/portal/api/${path}`, {
      method, cache: "no-store", credentials: "same-origin", redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}),
    });
    const value: unknown = await response.json();
    if (!response.ok) return { ok: false, code: (value as { code?: string } | null)?.code ?? "unavailable" };
    return { ok: true, data: schema.parse(value) };
  } catch (error) {
    // `fetch` rejects with a TypeError when nothing reached the server; everything else had an answer, or was cut.
    return { ok: false, code: error instanceof TypeError || (error as Error)?.name === "TimeoutError" ? "network" : "unavailable" };
  }
}

export const fetchGroup = (batch: string) => call("GET", `batches/${batch}/submissions`, groupSchema);
export const openSubmission = (id: string) => call("GET", `submissions/${id}`, submissionSchema);
export const sendAnswer = (id: string, decision: Decision) => call("PUT", `submissions/${id}/answer`, submissionSchema, decision);
export const sendQuestion = (id: string, body: string) => call("POST", `submissions/${id}/messages`, submissionSchema, { body });
export const saveClosing = (batch: string, days: string[], note: string | null) => call("PUT", `batches/${batch}/closing`, batchSchema, { days, note });
export const fetchMine = () => call("GET", "interviews", mineListSchema);
export const confirmMine = (id: string, sequence: number) => call("POST", `interviews/${id}/confirm`, mineSchema, { sequence });
export const declineMine = (id: string, answer: Decline) => call("POST", `interviews/${id}/decline`, mineSchema, answer);
export const cvPath = (id: string) => `/portal/api/submissions/${id}/cv`;

/** The PDF that was sent, in memory: it is drawn here, never opened by its address. */
export async function fetchPdf(id: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetch(cvPath(id), { cache: "no-store", credentials: "same-origin", redirect: "error", signal });
  if (!response.ok || !response.headers.get("content-type")?.startsWith("application/pdf")) throw new Error("cv unavailable");
  return response.arrayBuffer();
}

/** Says what happened to what the person was sending, and what to do now. */
export function failureText(code: string, what: string): string {
  if (code === "network") return `No hay conexión y ${what} no se envió. Revisa tu internet y vuelve a intentar.`;
  if (code === "rate_limited") return `Van muchos intentos seguidos y ${what} no se envió. Espera unos minutos y vuelve a intentar.`;
  return `Algo falló de nuestro lado y ${what} no se envió. Vuelve a intentar.`;
}
