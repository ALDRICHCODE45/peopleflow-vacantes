import { Suspense } from "react";
import type { Metadata } from "next";
import { SiteHeader } from "@/components/company-dashboard/site-header";
import { CalendarPage } from "@/features/interviews/ui/calendar-page";

export const metadata: Metadata = { title: "Calendario" };

/** The shared `(empresa)` layout owns the shell; this route adds its header and the connected page, which takes the whole height: each part scrolls on its own. */
export default function Page() {
  return <>
    <SiteHeader title="Calendario" heading={false} />
    <div className="@container/main flex min-h-0 flex-1 flex-col">
      <Suspense><CalendarPage /></Suspense>
    </div>
  </>;
}
