import type { Metadata } from "next";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { SignUpForm } from "@/components/auth/sign-up/SignUpForm";
import { candidateNextFromSearchParams } from "@/components/auth/sign-in/return-path";

export const metadata: Metadata = {
  title: "Crea tu perfil",
  robots: { index: false, follow: false },
};

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

/**
 * «Crea tu perfil» (A4.4): the candidate sign-up inside the login shell, FloatingLines kept (L11). A validated `next`
 * (the vacancy behind «Postularme», S5) rides through verify and login back to it.
 */
export default async function CandidateSignUpPage({ searchParams }: PageProps) {
  const next = await candidateNextFromSearchParams(searchParams);
  return <LoginScreen variant="candidate" screen="signUp" callbackUrl={next} authControls={<SignUpForm audience="candidate" callbackUrl={next} />} />;
}
