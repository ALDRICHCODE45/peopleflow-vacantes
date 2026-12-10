import type { Metadata } from "next";
import { Suspense } from "react";

import { LoginScreen } from "@/components/auth/LoginScreen";
import { EmployerAuthControls } from "@/components/auth/EmployerAuthControls";
import { callbackFromSearchParams } from "@/components/auth/sign-in/return-path";
import { resolveSocialProviders } from "@/lib/auth/social";

export const metadata: Metadata = {
  title: "Ingreso empresas",
  robots: { index: false, follow: false },
};

// Social flags are read per request (never frozen at build); an invalid value hides the buttons only.
export const dynamic = "force-dynamic";

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

// Credentials are entered in this PeopleFlow screen and sent only to our own
// server (NextAuth credentials provider → Cognito USER_PASSWORD_AUTH).
// The sign-up link keeps a validated return path (an invitation, S6f); the controls validate it again on their own.
export default async function EmployerLoginPage({ searchParams }: PageProps) {
  const callbackUrl = await callbackFromSearchParams(searchParams);
  return <LoginScreen variant="employer" callbackUrl={callbackUrl} authControls={
    <Suspense fallback={<p role="status" className="mt-8 text-sm text-muted-foreground">Cargando acceso…</p>}>
      <EmployerAuthControls socialProviders={resolveSocialProviders()} />
    </Suspense>
  } />;
}
