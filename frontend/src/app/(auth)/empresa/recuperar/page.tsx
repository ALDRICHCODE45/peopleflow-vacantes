import type { Metadata } from "next";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { ForgotPasswordForm } from "@/components/auth/forgot-password/ForgotPasswordForm";
import { callbackFromSearchParams } from "@/components/auth/sign-in/return-path";

export const metadata: Metadata = {
  title: "Restablece tu contraseña",
  robots: { index: false, follow: false },
};

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

/**
 * «¿Olvidaste tu contraseña?» for employers (A4.6): email → code and new
 * password → /empresa/login with «Tu contraseña se actualizó.». The email never
 * travels in the URL; the form owns heading and footer (they change per step).
 */
export default async function EmployerRecoverPage({ searchParams }: PageProps) {
  // A validated invitation return path (S6f) rides back to «Ingresar» with the new password.
  const callbackUrl = await callbackFromSearchParams(searchParams);
  return <LoginScreen variant="employer" screen="recover" authControls={<ForgotPasswordForm audience="employer" callbackUrl={callbackUrl} />} />;
}
