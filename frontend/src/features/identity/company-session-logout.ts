"use client";

import * as React from "react";
import { notifyActionResult } from "@/components/feedback/notify";
import { signOutWithAudit } from "@/lib/audit/sign-out";
import { forgetCandidateReturn, rememberCandidateReturn } from "./pending-return";
import { clearRoleHint } from "./role-hint";

/** S4 copy, shared by the vacancy detail's side card and /postular (odd/tasks/public-board-chrome.md S4). */
export const COMPANY_SESSION_COPY = {
  title: "Tu sesión es de empresa",
  description: "Para postularte necesitas una cuenta de candidato con otro correo. Una cuenta de empresa no puede postularse a vacantes.",
  logout: "Cerrar sesión y postularme como candidato",
  short: "Para postularte usa una cuenta de candidato.",
  change: "Cambiar de cuenta",
  panel: "Ir a mi panel de empresa",
  failed: "No se cerró la sesión. Intenta nuevamente.",
} as const;

/** The candidate logout route: it also ends the hosted Cognito (Google) session and lands on `/candidato/login`. */
export const CANDIDATE_LOGOUT_URL = "/api/auth/cognito/logout?to=candidato";

/**
 * «Cerrar sesión y postularme como candidato»: one role per email, so applying needs a candidate account. The logout goes
 * through the Cognito logout (never straight to the login, which would leave a hosted session alive) and carries `applyHref`
 * (validated) to the candidate login, which puts it back as its `next`. A failed logout carries nothing and says so.
 */
export function useCompanySessionLogout(applyHref: string) {
  const [pending, setPending] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const lock = React.useRef(false);
  const logout = React.useCallback(async () => {
    if (lock.current) return;
    lock.current = true; setPending(true); setFailed(false);
    rememberCandidateReturn(applyHref);
    // The layout-only role hint leaves with the session (role-hint.ts); after a failed logout the next page load writes it again.
    clearRoleHint();
    try { await signOutWithAudit(CANDIDATE_LOGOUT_URL); }
    catch {
      forgetCandidateReturn();
      setFailed(true);
      notifyActionResult({ key: "company-session-logout", type: "error", title: "No pudimos cerrar la sesión", description: "Tu sesión de empresa sigue activa. Vuelve a intentarlo.", reference: { at: new Date().toISOString() } });
    } finally { lock.current = false; setPending(false); }
  }, [applyHref]);
  return { pending, failed, logout };
}
