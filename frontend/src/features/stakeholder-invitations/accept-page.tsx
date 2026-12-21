"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Building2, CircleAlert, CircleCheck, Hourglass, Link2, LogIn, ShieldLock, UserRound, UserRoundX } from "lucide-react";
import { StateCard } from "@/components/feedback/state-card";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useCompanyMembershipState } from "@/features/employer-company/company-membership-context";
import { useIdentity } from "@/features/identity/identity-session";
import { LogoutButton } from "@/features/identity/identity-states";
import { normalizedName, validName } from "@/features/identity/model";
import { STAKEHOLDER_HOME } from "@/features/identity/stakeholder-routes";
import { acceptInvitationAsNewEmployerAction, acceptStakeholderInvitationAction } from "./actions";
import { INVITATION_PATH, outcomeFor, type AcceptInvitationResult, type AcceptOutcome } from "./model";
import { MARKETING_SITE_URL } from "@/lib/marketing-site";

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

const FULL_NAME_ERROR = "Escribe un nombre de 2 a 120 caracteres.";
/** The name rule of the employer account, or `null` when the value breaks it. */
const usableName = (value: string | null | undefined): string | null => {
  const name = normalizedName(value ?? "");
  return validName(name) ? name : null;
};

/** S6f: the employer account the invitation creates needs a full name, and the session has none that fits the rule. */
function NameStep({ onSubmit }: { onSubmit: (name: string) => void }) {
  const id = React.useId();
  const [value, setValue] = React.useState("");
  const [invalid, setInvalid] = React.useState(false);
  const field = React.useRef<HTMLInputElement>(null);
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = usableName(value);
    if (!name) { setInvalid(true); field.current?.focus(); return; }
    onSubmit(name);
  }
  return <StateCard icon={UserRound} tone="info" title="Antes de unirte, escribe tu nombre"
    description="Así te verán las personas de la empresa que te invitó.">
    <form noValidate onSubmit={submit} className="flex w-full flex-col gap-4 text-left">
      <Field data-invalid={invalid}>
        <FieldLabel htmlFor={id}>Nombre completo</FieldLabel>
        {/* HTML counts UTF-16 units; the shared rule enforces 2–120 code points. */}
        <Input ref={field} id={id} name="name" autoComplete="name" maxLength={240} value={value}
          onChange={event => { setValue(event.target.value); setInvalid(false); }}
          aria-required="true" aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : undefined} />
        {invalid && <FieldError id={`${id}-error`}>{FULL_NAME_ERROR}</FieldError>}
      </Field>
      <Button type="submit" className="h-auto min-h-10 w-full sm:w-auto sm:self-center">Aceptar invitación</Button>
    </form>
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
  // The identity is read through it too: refreshing it after the account is created must not accept again.
  const latest = React.useRef({ router, membership, identity });
  React.useEffect(() => { latest.current = { router, membership, identity }; });
  /** The name typed in the name step (S6f), sent with the next attempt. */
  const typedName = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!signedIn) return;
    let active = true;
    const current = latest.current.identity;
    // S6f: no account yet (back from signing up through this link): create the employer account, then accept. Never
    // through the company step.
    const newcomer = current.result?.ok === true && current.result.data.role === null;
    const name = newcomer ? typedName.current ?? usableName(current.name) : null;
    if (newcomer && !name) {
      setResult({ attempt, value: { ok: false, reason: "invalid_name", reference: {} } });
      return;
    }
    void (name ? acceptInvitationAsNewEmployerAction(token, name) : acceptStakeholderInvitationAction(token))
      .catch((): AcceptInvitationResult => ({ ok: false, reason: "no_response", reference: {} }))
      .then(async value => {
        if (!active) return;
        setResult({ attempt, value });
        const outcome = outcomeFor(value);
        if (!outcome) return;
        // The new membership is read before leaving: a Server Action still in flight when the router navigates was
        // never answered in the browser, which left the joined outcome waiting forever (bounded here all the same).
        if (value.ok) await waitAtMost(latest.current.membership?.reload());
        if (!active) return;
        if (value.ok && value.account) latest.current.identity.update(value.account);
        latest.current.router.replace(`${INVITATION_PATH}?estado=${outcome}`);
      });
    return () => { active = false; };
  }, [signedIn, token, attempt]);
  const current = result?.attempt === attempt ? result.value : null;
  if (identity.status === "unauthenticated" || (current && !current.ok && current.reason === "unauthenticated" && !outcomeFor(current))) return <NoSession token={token} />;
  if (current && !current.ok && current.reason === "invalid_name") return <NameStep onSubmit={name => { typedName.current = name; setAttempt(value => value + 1); }} />;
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
    primaryAction={{ label: "Ir al inicio", href: MARKETING_SITE_URL }} />;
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
    primaryAction={{ label: "Ir al inicio", href: MARKETING_SITE_URL }} />;
}
