import "server-only";
import { z } from "zod";
import { areIds, call, invalid, noContent } from "@/features/clients/call";
import type { Result } from "@/features/clients/model";
import { answererSchema, readingSchema, type Answer, type Answerer, type Reading } from "./model";

const MESSAGE_CONFLICTS = ["approval_already_answered", "approval_closed"];

const CONFLICTS = ["approval_already_answered", "approval_closed", "approval_cannot_undo", "process_finished"];

export const getAnswerer = (token: string, vacancy: string): Promise<Result<Answerer>> => call(token, `job-drafts/${vacancy}/approver`, [vacancy], answererSchema);
/** Null: the owners. */
export const chooseAnswerer = (token: string, vacancy: string, version: number, user: string | null): Promise<Result<Answerer>> =>
  call(token, `job-drafts/${vacancy}/approver`, user ? [vacancy, user] : [vacancy], answererSchema, { method: "PUT", body: { version, user_id: user }, status: 200 });

export const getApproval = (token: string, id: string): Promise<Result<Reading>> => call(token, `approvals/${id}`, [id], readingSchema);
/** Asks by hand, or writes the note of the one that waits. */
export const askApproval = (token: string, vacancy: string, participation: string, note: string | null): Promise<Result<{ id: string }>> =>
  call(token, `job-drafts/${vacancy}/participations/${participation}/approval`, [vacancy, participation], z.object({ id: z.string() }), { body: note === null ? {} : { note }, status: [200, 201] });
export async function answerApproval(token: string, id: string, answer: Answer): Promise<Result<null>> {
  return areIds([id]) ? noContent(token, `approvals/${id}/answer`, "PUT", answer, CONFLICTS) : invalid;
}
/** What waits now: null when the column no longer asks. */
export const undoApproval = (token: string, id: string): Promise<Result<{ asked_id: string | null }>> => call(token, `approvals/${id}/undo`, [id], z.object({ asked_id: z.string().nullable() }), { method: "POST", status: 200 });

/** Whoever answers asks a question (§2.5). The page-generated id makes retries idempotent. */
export async function sendApprovalMessage(token: string, approvalId: string, messageId: string, body: string): Promise<Result<null>> {
  return areIds([approvalId, messageId]) ? noContent(token, `approvals/${approvalId}/messages`, "POST", { id: messageId, body }, MESSAGE_CONFLICTS) : invalid;
}
/** Whoever follows the vacancy replies (§2.5). */
export async function sendParticipationMessage(token: string, vacancy: string, participation: string, messageId: string, body: string): Promise<Result<null>> {
  return areIds([vacancy, participation, messageId]) ? noContent(token, `job-drafts/${vacancy}/participations/${participation}/approval/messages`, "POST", { id: messageId, body }, MESSAGE_CONFLICTS) : invalid;
}
