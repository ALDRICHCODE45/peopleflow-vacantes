import type { Metadata } from "next"

import { SiteHeader } from "@/components/company-dashboard/site-header"
import { ProcessPage } from "@/features/company-metrics/process/process-page"

/** The company's own process as a river (`design/process-report/01`): the page reads its filters from the address and the role before anything else. */
export const metadata: Metadata = {
  title: "Tu proceso · Métricas",
}

export default function Page() {
  return (
    <>
      <SiteHeader title="Métricas" />
      <div className="@container/main flex flex-1 flex-col">
        <ProcessPage />
      </div>
    </>
  )
}
