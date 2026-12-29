"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Brain, CalendarCheck, ClipboardList, Columns3, Eye, ListChecks, Users, Zap } from "lucide-react";
import { cn } from "cn";
import { Skeleton } from "@/components/ui/skeleton";
import { DraftEditErrorState } from "@/features/jobs/drafts/reopen/error-state";
import { loadDraftForEditAction, type DraftEditResult } from "@/features/jobs/drafts/reopen/load";
import { loadDraftPublicationAction } from "@/features/jobs/drafts/pipeline/publication-actions";
import type { DraftPublication } from "@/features/jobs/drafts/pipeline/publication-client";
import { readClosedCoverage } from "../use-vacancy-identity";
import type { CloseCoverage } from "@/features/vacancy-lifecycle/model";
import { PipelineEditorSkeleton } from "../stage-config/loading";
import { AutomationsSkeleton } from "@/features/process-templates/vacancy-automations/automations-module";
import { ClientViewSkeleton } from "@/features/client-view/ui/loading";
import { DeliverySkeleton } from "../delivery-config/loading";
import { ManagementSkeleton } from "../management-config/loading";
import { ConfigLifecycleProvider } from "./lifecycle";
import { ProfileSkeleton } from "@/features/psychometrics/profile/loading";
import { ChecklistSkeleton } from "@/features/vacancy-checklist/editor/loading";
import { TeamSkeleton } from "@/features/vacancy-team/loading";
import { TeamAccessEnded } from "@/features/vacancy-team/access-ended";
import { VacancyFrame } from "../vacancy-frame";
import { VacancyOrigin } from "@/features/process-templates/pick/save-as-template";
import type { DraftModel } from "@/features/jobs/drafts/model";

export const VACANCY_CONFIG_MODULES = [
  { slug: "columnas", title: "Columnas del pipeline", description: "Nombres, orden y columnas propias.", icon: Columns3 },
  { slug: "entrega", title: "Entrega", description: "Columna de corte, objetivo y fecha compromiso.", icon: CalendarCheck },
  { slug: "solicitud", title: "Solicitud", description: "Fecha de solicitud y plazas a cubrir.", icon: ClipboardList },
  { slug: "checklist", title: "Checklist", description: "Criterios internos y recordatorios al mover.", icon: ListChecks },
  { slug: "psicometria", title: "Psicometría", description: "Perfil del puesto y evaluaciones.", icon: Brain },
  { slug: "automatizaciones", title: "Automatizaciones", description: "Lo que PeopleFlow hace solo en esta vacante.", icon: Zap },
  { slug: "cliente", title: "Lo que ve tu cliente", description: "Quién la ve en su portal, y qué se muestra.", icon: Eye },
] as const;

const requesterOf = ({ fields, requesterName }: DraftModel) => fields.requester?.id ? { id: fields.requester.id, name: requesterName ?? "este cliente" } : null;

/** Owns the Configuración tab of the vacancy frame (S9) and gates sub-modules on an authorized draft read. */
export function VacancyConfigShell({ draftId, children, teamEnabled = false }: { draftId: string; children: ReactNode; teamEnabled?: boolean }) {
  const pathname = usePathname();
  const modules = teamEnabled ? [...VACANCY_CONFIG_MODULES, { slug: "equipo", title: "Equipo", description: "Personas, funciones y movimientos de la vacante.", icon: Users }] : VACANCY_CONFIG_MODULES;
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ id: string; result: DraftEditResult; publication: DraftPublication | null; coverage?: CloseCoverage; accessEnded?: boolean } | null>(null);
  const result = loaded?.id === draftId ? loaded.result : null;
  useEffect(() => {
    let current = true;
    Promise.all([
      loadDraftForEditAction(draftId).catch((): DraftEditResult => ({ ok: false, reason: "no_response" })),
      loadDraftPublicationAction(draftId).catch(() => null),
    ]).then(async ([result, publication]) => {
      let accessEnded = false;
      if (teamEnabled && !result.ok && result.reason === "not_found") {
        try {
          const { loadTeamAction } = await import("@/features/vacancy-team/actions");
          const team = await loadTeamAction(draftId);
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
  return (
    <VacancyFrame vacancyId={draftId} active="configuracion" fallbackTitle="Configuración" loading={result === null}
      title={result?.ok ? result.seed.model.fields.title || "Sin título" : undefined} lifecycle={result?.ok ? result.seed.lifecycle : undefined}
      publishedAt={publication?.publishedAt ?? null} coverage={loaded?.id === draftId ? loaded.coverage : undefined} showStatus={!!publication} tabs={unavailable ? [] : undefined}>
      {loaded?.id === draftId && loaded.accessEnded ? <TeamAccessEnded /> : result && !result.ok ? <DraftEditErrorState reason={result.reason} onRetry={retry} /> : (
        <>
          <section aria-labelledby="vacancy-config-heading" className="flex flex-col gap-1.5">
            <h2 id="vacancy-config-heading" className="font-heading text-[20px] font-semibold text-foreground">Configuración de la vacante</h2>
            <p className="max-w-prose text-[13.5px] text-muted-foreground">Ajusta cómo funciona esta vacante. Los cambios de cada apartado se guardan por separado.</p>
            {result?.ok && <VacancyOrigin vacancy={draftId} title={result.seed.model.fields.title || "Sin título"} client={requesterOf(result.seed.model)} />}
          </section>
          {result === null ? (
            <section aria-label="Configuración de la vacante" className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
              <span role="status" className="sr-only">Cargando configuración</span>
              <div aria-hidden="true" className="min-w-0 lg:self-start"><ul className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-1">{modules.map(module => <li key={module.slug} className="flex min-h-10 min-w-0 items-start gap-2 rounded-lg px-3 py-3"><Skeleton className="mt-0.5 size-4 shrink-0" /><span className="flex min-w-0 flex-1 flex-col gap-1"><Skeleton className="h-5 w-32 max-w-full" /><Skeleton className="h-8 w-full" /></span></li>)}</ul></div>
              <div aria-hidden="true" className="flex min-w-0 flex-col gap-5">{teamEnabled && pathname?.endsWith("/equipo") ? <TeamSkeleton /> : pathname?.endsWith("/psicometria") ? <ProfileSkeleton /> : pathname?.endsWith("/checklist") ? <ChecklistSkeleton /> : pathname?.endsWith("/entrega") ? <DeliverySkeleton /> : pathname?.endsWith("/solicitud") ? <ManagementSkeleton /> : pathname?.endsWith("/cliente") ? <ClientViewSkeleton /> : pathname?.endsWith("/automatizaciones") ? <AutomationsSkeleton /> : <PipelineEditorSkeleton />}</div>
            </section>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
              <nav aria-label="Apartados de configuración de la vacante" className="min-w-0 lg:sticky lg:top-4 lg:self-start">
                <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-1">
                  {modules.map(({ slug, title, description, icon: Icon }) => {
                    const href = `/empresa/vacantes/${draftId}/configuracion/${slug}`;
                    const active = pathname === href;
                    return <li key={slug} className="min-w-0">
                      <Link href={href} aria-current={active ? "page" : undefined} className={cn("flex min-h-10 min-w-0 items-start gap-2 rounded-lg px-3 py-3 text-sm outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:pf-focus-outline", active ? "bg-card text-foreground shadow-sm ring-1 ring-primary/40" : "text-muted-foreground")}>
                        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                        <span className="flex min-w-0 flex-col gap-1"><span className="font-medium">{title}</span><span className="text-xs text-muted-foreground">{description}</span></span>
                      </Link>
                    </li>;
                  })}
                </ul>
              </nav>
              <div className="flex min-w-0 flex-col gap-5"><ConfigLifecycleProvider key={draftId} lifecycle={result.seed.lifecycle}>{children}</ConfigLifecycleProvider></div>
            </div>
          )}
        </>
      )}
    </VacancyFrame>
  );
}
