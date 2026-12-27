import "server-only";
import { z } from "zod";
import { requestJson, type RequestJsonError } from "@/lib/api/server";
import type { Readable } from "@/lib/api/unknown-keys";
import { placementCreditSchema, placementCreditsSchema, type PlacementCredit, type PlacementCredits, boardSchema, detailSchema, historySchema, moveBodySchema, moveSchema, substateBodySchema, discardBodySchema, recoverBodySchema, errorEnvelopeSchema, uuidSchema, etagSchema, type Board, type History, type Move, type ParticipationDetail } from "./model";
import { validateDiscardText } from "./discard-text";
const PROFILE_SHOWN = { "profile.location": null, "profile.skills": [], "profile.years_of_experience": null, "profile.seniority": null, "profile.education.highest_completed": null, "profile.education.in_progress": null, "profile.languages": [], "profile.professional_title": null, "expected_salary": null, "corrected_fields": [] } as const;
const BOARD_READABLE: Readable = { list: "participations", item: PROFILE_SHOWN };
const DETAIL_READABLE: Readable = { shown: { ...PROFILE_SHOWN, "screening": [], "record": null, "original": null } };
const WRITE_READABLE: Readable = { shown: { corrected_fields: [] } };
export type ReadInput = { token: string; vacancyId: string };
export type ParticipationInput = ReadInput & { participationId: string };
export type MoveInput = ParticipationInput & { etag: string; body: unknown };
export type ClientFailure = { ok: false; error: { kind: RequestJsonError["kind"] | "missing_token" | "invalid_request"; status?: number; retryable: false }; envelope?: z.infer<typeof errorEnvelopeSchema> };
export type ClientResult<T> = { ok: true; data: T } | ClientFailure;
const invalid = (kind: "missing_token" | "invalid_request" | "invalid_response"): ClientFailure => ({ ok: false, error: { kind, retryable: false } });
function guard(input: ReadInput | ParticipationInput): ClientFailure | undefined {
  if (typeof input?.token !== "string" || !input.token.trim()) return invalid("missing_token");
  if (!uuidSchema.safeParse(input.vacancyId).success || ("participationId" in input && !uuidSchema.safeParse(input.participationId).success)) return invalid("invalid_request");
}
async function request<T>(input: ReadInput, path: string, schema: z.ZodType<T>, write?: { etag: string; body: object }, readable?: Readable): Promise<ClientResult<T>> {
  const { serverEnv } = await import("@/lib/env/server");
  const result = await requestJson(new URL(`/v2/me/company/job-drafts/${input.vacancyId}/${path}`, serverEnv.apiBaseUrl).toString(), {
    unknownKeys: "ignore", readable,
    method: write ? "POST" : "GET", headers: { authorization: `Bearer ${input.token.trim()}`, ...(write ? { "if-match": write.etag } : {}) },
    ...(write ? { body: write.body } : {}), redirect: "error", expectedStatus: 200, captureResponseHeaders: ["etag"],
    timeoutMs: serverEnv.apiTimeoutMs, maxErrorBodyBytes: 8192, decoder: value => schema.parse(value), errorDecoder: value => errorEnvelopeSchema.parse(value),
  });
  if (!result.ok) return { ...result, error: { ...result.error, retryable: false } };
  if (write && result.headers?.etag !== undefined && result.headers.etag !== (result.data as Move).etag) return invalid("invalid_response");
  return { ok: true, data: result.data };
}
export async function getBoard(input: ReadInput): Promise<ClientResult<Board>> {
  return guard(input) ?? request(input, "board", boardSchema, undefined, BOARD_READABLE);
}
export async function getParticipation(input: ParticipationInput): Promise<ClientResult<ParticipationDetail>> {
  return guard(input) ?? request(input, `participations/${input.participationId}`, detailSchema, undefined, DETAIL_READABLE);
}
export async function getPlacementCredits(input: ParticipationInput): Promise<ClientResult<PlacementCredits>> {
  return guard(input) ?? request(input, `participations/${input.participationId}/placement-credits`, placementCreditsSchema);
}
export type CreditInput = ParticipationInput & { creditId: string; action: "void" | "restore"; idempotencyKey: string };
/** Credit corrections use a UUID replay key, not the participation ETag. Never retry implicitly. */
export async function correctPlacementCredit(input: CreditInput): Promise<ClientResult<PlacementCredit>> {
  const failure = guard(input); if (failure) return failure;
  if (!uuidSchema.safeParse(input.creditId).success || !uuidSchema.safeParse(input.idempotencyKey).success || !["void", "restore"].includes(input.action)) return invalid("invalid_request");
  const { serverEnv } = await import("@/lib/env/server");
  const result = await requestJson(new URL(`/v2/me/company/job-drafts/${input.vacancyId}/participations/${input.participationId}/placement-credits/${input.creditId}/${input.action}`, serverEnv.apiBaseUrl).toString(), {
    unknownKeys: "ignore",
    method: "POST", headers: { authorization: `Bearer ${input.token.trim()}`, "idempotency-key": input.idempotencyKey }, body: {},
    redirect: "error", expectedStatus: 200, timeoutMs: serverEnv.apiTimeoutMs, maxErrorBodyBytes: 8192,
    decoder: value => placementCreditSchema.parse(value), errorDecoder: value => errorEnvelopeSchema.parse(value),
  });
  return result.ok ? { ok: true, data: result.data } : { ...result, error: { ...result.error, retryable: false } };
}
export async function getHistory(input: ParticipationInput): Promise<ClientResult<History>> {
  return guard(input) ?? request(input, `participations/${input.participationId}/history`, historySchema);
}
/** No version-derived tags and no implicit replay, even if the result is uncertain. */
export async function moveParticipation(input: MoveInput): Promise<ClientResult<Move>> {
  const failure = guard(input); if (failure) return failure;
  const body = moveBodySchema.safeParse(input.body);
  if (!body.success || !etagSchema.safeParse(input.etag).success) return invalid("invalid_request");
  return request(input, `participations/${input.participationId}/moves`, moveSchema, { etag: input.etag, body: body.data }, WRITE_READABLE);
}
export async function setParticipationSubstate(input: MoveInput): Promise<ClientResult<Move>> {
  const failure = guard(input); if (failure) return failure;
  const body = substateBodySchema.safeParse(input.body);
  if (!body.success || !etagSchema.safeParse(input.etag).success) return invalid("invalid_request");
  return request(input, `participations/${input.participationId}/substate`, moveSchema, { etag: input.etag, body: body.data }, WRITE_READABLE);
}
/** Strip only blank optional text; invalid nonblank text still fails validation. */
export async function discardParticipation(input: MoveInput): Promise<ClientResult<Move>> {
  const failure = guard(input); if (failure) return failure;
  let raw = input.body;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const normalized: Record<string, unknown> = { ...raw };
    for (const key of ["comment", "candidate_message"]) {
      if (typeof normalized[key] === "string" && !validateDiscardText(normalized[key], 1000).value) delete normalized[key];
    }
    raw = normalized;
  }
  const body = discardBodySchema.safeParse(raw);
  if (!body.success || !etagSchema.safeParse(input.etag).success) return invalid("invalid_request");
  return request(input, `participations/${input.participationId}/discard`, moveSchema, { etag: input.etag, body: body.data }, WRITE_READABLE);
}
export async function recoverParticipation(input: MoveInput): Promise<ClientResult<Move>> {
  const failure = guard(input); if (failure) return failure;
  const body = recoverBodySchema.safeParse(input.body);
  if (!body.success || !etagSchema.safeParse(input.etag).success) return invalid("invalid_request");
  return request(input, `participations/${input.participationId}/recover`, moveSchema, { etag: input.etag, body: body.data }, WRITE_READABLE);
}
