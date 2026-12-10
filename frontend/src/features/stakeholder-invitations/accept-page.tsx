"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Building2, CircleAlert, CircleCheck, Hourglass, Link2, LogIn, ShieldLock, UserRoundX } from "lucide-react";
import { StateCard } from "@/components/feedback/state-card";
import { Spinner } from "@/components/ui/spinner";
import { useCompanyMembershipState } from "@/features/employer-company/company-membership-context";
import { useIdentity } from "@/features/identity/identity-session";
import { LogoutButton } from "@/features/identity/identity-states";
import { STAKEHOLDER_HOME } from "@/features/identity/stakeholder-routes";
import { acceptStakeholderInvitationAction } from "./actions";
import { INVITATION_PATH, outcomeFor, type AcceptInvitationResult, type AcceptOutcome } from "./model";

/** «Cerrar sesión» sits under the primary action at the same width on phones and centred beside it from `sm`. */
function SignOut({ area }: { area: "candidate" | "employer" }) {
  return <div className="flex w-full justify-center [&>[data-pf-action-bar]]:w-full sm:[&>[data-pf-action-bar]]:w-auto [&_[data-pf-action-bar-actions]]:w-full sm:[&_[data-pf-action-bar-actions]]:w-auto">
    <LogoutButton area={area} />
  </div>;
}

function NoSession({ token }: { token: string }) {
  // The token rides only in the login callback; the employer login accepts this same-site path (§1.3).
  const login = `/empresa/login?callbackUrl=${encodeURIComponent(`${INVITATION_PATH}/${token}`)}`;
  // The role is unknown until the API accepts the token (S6c), so this copy names none.
  return <StateCard icon={LogIn} tone="info" title="Te invitaron a unirte a una empresa en PeopleFlow"
    description="Inicia sesión o crea una cuenta de empresa para aceptar. Al terminar volverás aquí y la invitación se confirmará sola."
    primaryAction={{ label: "Iniciar sesión", href: login }} />;
}

/** How long the joined outcome waits for the membership read before it offers a retry instead of a spinner. */
export const MEMBERSHIP_WAIT_MS = 8000;
const waitAtMost = (work: Promise<void> | undefined) => !work ? Promise.resolve() : new Promise<void>(done => {
  const timer = setTimeout(done, MEMBERSHIP_WAIT_MS);
  void work.finally(() => { clearTimeout(timer); done(); });
});

function Confirming() {
  return <StateCard icon={Hourglass} tone="info" title="Confirmando tu invitación…" description="Esto tarda unos segundos." role="status">
    <Spinner aria-hidden="true" />
  </StateCard>;
}

/**
 * `/empresa/invitacion/[token]`: accepts on the server (a Server Action posts the token in the body), then replaces the
 * URL with a token-free outcome. Only a retryable failure keeps the token, so «Reintentar» can resend it; the API makes
 * a same-user replay a no-op (200, nothing written).
 */
export function AcceptInvitationPage({ token }: { token: string }) {
  const identity = useIdentity();
  const router = useRouter();
  const membership = useCompanyMembershipState();
  const [attempt, setAttempt] = React.useState(0);
  const [result, setResult] = React.useState<{ attempt: number; value: AcceptInvitationResult } | null>(null);
  const signedIn = identity.status === "ready";
  // The router and the membership reload are read through a ref: the accept runs once per attempt, never again
  // because one of them changed identity (a reload re-renders this page).
  const latest = React.useRef({ router, membership });
  React.useEffect(() => { latest.current = { router, membership }; });
  React.useEffect(() => {
    if (!signedIn) return;
    let active = true;
    void acceptStakeholderInvitationAction(token)
      .catch((): AcceptInvitationResult => ({ ok: false, reason: "no_response", reference: {} }))
      .then(async value => {
        if (!active) return;
        setResult({ attempt, value });
        const outcome = outcomeFor(value);
        if (!outcome) return;
        // The new membership is read before leaving: a Server Action still in flight when the router navigates was
        // never answered in the browser, which left the joined outcome waiting forever (bounded here all the same).
        if (value.ok) await waitAtMost(latest.current.membership?.reload());
        if (active) latest.current.router.replace(`${INVITATION_PATH}?estado=${outcome}`);
      });
    return () => { active = false; };
  }, [signedIn, token, attempt]);
  const current = result?.attempt === attempt ? result.value : null;
  if (identity.status === "unauthenticated" || (current && !current.ok && current.reason === "unauthenticated" && !outcomeFor(current))) return <NoSession token={token} />;
  if (!current || outcomeFor(current)) return <Confirming />;
  return <StateCard icon={CircleAlert} tone="error" title="No pudimos confirmar tu invitación"
    description="No se completó nada todavía. Puedes reintentar sin riesgo."
    primaryAction={{ label: "Reintentar", onClick: () => setAttempt(value => value + 1) }} />;
}

/** Token-free `/empresa/invitacion?estado=…`: what happened, from the invitee's side (artboard 04). */
export function AcceptOutcomePage({ outcome }: { outcome: AcceptOutcome | null }) {
  const membership = useCompanyMembershipState();
  const state = membership?.state;
  const pending = outcome === "unido" && !!membership && membership.userId !== null && state === null;
  // A read that never answers ends in a retry, never in an endless spinner; each new read restarts the wait.
  const [slow, setSlow] = React.useState(false);
  React.useEffect(() => {
    if (!pending) return;
    setSlow(false);
    const timer = setTimeout(() => setSlow(true), MEMBERSHIP_WAIT_MS);
    return () => clearTimeout(timer);
  }, [pending, membership?.reload]);
  if (outcome === "unido") {
    // The query string proves nothing: the welcome shows only when the membership really is a stakeholder or a recruiter.
    if (pending && slow) return <StateCard icon={CircleAlert} tone="error" title="No pudimos confirmar tu acceso"
      description="Si ya aceptaste la invitación, reintentar no repite nada."
      primaryAction={{ label: "Reintentar", onClick: () => { setSlow(false); void membership?.reload(); } }} />;
    if (pending) return <Confirming />;
    if (state?.kind === "exists" && state.role === "stakeholder") return <StateCard icon={CircleCheck} tone="info" title={`Te uniste a ${state.company.name}`}
      description="Ves Métricas y los documentos de las vacantes (solo lectura). Puedes ver nombres de candidatos en el detalle; cada consulta queda registrada."
      primaryAction={{ label: "Ver métricas", href: STAKEHOLDER_HOME }} />;
    // S6d: a recruiter starts with no assigned vacancies, so the dashboard explains the rest.
    if (state?.kind === "exists" && state.role === "recruiter") return <StateCard icon={CircleCheck} tone="info" title={`Te uniste a ${state.company.name}`}
      description="Tu acceso está listo; verás las vacantes cuando te asignen a una."
      primaryAction={{ label: "Ir al dashboard", href: "/empresa/dashboard" }} />;
  }
  if (outcome === "invalida") return <StateCard icon={Hourglass} tone="empty" title="Este enlace ya no es válido"
    description="Puede haber vencido, haberse revocado o ya se usó. Pide a quien te invitó un enlace nuevo."
    primaryAction={{ label: "Ir al inicio", href: "/" }} />;
  if (outcome === "cuenta-candidato") return <StateCard icon={ShieldLock} tone="forbidden" title="Este enlace es para cuentas de empresa"
    description="Entraste con una cuenta de candidato. Cierra sesión, entra con una cuenta de empresa (o crea una) y vuelve a abrir el enlace que te enviaron.">
    <SignOut area="candidate" />
  </StateCard>;
  if (outcome === "ya-miembro") return <StateCard icon={Building2} tone="info" title="Ya perteneces a una empresa"
    description="Tu cuenta ya es parte de otra empresa y solo puede pertenecer a una. Para aceptar esta invitación, usa otra cuenta de empresa."
    primaryAction={{ label: "Ir a mi empresa", href: "/empresa/dashboard" }}>
    <SignOut area="employer" />
  </StateCard>;
  if (outcome === "cuenta-no-lista") return <StateCard icon={UserRoundX} tone="forbidden" title="Tu cuenta todavía no está lista para PeopleFlow"
    description="Cierra sesión e inténtalo más tarde o contacta a soporte.">
    <SignOut area="employer" />
  </StateCard>;
  return <StateCard icon={Link2} tone="empty" title="Abre tu enlace de invitación"
    description="Para unirte a una empresa necesitas el enlace que te envió la persona dueña de la cuenta."
    primaryAction={{ label: "Ir al inicio", href: "/" }} />;
}
