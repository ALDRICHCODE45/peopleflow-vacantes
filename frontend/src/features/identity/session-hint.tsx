"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * What the server saw before the client resolved the session: `none` when the request carried no NextAuth session cookie
 * (certainly a visitor), `session` when it did (any role, maybe expired), `unknown` without a provider. Layout only (e.g. the
 * vacancy detail reserves the owner slot for a possible recruiter); never an authorization input.
 */
export type SessionHint = "none" | "session" | "unknown";

const SessionHintContext = createContext<SessionHint>("unknown");

export function SessionHintProvider({ hint, children }: { hint: SessionHint; children: ReactNode }) {
  return <SessionHintContext.Provider value={hint}>{children}</SessionHintContext.Provider>;
}

export function useSessionHint(): SessionHint {
  return useContext(SessionHintContext);
}
