"use client";

import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import { ROLE_HINT_SCRIPT, sessionHintFromCookieString, type BrowserSessionHint } from "./session-cookie";

/**
 * The layout-only hint about who is looking before the client resolves the session (odd/tasks/public-board-chrome.md L11, S7):
 * `none` (no role hint: a visitor's layout), `candidate` / `recruiter` (the role the browser kept from `/v2/me`, role-hint.ts),
 * `hydrating` while React hydrates the server's one-for-everyone HTML (the pre-paint script's <html> copy rules the CSS),
 * `unknown` without a provider. Layout only (e.g. the vacancy detail reserves the owner slot for a possible recruiter); never
 * an authorization input.
 */
export type SessionHint = BrowserSessionHint | "hydrating" | "unknown";

const SessionHintContext = createContext<SessionHint>("unknown");

// The hint only shapes the first layout; later cookie writes (identity-session.tsx) need no re-render.
const subscribe = () => () => {};
const browserHint = (): SessionHint => sessionHintFromCookieString(document.cookie);
const serverHint = (): SessionHint => "hydrating";

/**
 * Without `hint` the browser's cookie decides: the server (and hydration) render `hydrating` plus the pre-paint script, so the
 * cached HTML is the same for every viewer; React switches to the cookie's value right after hydrating, and a client
 * navigation reads it on its first render. `hint` overrides it (tests).
 */
export function SessionHintProvider({ hint, children }: { hint?: SessionHint; children: ReactNode }) {
  const browser = useSyncExternalStore(subscribe, browserHint, serverHint);
  return <SessionHintContext.Provider value={hint ?? browser}>
    {hint === undefined && <script dangerouslySetInnerHTML={{ __html: ROLE_HINT_SCRIPT }} />}
    {children}
  </SessionHintContext.Provider>;
}

export function useSessionHint(): SessionHint {
  return useContext(SessionHintContext);
}
