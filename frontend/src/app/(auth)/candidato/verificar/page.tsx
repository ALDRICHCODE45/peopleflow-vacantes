import type { Metadata } from "next";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { VerifyForm } from "@/components/auth/verify/VerifyForm";
import { candidateNextFromSearchParams } from "@/components/auth/sign-in/return-path";
import { applicationReturnTitle } from "@/features/candidate-applications/return-vacancy";

export const metadata: Metadata = {
  title: "Verifica tu correo",
  robots: { index: false, follow: false },
};

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

/**
 * «Verifica tu correo» (A4.4). The email arrives in session storage only, never
 * in the URL; the form owns the heading because it names that email. A
 * validated `next` rides on every way out; when it is a vacancy's application
 * step (S5) the page looks its title up for «Último paso para postularte a
 * {puesto}» (generic eyebrow when the lookup fails).
 */
export default async function CandidateVerifyPage({ searchParams }: PageProps) {
  const next = await candidateNextFromSearchParams(searchParams);
  const vacancyTitle = next ? await applicationReturnTitle(next) : null;
  return <LoginScreen variant="candidate" screen="verify" authControls={<VerifyForm audience="candidate" callbackUrl={next} vacancyTitle={vacancyTitle} />} />;
}
