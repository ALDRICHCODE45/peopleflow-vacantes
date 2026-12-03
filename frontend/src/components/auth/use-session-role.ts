"use client";

import * as React from "react";
import { loadSessionRoleAction } from "@/features/identity/session-role";

export type SessionRole = "candidate" | "recruiter" | null;

/** A lookup that never settles must not hold the login page in its loading state. */
const ROLE_TIMEOUT_MS = 8000;

/**
 * Account role for a valid session on a login page: `"loading"` until the
 * server answers, then the role, or `null` (no role, failure or timeout) so the
 * page keeps its neutral signed-in state. Nothing is looked up without a valid
 * session.
 */
export function useSessionRole(authenticated: boolean): SessionRole | "loading" {
  const [role, setRole] = React.useState<SessionRole | undefined>(undefined);

  React.useEffect(() => {
    setRole(undefined);
    if (!authenticated) return;
    let active = true;
    const settle = (value: SessionRole) => { if (active) { active = false; setRole(value); } };
    const timer = setTimeout(() => settle(null), ROLE_TIMEOUT_MS);
    loadSessionRoleAction().then(
      value => settle(value === "candidate" || value === "recruiter" ? value : null),
      () => settle(null),
    );
    return () => { active = false; clearTimeout(timer); };
  }, [authenticated]);

  if (!authenticated) return null;
  return role === undefined ? "loading" : role;
}
