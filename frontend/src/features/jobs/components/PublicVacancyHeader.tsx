"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ClockIcon, GlobeIcon, MapPinIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatPublishedDate, formatRelativePublishedDate, isNewPublication } from "../formatters";
import type { PublicJobItem } from "../types";
import { PublicCompanyAvatar } from "./PublicCompanyAvatar";
import { publicJobFacts } from "./public-job-facts";
import { cn } from "@/lib/utils";
import { PUBLIC_VACANCY_BADGE, PUBLIC_VACANCY_DESCRIPTION, PUBLIC_VACANCY_HEADER, PUBLIC_VACANCY_HEADER_NO_SKILLS, PUBLIC_VACANCY_INITIALS, PUBLIC_VACANCY_META, PUBLIC_VACANCY_NEW_BADGE, PUBLIC_VACANCY_TILE, PUBLIC_VACANCY_TITLE, PUBLIC_VACANCY_TITLE_LINK } from "./public-vacancy-layout";

/**
 * Hydration-safe freshness badge, expiring at the existing 48-hour boundary, and (from 768 px) the card's
 * «place · modality · date» line. The server HTML carries the absolute UTC date — the same bytes for every viewer and clock
 * (S7) — and the browser replaces it with the relative label («Hace 3 h», «Ayer») on the same minute timer as «Nueva».
 */
export function PublicVacancyHeader({ job, noSkills = false }: { job: PublicJobItem; noSkills?: boolean }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      const current = Date.now();
      setNow(current);
      const age = current - Date.parse(job.published_at);
      timer = setTimeout(update, age < 0 ? Math.min(60_000, -age) : 60_000 - age % 60_000);
    };
    update();
    return () => clearTimeout(timer);
  }, [job.published_at]);
  return <CardHeader className={cn(PUBLIC_VACANCY_HEADER, noSkills && PUBLIC_VACANCY_HEADER_NO_SKILLS)}>
    <div className={PUBLIC_VACANCY_TILE}><PublicCompanyAvatar company={job.company} initialsClassName={PUBLIC_VACANCY_INITIALS} /></div>
    <CardTitle className={PUBLIC_VACANCY_TITLE}>
      {/* The clamp sits on the link (not the heading) so the heading never clips the link's focus ring. */}
      <h3 className="min-w-0 font-heading text-lg leading-snug font-semibold tracking-tight break-words md:leading-[1.625rem]"><Link href={`/vacantes/${job.id}`} title={job.title} className={cn(PUBLIC_VACANCY_TITLE_LINK, "rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:line-clamp-2")}>{job.title}</Link></h3>
    </CardTitle>
    <CardDescription title={job.company.name} className={PUBLIC_VACANCY_DESCRIPTION}>{job.company.name}</CardDescription>
    <CardAction className={PUBLIC_VACANCY_BADGE}>{now !== null && isNewPublication(job.published_at, now) && <Badge variant="secondary" className={PUBLIC_VACANCY_NEW_BADGE}>Nueva</Badge>}</CardAction>
    <PublicCardMeta job={job} now={now} />
  </CardHeader>;
}

/** «Ciudad de México · Híbrido», «Remoto · Solo desde México» or «Remoto»: one line, cut with «…», full text in the tooltip. */
function PublicCardMeta({ job, now }: { job: PublicJobItem; now: number | null }) {
  const all = publicJobFacts(job);
  const facts = ["location", "work_mode", "remote_scope"].flatMap(key => all.filter(fact => fact.key === key));
  const where = facts.map(fact => fact.value).join(" · ");
  const full = facts.map(fact => fact.title ?? fact.value).join(" · ");
  const Icon = job.location_label === null && job.work_mode === "remote" ? GlobeIcon : MapPinIcon;
  return <p data-public-card-meta="" className={PUBLIC_VACANCY_META}>
    <span className="flex min-w-0 items-center gap-1.5 text-foreground">
      <Icon aria-hidden="true" className="size-4 shrink-0 text-primary-text" />
      <span data-public-card-where="" title={full} className="min-w-0 truncate">{where}</span>
    </span>
    <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
      <ClockIcon aria-hidden="true" className="size-4 shrink-0 text-primary-text" />
      <span className="sr-only">Publicada: </span>
      <time dateTime={job.published_at}>{now === null ? formatPublishedDate(job.published_at) : formatRelativePublishedDate(job.published_at, now)}</time>
    </span>
  </p>;
}
