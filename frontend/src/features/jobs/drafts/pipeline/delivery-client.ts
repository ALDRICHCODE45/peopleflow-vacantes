import "server-only";

import { z } from "zod";
import { isValidJobId } from "@/features/jobs/jobId";
import { requestJson } from "@/lib/api/server";
import type { PublicationFailure } from "./publication-client";
import { publicationErrorEnvelopeSchema } from "./failure";
import { isCivilDate, commitmentBodySchema } from "./delivery-model";
import { deliveryStatusSchema, deliveryPreviewSchema, type DeliveryStatus, type DeliveryPreview } from "./fulfillment-model";

const uuid = z.string().length(36).refine(isValidJobId);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$(?![\s\S])/).refine(isCivilDate);
const fields = { cutoffStageId: uuid.nullable(), targetQuantity: z.number().int().nullable(), commitmentDate: date.nullable() };
const calendarSchema = z.object({
  timeZone: z.string(), today: date, minDate: date, maxDate: date, nonBusinessDates: z.array(date),
}).strict().refine(calendar => calendar.minDate <= calendar.maxDate && calendar.nonBusinessDates.every((day, index, dates) =>
  day >= calendar.minDate && day <= calendar.maxDate && (index === 0 || dates[index - 1] < day)));
const deliverySchema = z.object({
  fulfilled: z.boolean(), version: z.string().regex(/^(0|[1-9][0-9]*)$(?![\s\S])/), ...fields,
  limits: z.object({ maxTargetQuantity: z.number().int().positive() }).strict(), calendar: calendarSchema,
}).strict();
const putBodySchema = z.object({ ...fields, confirm_fulfillment: z.boolean().optional() }).strict();

export type DraftDelivery = z.infer<typeof deliverySchema>;
export type DraftDeliveryResult = { ok: true; data: DraftDelivery; etag: string } | PublicationFailure;
type ReadInput = { token: string; draftId: string };
export type SaveDraftDeliveryInput = ReadInput & { ifMatch: string; body: unknown };
export type RenegotiateDraftCommitmentInput = SaveDraftDeliveryInput & { idempotencyKey: string };
function invalid(kind: "missing_token" | "invalid_request" | "invalid_response"): PublicationFailure {
  return { ok: false, error: { kind, retryable: false } };
}
function guard(input: ReadInput): PublicationFailure | undefined {
  if (typeof input?.token !== "string" || !input.token.trim()) return invalid("missing_token");
  if (typeof input.draftId !== "string" || input.draftId.length !== 36 || !isValidJobId(input.draftId)) return invalid("invalid_request");
}
async function requestDelivery(input: ReadInput, write?: { ifMatch: string; body: z.infer<typeof putBodySchema> } | { ifMatch: string; body: z.infer<typeof commitmentBodySchema>; idempotencyKey: string }): Promise<DraftDeliveryResult> {
  const commitment = write && "idempotencyKey" in write ? write : undefined;
  const { serverEnv } = await import("@/lib/env/server");
  const result = await requestJson(new URL(`/v2/me/company/job-drafts/${input.draftId}/${commitment ? "commitment" : "pipeline/delivery"}`, serverEnv.apiBaseUrl).toString(), {
    unknownKeys: "refuse",
    method: commitment ? "POST" : write ? "PUT" : "GET",
    headers: { authorization: `Bearer ${input.token.trim()}`, ...(write ? { "if-match": write.ifMatch } : {}), ...(commitment ? { "idempotency-key": commitment.idempotencyKey } : {}) },
    ...(write ? { body: write.body } : {}),
    redirect: "error", expectedStatus: 200, captureResponseHeaders: ["etag"], timeoutMs: serverEnv.apiTimeoutMs, maxErrorBodyBytes: 8192,
    decoder: value => deliverySchema.parse(value), errorDecoder: value => publicationErrorEnvelopeSchema.parse(value),
  });
  // Never replay automatically. PUT uncertainty is reconciled by GET; commitment
  // retries explicitly replay the same frozen UUID/ETag/body owned by the dialog.
  if (!result.ok) return { ...result, error: { ...result.error, retryable: false } };
  const etag = result.headers?.etag;
  if (etag === undefined || !etag.trim()) return invalid("invalid_response");
  return { ok: true, data: result.data, etag };
}
async function readProjection<T>(input: ReadInput, path: string, decoder: (value: unknown) => T, body?: z.infer<typeof putBodySchema>): Promise<{ ok: true; data: T } | PublicationFailure> {
  const failure = guard(input);
  if (failure) return failure;
  const { serverEnv } = await import("@/lib/env/server");
  const result = await requestJson(new URL(`/v2/me/company/job-drafts/${input.draftId}/pipeline/delivery/${path}`, serverEnv.apiBaseUrl).toString(), {
    // The preview (with a body) is what somebody reads to accept a change: nothing is left out of it in silence.
    unknownKeys: body ? "refuse" : "ignore",
    method: body ? "POST" : "GET", headers: { authorization: `Bearer ${input.token.trim()}` }, ...(body ? { body } : {}),
    redirect: "error", expectedStatus: 200, timeoutMs: serverEnv.apiTimeoutMs, maxErrorBodyBytes: 8192,
    decoder, errorDecoder: value => publicationErrorEnvelopeSchema.parse(value),
  });
  return result.ok ? { ok: true, data: result.data } : { ...result, error: { ...result.error, retryable: false } };
}
export function getDeliveryStatus(input: ReadInput): Promise<{ ok: true; data: DeliveryStatus } | PublicationFailure> {
  return readProjection(input, "status", value => deliveryStatusSchema.parse(value));
}
export async function previewDraftDelivery(input: ReadInput & { body: unknown }): Promise<{ ok: true; data: DeliveryPreview } | PublicationFailure> {
  const failure = guard(input);
  if (failure) return failure;
  const body = putBodySchema.safeParse(input.body);
  return body.success ? readProjection(input, "preview", value => deliveryPreviewSchema.parse(value), body.data) : invalid("invalid_request");
}
export async function renegotiateDraftCommitment(input: RenegotiateDraftCommitmentInput): Promise<DraftDeliveryResult> {
  const failure = guard(input);
  if (failure) return failure;
  if (typeof input.ifMatch !== "string" || !input.ifMatch.trim() || !uuid.safeParse(input.idempotencyKey).success) return invalid("invalid_request");
  const body = commitmentBodySchema.safeParse(input.body);
  if (!body.success) return invalid("invalid_request");
  return requestDelivery(input, { ifMatch: input.ifMatch, idempotencyKey: input.idempotencyKey, body: body.data });
}
export async function getDraftDelivery(input: ReadInput): Promise<DraftDeliveryResult> { return guard(input) ?? requestDelivery(input); }
export async function saveDraftDelivery(input: SaveDraftDeliveryInput): Promise<DraftDeliveryResult> {
  const failure = guard(input);
  if (failure) return failure;
  if (typeof input.ifMatch !== "string" || !input.ifMatch.trim()) return invalid("invalid_request");
  const body = putBodySchema.safeParse(input.body);
  if (!body.success) return invalid("invalid_request");
  return requestDelivery(input, { ifMatch: input.ifMatch, body: body.data });
}
