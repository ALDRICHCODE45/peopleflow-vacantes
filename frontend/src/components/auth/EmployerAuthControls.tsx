"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { SessionProvider, useSession } from "next-auth/react";
import { signOutWithAudit } from "@/lib/audit/sign-out";
import type { SocialProvider } from "@/lib/auth/social";

import { Button } from "../ui/button";
import { signInNotice } from "./sign-in/notice";
import { employerReturnPath } from "./sign-in/return-path";
import { SignInForm } from "./sign-in/SignInForm";
import { useSessionRole } from "./use-session-role";

// Identity here is not proof of company membership or API authorization.
function EmployerSignIn({ socialProviders }: { socialProviders: readonly SocialProvider[] }) {
  const { data: session, status } = useSession();
  const params = useSearchParams();
  const [pending, setPending] = React.useState(false);
  const [logoutError, setLogoutError] = React.useState<string | null>(null);
  const expired = Boolean((session as { error?: string } | null)?.error);
  const authenticated = status === "authenticated" && !expired;
  const role = useSessionRole(authenticated);
  // Where the area guard or an invitation link sent us from; anything unsafe falls back to the dashboard.
  const returnPath = employerReturnPath(params.get("callbackUrl"));

  async function logout() {
    if (pending) return;
    setLogoutError(null);
    setPending(true);
    try {
      // NextAuth posts its CSRF-protected sign-out before navigating to our
      // same-origin endpoint, which ends the session by its kind (logout.ts).
      await signOutWithAudit("/api/auth/cognito/logout");
    } catch {
      setLogoutError("No pudimos cerrar la sesión. Inténtalo de nuevo.");
    } finally {
      setPending(false);
    }
  }

  const logoutButton = (
    <Button type="button" variant="outline" onClick={logout} disabled={pending}
      className="h-12 w-full text-[15px]">
      Cerrar sesión
    </Button>
  );

  if (!authenticated) {
    return (
      <>
        <SignInForm
          audience="employer"
          callbackUrl={returnPath}
          socialProviders={socialProviders}
          notice={signInNotice(expired, params)}
          disabled={status === "loading"}
        />
        {/* An expired session still holds a cookie: let the person clear it (baseline behavior). */}
        {expired && (
          <div className="mt-3 flex flex-col gap-3" aria-busy={pending}>
            {logoutError && <p role="alert" className="text-sm text-destructive">{logoutError}</p>}
            {logoutButton}
          </div>
        )}
      </>
    );
  }

  const logoutAlert = logoutError && <p role="alert" className="text-sm text-destructive">{logoutError}</p>;

  // Neutral while the role loads: no panel link that may belong to the other audience.
  if (role === "loading") {
    return (
      <div className="mt-8 flex flex-col gap-5">
        <p role="status" className="text-sm text-muted-foreground">Comprobando tu sesión…</p>
      </div>
    );
  }

  // A candidate session cannot use the company panel: sign out first, landing back here.
  if (role === "candidate") {
    return (
      <div className="mt-8 flex flex-col gap-5" aria-busy={pending}>
        {logoutAlert}
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold text-foreground">Tu sesión es de candidato</h2>
          <p className="text-sm text-muted-foreground">Para entrar con una cuenta de empresa, primero cierra sesión.</p>
        </div>
        <Button type="button" onClick={logout} disabled={pending} className="h-12 w-full text-[15px] font-semibold">
          Cerrar sesión y entrar como empresa
        </Button>
        <Button nativeButton={false} role="link" variant="outline" render={<Link href="/candidato/dashboard" />}
          className="h-12 w-full text-[15px]">
          Ir a mi panel de candidato
        </Button>
      </div>
    );
  }

  // Recruiter, no role or a failed lookup. A stale callback error in the URL is ignored once signed in; a safe
  // return path (an invitation, S6f) is still honoured.
  return (
    <div className="mt-8 flex flex-col gap-5" aria-busy={pending}>
      {logoutAlert}
      <p role="status" className="text-sm text-muted-foreground">Sesión iniciada.</p>
      <Button nativeButton={false} role="link" render={<Link href={returnPath} />}
        className="h-12 w-full text-[15px] font-semibold">
        Ir a mi panel
      </Button>
      {logoutButton}
    </div>
  );
}

export function EmployerAuthControls({ socialProviders = [] }: { socialProviders?: readonly SocialProvider[] }) {
  return (
    <SessionProvider refetchInterval={60} refetchOnWindowFocus>
      <EmployerSignIn socialProviders={socialProviders} />
    </SessionProvider>
  );
}
