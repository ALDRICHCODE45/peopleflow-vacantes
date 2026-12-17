import "server-only";

import type { SessionHint } from "./session-hint";

const SESSION_COOKIES = ["next-auth.session-token", "__Secure-next-auth.session-token"];

/** Whether the request carried a NextAuth session cookie (whole or chunked `.N`). Presence only: no decoding, no refresh. */
export function sessionHintFromCookieNames(names: Iterable<string>): Exclude<SessionHint, "unknown"> {
  for (const name of names) {
    if (SESSION_COOKIES.some(base => name === base || (name.startsWith(`${base}.`) && /^\d+$/.test(name.slice(base.length + 1))))) return "session";
  }
  return "none";
}

/** The request's hint for layout reservations; outside a request (tests, static rendering) it is `unknown`. */
export async function readSessionHint(): Promise<SessionHint> {
  try {
    const { cookies } = await import("next/headers");
    return sessionHintFromCookieNames((await cookies()).getAll().map(cookie => cookie.name));
  } catch {
    return "unknown";
  }
}
