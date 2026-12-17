"use client";
import { cn } from "@/lib/utils";
import * as React from "react";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { StateCard } from "@/components/feedback/state-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { COMPANY_SESSION_COPY, useCompanySessionLogout } from "@/features/identity/company-session-logout";
import { panelPathForRole } from "@/features/identity/panel-destination";

/**
 * S4 inside /postular: a company session cannot apply (one role per email, 403 `wrong_role`). Same logout and copy as the
 * vacancy detail (`useCompanySessionLogout`): through the candidate Cognito logout, carrying `applyHref` to the login.
 */
export function RecruiterApplyCard({ applyHref }: { applyHref: string }) {
  const statusId = React.useId();
  const { pending, failed, logout } = useCompanySessionLogout(applyHref);
  return <StateCard icon={Building2} tone="forbidden" title={COMPANY_SESSION_COPY.title} description={COMPANY_SESSION_COPY.description}>
    <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center" aria-busy={pending}>
      <Button type="button" className="min-h-11 w-full sm:min-h-10 sm:w-auto" disabled={pending} aria-describedby={failed ? statusId : undefined} onClick={() => void logout()}>{pending && <Spinner aria-hidden="true" data-icon="inline-start" />}{COMPANY_SESSION_COPY.logout}</Button>
      <Link href={panelPathForRole("recruiter")} className={cn(buttonVariants({ variant: "outline", className: "min-h-11 w-full sm:min-h-10 sm:w-auto" }))}>{COMPANY_SESSION_COPY.panel}</Link>
    </div>
    {failed && <ActionStatus id={statusId} tone="error" text={COMPANY_SESSION_COPY.failed} />}
  </StateCard>;
}
