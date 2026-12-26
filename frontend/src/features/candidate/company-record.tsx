import { ArrowUpRight } from "lucide-react";
import { z } from "zod";
import { EDUCATION_LEVEL_LABELS, EDUCATION_STATUS_LABELS, educationSchema, type Education } from "./model";

/** What the team wrote when it added somebody by hand and the frozen profile does not carry. Null for whoever applied. */
export const companyRecordSchema = z.object({
  current_company: z.string().nullable(), summary: z.string().nullable(), linkedin_url: z.string().nullable(), portfolio_url: z.string().nullable(), education: z.array(educationSchema),
}).strict();
export type CompanyRecord = z.infer<typeof companyRecordSchema>;

/** «2015 – 2019», «Desde 2021», «2019». */
export function studyYears({ status, start_year: from, end_year: to }: Education): string | null {
  if (from && to) return from === to ? String(from) : `${from} – ${to}`;
  return from ? status === "completed" ? String(from) : `Desde ${from}` : to ? String(to) : null;
}

/** Each study with its place and its years; a single level says nothing that «Estudios» does not already say. */
export function StudyList({ studies }: { studies: readonly Education[] }) {
  const told = studies.filter(study => study.institution || study.field || study.start_year || study.end_year);
  if (told.length === 0) return null;
  return <ul aria-label="Detalle de estudios" className="flex flex-col gap-3">{told.map((study, index) => <li key={index} className="text-sm">
    <p className="font-medium break-words">{study.field ?? EDUCATION_LEVEL_LABELS[study.level]}</p>
    <p className="text-[13px] break-words text-muted-foreground">{[study.institution, study.field && EDUCATION_LEVEL_LABELS[study.level], EDUCATION_STATUS_LABELS[study.status], studyYears(study)].filter(Boolean).join(" · ")}</p>
  </li>)}</ul>;
}

export const ProfileSummary = ({ children }: { children: string | null | undefined }) => children?.trim()
  ? <div className="flex flex-col gap-1.5"><p className="text-xs text-muted-foreground">Resumen profesional</p><p className="text-sm leading-6 break-words whitespace-pre-line">{children.trim()}</p></div> : null;

/** Only web addresses become links: the text of a candidate never does anything else. */
export function ProfileLinks({ linkedin, portfolio }: { linkedin: string | null; portfolio: string | null }) {
  const links = [["LinkedIn", linkedin], ["Portafolio", portfolio]].filter((link): link is [string, string] => !!link[1] && /^https?:\/\//i.test(link[1]));
  return links.length ? <span className="flex flex-wrap gap-x-3 gap-y-1">{links.map(([label, href]) => <a key={label} className="inline-flex items-center gap-0.5 underline underline-offset-4" href={href} target="_blank" rel="noopener noreferrer">{label}<ArrowUpRight aria-hidden="true" className="size-3" /></a>)}</span> : null;
}
