import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isValidJobId } from "@/features/jobs/jobId";
import { VacancyAutomationsModule } from "@/features/process-templates/vacancy-automations/automations-module";

export const metadata: Metadata = { title: "Automatizaciones · Configuración" };
export default async function Page({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  if (!isValidJobId(jobId)) notFound();
  return <VacancyAutomationsModule draftId={jobId} />;
}
