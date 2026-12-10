import type { Metadata } from "next";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { VerifyForm } from "@/components/auth/verify/VerifyForm";
import { callbackFromSearchParams } from "@/components/auth/sign-in/return-path";

export const metadata: Metadata = {
  title: "Verifica tu correo",
  robots: { index: false, follow: false },
};

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

/**
 * «Verifica tu correo» for employers (A4.5, step 2 of 3). The email arrives in
 * session storage only, never in the URL; a correct code leads to /empresa/login
 * with the verified notice, and the first sign-in continues to «Tu empresa».
 */
export default async function EmployerVerifyPage({ searchParams }: PageProps) {
  // A validated invitation return path (S6f) is kept on every way out of this screen.
  const callbackUrl = await callbackFromSearchParams(searchParams);
  return <LoginScreen variant="employer" screen="verify" authControls={<VerifyForm audience="employer" callbackUrl={callbackUrl} />} />;
}
