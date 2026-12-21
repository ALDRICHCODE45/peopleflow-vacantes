"use server";

import { getActionAccessToken } from "@/lib/auth/action-session";
import { loadMe } from "./me-client";

/**
 * Role of the signed-in account for the login pages, resolved server-side so
 * the access token never reaches the browser. Only the role leaves this action
 * (no user data, no failure detail). Any failure is `null`, so the caller falls
 * back to its neutral signed-in state; it never throws. Invoked by a client
 * hook and by the app root route handler (src/app/route.ts), never an RSC render:
 * refreshed cookies must persist.
 */
export async function loadSessionRoleAction(): Promise<"candidate" | "recruiter" | null> {
  try {
    const token = await getActionAccessToken();
    if (!token) return null;
    const result = await loadMe({ token });
    return result.ok ? result.data.role : null;
  } catch {
    return null;
  }
}
