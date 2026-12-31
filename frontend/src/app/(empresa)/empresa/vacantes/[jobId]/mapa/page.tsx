import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isValidJobId } from "@/features/jobs/jobId";
import { VacancyMapScreen } from "@/features/employer-vacancies/vacancy-map-screen";

export const metadata: Metadata = { title: "Mapa de la vacante" };
/** `/empresa/vacantes/[jobId]/mapa`: how one vacancy advances, drawn. */
export default async function Page({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  if (!isValidJobId(jobId)) notFound();
  return <VacancyMapScreen vacancyId={jobId} />;
}
