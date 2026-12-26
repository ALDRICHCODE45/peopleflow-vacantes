import { Suspense } from "react";
import type { Metadata } from "next";
import { SiteHeader } from "@/components/company-dashboard/site-header";
import { DashboardPageContent } from "@/components/dashboard-page-content";
import { InboxPage } from "@/features/inbox/ui/inbox-page";

export const metadata: Metadata = { title: "Bandeja" };

/** The shared `(empresa)` layout owns the shell; this route adds its header and the connected page. */
export default function Page() {
  return <>
    <SiteHeader title="Bandeja" heading={false} />
    <div className="@container/main flex flex-1 flex-col">
      <DashboardPageContent width="screen-2xl" className="gap-4 md:gap-5">
        <Suspense><InboxPage /></Suspense>
      </DashboardPageContent>
    </div>
  </>;
}
