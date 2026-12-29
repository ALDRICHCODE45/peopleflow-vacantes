import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isValidJobId } from "@/features/jobs/jobId";
import { ClientViewModule } from "@/features/client-view/ui/client-view-module";

export const metadata: Metadata = { title: "Lo que ve tu cliente · Configuración" };
export default async function Page({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  if (!isValidJobId(jobId)) notFound();
  return <ClientViewModule draftId={jobId} />;
}
