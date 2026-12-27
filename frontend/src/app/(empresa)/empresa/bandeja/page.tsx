import { Suspense } from "react";
import type { Metadata } from "next";
import { SiteHeader } from "@/components/company-dashboard/site-header";
import { InboxPage } from "@/features/inbox/ui/inbox-page";

export const metadata: Metadata = { title: "Bandeja" };

/** The shared `(empresa)` layout owns the shell; this route adds its header and the connected page, which takes the whole height: each part scrolls on its own. */
export default function Page() {
  return <>
    <SiteHeader title="Bandeja" heading={false} />
    <div className="@container/main flex min-h-0 flex-1 flex-col">
      <Suspense><InboxPage /></Suspense>
    </div>
  </>;
}
