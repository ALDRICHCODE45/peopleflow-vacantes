import { afterEach, describe, expect, it, vi } from "vitest";
import { clearRoleHint, parseRoleHint, ROLE_HINT_COOKIE, serializeRoleHint, writeRoleHint } from "./role-hint";

describe("role hint cookie (layout only, never authorization; odd/tasks/public-board-chrome.md L11)", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("carries only the role: SameSite=Lax, Path=/, no Domain; Secure on https", () => {
    expect(serializeRoleHint("candidate", false)).toBe(`${ROLE_HINT_COOKIE}=candidate; Path=/; Max-Age=2592000; SameSite=Lax`);
    expect(serializeRoleHint("recruiter", true)).toBe(`${ROLE_HINT_COOKIE}=recruiter; Path=/; Max-Age=2592000; SameSite=Lax; Secure`);
    expect(serializeRoleHint(null, true)).toBe(`${ROLE_HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax; Secure`);
  });

  it.each([["candidate", "candidate"], ["recruiter", "recruiter"], ["admin", null], ["", null], [undefined, null], ["candidate;x", null]] as const)("parse %j → %j", (value, role) => {
    expect(parseRoleHint(value)).toBe(role);
  });

  it("write and clear set the browser cookie with the page's scheme", () => {
    const cookie = vi.spyOn(document, "cookie", "set");
    writeRoleHint("candidate");
    clearRoleHint();
    expect(cookie.mock.calls.map(([value]) => value)).toEqual([serializeRoleHint("candidate", false), serializeRoleHint(null, false)]);
  });

  it("a role outside the two known values is never written (it clears instead)", () => {
    const cookie = vi.spyOn(document, "cookie", "set");
    writeRoleHint(null);
    writeRoleHint("admin" as never);
    expect(cookie.mock.calls.map(([value]) => value)).toEqual([serializeRoleHint(null, false), serializeRoleHint(null, false)]);
  });
});
