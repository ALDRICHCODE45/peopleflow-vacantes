import type { Metadata } from "next";
import { SiteHeader } from "@/components/company-dashboard/site-header";
import { DashboardPageContent } from "@/components/dashboard-page-content";
import { ClientsPage } from "@/features/clients/ui/clients-page";

export const metadata: Metadata = { title: "Clientes" };

/** The shared `(empresa)` layout owns the shell; this route adds its header, its intro and the connected list. */
export default function Page() {
  return <>
    <SiteHeader title="Clientes" />
    <div className="@container/main flex flex-1 flex-col">
      <DashboardPageContent width="screen-2xl" className="gap-5 md:gap-6">
        <p className="max-w-prose text-[13.5px] text-muted-foreground">Las personas que reciben a tus candidatos en cada cliente o área, y quién puede responder.</p>
        <ClientsPage />
      </DashboardPageContent>
    </div>
  </>;
}
