import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sessionHintFromCookieNames } from "./session-cookie";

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
