/**
 * Layout-only role hint (odd/tasks/public-board-chrome.md L11 «Salto candidato: Sí, eliminarlo»). The browser remembers the
 * role `/v2/me` last resolved for this session so `/vacantes/[jobId]` does not reserve the owner slot for a known candidate.
 * It is a hint, never an authorization input: owner verbs still need `/v2/me` recruiter plus a lifecycle 200. Only the
 * browser reads it (session-cookie.ts, session-hint.tsx): the detail's HTML is cached at the CDN and the same for every
 * viewer (S7). Every logout and every resolved visitor clears it, so a leftover value costs at most one reserved slot.
 * Only the role travels (no PII); anything but the two known values is ignored.
 *
 * Written from the browser where the role lands (identity-session.tsx), so no server action mutates cookies and no RSC
 * refresh follows. SameSite=Lax, Path=/, no Domain; Secure whenever the page is https (production). Not HttpOnly by design.
 */
export const ROLE_HINT_COOKIE = "peopleflow.role-hint";
export type RoleHint = "candidate" | "recruiter";

// Thirty days: longer than any session, and harmless because the server ignores it without one.
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export function parseRoleHint(value: string | undefined | null): RoleHint | null {
  return value === "candidate" || value === "recruiter" ? value : null;
}

/** The cookie string; `null` expires it. */
export function serializeRoleHint(role: RoleHint | null, secure: boolean): string {
  const value = parseRoleHint(role);
  return [`${ROLE_HINT_COOKIE}=${value ?? ""}`, "Path=/", `Max-Age=${value ? MAX_AGE_SECONDS : 0}`, "SameSite=Lax", ...(secure ? ["Secure"] : [])].join("; ");
}

function setCookie(role: RoleHint | null) {
  if (typeof document === "undefined") return;
  try { document.cookie = serializeRoleHint(role, window.location.protocol === "https:"); }
  catch { /* A blocked cookie only costs the layout hint. */ }
}

/** Remembers the resolved role; any other value clears the hint instead. */
export function writeRoleHint(role: RoleHint | null) {
  setCookie(parseRoleHint(role));
}

/** Forgets the hint (logout, visitor, account without a role, failed read). */
export function clearRoleHint() {
  setCookie(null);
}
