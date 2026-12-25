import "server-only";
import type { z } from "zod";
import { call, invalid } from "@/features/clients/call";
import {
  messageListSchema, messageSchema, overviewSchema, previewSchema, sendBodySchema, sentSchema, submissionSchema,
  type Known, type Message, type Overview, type Result,
} from "./model";

/** A large group moves every candidate in one transaction; giving up earlier would leave the recruiter not knowing. */
const SEND_TIMEOUT_MS = 30_000;

export const getOverview = (token: string, vacancy: string): Promise<Result<Overview>> => call(token, `job-drafts/${vacancy}/submissions`, [vacancy], overviewSchema);
export const getPreview = async (token: string, vacancy: string, participations: string[]): Promise<Result<Known[]>> => {
  const result = await call(token, `job-drafts/${vacancy}/submissions/preview?${participations.map(id => `participation_id=${id}`).join("&")}`, [vacancy, ...participations], previewSchema);
  return result.ok ? { ok: true, data: result.data.items } : result;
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
