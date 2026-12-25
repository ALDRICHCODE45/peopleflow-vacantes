import "server-only";
import type { z } from "zod";
import { requestJson } from "@/lib/api/server";
import {
  contactBodySchema, contactListSchema, contactSchema, envelopeSchema, messageListSchema, messageSchema, overviewSchema, previewSchema, sendBodySchema, sentSchema, submissionSchema,
  type Contact, type Failure, type Known, type Message, type Overview, type Result,
} from "./model";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A large group moves every candidate in one transaction; giving up earlier would leave the recruiter not knowing. */
const SEND_TIMEOUT_MS = 30_000;
const invalid: Failure = { ok: false, code: "invalid_request", reference: {} };

async function call<T>(token: string, path: string, ids: string[], schema: z.ZodType<T, z.ZodTypeDef, unknown>, write?: { body?: object; status: number; timeoutMs?: number }): Promise<Result<T>> {
  if (!token.trim()) return { ok: false, code: "unauthenticated", reference: {} };
  if (!ids.every(id => UUID.test(id))) return invalid;
  const { serverEnv } = await import("@/lib/env/server");
  const result = await requestJson(new URL(`/v2/me/company/${path}`, serverEnv.apiBaseUrl).toString(), {
    method: write ? "POST" : "GET", headers: { authorization: `Bearer ${token.trim()}` }, ...(write?.body ? { body: write.body } : {}), expectedStatus: write?.status ?? 200,
    redirect: "error", timeoutMs: write?.timeoutMs ?? serverEnv.apiTimeoutMs, maxErrorBodyBytes: 16384, decoder: value => schema.parse(value), errorDecoder: value => envelopeSchema.parse(value),
  });
  if (result.ok) return { ok: true, data: result.data };
  const status = "status" in result.error ? result.error.status : undefined;
  const { code, fields, data } = result.envelope ?? {};
  // Without an answer nobody knows whether a write arrived; repeating the same one is safe, and says which it was.
  return { ok: false, code: status === undefined || status >= 500 ? "uncertain" : code ?? "unrecognized", fields, rejected: data?.items, reference: { status, code } };
}

export const getOverview = (token: string, vacancy: string): Promise<Result<Overview>> => call(token, `job-drafts/${vacancy}/submissions`, [vacancy], overviewSchema);
export const getPreview = async (token: string, vacancy: string, participations: string[]): Promise<Result<Known[]>> => {
  const result = await call(token, `job-drafts/${vacancy}/submissions/preview?${participations.map(id => `participation_id=${id}`).join("&")}`, [vacancy, ...participations], previewSchema);
  return result.ok ? { ok: true, data: result.data.items } : result;
};
export const getContacts = async (token: string, client: string): Promise<Result<Contact[]>> => {
  const result = await call(token, `clients/${client}/contacts`, [client], contactListSchema);
  return result.ok ? { ok: true, data: result.data.items.filter(contact => contact.disabled_at === null) } : result;
};
export const createContact = async (token: string, client: string, body: unknown): Promise<Result<Contact>> => {
  const parsed = contactBodySchema.safeParse(body);
  return parsed.success ? call(token, `clients/${client}/contacts`, [client], contactSchema, { body: { ...parsed.data, phone: null }, status: 201 }) : invalid;
};
export const sendBatch = async (token: string, vacancy: string, body: unknown): Promise<Result<z.infer<typeof sentSchema>>> => {
  const parsed = sendBodySchema.safeParse(body);
  return parsed.success ? call(token, `job-drafts/${vacancy}/submissions`, [vacancy], sentSchema, { body: parsed.data, status: 201, timeoutMs: SEND_TIMEOUT_MS }) : invalid;
};
const one = (vacancy: string, submission: string) => `job-drafts/${vacancy}/submissions/${submission}`;
export const withdraw = (token: string, vacancy: string, submission: string) => call(token, `${one(vacancy, submission)}/withdraw`, [vacancy, submission], submissionSchema, { status: 200 });
export const undoAdvance = (token: string, vacancy: string, submission: string) => call(token, `${one(vacancy, submission)}/undo-advance`, [vacancy, submission], submissionSchema, { status: 200 });
export const getMessages = async (token: string, vacancy: string, submission: string): Promise<Result<Message[]>> => {
  const result = await call(token, `${one(vacancy, submission)}/messages`, [vacancy, submission], messageListSchema);
  return result.ok ? { ok: true, data: result.data.items } : result;
};
export const postMessage = async (token: string, vacancy: string, submission: string, body: unknown): Promise<Result<Message>> =>
  typeof body === "string" && body.trim() ? call(token, `${one(vacancy, submission)}/messages`, [vacancy, submission], messageSchema, { body: { body }, status: 201 }) : invalid;
