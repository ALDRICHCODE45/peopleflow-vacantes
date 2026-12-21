import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { CandidateShell } from "@/components/candidate-dashboard/candidate-shell";
import { CandidateGuard } from "@/features/identity/area-guards";

/**
 * The shadcn sidebar primitive persists its desktop state in this cookie; this layout reads it on the server so the first
 * paint matches the last choice. It lives here, not in the `(candidato)` group layout, so the public board under the same
 * group stays free of request reads (odd/tasks/public-board-chrome.md S7).
 */
const SIDEBAR_COOKIE_NAME = "sidebar_state";

/**
 * The candidate's private area: the one shared candidate frame for every /candidato/* route (the routes below render as
 * content only), and only private candidate destinations require a verified candidate account. Only the exact
 * `sidebar_state` value `false` starts the desktop rail collapsed; absent, malformed or `true` starts expanded.
 */
export default async function PrivateCandidateLayout({ children }: { children: ReactNode }) {
  const defaultOpen = (await cookies()).get(SIDEBAR_COOKIE_NAME)?.value !== "false";
  return <CandidateShell defaultOpen={defaultOpen}><CandidateGuard>{children}</CandidateGuard></CandidateShell>;
}
