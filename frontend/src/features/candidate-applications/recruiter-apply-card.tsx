"use client";
import * as React from "react";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { notifyActionResult } from "@/components/feedback/notify";
import { StateCard } from "@/components/feedback/state-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { forgetCandidateReturn, rememberCandidateReturn } from "@/features/identity/pending-return";
import { signOutWithAudit } from "@/lib/audit/sign-out";

/**
 * S4 inside /postular: a company session cannot apply (one role per email, 403 `wrong_role`). «Cerrar sesión y
 * postularme como candidato» signs out through the candidate logout and carries `applyHref` (validated) to the
 * candidate login, which puts it back in its URL; a failed logout carries nothing.
 */
export function RecruiterApplyCard({ applyHref }: { applyHref: string }) {
  const statusId = React.useId();
  const [pending, setPending] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  async function logout() {
    if (pending) return;
    setPending(true); setFailed(false);
    rememberCandidateReturn(applyHref);
    try { await signOutWithAudit("/api/auth/cognito/logout?to=candidato"); }
    catch {
      forgetCandidateReturn();
      setFailed(true);
      notifyActionResult({ key: "identity-logout", type: "error", title: "No pudimos cerrar la sesión", description: "Tu sesión puede seguir activa. Vuelve a intentarlo.", reference: { at: new Date().toISOString() } });
    } finally { setPending(false); }
  }
  return <StateCard icon={Building2} tone="forbidden" title="Tu sesión es de empresa"
    description="Para postularte necesitas una cuenta de candidato con otro correo. Una cuenta de empresa no puede postularse a vacantes.">
    <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center" aria-busy={pending}>
      <Button type="button" className="min-h-11 w-full sm:min-h-10 sm:w-auto" disabled={pending} aria-describedby={failed ? statusId : undefined} onClick={() => void logout()}>{pending && <Spinner aria-hidden="true" data-icon="inline-start" />}Cerrar sesión y postularme como candidato</Button>
      <Link href="/empresa/dashboard" className={buttonVariants({ variant: "outline", className: "min-h-11 w-full sm:min-h-10 sm:w-auto" })}>Ir a mi panel de empresa</Link>
    </div>
    {failed && <ActionStatus id={statusId} tone="error" text="No se cerró la sesión. Intenta nuevamente." />}
  </StateCard>;
}
