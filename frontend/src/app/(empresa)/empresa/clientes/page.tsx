import type { Metadata } from "next";
import { SiteHeader } from "@/components/company-dashboard/site-header";
import { DashboardPageContent } from "@/components/dashboard-page-content";
import { ClientsPage } from "@/features/clients/ui/clients-page";

export const metadata: Metadata = { title: "Clientes" };

/** The shared `(empresa)` layout owns the shell; this route adds its header and the connected page. */
export default function Page() {
  return <>
    <SiteHeader title="Clientes" heading={false} />
    <div className="@container/main flex flex-1 flex-col">
      <DashboardPageContent width="screen-2xl" className="gap-5 md:gap-6">
        <ClientsPage />
      </DashboardPageContent>
    </div>
  </>;
}
