"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "cn";
import { DraftEditErrorState } from "@/features/jobs/drafts/reopen/error-state";
import { loadDraftForEditAction, type DraftEditResult } from "@/features/jobs/drafts/reopen/load";
import { loadDraftPublicationAction } from "@/features/jobs/drafts/pipeline/publication-actions";
import type { DraftPublication } from "@/features/jobs/drafts/pipeline/publication-client";
import { readClosedCoverage } from "../use-vacancy-identity";
import type { CloseCoverage } from "@/features/vacancy-lifecycle/model";
import { ProcessSkeleton } from "@/features/process-templates/vacancy-process/skeleton";
import { ClientViewSkeleton } from "@/features/client-view/ui/loading";
import { CommitmentSkeleton } from "../commitment/skeleton";
import { ConfigLifecycleProvider } from "./lifecycle";
import { ProfileSkeleton } from "@/features/psychometrics/profile/loading";
import { ChecklistSkeleton } from "@/features/vacancy-checklist/editor/loading";
import { TeamSkeleton } from "@/features/vacancy-team/loading";
import { TeamAccessEnded } from "@/features/vacancy-team/access-ended";
import { VacancyFrame } from "../vacancy-frame";
import type { DraftModel } from "@/features/jobs/drafts/model";
import { VACANCY_CONFIG_SECTIONS, SECTION_ICONS } from "./sections";
import type { VacancyConfigSectionSlug } from "./sections";
import { useSectionFactsLoader, SectionFactsProvider } from "./section-facts";
import { VacancyOriginContext } from "./process-origin";
import { together } from "@/lib/reads/together";

const requesterOf = ({ fields, requesterName }: DraftModel) => fields.requester?.id ? { id: fields.requester.id, name: requesterName ?? "este cliente" } : null;

function sectionFromPathname(pathname: string | null): VacancyConfigSectionSlug | null {
  if (!pathname) return null;
  const last = pathname.split("/").pop();
  return VACANCY_CONFIG_SECTIONS.find(s => s.slug === last)?.slug ?? null;
}

function configBasePath(pathname: string | null): string {
  if (!pathname) return "";
  const i = pathname.indexOf("/configuracion");
  return i >= 0 ? pathname.slice(0, i + "/configuracion".length) : pathname;
}

export function sectionSkeletons(currentSlug: VacancyConfigSectionSlug | null) {
  switch (currentSlug) {
    case "proceso": return <ProcessSkeleton />;
    case "entrega": return <CommitmentSkeleton />;
    case "evaluacion": return <><ChecklistSkeleton /><ProfileSkeleton /></>;
    case "personas": return <><TeamSkeleton /><ClientViewSkeleton /></>;
    default: return null;
  }
}

export function VacancyConfigShell({ draftId, children, teamEnabled = false }: { draftId: string; children: ReactNode; teamEnabled?: boolean }) {
  const pathname = usePathname();
  const currentSection = sectionFromPathname(pathname);
  const inSection = currentSection !== null;
  const basePath = configBasePath(pathname);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ id: string; result: DraftEditResult; publication: DraftPublication | null; coverage?: CloseCoverage; accessEnded?: boolean } | null>(null);
  const result = loaded?.id === draftId ? loaded.result : null;
  useEffect(() => {
    let current = true;
    Promise.all([
      together(loadDraftForEditAction, draftId).catch((): DraftEditResult => ({ ok: false, reason: "no_response" })),
      together(loadDraftPublicationAction, draftId).catch(() => null),
    ]).then(async ([result, publication]) => {
      let accessEnded = false;
      if (teamEnabled && !result.ok && result.reason === "not_found") {
        try {
          const { loadTeamAction } = await import("@/features/vacancy-team/actions");
          const team = await together(loadTeamAction, draftId);
          accessEnded = !team.ok && team.code === "team_access_ended";
        } catch { /* Preserve the configuration layout's existing failure handling. */ }
      }
      const coverage = await readClosedCoverage(draftId, result);
      if (current) setLoaded({ id: draftId, result, publication: publication?.ok ? publication.publication : null, ...(coverage ? { coverage } : {}), accessEnded });
    });
    return () => { current = false; };
  }, [draftId, attempt, teamEnabled]);
  const retry = () => { setLoaded(null); setAttempt(value => value + 1); };
  const publication = loaded?.id === draftId ? loaded.publication : null;
  const unavailable = (loaded?.id === draftId && !!loaded.accessEnded) || (!!result && !result.ok);
  const { facts, refresh } = useSectionFactsLoader(draftId, !unavailable && !!result?.ok, currentSection);
  const originData = result?.ok ? { vacancy: draftId, title: result.seed.model.fields.title || "Sin título", client: requesterOf(result.seed.model) } : null;
  return (
    <div className={cn(inSection && "max-md:[&_[data-pf-vacancy-tabs]]:hidden")}>
      <VacancyFrame vacancyId={draftId} active="configuracion" fallbackTitle="Configuración" loading={result === null}
        title={result?.ok ? result.seed.model.fields.title || "Sin título" : undefined} lifecycle={result?.ok ? result.seed.lifecycle : undefined}
        publishedAt={publication?.publishedAt ?? null} coverage={loaded?.id === draftId ? loaded.coverage : undefined} showStatus={!!publication} tabs={unavailable ? [] : undefined}>
        {loaded?.id === draftId && loaded.accessEnded ? <TeamAccessEnded /> : result && !result.ok ? <DraftEditErrorState reason={result.reason} onRetry={retry} /> : (
          <SectionFactsProvider value={facts} refresh={refresh}>
            {/* Desktop: section cards */}
            <nav aria-label="Apartados de configuración de la vacante" className="hidden md:grid md:grid-cols-2 md:gap-2.5 @3xl/main:grid-cols-4">
              {VACANCY_CONFIG_SECTIONS.map(section => {
                const Icon = SECTION_ICONS[section.slug];
                const href = `${basePath}/${section.slug}`;
                const active = currentSection === section.slug;
                return (
                  <Link key={section.slug} href={href} aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-[68px] items-center gap-3 rounded-2xl p-3 text-sm outline-none transition-colors focus-visible:pf-focus-outline",
                      active ? "bg-card shadow-sm ring-1 ring-primary/40" : "hover:bg-muted",
                    )}>
                    <span className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-xl",
                      active ? "bg-primary/12 text-foreground ring-1 ring-primary/40" : "bg-muted text-muted-foreground",
                    )}>
                      <Icon aria-hidden="true" className="size-5" />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-[15px] font-semibold leading-snug">{section.title}</span>
                      <span className="line-clamp-2 text-[13px] leading-snug text-muted-foreground">{facts[section.slug] ?? section.fallback}</span>
                    </span>
                  </Link>
                );
              })}
            </nav>

            {result === null ? (
              <div className="flex min-w-0 flex-col gap-5">
                <span role="status" className="sr-only">Cargando configuración</span>
                <div aria-hidden="true" className="flex min-w-0 flex-col gap-5">{sectionSkeletons(currentSection)}</div>
              </div>
            ) : (
              <VacancyOriginContext.Provider value={originData}>
                <div className="flex min-w-0 flex-col gap-5">
                  <ConfigLifecycleProvider key={draftId} lifecycle={result.seed.lifecycle}>{children}</ConfigLifecycleProvider>
                </div>
              </VacancyOriginContext.Provider>
            )}
          </SectionFactsProvider>
        )}
      </VacancyFrame>
    </div>
  );
}
