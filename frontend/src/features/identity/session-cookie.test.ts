import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sessionHintFromCookieNames, sessionHintFromCookies } from "./session-cookie";
import { ROLE_HINT_COOKIE } from "./role-hint";

describe("sessionHintFromCookieNames", () => {
  it.each([
    [["next-auth.session-token"], "session"],
    [["__Secure-next-auth.session-token.0", "__Secure-next-auth.session-token.1"], "session"],
    [["next-auth.csrf-token", "sidebar_state"], "none"],
    [["next-auth.session-token.x", "next-auth.session-tokenx"], "none"],
    [[], "none"],
  ])("%j → %s", (names, hint) => {
    expect(sessionHintFromCookieNames(names)).toBe(hint);
  });
});

describe("sessionHintFromCookies: the layout-only role hint (odd/tasks/public-board-chrome.md L11)", () => {
  const session = { name: "next-auth.session-token", value: "jwe" };
  const role = (value: string) => ({ name: ROLE_HINT_COOKIE, value });
  it.each([
    ["a candidate hint with a session", [session, role("candidate")], "candidate"],
    ["a recruiter hint with a chunked secure session", [{ name: "__Secure-next-auth.session-token.0", value: "a" }, role("recruiter")], "recruiter"],
    ["a session without a hint", [session], "session"],
    ["an invalid hint (ignored)", [session, role("admin")], "session"],
    ["an empty hint (ignored)", [session, role("")], "session"],
    ["a case variant (ignored)", [session, role("Candidate")], "session"],
    // After any logout NextAuth has removed the session cookie: a leftover hint is inert.
    ["a leftover hint without a session", [role("candidate")], "none"],
    ["a leftover recruiter hint without a session", [role("recruiter")], "none"],
    ["nothing", [], "none"],
  ] as const)("%s", (_, cookies, hint) => {
    expect(sessionHintFromCookies(cookies)).toBe(hint);
  });
});
