import "server-only";

import { z } from "zod";
import { requestJson } from "@/lib/api/server";

/** Contract vacancy-permissions-v1 (odd/tasks/public-board-chrome.md L8): canonical lowercase UUIDs, ≤50 distinct per call. */
export const VACANCY_PERMISSIONS_MAX_IDS = 50;
const CANONICAL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const permissionsSchema = z.object({
  items: z.array(z.object({ id: z.string().regex(CANONICAL_ID), allowed_actions: z.array(z.string()) }).strict()),
}).strict();

/** Lowercased, de-duplicated, every element canonical; `null` when the list cannot be sent as is. */
export function canonicalPermissionIds(ids: readonly unknown[]): string[] | null {
  const unique = [...new Set(ids.map(id => (typeof id === "string" ? id.toLowerCase() : "")))];
  if (unique.length === 0 || unique.length > VACANCY_PERMISSIONS_MAX_IDS || !unique.every(id => CANONICAL_ID.test(id))) return null;
  return unique;
}

export type VacancyPermissionsResult = { ok: true; ids: string[] } | { ok: false };

/** `GET /v2/me/company/vacancy-permissions?ids=…`: the ids (of those asked) the recruiter may manage. Any failure grants nothing. */
export async function getVacancyPermissions({ token, ids }: { token: string; ids: readonly unknown[] }): Promise<VacancyPermissionsResult> {
  const canonical = canonicalPermissionIds(ids);
  if (!token?.trim() || !canonical) return { ok: false };
  const { serverEnv } = await import("@/lib/env/server");
  const url = new URL("/v2/me/company/vacancy-permissions", serverEnv.apiBaseUrl);
  url.search = `ids=${canonical.join(",")}`;
  const result = await requestJson(url.toString(), {
    unknownKeys: "ignore",
    redirect: "error", expectedStatus: 200, timeoutMs: serverEnv.apiTimeoutMs,
    headers: { authorization: `Bearer ${token.trim()}` }, decoder: value => permissionsSchema.parse(value),
  });
  if (!result.ok) return { ok: false };
  const asked = new Set(canonical);
  return { ok: true, ids: result.data.items.map(item => item.id).filter(id => asked.has(id)) };
}
