import * as React from "react";

import { CandidateGroupFrame } from "@/components/candidate-dashboard/candidate-shell";
import { IdentitySessionProvider } from "@/features/identity/identity-session";

/**
 * Candidate route-group boundary.
 *
 * The `(candidato)` group is invisible in the URL; the literal `candidato`
 * segment lives inside the group, so the real candidate routes are
 * `/candidato/...` (mirroring the existing `(auth)/candidato/login` ->
 * `/candidato/login` convention).
 *
 * The group also holds the public board (`/vacantes*`, `/vacante-no-encontrada`), whose HTML is cached at the CDN and is
 * the same for every viewer (odd/tasks/public-board-chrome.md S7), so this layout reads nothing from the request: no
 * cookie, header or session. The candidate frame and its server-read `sidebar_state` live in `candidato/layout.tsx`.
 * This RSC never resolves identity or reads tokens.
 */
export default function CandidateLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <IdentitySessionProvider><CandidateGroupFrame>{children}</CandidateGroupFrame></IdentitySessionProvider>;
}
