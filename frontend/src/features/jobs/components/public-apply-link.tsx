"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon, UsersIcon } from "lucide-react";
import { useIdentity } from "@/features/identity/identity-session";
import type { Identity } from "@/features/identity/model";
import { panelPathForRole } from "@/features/identity/panel-destination";
import { candidateAuthHref } from "@/features/identity/return-to";
import { applicationBadge, useApplicationForJob } from "@/features/candidate/saved/application-status";
import { savedJobsQueryClient } from "@/features/saved-vacancies/queries";
import { applicationHref } from "@/features/saved-vacancies/workspace/application-href";
import { useVacancyOwnership } from "@/features/employer-vacancies/lifecycle-ownership";
import { vacancyPipelineHref } from "@/features/employer-vacancies/model";
import { ActionStatus } from "@/components/feedback/action-status";
import { notifyActionResult } from "@/components/feedback/notify";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { signOutWithAudit } from "@/lib/audit/sign-out";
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
  if (status === "ready" && result?.ok && result.data.role === "candidate") return <CandidateApplyLink key={result.data.user.id} jobId={jobId} identity={result.data} />;
  return <ApplyLink jobId={jobId} />;
}

/** The phone bar only exists where it has a verb to carry: for a recruiter on another company's vacancy the side card
    (right under the title on phones) already holds the full company-session notice. */
export function PublicApplyBarGate({ jobId, children }: { jobId: string; children: ReactNode }) {
  const ownership = useVacancyOwnership(jobId, "vacancy");
  return ownership.status === "none" && ownership.recruiter ? null : <>{children}</>;
}

function RecruiterApplySlot({ jobId, placement }: { jobId: string; placement: Placement }) {
  const ownership = useVacancyOwnership(jobId, "vacancy");
  if (ownership.status === "pending" || ownership.status === "unknown") return <Skeleton data-testid="apply-slot-pending" aria-hidden="true" className="h-12 w-full rounded-2xl" />;
  if (ownership.status === "owner") return <Link href={vacancyPipelineHref(jobId)} className={buttonVariants({ className: "h-12 w-full" })}><UsersIcon aria-hidden="true" data-icon="inline-start" />Ver postulantes</Link>;
  return placement === "bar" ? null : <CompanySessionNotice jobId={jobId} />;
}

/** S4: one role per email, so applying needs another (candidate) account; the logout keeps this vacancy as the next step. */
function CompanySessionNotice({ jobId }: { jobId: string }) {
  const channel = useApplicationChannel();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const lock = useRef(false);
  const statusId = useId();
  async function switchAccount() {
    if (lock.current) return;
    lock.current = true; setPending(true); setFailed(false);
    try { await signOutWithAudit(candidateAuthHref("login", vacancyApplicationHref(jobId, channel))); }
    catch {
      setFailed(true);
      notifyActionResult({ key: "company-session-logout", type: "error", title: "No pudimos cerrar la sesión", description: "Tu sesión de empresa sigue activa. Vuelve a intentarlo.", reference: { at: new Date().toISOString() } });
    } finally { lock.current = false; setPending(false); }
  }
  return <div data-company-session="" className="flex flex-col gap-3">
    <h3 className="font-semibold">Tu sesión es de empresa</h3>
    <p className="text-sm leading-relaxed text-muted-foreground">Para postularte necesitas una cuenta de candidato con otro correo. Una cuenta de empresa no puede postularse a vacantes.</p>
    <Button type="button" className="h-auto min-h-12 w-full whitespace-normal" disabled={pending} aria-busy={pending || undefined} aria-describedby={failed ? statusId : undefined} onClick={() => void switchAccount()}>
      {pending && <Spinner aria-hidden="true" data-icon="inline-start" />}Cerrar sesión y postularme como candidato
    </Button>
    <Link href={panelPathForRole("recruiter")} className={buttonVariants({ variant: "outline", className: "min-h-11 w-full" })}>Ir a mi panel de empresa</Link>
    {failed && <ActionStatus id={statusId} tone="error" text="No se cerró la sesión. Intenta nuevamente." />}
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
