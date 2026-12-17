import "server-only";

import { parseRoleHint, ROLE_HINT_COOKIE } from "./role-hint";
import type { SessionHint } from "./session-hint";

const SESSION_COOKIES = ["next-auth.session-token", "__Secure-next-auth.session-token"];

/** Whether the request carried a NextAuth session cookie (whole or chunked `.N`). Presence only: no decoding, no refresh. */
export function sessionHintFromCookieNames(names: Iterable<string>): "none" | "session" {
  for (const name of names) {
    if (SESSION_COOKIES.some(base => name === base || (name.startsWith(`${base}.`) && /^\d+$/.test(name.slice(base.length + 1))))) return "session";
  }
  return "none";
}

/**
 * The session cookie's presence refined by the layout-only role hint (role-hint.ts). The hint counts only next to a session
 * cookie: after any logout NextAuth has removed that cookie, so a leftover hint is inert. Invalid values are ignored.
 */
export function sessionHintFromCookies(cookies: Iterable<{ name: string; value: string }>): Exclude<SessionHint, "unknown"> {
  const list = [...cookies];
  if (sessionHintFromCookieNames(list.map(cookie => cookie.name)) === "none") return "none";
  return parseRoleHint(list.find(cookie => cookie.name === ROLE_HINT_COOKIE)?.value) ?? "session";
}

/** The request's hint for layout reservations; outside a request (tests, static rendering) it is `unknown`. */
export async function readSessionHint(): Promise<SessionHint> {
  try {
    const { cookies } = await import("next/headers");
    return sessionHintFromCookies((await cookies()).getAll());
  } catch {
    return "unknown";
  }
}
