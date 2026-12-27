import "server-only";
import { getActionAccessToken } from "@/lib/auth/action-session";
import { loadMe } from "./me-client";

/** `visitor` only when it is known that nobody is signed in: when it could not be read, they may be. */
export type Session = { visitor: boolean; role: "candidate" | "recruiter" | null };

/** Who is there, and the role of their account when it could be read. Never throws. */
export async function loadSession(): Promise<Session> {
  try {
    const token = await getActionAccessToken();
    if (!token) return { visitor: true, role: null };
    const result = await loadMe({ token });
    return { visitor: false, role: result.ok ? result.data.role : null };
  } catch {
    return { visitor: false, role: null };
  }
}
