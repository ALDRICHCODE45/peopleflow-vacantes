import { parseRoleHint, ROLE_HINT_COOKIE } from "./role-hint";

/**
 * The layout-only session hint as the browser sees it (odd/tasks/public-board-chrome.md L11, S7). The vacancy detail's HTML is
 * cached at the CDN and identical for every viewer, so nothing here runs on the server. The NextAuth session cookie is
 * HttpOnly, so only the role hint (role-hint.ts) is visible: `candidate` / `recruiter` when the browser kept one from `/v2/me`,
 * `none` otherwise (a visitor's layout). Layout only, never an authorization input.
 */
export type BrowserSessionHint = "none" | "candidate" | "recruiter";

/** `document.cookie` → hint; anything but the exact cookie name with one of the two known values is `none`. */
export function sessionHintFromCookieString(cookie: string): BrowserSessionHint {
  for (const entry of cookie.split(";")) {
    const separator = entry.indexOf("=");
    if (separator < 0 || entry.slice(0, separator).trim() !== ROLE_HINT_COOKIE) continue;
    return parseRoleHint(entry.slice(separator + 1).trim()) ?? "none";
  }
  return "none";
}

/** The <html> attribute the pre-paint script sets; the reserved owner slot hides itself with CSS for `none` and `candidate`. */
export const ROLE_HINT_ATTRIBUTE = "data-pf-role-hint";

/**
 * Inline script rendered before the detail's title row: it copies the hint onto <html> while the document is parsed, before
 * the first paint, so the server's one-for-everyone HTML needs no reserved slot for a visitor or a known candidate. The same
 * text for every viewer (no data), ES5, and a blocked cookie read only costs the hint.
 */
export const ROLE_HINT_SCRIPT = `(function(){try{var h="none",c=document.cookie.split(";");for(var i=0;i<c.length;i++){var s=c[i].indexOf("=");if(s>=0&&c[i].slice(0,s).trim()===${JSON.stringify(ROLE_HINT_COOKIE)}){var v=c[i].slice(s+1).trim();h=v==="candidate"||v==="recruiter"?v:"none";break}}document.documentElement.setAttribute(${JSON.stringify(ROLE_HINT_ATTRIBUTE)},h)}catch(e){}})()`;
