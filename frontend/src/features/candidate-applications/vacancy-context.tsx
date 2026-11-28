"use client";
import type { ReactNode, Ref } from "react";
import Link from "next/link";
import { ArrowRight, Banknote, CircleCheck, Clock3, FileText, Globe2, ListChecks, UserRound, type LucideIcon } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { previewSalaryParts } from "@/features/jobs/create/form/preview-salary";
import { WORK_MODE_OPTIONS, WORK_SCHEDULE_OPTIONS } from "@/features/jobs/drafts/ui/draft-labels";
import { companyInitials } from "@/features/jobs/components/prototype-ui";
import type { PublicJobItem } from "@/features/jobs/types";
import { cn } from "@/lib/utils";
import type { CountryScope } from "./country-gate";

type Vacancy = Extract<PublicJobItem, { source: "vacancy" }>;
/**
 * What the application route already passes (the public vacancy detail). Everything beyond id, title and company is
 * optional: tests and older callers pass the minimal projection, and the card shows only what it receives.
 */
export type ApplicationJob = { id: string; title: string; company: { name: string; logo_url?: string | null } } & CountryScope
  & Partial<Pick<Vacancy, "compensation" | "work_schedule" | "location_label">>;

/** «Híbrido · Ciudad de México», «Remoto · México» or just the mode; null without a mode. */
export function vacancyModality(job: ApplicationJob): string | null {
  const mode = WORK_MODE_OPTIONS.find(option => option.value === job.work_mode)?.label;
  if (!mode) return null;
  const where = job.work_mode === "remote"
    ? job.remote_scope?.kind === "countries" ? new Intl.ListFormat("es", { style: "long", type: "conjunction" }).format(job.remote_scope.countries.map(country => country.name)) : null
    : job.location_label ?? null;
  return where ? `${mode} · ${where}` : mode;
}

function salaryOf(job: ApplicationJob) {
  if (job.compensation === undefined) return undefined;
  return job.compensation === null ? null : previewSalaryParts({ source: "vacancy", compensation: job.compensation });
}

function CompanyLogo({ company, size }: { company: ApplicationJob["company"]; size: "sm" | "lg" }) {
  return <Avatar aria-hidden="true" className={cn(size === "lg" ? "size-12" : "size-10", "rounded-xl after:rounded-xl")}>
    {company.logo_url ? <AvatarImage className="rounded-[inherit] object-contain" src={company.logo_url} referrerPolicy="no-referrer" loading="lazy" alt="" /> : null}
    <AvatarFallback className="pf-public-accent rounded-[inherit] border border-border bg-background font-semibold text-primary">{companyInitials(company.name)}</AvatarFallback>
  </Avatar>;
}

function Chip({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return <li className="inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
    <Icon aria-hidden="true" className="size-3.5 shrink-0" /><span className="min-w-0 break-words">{children}</span>
  </li>;
}

/** Desktop side card: the vacancy you are applying to, always beside the step (sticky; deviation 2 of the self-check). */
export function VacancyCard({ job, closed = false }: { job: ApplicationJob; closed?: boolean }) {
  const salary = salaryOf(job);
  const modality = vacancyModality(job);
  const schedule = WORK_SCHEDULE_OPTIONS.find(option => option.value === job.work_schedule)?.label;
  return <Card className="gap-4 px-5">
    <div className="flex min-w-0 items-center gap-3">
      <CompanyLogo company={job.company} size="lg" />
      <div className="flex min-w-0 flex-col">
        <p className="font-heading text-[15px] leading-[22px] font-semibold break-words">{job.title}</p>
        <p className="text-sm text-muted-foreground break-words">{job.company.name}</p>
      </div>
    </div>
    {salary === null && <p className="text-sm text-muted-foreground">Salario no publicado</p>}
    {salary && <p className="flex flex-wrap items-baseline gap-x-1.5">
      <span className="font-heading text-xl font-semibold tracking-tight tabular-nums">{salary.amount}</span>
      <span className="text-sm font-medium text-muted-foreground">{salary.currency}{salary.cadence ? ` · ${salary.cadence}` : ""}</span>
    </p>}
    {(modality || schedule) && <ul aria-label="Condiciones de la vacante" className="flex flex-wrap gap-1.5">
      {modality && <Chip icon={Globe2}>{modality}</Chip>}
      {schedule && <Chip icon={Clock3}>{schedule}</Chip>}
    </ul>}
    {closed ? <Badge variant="neutral" dot>Vacante cerrada</Badge>
      : <Link href={`/vacantes/${job.id}`} className="inline-flex min-h-6 w-fit items-center gap-1 text-sm font-medium text-primary-text underline-offset-4 hover:underline">Ver la vacante completa<ArrowRight aria-hidden="true" className="size-4" /></Link>}
  </Card>;
}

/** Phone strip: the same vacancy, reduced to one row above the stepper. */
export function VacancyStrip({ job, closed = false }: { job: ApplicationJob; closed?: boolean }) {
  const salary = salaryOf(job);
  const modality = vacancyModality(job);
  return <section aria-label={`Vacante: ${job.title}`} className="flex min-w-0 items-center gap-3 rounded-[18px] bg-card p-3 text-card-foreground shadow-sm ring-1 ring-foreground/5 lg:hidden dark:ring-foreground/10">
    <CompanyLogo company={job.company} size="sm" />
    <div className="flex min-w-0 flex-1 flex-col">
      <p className="text-sm leading-5 font-semibold break-words">{job.title}</p>
      <p className="text-xs leading-4 text-muted-foreground break-words">{[job.company.name, modality].filter(Boolean).join(" · ")}</p>
      {salary && <p className="flex flex-wrap items-baseline gap-x-1 text-[13px] leading-[18px]"><Banknote aria-hidden="true" className="size-3.5 shrink-0 self-center text-muted-foreground" /><span className="font-semibold tabular-nums">{salary.amount}</span><span className="text-xs text-muted-foreground">{salary.currency}{salary.cadence ? ` · ${salary.cadence}` : ""}</span></p>}
    </div>
    {closed && <Badge variant="neutral" dot>Cerrada</Badge>}
  </section>;
}

export type ProgressRow = { key: "datos" | "cv" | "preguntas"; label: string; value: string; done: boolean };
const ROW_ICONS = { datos: UserRound, cv: FileText, preguntas: ListChecks } as const;

/** «Tu postulación»: what you already chose, beside the step (desktop only, like the artboard). */
export function ApplicationProgress({ rows }: { rows: ProgressRow[] }) {
  return <Card role="region" aria-labelledby="application-progress-title" className="gap-3 px-5">
    <h2 id="application-progress-title" className="font-heading text-[15px] leading-[22px] font-semibold">Tu postulación</h2>
    <ul className="flex flex-col">
      {rows.map(row => {
        const Icon = row.done ? CircleCheck : ROW_ICONS[row.key];
        return <li key={row.key} className="flex items-start gap-2.5 border-t border-border/70 py-2.5 first:border-t-0 first:pt-0 last:pb-0">
          <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", row.done ? "text-status-success" : "text-muted-foreground")} />
          <div className="flex min-w-0 flex-col">
            <span className="text-[13px] leading-[18px] font-medium">{row.label}</span>
            <span className="text-xs leading-4 text-muted-foreground [overflow-wrap:anywhere]">{row.value}</span>
          </div>
        </li>;
      })}
    </ul>
  </Card>;
}

/**
 * Layout of design/application-flow/02 inside the route's `VacancyApplicationShell`: the vacancy strip (phone), the
 * stepper, then the step beside the vacancy card (desktop, 340 px sticky column).
 */
export function ApplicationFrame({ job, closed, stepper, progress, children, ref }: { job: ApplicationJob; closed?: boolean; stepper?: ReactNode; progress?: ReactNode; children: ReactNode; ref?: Ref<HTMLDivElement> }) {
  return <div ref={ref} data-pf-application-flow className="flex min-w-0 flex-col gap-4 lg:gap-6">
    <VacancyStrip job={job} closed={closed} />
    {stepper}
    <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-6">{children}</div>
      <aside aria-label="Vacante" className="hidden min-w-0 flex-col gap-4 lg:sticky lg:top-6 lg:flex">
        <VacancyCard job={job} closed={closed} />
        {progress}
      </aside>
    </div>
  </div>;
}
