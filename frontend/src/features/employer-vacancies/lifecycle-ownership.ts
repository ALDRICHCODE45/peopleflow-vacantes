"use client";

import { QueryClient, useQuery } from "@tanstack/react-query";
import { useIdentity } from "@/features/identity/identity-session";
import type { Identity } from "@/features/identity/model";
import { getLifecycleAction, type LifecycleActionResult } from "@/features/vacancy-lifecycle/actions";
import type { Lifecycle } from "@/features/vacancy-lifecycle/model";
import { together } from "@/lib/reads/together";

export type LifecycleSnapshot = Extract<LifecycleActionResult, { ok: true }>;

/**
 * Can the viewer manage this public vacancy? (odd/tasks/public-board-chrome.md S2, L5.) The backend already answers it: the
 * panel's `GET /v2/me/company/job-drafts/{id}/lifecycle` is 200 exactly when the recruiter owns the vacancy or holds an active
 * assignment (the same `authorized()` behind edit, board and lifecycle); anything else (404, 403 `team_access_ended`, an
 * error) means «not yours». A public item with `source:"vacancy"` carries the `job_drafts.id`; a legacy item has no panel.
 *
 * - `unknown`: the session is still resolving (the server-rendered «Postularme» stays).
 * - `none`: not a recruiter, a legacy item, or a recruiter the backend did not authorise (`recruiter` tells which).
 * - `pending`: a recruiter's read is in flight; callers reserve the final footprint.
 * - `owner`: the 200 snapshot (fresh `allowed_actions` and ETag for the panel's own lifecycle dialog).
 */
export type VacancyOwnership =
  | { status: "unknown" }
  | { status: "none"; recruiter: boolean }
  | { status: "pending" }
  | { status: "owner"; snapshot: LifecycleSnapshot; refresh: () => void; update: (view: Lifecycle) => void };

// One cache per signed-in account (keyed by its user id, so a re-created identity object never restarts the read): the title
// row, the side card and the phone bar share one read, and another account never sees this one's answer.
const clients = new Map<string, QueryClient>();
const idle = new QueryClient();
function ownershipClient(identity: Identity | null): QueryClient {
  if (!identity) return idle;
  const key = identity.user?.id ?? "";
  let client = clients.get(key);
  if (!client) {
    client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false } } });
    clients.set(key, client);
  }
  return client;
}
const ownershipKey = (jobId: string) => ["vacancy-ownership", jobId] as const;

/** Only a 200 grants anything; a failure or a thrown action reads as «not yours», never as an error on a public page. */
async function readOwnership(jobId: string): Promise<LifecycleSnapshot | null> {
  try {
    const result = await together(getLifecycleAction, jobId);
    return result.ok ? result : null;
  } catch {
    return null;
  }
}

export function useVacancyOwnership(jobId: string, source: "vacancy" | "legacy"): VacancyOwnership {
  const { status, result } = useIdentity();
  const identity = status !== "loading" && result?.ok ? result.data : null;
  const recruiter = identity?.role === "recruiter";
  const enabled = recruiter && source === "vacancy";
  const client = ownershipClient(enabled ? identity : null);
  const query = useQuery({ queryKey: ownershipKey(jobId), queryFn: () => readOwnership(jobId), enabled }, client);
  if (status === "loading") return { status: "unknown" };
  if (!enabled) return { status: "none", recruiter };
  if (query.isPending) return { status: "pending" };
  if (!query.data) return { status: "none", recruiter: true };
  return {
    status: "owner",
    snapshot: query.data,
    refresh: () => { void query.refetch(); },
    update: view => {
      client.setQueryData<LifecycleSnapshot | null>(ownershipKey(jobId), current => current ? { ...current, data: view } : current);
      // The transition answered with a new version: read the matching ETag before any next action.
      void client.invalidateQueries({ queryKey: ownershipKey(jobId) });
    },
  };
}
