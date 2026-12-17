import type { Metadata } from "next";
import { Suspense } from "react";
import { CandidateAuthControls } from "@/components/auth/CandidateAuthControls";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { candidateNextFromSearchParams } from "@/components/auth/sign-in/return-path";
import { resolveSocialProviders } from "@/lib/auth/social";

export const metadata: Metadata = {
  title: "Ingreso candidatos",
  robots: { index: false, follow: false },
};

// Social flags are read per request (never frozen at build); an invalid value hides the buttons only.
export const dynamic = "force-dynamic";

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

/**
 * A validated candidate `next` (the vacancy behind «Postularme», S5) rides on «Crea tu perfil»; the controls read and
 * validate it again on their own for sign-in, recovery and the verify handoff.
 */
export default async function CandidateLoginPage({ searchParams }: PageProps) {
  const next = await candidateNextFromSearchParams(searchParams);
  return <LoginScreen variant="candidate" callbackUrl={next} authControls={<Suspense><CandidateAuthControls socialProviders={resolveSocialProviders()} /></Suspense>} />;
}
