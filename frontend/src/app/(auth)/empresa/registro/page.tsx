import type { Metadata } from "next";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { SignUpForm } from "@/components/auth/sign-up/SignUpForm";
import { callbackFromSearchParams, isInvitationReturn } from "@/components/auth/sign-in/return-path";

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

/** The tab names what this sign-up creates: an invitee (S6f) creates only an account, never a company. */
export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const callbackUrl = await callbackFromSearchParams(searchParams);
  return { title: isInvitationReturn(callbackUrl) ? "Crea tu cuenta" : "Registra tu empresa", robots: { index: false, follow: false } };
}

/**
 * «Registra tu empresa» · Tu cuenta (A4.5, step 1 of 3): the employer sign-up inside the login shell, FloatingLines kept
 * (L11). A validated `callbackUrl` (an invitation link, S6f) rides through verify and login back to it.
 */
export default async function EmployerSignUpPage({ searchParams }: PageProps) {
  const callbackUrl = await callbackFromSearchParams(searchParams);
  return <LoginScreen variant="employer" screen="signUp" callbackUrl={callbackUrl} authControls={<SignUpForm audience="employer" callbackUrl={callbackUrl} />} />;
}
