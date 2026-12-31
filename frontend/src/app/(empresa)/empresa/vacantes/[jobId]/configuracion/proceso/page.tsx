import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isValidJobId } from "@/features/jobs/jobId";
import { SectionContent } from "@/features/employer-vacancies/vacancy-config/section-content";
import { VacancyProcess } from "@/features/process-templates/vacancy-process/vacancy-process";

export const metadata: Metadata = { title: "Proceso · Configuración" };

export default async function Page({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  if (!isValidJobId(jobId)) notFound();
  return <SectionContent><VacancyProcess vacancyId={jobId} /></SectionContent>;
}
