"use client";
import { QueryClient, useQuery } from "@tanstack/react-query";
import { loadApplicationsAction } from "@/features/candidate-applications/actions";
import type { ApplicationsPage, Result } from "@/features/candidate-applications/model";
import type { Identity } from "@/features/identity/model";
import { savedJobsQueryClient } from "@/features/saved-vacancies/queries";
import { together } from "@/lib/reads/together";

export type Application = ApplicationsPage["items"][number];
export type ApplicationBadge = { label: string; variant: "neutral" | "info" | "review" };
/** Same words and paint as the applications inbox status badge. */
export function applicationBadge(item: Application): ApplicationBadge {
  if (item.status === "closed") return { label: "Cerrada", variant: "neutral" };
  if (item.vacancy.state === "closed") return { label: "Vacante cerrada", variant: "neutral" };
  return item.status === "submitted" ? { label: "Enviada", variant: "info" } : { label: "En proceso", variant: "review" };
}

const PAGE = 50;
const MAX_PAGES = 4;
/**
 * Reads the candidate applications list page by page (read-only), keeping the items that `match`, until `enough`, the
 * list ends, or MAX_PAGES. A failure with nothing found throws, so callers fall back to their unknown state and a later
 * mount retries; a failure after some matches returns what was found.
 */
async function scanApplications(match: (item: Application) => boolean, enough: (found: Application[]) => boolean): Promise<Application[]> {
  const found: Application[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result: Result<ApplicationsPage> | null = await together(loadApplicationsAction, cursor ? { limit: PAGE, cursor } : { limit: PAGE }).catch(() => null);
    if (!result?.ok) { if (found.length === 0) throw new Error("applications unavailable"); break; }
    for (const item of result.data.items) if (match(item)) found.push(item);
    cursor = result.data.next_cursor;
    if (enough(found) || !cursor) break;
  }
  return found;
}

/**
 * The saved list carries only `{ id, applied_at }` per application; the status lives in the candidate applications list.
 * Rows without a status fall back to «Te postulaste el …».
 */
async function join(ids: string[]): Promise<Map<string, ApplicationBadge>> {
  const wanted = new Set(ids);
  const found = await scanApplications(item => wanted.has(item.id), items => items.length === wanted.size);
  return new Map(found.map(item => [item.id, applicationBadge(item)]));
}

export function useApplicationStatuses(ids: string[], client: QueryClient) {
  const key = ids.slice().sort();
  const query = useQuery({ queryKey: ["saved-jobs", "application-status", key], queryFn: () => join(key), enabled: key.length > 0 }, client);
  return query.data;
}

/**
 * The candidate's application to one vacancy, or null when the list ends (or MAX_PAGES) without it. Throws when the
 * list cannot be read, so the caller keeps «Postularme»; the 409 already_applied at submit stays the final guard.
 */
export async function findApplicationForJob(jobId: string): Promise<Application | null> {
  const id = jobId.toLowerCase();
  const [item] = await scanApplications(candidate => candidate.vacancy.id.toLowerCase() === id, items => items.length > 0);
  return item ?? null;
}

const applicationForJobKey = (jobId: string) => ["saved-jobs", "application-for-job", jobId.toLowerCase()] as const;

/**
 * `client` must stay the same for the life of the calling component: React Query binds its observer to the first
 * client it sees. The vacancy detail passes `savedJobsQueryClient(identity)` from a component keyed by the user (one
 * read shared by the aside and the mobile bar); /postular passes its own `applicationLookupClient()`.
 */
export function useApplicationForJob(jobId: string, client: QueryClient, enabled = true) {
  const query = useQuery({ queryKey: applicationForJobKey(jobId), queryFn: () => findApplicationForJob(jobId), enabled }, client);
  return { pending: enabled && query.isPending, application: query.data ?? null };
}

/** A private client for one /postular visit: the pre-check guards a write, so it always reads fresh. */
export function applicationLookupClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false } } });
}

/** After a confirmed submit: refetch now, even with no observer, so the vacancy detail shows «Ya te postulaste» on return. */
export function refreshApplicationForJob(owner: Identity, jobId: string) {
  void savedJobsQueryClient(owner).invalidateQueries({ queryKey: applicationForJobKey(jobId), refetchType: "all" });
}
