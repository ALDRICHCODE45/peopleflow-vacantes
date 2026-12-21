import * as React from "react"

import { DashboardScrollArea } from "@/components/dashboard-scroll-area"

/**
 * Candidate content region: the shared dashboard card scroller (viewport-tall card
 * from md, inner scroll, reset on pathname change; phones keep the document scroll)
 * under the candidate's own `data-slot`.
 */
export function CandidateScrollArea({ children }: Readonly<{ children: React.ReactNode }>) {
  return <DashboardScrollArea slot="candidate-scroll-area">{children}</DashboardScrollArea>
}
