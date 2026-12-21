"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { SessionProvider, useSession } from "next-auth/react";
import { signOutWithAudit } from "@/lib/audit/sign-out";
import { forgetCandidateReturn, rememberCandidateReturn, takeCandidateReturn } from "@/features/identity/pending-return";
import { candidateAuthHref, safeReturnTo } from "@/features/identity/return-to";
import type { SocialProvider } from "@/lib/auth/social";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ActionStatus, ActionStatusSlot } from "@/components/feedback/action-status";
import { notifyActionResult } from "@/components/feedback/notify";
import { signInNotice } from "./sign-in/notice";
import { SignInForm } from "./sign-in/SignInForm";
import { useSessionRole } from "./use-session-role";

/**
 * Candidate «Ingresar»: every sign-in (password or social) lands on
 * /candidato/ingresar, which checks or creates the candidate account and then
 * follows the validated `next`. Sign-up is the PeopleFlow route linked by the
 * login shell (A4.4); the hosted Cognito sign-up is gone. The same `next` (the
 * vacancy behind «Postularme», S5) rides on recovery and the verify handoff,
 * and across a recruiter's «Cerrar sesión y entrar como candidato» (the logout
 * route only knows the bare login, so it waits in session storage and comes
 * back into this URL once).
 */
function CandidateSignIn({ socialProviders }: { socialProviders: readonly SocialProvider[] }) {
  const { data: session, status } = useSession();
  const params = useSearchParams();
  const router = useRouter();
  const next = safeReturnTo(params.get("next"));
  const callbackUrl = candidateAuthHref("ingresar", next);
  const statusId = React.useId();
  const [pending, setPending] = React.useState(false);
  const lock = React.useRef(false);
  const [logoutError, setLogoutError] = React.useState<string | null>(null);
  const expired = Boolean(session?.error);
  const authenticated = status === "authenticated" && !expired;
  const role = useSessionRole(authenticated);

  // Back from a logout that carried a `next`: put it in the URL once, on arrival (a `next` already there wins). Only
  // on arrival: a later render must never consume what this screen's own logout is about to carry.
  const arrived = React.useRef(false);
  React.useEffect(() => {
    if (arrived.current) return;
    arrived.current = true;
    const carried = takeCandidateReturn();
    if (carried && !params.get("next")) router.replace(candidateAuthHref("login", carried));
  }, [params, router]);

  async function logout() {
    if (lock.current) return;
    lock.current = true; setPending(true); setLogoutError(null);
    rememberCandidateReturn(next);
    try {
      await signOutWithAudit("/api/auth/cognito/logout?to=candidato");
    } catch {
      forgetCandidateReturn();
      const message = "No pudimos cerrar la sesión. Inténtalo de nuevo.";
      setLogoutError(message);
      notifyActionResult({ key: "candidate-login", type: "error", title: "No pudimos cerrar la sesión", description: message, reference: { at: new Date().toISOString() } });
    } finally { lock.current = false; setPending(false); }
  }

  const logoutStatus = <ActionStatusSlot>{logoutError && <ActionStatus id={statusId} tone="error" text={logoutError} />}</ActionStatusSlot>;
  const logoutControls = <>
    <Button type="button" variant="outline" className="h-12 w-full text-[15px]" aria-describedby={logoutError ? statusId : undefined} disabled={pending} onClick={() => void logout()}>{pending && <Spinner aria-hidden="true" />}Cerrar sesión</Button>
    {logoutStatus}
  </>;
  if (!authenticated) {
    return <>
      <SignInForm audience="candidate" callbackUrl={callbackUrl} returnTo={next} socialProviders={socialProviders} notice={signInNotice(expired, params)} disabled={status === "loading"} />
      {/* An expired session still holds a cookie: let the person clear it (baseline behavior). */}
      {expired && <div className="mt-3 flex flex-col gap-3" aria-busy={pending}>{logoutControls}</div>}
    </>;
  }
  // Neutral while the role loads: no account link that may belong to the other audience.
  if (role === "loading") {
    return <div className="mt-8 flex flex-col gap-5"><p role="status" className="text-sm text-muted-foreground">Comprobando tu sesión…</p></div>;
  }
  // A recruiter session cannot use the candidate account: sign out first, landing back here.
  if (role === "recruiter") {
    return <div className="mt-8 flex flex-col gap-5" aria-busy={pending}>
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-foreground">Tu sesión es de empresa</h2>
        <p className="text-sm text-muted-foreground">Para entrar con una cuenta de candidato, primero cierra sesión.</p>
      </div>
      <Button type="button" className="h-12 w-full text-[15px] font-semibold" aria-describedby={logoutError ? statusId : undefined} disabled={pending} onClick={() => void logout()}>{pending && <Spinner aria-hidden="true" />}Cerrar sesión y entrar como candidato</Button>
      <Button nativeButton={false} role="link" variant="outline" render={<Link href="/empresa/dashboard" />} className="h-12 w-full text-[15px]">Ir a mi panel de empresa</Button>
      {/* The status slot reserves its height: keep it last so it never splits the two actions. */}
      {logoutStatus}
    </div>;
  }
  // Candidate, no role or a failed lookup keep today's signed-in exit.
  return <div className="mt-8 flex flex-col gap-5" aria-busy={pending}>
    <Button nativeButton={false} role="link" render={<Link href={callbackUrl} />} className="h-12 w-full text-[15px] font-semibold">Ir a mi cuenta</Button>
    {logoutControls}
  </div>;
}

export function CandidateAuthControls({ socialProviders = [] }: { socialProviders?: readonly SocialProvider[] }) {
  return <SessionProvider refetchInterval={60} refetchOnWindowFocus><CandidateSignIn socialProviders={socialProviders} /></SessionProvider>;
}
