import type { Metadata } from "next";
import { SiteHeader } from "@/components/company-dashboard/site-header";
import { TemplatePage } from "@/features/process-templates/template-page";

export const metadata: Metadata = { title: "Plantilla" };

/** The shared `(empresa)` layout owns the shell; the map takes the whole height, and nothing scrolls but its panel. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <>
    <SiteHeader title="Plantillas" heading={false} />
    <div className="@container/main flex min-h-0 flex-1 flex-col"><TemplatePage id={(await params).id} /></div>
  </>;
}
