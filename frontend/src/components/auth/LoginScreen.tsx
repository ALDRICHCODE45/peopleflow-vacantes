import * as React from "react";
import Link from "next/link";

import { PeopleFlowLogo } from "../brand/logo";
import { ThemeToggle } from "../theme/theme-toggle";
import { AuthHeading } from "./auth-heading";
import { LazyFloatingLines } from "./lazy-floating-lines";
import styles from "./login-screen.module.css";
import { isInvitationReturn, withCallback, withCandidateNext } from "./sign-in/return-path";
import { AUTH_PATHS } from "./sign-in/routes";
import { MARKETING_SITE_URL } from "@/lib/marketing-site";

// LOGIN-01 / A4.3 / A4.4 / A4.6: shared shell for the login, sign-up,
// verify-code and password-recovery routes (`screen`); a server component
// whose own client leaves are the persisted ThemeToggle, the OGL FloatingLines
// panel (LOGIN-02 / CCP-R7D2C, kept exactly as is per L11) and the injected
// sign-in controls (EmployerAuthControls / CandidateAuthControls, which render
// the embedded email + password form of artboard 01). The shell adds the
// static copy and the footer links: create an account (A4.4 / A4.5 routes),
// the other audience and the root. The desktop visual panel keeps the STATIC
// branded fallback (theme-aware panel background + the canonical wordmark)
// under the animation and for any WebGL failure.

export type LoginVariant = "employer" | "candidate";

/**
 * Which embedded-auth screen the shell frames. «verify» leaves the heading and
 * the footer to its form: both depend on the email carried in session storage
 * (A4.4), which only the client can read. «company» («Tu empresa», A4.5) also
 * owns both: they name the signed-in account and offer «Salir». «recover»
 * («¿Olvidaste tu contraseña?», A4.6) owns both: its heading changes with the
 * step and names the email the code went to.
 */
export type AuthScreen = "signIn" | "signUp" | "verify" | "company" | "recover";

type ShellCopy = {
  eyebrow: string; heading: string; subheading: string;
  /** First footer line: lead + the main alternative route. */
  primaryLead: string; primaryAction: string; primaryHref: string;
  /** Second footer line: the other audience. */
  reciprocalLead: string; reciprocalAction: string; reciprocalHref: string;
};

// Artboard 01 COPY (design/embedded-auth/_src/ui.js): Ingresar and Crear cuenta per audience.
const COPY: Record<Exclude<AuthScreen, "verify" | "company" | "recover">, Record<LoginVariant, ShellCopy>> = {
  signIn: {
    employer: {
      eyebrow: "Acceso empresas", heading: "Ingresa a tu cuenta",
      subheading: "Gestiona tus vacantes y tu pipeline.",
      primaryLead: "¿No tienes cuenta?", primaryAction: "Registra tu empresa", primaryHref: AUTH_PATHS.employer.signUp,
      reciprocalLead: "¿Eres candidato?", reciprocalAction: "Ingresa aquí", reciprocalHref: AUTH_PATHS.candidate.login,
    },
    candidate: {
      eyebrow: "Acceso candidatos", heading: "Ingresa a tu perfil",
      subheading: "Sigue tus postulaciones y su estado.",
      primaryLead: "¿No tienes perfil?", primaryAction: "Crea tu perfil", primaryHref: AUTH_PATHS.candidate.signUp,
      reciprocalLead: "¿Eres empresa?", reciprocalAction: "Ingresa aquí", reciprocalHref: AUTH_PATHS.employer.login,
    },
  },
  signUp: {
    employer: {
      // Artboard 01 reads the company sign-up steps in the eyebrow (FLOWS.upE, `stepTxt`).
      eyebrow: "Registro de empresa · Paso 1 de 3", heading: "Registra tu empresa",
      subheading: "Primero tu cuenta; después, los datos de tu empresa.",
      primaryLead: "¿Ya tienes cuenta?", primaryAction: "Ingresa", primaryHref: AUTH_PATHS.employer.login,
      reciprocalLead: "¿Buscas empleo?", reciprocalAction: "Crea tu perfil de candidato", reciprocalHref: AUTH_PATHS.candidate.signUp,
    },
    candidate: {
      eyebrow: "Crear perfil", heading: "Crea tu perfil",
      subheading: "Postúlate en minutos y sigue cada proceso.",
      primaryLead: "¿Ya tienes perfil?", primaryAction: "Ingresa", primaryHref: AUTH_PATHS.candidate.login,
      reciprocalLead: "¿Contratas para tu empresa?", reciprocalAction: "Registra tu empresa", reciprocalHref: AUTH_PATHS.employer.signUp,
    },
  },
};

const FOCUS_OUTLINE = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const FOCUS_RING = `rounded-md ${FOCUS_OUTLINE}`;
const accentClass = { employer: styles.accentEmployer, candidate: styles.accentCandidate } as const;

/**
 * S6f: someone who opened an invitation link signs up for an account only (no company), so the sign-up heading drops
 * the company steps and the sign-in footer says «Crea tu cuenta».
 */
const INVITEE_SIGN_UP = { eyebrow: "Acceso empresas", heading: "Crea tu cuenta", subheading: "Después volverás a tu invitación." } as const;
const INVITEE_SIGN_UP_ACTION = "Crea tu cuenta";

/**
 * The shell copy for this screen. The audience's return path rides on the login ↔ sign-up link, validated again by
 * its own validator: an employer `callbackUrl` (an invitation, S6f) or a candidate `next` (the vacancy behind
 * «Postularme», S5). The reciprocal link (the other audience) never carries it.
 */
function shellCopy(screen: AuthScreen, variant: LoginVariant, callbackUrl: string | undefined): ShellCopy | null {
  if (screen !== "signIn" && screen !== "signUp") return null;
  const base = COPY[screen][variant];
  if (variant === "candidate") return { ...base, primaryHref: withCandidateNext(base.primaryHref, callbackUrl) };
  if (!callbackUrl) return base;
  const copy = { ...base, primaryHref: withCallback(base.primaryHref, callbackUrl) };
  if (!isInvitationReturn(callbackUrl)) return copy;
  return screen === "signUp" ? { ...copy, ...INVITEE_SIGN_UP } : { ...copy, primaryAction: INVITEE_SIGN_UP_ACTION };
}

export function LoginScreen({ variant, authControls, screen = "signIn", callbackUrl }: { variant: LoginVariant; authControls: React.ReactNode; screen?: AuthScreen; callbackUrl?: string }) {
  // «verify», «company» and «recover» render their own heading and footer.
  const copy = shellCopy(screen, variant, callbackUrl);

  // <main> gives the route its one main landmark (axe landmark-one-main).
  return (
    <main className={`grid min-h-dvh lg:grid-cols-2 ${accentClass[variant]}`}>
      {/* Desktop visual panel: decorative, aria-hidden and outside the
          accessibility tree, hidden below lg. The panel background is
          theme-aware (warm light / dark baseline) so the OGL leaf's light
          `invert(1)` + `multiply` composition stays neutral; the canonical
          PeopleFlowLogo supplies one mark per theme instead of a permanently
          white wordmark. The OGL leaf owns breakpoint gating, reduced motion,
          theme blending and WebGL-failure containment itself; the static tint
          and the wordmark stay underneath/above it. The animation renders dark in
          both themes, so the panel wordmark is always the white one, with a soft
          shadow that keeps it legible over the light fallback base. */}
      <div aria-hidden="true" data-login-visual-panel="" className={`${styles.visualPanel} ${styles.visualPanel} relative hidden overflow-hidden border-r border-border lg:block`}>
        <LazyFloatingLines variant={variant} />
        <div className="pointer-events-none relative z-10 p-12">
          <span className="inline-block w-fit">
            <PeopleFlowLogo tone="onDark" className="h-7 w-auto drop-shadow-[0_1px_2px_rgb(0_0_0/0.35)]" />
          </span>
        </div>
      </div>

      {/* Form panel: 400px reference column, centered. */}
      <div className="relative flex items-center justify-center bg-card px-6 py-12 sm:px-10">
        <ThemeToggle className="absolute right-5 top-5 z-10 size-11 rounded-lg" />

        <div className="w-full max-w-[400px]">
          {/* The mobile wordmark leads back to the marketing site. */}
          <Link href={MARKETING_SITE_URL} className={`mb-8 inline-flex min-h-11 items-center lg:hidden ${FOCUS_RING}`}>
            <PeopleFlowLogo className="h-7 w-auto" />
          </Link>

          {copy && <AuthHeading eyebrow={copy.eyebrow} heading={copy.heading} subheading={copy.subheading} />}

          {authControls}

          {copy && <>
            <p className="mt-8 flex flex-wrap items-center justify-center gap-x-1.5 text-center text-[14px] text-muted-foreground">
              {copy.primaryLead}
              <Link href={copy.primaryHref} className={`${styles.accentText} ${styles.accentText} inline-flex min-h-11 items-center px-1 font-semibold ${FOCUS_RING}`}>{copy.primaryAction}</Link>
            </p>
            <p className="mt-3 flex flex-wrap items-center justify-center gap-x-1.5 text-center text-[13px] text-muted-foreground">
              {copy.reciprocalLead}
              <Link href={copy.reciprocalHref} className={`${styles.accentText} ${styles.accentText} inline-flex min-h-11 items-center px-1 font-semibold ${FOCUS_RING}`}>{copy.reciprocalAction}</Link>
            </p>
            <p className="mt-3 text-center text-[13px] text-muted-foreground">
              <Link href={MARKETING_SITE_URL} className={`inline-flex min-h-11 items-center px-1 font-medium text-foreground underline-offset-4 hover:underline ${FOCUS_RING}`}>Volver al inicio</Link>
            </p>
          </>}
        </div>
      </div>
    </main>
  );
}
