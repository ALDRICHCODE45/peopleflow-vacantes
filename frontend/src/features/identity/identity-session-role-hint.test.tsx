import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import type { IdentityResult } from "./model";

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  write: vi.fn(),
  clear: vi.fn(),
  session: { status: "loading", data: null } as { status: string; data: { user?: { email?: string }; error?: string } | null },
}));
vi.mock("./actions", () => ({ loadMeAction: mocks.load }));
vi.mock("./role-hint", () => ({ writeRoleHint: mocks.write, clearRoleHint: mocks.clear }));
vi.mock("next-auth/react", () => ({ SessionProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>, useSession: () => mocks.session }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: vi.fn() }));
import { IdentitySessionProvider } from "./identity-session";

const user = { id: "id", email: "ana@example.com", full_name: "Ana Pérez" };
const result = (role: "candidate" | "recruiter" | null): IdentityResult => role === null ? { ok: true, data: { role, user: null } } : { ok: true, data: { role, user } };
const signedIn = { status: "authenticated", data: { user: { email: "ana@example.com" } } };
const tree = () => <IdentitySessionProvider><p>page</p></IdentitySessionProvider>;

beforeEach(() => { vi.clearAllMocks(); mocks.session = { status: "loading", data: null }; });
afterEach(cleanup);

// odd/tasks/public-board-chrome.md L11: the role hint follows the session wherever /v2/me resolves it; layout only.
describe("the role hint follows the resolved session", () => {
  it.each(["candidate", "recruiter"] as const)("a resolved %s writes the hint once", async role => {
    mocks.session = signedIn; mocks.load.mockResolvedValue(result(role));
    render(tree());
    await waitFor(() => expect(mocks.write).toHaveBeenCalledWith(role));
    expect(mocks.write).toHaveBeenCalledTimes(1);
    expect(mocks.clear).not.toHaveBeenCalled();
  });

  it.each([
    ["an account without a role", () => Promise.resolve(result(null))],
    ["a failed read", () => Promise.resolve({ ok: false, reason: "no_response", reference: {} })],
  ])("%s clears it", async (_, load) => {
    mocks.session = signedIn; mocks.load.mockImplementation(load);
    render(tree());
    await waitFor(() => expect(mocks.clear).toHaveBeenCalled());
    expect(mocks.write).not.toHaveBeenCalled();
  });

  it("a visitor (no session) clears it; a still-loading session leaves it alone", () => {
    const view = render(tree());
    expect(mocks.clear).not.toHaveBeenCalled();
    mocks.session = { status: "unauthenticated", data: null };
    view.rerender(tree());
    expect(mocks.clear).toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
  });

  it("a sign-out or a refresh expiration after a resolved role clears it", async () => {
    mocks.session = signedIn; mocks.load.mockResolvedValue(result("recruiter"));
    const view = render(tree());
    await waitFor(() => expect(mocks.write).toHaveBeenCalledWith("recruiter"));
    mocks.session = { status: "authenticated", data: { user: { email: "ana@example.com" }, error: "RefreshAccessTokenError" } };
    await act(async () => { view.rerender(tree()); });
    expect(mocks.clear).toHaveBeenCalled();
  });
});
