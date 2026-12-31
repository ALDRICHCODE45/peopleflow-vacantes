import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Eye, Users } from "lucide-react";
import { isValidJobId } from "@/features/jobs/jobId";
import { fixtureNames, teamDataSource } from "@/features/vacancy-team/model";
import { ClientViewModule } from "@/features/client-view/ui/client-view-module";
import { SectionHead } from "@/features/employer-vacancies/vacancy-config/section-head";
import { SectionContent } from "@/features/employer-vacancies/vacancy-config/section-content";
import { ScrollToHash } from "@/features/employer-vacancies/vacancy-config/scroll-to-hash";
import { ApprovalSection } from "@/features/approvals/ui/approval-section";

export const metadata: Metadata = { title: "Personas · Configuración" };

export default async function Page({ params, searchParams }: { params: Promise<{ jobId: string }>; searchParams: Promise<{ fixture?: string; state?: string }> }) {
  const { jobId } = await params;
  if (!isValidJobId(jobId)) notFound();
  const backHref = `/empresa/vacantes/${jobId}/configuracion`;
  const source = teamDataSource(process.env.NODE_ENV, process.env.NEXT_PUBLIC_VACANCY_TEAM_PROTOTYPE);
  let teamElement: React.ReactNode;
  if (source === "api") {
    const { TeamApi } = await import("@/features/vacancy-team/api");
    teamElement = <TeamApi vacancyId={jobId} />;
  } else {
    const { fixture, state } = await searchParams;
    const selected = fixtureNames.find(name => name === fixture) ?? "owner";
    const { TeamPrototype } = await import("@/features/vacancy-team/prototype");
    teamElement = <TeamPrototype key={`${selected}-${state ?? "content"}`} fixture={selected} state={state} />;
  }
  return (
    <SectionContent>
      <SectionHead title="Personas" description="Quién la trabaja, quién decide y quién la mira." backHref={backHref} />
      <div className="@container">
        <div className="grid items-start gap-4 @3xl:grid-cols-2">
          <section className="flex min-w-0 flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-border">
            <header className="flex items-center gap-2.5">
              <Users aria-hidden="true" className="size-5 text-primary-text" />
              <h3 className="font-heading text-base font-semibold">Tu equipo</h3>
            </header>
            {teamElement}
            <div className="border-t border-border pt-4"><ApprovalSection draftId={jobId} /></div>
          </section>
          <section id="cliente" className="flex min-w-0 scroll-mt-24 flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-border">
            <header className="flex items-center gap-2.5">
              <Eye aria-hidden="true" className="size-5 text-primary-text" />
              <h3 className="font-heading text-base font-semibold">Tu cliente</h3>
            </header>
            <ClientViewModule draftId={jobId} />
          </section>
        </div>
      </div>
      <ScrollToHash />
    </SectionContent>
  );
}
