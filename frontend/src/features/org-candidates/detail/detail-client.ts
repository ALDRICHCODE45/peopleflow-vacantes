import "server-only";
import { z } from "zod";
import { requestJson } from "@/lib/api/server";
import type { Readable } from "@/lib/api/unknown-keys";
import { orgCandidateDetailSchema, type OrgCandidateIdentity } from "./detail-model";
const DETAIL_READABLE: Readable = { shown: { "profile.location": null, "profile.skills": [], "profile.years_of_experience": null, "profile.seniority": null, "profile.education.highest_completed": null, "profile.education.in_progress": null, "profile.languages": [], "professional_title": null, "current_company": null, "corrected_fields": [], "skills": [], "education": null, "summary": null, "linkedin_url": null, "portfolio_url": null }, list: "participations" };

const envelopeSchema = z.object({ error: z.string(), code: z.string() }).strict();

/** Guarded transport for one organization candidate; the action owns session and classification. */
export async function fetchOrgCandidateDetail(token: string, { kind, id }: OrgCandidateIdentity) {
  const { serverEnv } = await import("@/lib/env/server");
  return requestJson(new URL(`/v2/me/company/candidates/${kind}/${id}`, serverEnv.apiBaseUrl).toString(), {
    unknownKeys: "ignore", readable: DETAIL_READABLE,
    method: "GET", headers: { authorization: `Bearer ${token.trim()}` }, redirect: "error", expectedStatus: 200,
    timeoutMs: serverEnv.apiTimeoutMs, maxErrorBodyBytes: 8192,
    decoder: value => orgCandidateDetailSchema.parse(value), errorDecoder: value => envelopeSchema.parse(value),
  });
}
