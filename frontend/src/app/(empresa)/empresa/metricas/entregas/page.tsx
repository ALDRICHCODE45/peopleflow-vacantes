import type { Metadata } from "next"

import { SiteHeader } from "@/components/company-dashboard/site-header"
import { DeliveryPage } from "@/features/company-metrics/delivery/delivery-page"

/** How long the team takes to deliver a vacancy (`design/delivery-time`): the page reads its filters from the address and the role before anything else. */
export const metadata: Metadata = {
  title: "Tiempo de entrega · Métricas",
}

export default function Page() {
  return (
    <>
      <SiteHeader title="Métricas" />
      <div className="@container/main flex flex-1 flex-col">
        <DeliveryPage />
      </div>
    </>
  )
}
