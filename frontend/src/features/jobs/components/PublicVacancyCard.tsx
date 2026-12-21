import Link from "next/link";
import { SavedJobControl } from "@/features/saved-vacancies/save-control";
import { ArrowRightIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { PublicJobItem } from "../types";
import { PublicVacancyHeader } from "./PublicVacancyHeader";
import { PublicCardOwnerEdit } from "./public-card-owner-edit";
import { publicJobFacts } from "./public-job-facts";
import { PublicCardSalary } from "./public-salary";
import { PUBLIC_VACANCY_CARD, PUBLIC_VACANCY_CARD_NO_SKILLS, PUBLIC_VACANCY_CONTENT, PUBLIC_VACANCY_CTA, PUBLIC_VACANCY_CTA_NO_SKILLS, PUBLIC_VACANCY_RAIL, PUBLIC_VACANCY_SKILL, PUBLIC_VACANCY_SKILLS, PUBLIC_VACANCY_VIEW_DESKTOP } from "./public-vacancy-layout";

export type PublicVacancyCardProps = { job: PublicJobItem };

/** At most this many skill chips; the rest is one «+N» (T6: chips never pile up). */
export const PUBLIC_CARD_SKILLS = 3;

/**
 * One public vacancy in the board list, from the validated public projection only (S7: no viewer data; the save/owner
 * actions are islands that resolve after hydration).
 * - Phones (< 768 px, S11 / L27): title, company, «place · modality», salary and the 44 px actions.
 * - From 768 px (T6 / S6, design/board-desktop-card/01 «Compacta»): tile, title (2 lines max) + «Nueva», company (1 line),
 *   «place · modality · date», salary, up to 3 skills + «+N», save/«Editar» and the outlined «Ver vacante». Brand violet only on
 *   the initials tile, the place/date icons, the title's hover and «Nueva» (L19, 03-A; the salary stays neutral). No skills: no
 *   empty row, the buttons join the «place · date» line (≥ 1024) or the salary's row (768–1023). The description,
 *   conditions, benefits, applicants and screening questions live on the detail.
 */
export function PublicVacancyCard({ job }: PublicVacancyCardProps) {
  // S11 phone card (L27): one line «location · modality».
  const phoneMeta = publicJobFacts(job).filter(fact => fact.key === "location" || fact.key === "work_mode").map(fact => fact.value).join(" · ");
  // The skills row renders only with skills in the preview; without it the card drops the row (L19).
  const noSkills = job.skills_preview.length === 0;
  return <li className="min-w-0">
    <Card data-public-card-no-skills={noSkills ? "" : undefined} className={cn(PUBLIC_VACANCY_CARD, noSkills && PUBLIC_VACANCY_CARD_NO_SKILLS)}>
      <PublicVacancyHeader job={job} noSkills={noSkills} />
      <CardContent className={PUBLIC_VACANCY_CONTENT}>
        <p data-public-phone-meta className="text-sm text-muted-foreground md:hidden">{phoneMeta}</p>
        <PublicCardSkills skills={job.skills_preview} total={job.skills_total} />
      </CardContent>
      <CardFooter className={PUBLIC_VACANCY_RAIL}>
        <PublicCardSalary job={job} noSkills={noSkills} />
        <div data-public-card-actions="" className={cn(PUBLIC_VACANCY_CTA, noSkills && PUBLIC_VACANCY_CTA_NO_SKILLS)}>
          <SavedJobControl jobId={job.id} title={job.title} ownerAction={job.source === "vacancy" ? <PublicCardOwnerEdit jobId={job.id} title={job.title} /> : undefined}>
            <Link href={`/vacantes/${job.id}`} className={cn(buttonVariants(), "min-h-11 px-5 max-sm:flex-1", PUBLIC_VACANCY_VIEW_DESKTOP)}>Ver vacante<ArrowRightIcon aria-hidden="true" data-icon="inline-end" /></Link>
          </SavedJobControl>
        </div>
      </CardFooter>
    </Card>
  </li>;
}

/** Entered order, one line; each chip bounded and cut with «…» (full text in the DOM and the tooltip); «+N» names the rest. */
function PublicCardSkills({ skills, total }: { skills: string[]; total: number }) {
  if (skills.length === 0) return null;
  const shown = skills.slice(0, PUBLIC_CARD_SKILLS);
  const more = Math.max(0, total - shown.length);
  return <ul aria-label="Habilidades" data-public-card-skills="" className={PUBLIC_VACANCY_SKILLS}>
    {shown.map((skill, index) => <li key={index} data-skill="" title={skill} className={PUBLIC_VACANCY_SKILL}><span className="min-w-0 truncate">{skill}</span></li>)}
    {more > 0 && <li data-skills-more="" className="px-1 text-xs font-medium text-muted-foreground">
      <span aria-hidden="true">+{more}</span><span className="sr-only">{more === 1 ? "1 habilidad más" : `${more} habilidades más`}</span>
    </li>}
  </ul>;
}
