import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isValidJobId } from "@/features/jobs/jobId";
import { VacancyCommitmentModule } from "@/features/employer-vacancies/commitment/module";
import { SectionContent } from "@/features/employer-vacancies/vacancy-config/section-content";

export const metadata: Metadata = { title: "Entrega y plazas · Configuración" };

export default async function Page({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  if (!isValidJobId(jobId)) notFound();
  return <SectionContent><VacancyCommitmentModule draftId={jobId} /></SectionContent>;
}
