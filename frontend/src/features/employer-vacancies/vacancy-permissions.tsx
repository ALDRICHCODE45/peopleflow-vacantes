"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { QueryClient, useQuery } from "@tanstack/react-query";
import { useIdentity } from "@/features/identity/identity-session";
import type { Identity } from "@/features/identity/model";
import { loadVacancyPermissionsAction } from "./vacancy-permissions-actions";
import { together } from "@/lib/reads/together";

const BATCH = 50;
const CANONICAL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The ids sent to `GET /v2/me/company/vacancy-permissions` (L8): only `source:"vacancy"` rows (a legacy row has no panel),
 * lowercased (any uppercase rejects the whole request), de-duplicated, canonical, in chunks of at most 50.
 */
export function vacancyPermissionBatches(jobs: readonly { id: string; source: "vacancy" | "legacy" }[]): string[][] {
  const ids = [...new Set(jobs.filter(job => job.source === "vacancy").map(job => job.id.toLowerCase()))].filter(id => CANONICAL_ID.test(id));
  const batches: string[][] = [];
  for (let start = 0; start < ids.length; start += BATCH) batches.push(ids.slice(start, start + BATCH));
  return batches;
}

/** One cache per signed-in account: another account never sees this one's answer. */
const clients = new Map<string, QueryClient>();
const idle = new QueryClient();
function permissionsClient(identity: Identity | null): QueryClient {
  if (!identity) return idle;
  const key = identity.user?.id ?? "";
  let client = clients.get(key);
  if (!client) {
    client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false } } });
    clients.set(key, client);
  }
  return client;
}

/** Every batch must answer: a 401/403/any error (or a thrown action) shows no shortcut at all. */
async function readPermissions(batches: string[][]): Promise<ReadonlySet<string>> {
  try {
    const results = await Promise.all(batches.map(batch => together(loadVacancyPermissionsAction, batch)));
    return new Set(results.every(result => result.ok) ? results.flatMap(result => (result.ok ? result.ids : [])) : []);
  } catch {
    return new Set();
  }
}

export type VacancyEditPermission = "none" | "pending" | "editable";
type PermissionsView = { pending: boolean; ids: ReadonlySet<string> };
const NONE: PermissionsView = { pending: false, ids: new Set() };
const PermissionsContext = createContext<PermissionsView>(NONE);

/**
 * S3 (T6): asks once per page which of its vacancies the signed-in recruiter may manage. Only a recruiter (`/v2/me` role)
 * asks; visitors, candidates and an unresolved session never do. The public list itself stays unpersonalised (L5).
 */
export function VacancyPermissionsProvider({ jobs, children }: { jobs: readonly { id: string; source: "vacancy" | "legacy" }[]; children: ReactNode }) {
  const { status, result } = useIdentity();
  const identity = status !== "loading" && result?.ok ? result.data : null;
  const batches = useMemo(() => vacancyPermissionBatches(jobs), [jobs]);
  const enabled = identity?.role === "recruiter" && batches.length > 0;
  const query = useQuery({ queryKey: ["vacancy-permissions", ...batches.flat()], queryFn: () => readPermissions(batches), enabled }, permissionsClient(enabled ? identity : null));
  const view = useMemo<PermissionsView>(() => (!enabled ? NONE : query.isPending ? { pending: true, ids: new Set() } : { pending: false, ids: query.data ?? new Set() }), [enabled, query.isPending, query.data]);
  return <PermissionsContext.Provider value={view}>{children}</PermissionsContext.Provider>;
}

/** Without a provider (any other host) nothing is editable. */
export function useVacancyEditPermission(jobId: string): VacancyEditPermission {
  const { pending, ids } = useContext(PermissionsContext);
  if (ids.has(jobId.toLowerCase())) return "editable";
  return pending ? "pending" : "none";
}
