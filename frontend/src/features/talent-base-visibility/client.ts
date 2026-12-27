import "server-only";
import { requestJson } from "@/lib/api/server";
import { talentBaseErrorEnvelopeSchema, talentBaseVisibilityBodySchema, talentBaseVisibilitySchema, type TalentBaseVisibility, type TalentBaseVisibilityBody } from "./model";

const PATH = "/v2/me/company/talent-base-visibility";
/** A 412 answers with the GET keys plus `error` and `code`; every other failure answers with the standard envelope. */
type ErrorBody = { kind: "document"; document: TalentBaseVisibility; code?: string } | { kind: "envelope"; code: string; fields?: { field: string; code: string }[] };
function decodeErrorBody(value: unknown): ErrorBody {
  const rest: Record<string, unknown> = value !== null && typeof value === "object" ? { ...value } : {};
  const code = rest.code;
  delete rest.error; delete rest.code;
  const document = talentBaseVisibilitySchema.safeParse(rest);
  if (document.success) return { kind: "document", document: document.data, ...(typeof code === "string" ? { code } : {}) };
  const envelope = talentBaseErrorEnvelopeSchema.parse(value);
  return { kind: "envelope", code: envelope.code, ...(envelope.fields ? { fields: envelope.fields } : {}) };
}

export async function getTalentBaseVisibility(token: string) {
  const { serverEnv } = await import("@/lib/env/server");
  return requestJson(new URL(PATH, serverEnv.apiBaseUrl).toString(), {
    unknownKeys: "refuse",
    headers: { authorization: `Bearer ${token.trim()}` }, redirect: "error", expectedStatus: 200,
    timeoutMs: serverEnv.apiTimeoutMs, maxErrorBodyBytes: 16384,
    decoder: value => talentBaseVisibilitySchema.parse(value), errorDecoder: decodeErrorBody,
  });
}

/** The caller sends the quoted version as If-Match; auth and body are validated before transport. */
export async function putTalentBaseVisibility(token: string, etag: string, body: TalentBaseVisibilityBody) {
  const payload = talentBaseVisibilityBodySchema.parse(body);
  const { serverEnv } = await import("@/lib/env/server");
  return requestJson(new URL(PATH, serverEnv.apiBaseUrl).toString(), {
    unknownKeys: "refuse",
    method: "PUT", headers: { authorization: `Bearer ${token.trim()}`, "if-match": etag }, body: payload,
    redirect: "error", expectedStatus: 200, timeoutMs: serverEnv.apiTimeoutMs, maxErrorBodyBytes: 16384,
    decoder: value => talentBaseVisibilitySchema.parse(value), errorDecoder: decodeErrorBody,
  });
}
