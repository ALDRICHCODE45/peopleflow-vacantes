import type { Metadata } from "next";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { ForgotPasswordForm } from "@/components/auth/forgot-password/ForgotPasswordForm";
import { candidateNextFromSearchParams } from "@/components/auth/sign-in/return-path";

export const metadata: Metadata = {
  title: "Restablece tu contraseña",
  robots: { index: false, follow: false },
};

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

/**
 * «¿Olvidaste tu contraseña?» for candidates (A4.6): email → code and new
 * password → /candidato/login with «Tu contraseña se actualizó.». The email
 * never travels in the URL; the form owns heading and footer (they change per
 * step). A validated `next` (the vacancy behind «Postularme», S5) rides back to «Ingresar».
 */
export default async function CandidateRecoverPage({ searchParams }: PageProps) {
  const next = await candidateNextFromSearchParams(searchParams);
  return <LoginScreen variant="candidate" screen="recover" authControls={<ForgotPasswordForm audience="candidate" callbackUrl={next} />} />;
}
