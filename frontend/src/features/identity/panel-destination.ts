import { AUTH_PATHS } from "@/components/auth/sign-in/routes";
import { EMPLOYER_HOME } from "@/components/auth/sign-in/return-path";

/** The candidate area's home. */
export const CANDIDATE_HOME = "/candidato/dashboard";

/**
 * Where a person opening the app without a specific destination belongs, by the account role (`/v2/me`):
 * a candidate to the candidate dashboard; a recruiter to the employer dashboard, whose guards already route a
 * recruiter without a company to onboarding and a stakeholder to Métricas; no role (no session, a session without an
 * account role, or a role that could not be read) to the employer login, which links the candidate login and shows
 * its own signed-in state (odd/tasks/static-marketing-site.md L47).
 */
export function panelPathForRole(role: "candidate" | "recruiter" | null): string {
  if (role === "candidate") return CANDIDATE_HOME;
  if (role === "recruiter") return EMPLOYER_HOME;
  return AUTH_PATHS.employer.login;
}
