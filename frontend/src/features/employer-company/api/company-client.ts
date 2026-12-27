import "server-only";
import { z } from "zod";
import { locationReadSchema, type LocationWrite } from "@/features/geo/model";

export const companyTimestampSchema = z.string().datetime();
const editorSchema = z.object({ id: z.string(), name: z.string(), location: locationReadSchema, updated_at: companyTimestampSchema });
export type CompanyEditor = z.infer<typeof editorSchema>;
import { requestJson } from "@/lib/api/server";
import type { RequestJsonError } from "@/lib/api/server";

/** An absolute http(s) URL, the only shape a stored company logo has (APP_BASE_URL + /media/sitios/<id>). */
export const companyLogoUrlSchema = z.string().refine(value => {
  try { return /^https?:$/.test(new URL(value).protocol); } catch { return false; }
});
const companySchema = z.object({
  id: z.string(), name: z.string(), rfc: z.string(), industry_id: z.string(),
  status: z.enum(["active", "pending_verification", "suspended"]),
  location: locationReadSchema, updated_at: companyTimestampSchema,
  // Absent when there is no logo (never null). An unusable value is dropped rather than failing the whole membership read.
  logo_url: companyLogoUrlSchema.optional().catch(undefined),
});
const industriesSchema = z.array(z.object({ id: z.string(), label_es: z.string(), label_en: z.string(), sort_order: z.number().int() }));
// `can` is always present from talent-base-visibility v1; an older backend omits it and keeps today's open base.
// Stakeholder metrics v1 (§1.2) adds the read-only `stakeholder` role and `can.view_metrics` (owner and stakeholder).
const membershipSchema = z.object({ company_id: z.string(), role: z.enum(["owner", "recruiter", "stakeholder"]), company: companySchema, can: z.object({ view_talent_base: z.boolean(), view_metrics: z.boolean().optional() }).optional() });
const errorSchema = z.object({ error: z.string(), code: z.string(), details: z.unknown().optional(), data: editorSchema.optional(), fields: z.array(z.object({ field: z.string(), code: z.string() })).optional().catch(undefined) });
export type Company = z.infer<typeof companySchema>;
export type Industry = z.infer<typeof industriesSchema>[number];
export type Membership = z.infer<typeof membershipSchema>;
type WithoutRetry<T> = T extends RequestJsonError ? Omit<T, "retryable"> & { retryable: false } : never;
export type CompanyFailure = { ok: false; error: WithoutRetry<RequestJsonError> | { kind: "missing_token"; retryable: false }; envelope?: z.infer<typeof errorSchema> };
export type CompanyResult<T> = { ok: true; data: T } | CompanyFailure;

async function call<T>(path: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>, token?: string, body?: unknown, method: "GET" | "POST" | "PATCH" = "GET", updatedAt?: string): Promise<CompanyResult<T>> {
  const { serverEnv } = await import("@/lib/env/server");
  const result = await requestJson(new URL(path, serverEnv.apiBaseUrl).toString(), {
    unknownKeys: "ignore",
    method, body,
    headers: token === undefined ? undefined : { authorization: `Bearer ${token.trim()}`, ...(updatedAt === undefined ? {} : { "If-Unmodified-Since": updatedAt }) },
    expectedStatus: method === "POST" ? 201 : 200,
    redirect: "error", maxErrorBodyBytes: 8192, timeoutMs: serverEnv.apiTimeoutMs,
    decoder: value => schema.parse(value), errorDecoder: value => errorSchema.parse(value),
  });
  if (result.ok) return { ok: true, data: result.data };
  return { ...result, error: { ...result.error, retryable: false } };
}
export async function updateCompanyLocation({ token, location, updatedAt }: { token: string; location: LocationWrite; updatedAt: string }): Promise<CompanyResult<CompanyEditor>> {
  if (typeof token !== "string" || !token.trim()) return missing;
  return call("/me/company", editorSchema, token, { location }, "PATCH", updatedAt);
}
const missing: CompanyFailure = { ok: false, error: { kind: "missing_token", retryable: false } };
export async function listIndustries(): Promise<CompanyResult<Industry[]>> { return call("/industries", industriesSchema); }
export async function getMyCompany({ token }: { token: string }): Promise<CompanyResult<Membership>> {
  if (typeof token !== "string" || !token.trim()) return missing;
  return call("/me/company", membershipSchema, token);
}
export async function createCompany({ token, body }: { token: string; body: unknown }): Promise<CompanyResult<Company>> {
  if (typeof token !== "string" || !token.trim()) return missing;
  return call("/companies", companySchema, token, body, "POST");
}
