import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Brain, ListChecks } from "lucide-react";
import { isValidJobId } from "@/features/jobs/jobId";
import { VacancyChecklistModule } from "@/features/employer-vacancies/vacancy-config/checklist-module";
import { VacancyPsychometricsModule } from "@/features/psychometrics/profile";
import { SectionHead } from "@/features/employer-vacancies/vacancy-config/section-head";
import { SectionContent } from "@/features/employer-vacancies/vacancy-config/section-content";
import { ScrollToHash } from "@/features/employer-vacancies/vacancy-config/scroll-to-hash";

export const metadata: Metadata = { title: "Evaluación · Configuración" };

export default async function Page({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  if (!isValidJobId(jobId)) notFound();
  const backHref = `/empresa/vacantes/${jobId}/configuracion`;
  return (
    <SectionContent>
      <SectionHead title="Evaluación" description="Con qué mides a tus candidatos." backHref={backHref} />
      <section id="checklist" className="scroll-mt-24">
        <header className="mb-3 flex items-center gap-2.5">
          <ListChecks aria-hidden="true" className="size-5 text-primary-text" />
          <h3 className="font-heading text-base font-semibold">Checklist</h3>
        </header>
        <VacancyChecklistModule draftId={jobId} />
      </section>
      <section id="prueba" className="mt-3 scroll-mt-24">
        <header className="mb-3 flex items-center gap-2.5">
          <Brain aria-hidden="true" className="size-5 text-primary-text" />
          <h3 className="font-heading text-base font-semibold">Psicometría</h3>
        </header>
        <VacancyPsychometricsModule draftId={jobId} />
      </section>
      <ScrollToHash />
    </SectionContent>
  );
}
