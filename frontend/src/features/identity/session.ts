import "server-only";
import { getActionAccessToken } from "@/lib/auth/action-session";
import { loadMe } from "./me-client";

export type Session = { signedIn: boolean; role: "candidate" | "recruiter" | null };

/** Whether somebody has a session, and the role of their account when it could be read. Never throws: without a token there is no session. */
export async function loadSession(): Promise<Session> {
  let signedIn = false;
  try {
    const token = await getActionAccessToken();
    if (!token) return { signedIn, role: null };
    signedIn = true;
    const result = await loadMe({ token });
    return { signedIn, role: result.ok ? result.data.role : null };
  } catch {
    return { signedIn, role: null };
  }
}
