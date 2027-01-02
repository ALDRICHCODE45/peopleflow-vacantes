import type { Metadata } from "next"

import { SiteHeader } from "@/components/company-dashboard/site-header"
import { ClientsReportPage } from "@/features/company-metrics/clients/clients-page"

/** Who asks for vacancies and how it goes with each one (`design/clients-report`): the page reads its filters from the address and the role before anything else. */
export const metadata: Metadata = {
  title: "Clientes y áreas · Métricas",
}

export default function Page() {
  return (
    <>
      <SiteHeader title="Métricas" />
      <div className="@container/main flex flex-1 flex-col">
        <ClientsReportPage />
      </div>
    </>
  )
}
