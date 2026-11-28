"use client";

import { useId } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { useIdentity } from "@/features/identity/identity-session";
import type { Identity } from "@/features/identity/model";
import { applicationBadge, useApplicationForJob } from "@/features/candidate/saved/application-status";
import { savedJobsQueryClient } from "@/features/saved-vacancies/queries";
import { applicationHref } from "@/features/saved-vacancies/workspace/application-href";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { vacancyApplicationHref } from "../application/application-draft";
import { useApplicationChannel } from "../application/application-channel";

/** Initial/SSR HTML keeps the discoverable apply URL; identity is client-only. */
export function PublicApplyLink({ jobId }: { jobId: string }) {
  const { status, result } = useIdentity();
  if (status !== "loading" && status !== "unauthenticated" && result?.ok && result.data.role === "recruiter") return <div className="flex flex-col gap-3">
    <p className="text-sm text-muted-foreground">Las postulaciones son para cuentas de candidato</p>
    <Link href="/empresa/dashboard" className={buttonVariants({ className: "min-h-10" })}>Ir a mi panel</Link>
  </div>;
  if (status === "ready" && result?.ok && result.data.role === "candidate") return <CandidateApplyLink key={result.data.user.id} jobId={jobId} identity={result.data} />;
  return <ApplyLink jobId={jobId} />;
}

function ApplyLink({ jobId }: { jobId: string }) {
  // The route resolves ?origen on the server; only this link forwards it to the application step.
  const channel = useApplicationChannel();
  return <Link href={vacancyApplicationHref(jobId, channel)} className={buttonVariants({ className: "h-12 w-full" })}>Postularme<ArrowRightIcon aria-hidden="true" data-icon="inline-end" /></Link>;
}

/**
 * User (L1): an applied candidate still saw «Postularme». While the lookup runs, or if it fails, the server-rendered
 * «Postularme» stays (no skeleton swap for the common not-applied case); /postular pre-checks before step 1 and the
 * 409 at submit remains the final guard.
 */
function CandidateApplyLink({ jobId, identity }: { jobId: string; identity: Identity }) {
  const statusId = useId();
  const { application } = useApplicationForJob(jobId, savedJobsQueryClient(identity));
  if (!application) return <ApplyLink jobId={jobId} />;
  const badge = applicationBadge(application);
  // The link stays the first child so the detail split pair keeps joining it to the save control; the status sits below.
  return <>
    <Link href={applicationHref(application.id)} aria-describedby={statusId} className={buttonVariants({ className: "h-12 w-full" })}>Ver mi postulación<ArrowRightIcon aria-hidden="true" data-icon="inline-end" /></Link>
    <p id={statusId} className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">Ya te postulaste{" "}<Badge variant={badge.variant}>{badge.label}</Badge></p>
  </>;
}
