import type { Metadata } from "next"

import { SiteHeader } from "@/components/company-dashboard/site-header"
import { ProcessPeoplePage } from "@/features/company-metrics/process/people-page"

/** The people of one column of the process (`design/process-report/05`), with the same filters as the report it comes from. */
export const metadata: Metadata = {
  title: "Las personas de una columna · Métricas",
}

export default function Page() {
  return (
    <>
      <SiteHeader title="Métricas" />
      <div className="@container/main flex flex-1 flex-col">
        <ProcessPeoplePage />
      </div>
    </>
  )
}
