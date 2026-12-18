import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROLE_HINT_ATTRIBUTE, ROLE_HINT_SCRIPT, sessionHintFromCookieString } from "./session-cookie";
import { ROLE_HINT_COOKIE } from "./role-hint";

const clearCookies = () => {
  for (const entry of document.cookie.split(";")) {
    const name = entry.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; Path=/; Max-Age=0`;
  }
};
afterEach(() => {
  clearCookies();
  document.documentElement.removeAttribute(ROLE_HINT_ATTRIBUTE);
});

// odd/tasks/public-board-chrome.md S7: the detail's HTML is cached at the CDN and identical for every viewer, so the
// layout-only role hint (L11) is read in the browser, where only the role hint is visible (the NextAuth session cookie is
// HttpOnly). Absent or invalid → a visitor's layout (`none`).
describe("sessionHintFromCookieString: the layout-only role hint as the browser sees it", () => {
  it.each([
    ["a candidate hint", `${ROLE_HINT_COOKIE}=candidate`, "candidate"],
    ["a recruiter hint among other cookies", `sidebar_state=false; ${ROLE_HINT_COOKIE}=recruiter; theme=dark`, "recruiter"],
    ["no cookies", "", "none"],
    ["no hint", "sidebar_state=true; next-auth.csrf-token=x", "none"],
    ["an invalid hint (ignored)", `${ROLE_HINT_COOKIE}=admin`, "none"],
    ["an empty hint (ignored)", `${ROLE_HINT_COOKIE}=`, "none"],
    ["a case variant (ignored)", `${ROLE_HINT_COOKIE}=Candidate`, "none"],
    ["a look-alike name (ignored)", `x${ROLE_HINT_COOKIE}=candidate; ${ROLE_HINT_COOKIE}x=recruiter`, "none"],
  ] as const)("%s", (_, cookie, hint) => {
    expect(sessionHintFromCookieString(cookie)).toBe(hint);
  });
});

describe("ROLE_HINT_SCRIPT: the pre-paint copy of the hint on <html>", () => {
  const run = () => new Function(ROLE_HINT_SCRIPT)();
  it.each([["candidate", "candidate"], ["recruiter", "recruiter"], ["admin", "none"], [null, "none"]] as const)("cookie %s → %s", (value, hint) => {
    if (value) document.cookie = `${ROLE_HINT_COOKIE}=${value}; Path=/`;
    run();
    expect(document.documentElement.getAttribute(ROLE_HINT_ATTRIBUTE)).toBe(hint);
    expect(sessionHintFromCookieString(document.cookie)).toBe(hint);
  });

  it("is the same text for every viewer and carries no viewer data", () => {
    expect(ROLE_HINT_SCRIPT).not.toMatch(/candidate=|recruiter=|<\/script/i);
    document.cookie = `${ROLE_HINT_COOKIE}=recruiter; Path=/`;
    const before = ROLE_HINT_SCRIPT;
    run();
    expect(ROLE_HINT_SCRIPT).toBe(before);
  });

  it("no longer reads the request on the server", () => {
    const source = readFileSync(join(process.cwd(), "src/features/identity/session-cookie.ts"), "utf8");
    expect(source).not.toMatch(/server-only|next\/headers|cookies\(\)/);
  });
});
