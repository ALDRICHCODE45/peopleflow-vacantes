"use server";

import { loadSession } from "./session";

/**
 * Role of the signed-in account for the login pages, resolved server-side so
 * the access token never reaches the browser. Only the role leaves this action
 * (no user data, no failure detail). Any failure is `null`, so the caller falls
 * back to its neutral signed-in state; it never throws. Invoked by a client
 * hook, never an RSC render: refreshed cookies must persist.
 */
export async function loadSessionRoleAction(): Promise<"candidate" | "recruiter" | null> {
  return (await loadSession()).role;
}
