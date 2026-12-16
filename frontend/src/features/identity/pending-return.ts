/**
 * The candidate `next` carried across a logout (S4 inside /postular: «Cerrar
 * sesión y postularme como candidato»). The logout route and Cognito's managed
 * logout only know the fixed `/candidato/login` (lib/auth/logout.ts, no
 * request-supplied URL), so the path waits in tab-scoped session storage and
 * the candidate login reads it once. It is validated on the way in and again
 * on the way out (any script on the origin can write storage).
 */
import { safeReturnTo } from "./return-to";

export const CANDIDATE_RETURN_KEY = "peopleflow.auth.candidateReturn";

export function rememberCandidateReturn(next: string | null | undefined): void {
  const safe = safeReturnTo(next);
  if (!safe) return;
  try { window.sessionStorage.setItem(CANDIDATE_RETURN_KEY, safe); } catch { /* Storage disabled: the login opens without it. */ }
}

export function forgetCandidateReturn(): void {
  try { window.sessionStorage.removeItem(CANDIDATE_RETURN_KEY); } catch { /* Storage disabled: nothing was carried. */ }
}

/** Reads and forgets the carried path; anything unsafe counts as none. */
export function takeCandidateReturn(): string | null {
  let value: string | null = null;
  try {
    value = window.sessionStorage.getItem(CANDIDATE_RETURN_KEY);
    window.sessionStorage.removeItem(CANDIDATE_RETURN_KEY);
  } catch {
    return null;
  }
  return safeReturnTo(value);
}
