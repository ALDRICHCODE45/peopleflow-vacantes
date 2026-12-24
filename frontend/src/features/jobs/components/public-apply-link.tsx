"use client";
import { cn } from "@/lib/utils";

import { useId } from "react";
import Link from "next/link";
import { ArrowRightIcon, UsersIcon } from "lucide-react";
import { useIdentity } from "@/features/identity/identity-session";
import type { Identity } from "@/features/identity/model";
import { panelPathForRole } from "@/features/identity/panel-destination";
import { COMPANY_SESSION_COPY, useCompanySessionLogout } from "@/features/identity/company-session-logout";
import { applicationBadge, useApplicationForJob } from "@/features/candidate/saved/application-status";
import { savedJobsQueryClient } from "@/features/saved-vacancies/queries";
import { applicationHref } from "@/features/saved-vacancies/workspace/application-href";
import { useVacancyOwnership } from "@/features/employer-vacancies/lifecycle-ownership";
import { vacancyPipelineHref } from "@/features/employer-vacancies/model";
import { ActionStatus } from "@/components/feedback/action-status";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { vacancyApplicationHref } from "../application/application-draft";
import { useApplicationChannel } from "../application/application-channel";

type Placement = "detail" | "bar";

/**
 * Initial/SSR HTML keeps the discoverable apply URL; identity is client-only. A recruiter never gets a «Postularme» that ends
 * in 403 `wrong_role` (odd/tasks/public-board-chrome.md S2/S4): on a vacancy they can manage it becomes «Ver postulantes»; on
 * any other one, the company-session notice. While their permission read runs, the slot keeps the button's 48 px.
 */
export function PublicApplyLink({ jobId, placement = "detail" }: { jobId: string; placement?: Placement }) {
  const { status, result } = useIdentity();
  if (status !== "loading" && status !== "unauthenticated" && result?.ok && result.data.role === "recruiter") return <RecruiterApplySlot jobId={jobId} placement={placement} />;
  if (status === "ready" && result?.ok && result.data.role === "candidate") return <CandidateApplyLink key={result.data.user.id} jobId={jobId} identity={result.data} placement={placement} />;
  return <ApplyLink jobId={jobId} />;
}

function RecruiterApplySlot({ jobId, placement }: { jobId: string; placement: Placement }) {
  const ownership = useVacancyOwnership(jobId, "vacancy");
  if (ownership.status === "pending" || ownership.status === "unknown") return <Skeleton data-testid="apply-slot-pending" aria-hidden="true" className="h-12 w-full rounded-lg" />;
  if (ownership.status === "owner") return <Link href={vacancyPipelineHref(jobId)} className={buttonVariants({ className: "h-12 w-full" })}><UsersIcon aria-hidden="true" data-icon="inline-start" />Ver postulantes</Link>;
  return placement === "bar" ? <CompanySessionBar jobId={jobId} /> : <CompanySessionNotice jobId={jobId} />;
}

/** S4: one role per email, so applying needs another (candidate) account; the shared logout keeps this vacancy as the next step. */
function CompanySessionNotice({ jobId }: { jobId: string }) {
  const channel = useApplicationChannel();
  const { pending, failed, logout } = useCompanySessionLogout(vacancyApplicationHref(jobId, channel));
  const statusId = useId();
  return <div data-company-session="" className="flex flex-col gap-3">
    <h3 className="font-semibold">{COMPANY_SESSION_COPY.title}</h3>
    <p className="text-sm leading-relaxed text-muted-foreground">{COMPANY_SESSION_COPY.description}</p>
    <Button type="button" className="h-auto min-h-12 w-full whitespace-normal" disabled={pending} aria-busy={pending || undefined} aria-describedby={failed ? statusId : undefined} onClick={() => void logout()}>
      {pending && <Spinner aria-hidden="true" data-icon="inline-start" />}{COMPANY_SESSION_COPY.logout}
    </Button>
    <Link href={panelPathForRole("recruiter")} className={cn(buttonVariants({ variant: "outline", className: "min-h-11 w-full" }))}>{COMPANY_SESSION_COPY.panel}</Link>
    {failed && <ActionStatus id={statusId} tone="error" text={COMPANY_SESSION_COPY.failed} />}
  </div>;
}

/**
 * The same notice in the phone bar, in short: the full one arrived after the session and pushed the vacancy down about 150 px.
 * `data-company-session` hides the bar's pay and bookmark, which are a candidate's.
 */
function CompanySessionBar({ jobId }: { jobId: string }) {
  const channel = useApplicationChannel();
  const { pending, logout } = useCompanySessionLogout(vacancyApplicationHref(jobId, channel)); // a failure shows its own notification
  const textId = useId();
  return <div data-company-session="" className="flex items-center justify-between gap-3">
    <p id={textId} className="min-w-0 text-sm leading-5"><span className="font-medium">{COMPANY_SESSION_COPY.title}</span>{" "}<span className="block text-xs leading-4 text-muted-foreground">{COMPANY_SESSION_COPY.short}</span></p>
    <Button type="button" className="h-12 shrink-0" disabled={pending} aria-busy={pending || undefined} aria-describedby={textId} onClick={() => void logout()}>
      {pending && <Spinner aria-hidden="true" data-icon="inline-start" />}{COMPANY_SESSION_COPY.change}
    </Button>
  </div>;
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
function CandidateApplyLink({ jobId, identity, placement }: { jobId: string; identity: Identity; placement: Placement }) {
  const statusId = useId();
  const { application } = useApplicationForJob(jobId, savedJobsQueryClient(identity));
  if (!application) return <ApplyLink jobId={jobId} />;
  const badge = applicationBadge(application);
  // The bar has nothing left to ask for: the state leads, and `data-applied` hides its pay and bookmark.
  if (placement === "bar") return <div data-applied="" className="flex items-center justify-between gap-3">
    <p id={statusId} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">Ya te postulaste{" "}<Badge variant={badge.variant}>{badge.label}</Badge></p>
    <Link href={applicationHref(application.id)} aria-describedby={statusId} className={cn(buttonVariants({ variant: "outline", className: "h-12 shrink-0" }))}>Ver mi postulación</Link>
  </div>;
  // The link stays the first child so the detail split pair keeps joining it to the save control; the status sits below.
  return <>
    <Link href={applicationHref(application.id)} aria-describedby={statusId} className={buttonVariants({ className: "h-12 w-full" })}>Ver mi postulación<ArrowRightIcon aria-hidden="true" data-icon="inline-end" /></Link>
    <p id={statusId} className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">Ya te postulaste{" "}<Badge variant={badge.variant}>{badge.label}</Badge></p>
  </>;
}
