"use client";
import { DraftEditErrorState } from "@/features/jobs/drafts/reopen/error-state";
import { VacancyMap } from "@/features/process-templates/vacancy-automations/vacancy-map";
import { useVacancyIdentity } from "./use-vacancy-identity";
import { VacancyFrame } from "./vacancy-frame";

/** `/empresa/vacantes/[jobId]/mapa`: the vacancy frame with how it advances. */
export function VacancyMapScreen({ vacancyId }: { vacancyId: string }) {
  const { result, publication, coverage, retry } = useVacancyIdentity(vacancyId), ok = result?.ok ? result : null;
  return <VacancyFrame vacancyId={vacancyId} active="mapa" fallbackTitle="Mapa" loading={result === null} title={ok ? ok.seed.model.fields.title || "Sin título" : undefined} lifecycle={ok?.seed.lifecycle}
    publishedAt={publication?.publishedAt ?? null} coverage={coverage} showStatus={!!publication} tabs={result && !result.ok ? [] : undefined}>
    {result && !result.ok ? <DraftEditErrorState reason={result.reason} onRetry={retry} /> : <VacancyMap vacancyId={vacancyId} />}
  </VacancyFrame>;
}
