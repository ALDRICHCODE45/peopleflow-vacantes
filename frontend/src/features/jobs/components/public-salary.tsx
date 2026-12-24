import { cn } from "@/lib/utils";
import { previewSalaryParts } from "../create/form/preview-salary";
import type { PublicItemPresentation } from "./public-detail-presentation";
import { PUBLIC_VACANCY_SALARY, PUBLIC_VACANCY_SALARY_NO_SKILLS } from "./public-vacancy-layout";

export function PublicSalary({ job, detail = false }: { job: PublicItemPresentation; detail?: boolean }) {
  const salary = previewSalaryParts(job);
  if (salary === null) return <p className="text-sm text-muted-foreground">Salario no publicado</p>;
  return <div className="flex min-w-0 flex-col gap-1">
    <p data-public-salary className="flex flex-wrap items-baseline gap-x-1.5">
      <span className={cn("font-heading font-semibold tracking-tight break-words tabular-nums", detail ? "text-4xl" : "text-xl")}>{salary.amount}</span>{" "}
      <span className="text-sm font-medium text-muted-foreground">{salary.currency}</span>
    </p>
    {salary.cadence !== null && <p className="text-sm text-muted-foreground">{salary.cadence}</p>}
  </div>;
}

/** One line for the phone's apply bar, under the main pay's own words. */
export function PublicBarSalary({ job }: { job: PublicItemPresentation }) {
  const salary = previewSalaryParts(job);
  if (salary === null) return <p className="pb-2 text-sm text-muted-foreground">Salario no publicado</p>;
  return <p className="flex flex-wrap items-baseline gap-x-1.5 pb-2 text-sm">
    <span className="font-semibold tabular-nums">{salary.amount} {salary.currency}</span>{" "}
    {salary.cadence !== null && <span className="text-xs text-muted-foreground">{salary.cadence}</span>}
  </p>;
}

/**
 * The list card's salary (T6, design/board-desktop-card/01). Phones (S11) get exactly PublicSalary's markup; from 768 px the
 * amount is 18 px, each end of a range stays on one line (a very large range may break only after the dash), and the
 * cadence sits on the amount's row at 768–1023 («· Mensual · Bruto») or under it, right-aligned, from 1024.
 */
export function PublicCardSalary({ job, noSkills = false }: { job: PublicItemPresentation; noSkills?: boolean }) {
  const salary = previewSalaryParts(job);
  const place = cn(PUBLIC_VACANCY_SALARY, noSkills && PUBLIC_VACANCY_SALARY_NO_SKILLS);
  if (salary === null) return <p data-public-salary-slot className={cn("text-sm text-muted-foreground md:leading-[1.625rem]", place)}>Salario no publicado</p>;
  const [low, high] = salary.amount.split(" – ");
  return <div data-public-salary-slot className={cn("flex min-w-0 flex-col gap-1 md:flex-row md:flex-wrap md:items-baseline md:gap-x-2 md:gap-y-0 lg:flex-col lg:items-end lg:gap-0", place)}>
    <p data-public-salary className="flex flex-wrap items-baseline gap-x-1.5 lg:justify-end">
      <span className="font-heading text-xl font-semibold tracking-tight break-words tabular-nums md:text-lg md:leading-[1.625rem]">
        <span data-salary-part className="md:whitespace-nowrap">{low}</span>
        {high !== undefined && <> <span data-salary-part className="md:whitespace-nowrap">– {high}</span></>}
      </span>{" "}
      <span className="text-sm font-medium text-muted-foreground md:text-[0.8125rem]">{salary.currency}</span>
    </p>
    {salary.cadence !== null && <p className="text-sm text-muted-foreground md:text-[0.8125rem] md:leading-5">
      <span aria-hidden="true" className="hidden md:inline lg:hidden">· </span>{salary.cadence}
    </p>}
  </div>;
}
