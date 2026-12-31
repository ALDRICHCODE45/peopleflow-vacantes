"use client";

import { useEffect, useState, type ReactNode } from "react";
import { loadDraftPipelineAction, type DraftPipelineActionResult } from "@/features/jobs/drafts/pipeline/actions";
import { loadDraftDeliveryAction, type DraftDeliveryActionResult } from "@/features/jobs/drafts/pipeline/delivery-actions";
import { loadDraftManagementAction, type DraftManagementActionResult } from "@/features/jobs/drafts/pipeline/management-actions";
import { DraftEditErrorState } from "@/features/jobs/drafts/reopen/error-state";
import { pipelineLoadReason } from "../vacancy-config/load-reason";
import { SectionHead } from "../vacancy-config/section-head";
import { CommitmentPage } from "./commitment-page";
import { CommitmentSkeleton } from "./skeleton";
import { together } from "@/lib/reads/together";

const lost = { ok: false, reason: "no_response", reference: {} } as const;

/** «Entrega y plazas» with what the vacancy has, and what is not saved beside its title. */
export function VacancyCommitmentModule({ draftId }: { draftId: string }) {
  const head = (actions: ReactNode) => <SectionHead title="Entrega y plazas" description="A qué te comprometiste y para cuándo." backHref={`/empresa/vacantes/${draftId}/configuracion`} actions={actions} />;
  const [attempt, setAttempt] = useState(0), [loaded, setLoaded] = useState<{ id: string; pipeline: DraftPipelineActionResult; delivery: DraftDeliveryActionResult; management: DraftManagementActionResult } | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([together(loadDraftPipelineAction, draftId).catch((): DraftPipelineActionResult => lost), together(loadDraftDeliveryAction, draftId).catch((): DraftDeliveryActionResult => lost), together(loadDraftManagementAction, draftId).catch((): DraftManagementActionResult => lost)])
      .then(([pipeline, delivery, management]) => { if (live) setLoaded({ id: draftId, pipeline, delivery, management }); });
    return () => { live = false; };
  }, [draftId, attempt]);
  if (loaded?.id !== draftId) return <>{head(null)}<CommitmentSkeleton /></>;
  const { pipeline, delivery, management } = loaded, failed = [pipeline, delivery, management].find(result => !result.ok);
  if (!pipeline.ok || !delivery.ok || !management.ok) return <>{head(null)}<DraftEditErrorState reason={pipelineLoadReason(failed && !failed.ok ? failed.reason : "")} onRetry={() => { setLoaded(null); setAttempt(count => count + 1); }} /></>;
  return <CommitmentPage key={draftId} draftId={draftId} head={head} stages={pipeline.pipeline.stages} lifecycle={pipeline.pipeline.lifecycle} delivery={delivery.delivery} deliveryEtag={delivery.etag} management={management.management} managementEtag={management.etag} />;
}
