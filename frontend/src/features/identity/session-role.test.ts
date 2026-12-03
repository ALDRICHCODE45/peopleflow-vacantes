import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/action-session", () => ({ getActionAccessToken: vi.fn() }));
vi.mock("./me-client", () => ({ loadMe: vi.fn() }));
import { getActionAccessToken } from "@/lib/auth/action-session";
import { loadMe } from "./me-client";
import { loadSessionRoleAction } from "./session-role";

const user = { id: "6f1c2a8e-0000-4000-8000-000000000001", email: "ana@example.com", full_name: "Ana" };
beforeEach(() => { vi.resetAllMocks(); vi.mocked(getActionAccessToken).mockResolvedValue("private-access"); });

describe("session role resolver", () => {
  it.each(["candidate", "recruiter"] as const)("returns only the %s role, never the user or the token", async role => {
    vi.mocked(loadMe).mockResolvedValue({ ok: true, data: { role, user } });
    const result = await loadSessionRoleAction();
    expect(result).toBe(role);
    expect(loadMe).toHaveBeenCalledExactlyOnceWith({ token: "private-access" });
    expect(JSON.stringify(result)).not.toMatch(/private-access|ana@example\.com/);
  });

  it("returns null for an identity without a role", async () => {
    vi.mocked(loadMe).mockResolvedValue({ ok: true, data: { role: null, user: null } });
    expect(await loadSessionRoleAction()).toBeNull();
  });

  it("returns null without a session token and never calls the API", async () => {
    vi.mocked(getActionAccessToken).mockResolvedValue(null);
    expect(await loadSessionRoleAction()).toBeNull();
    expect(loadMe).not.toHaveBeenCalled();
  });

  it.each([
    { ok: false, error: { kind: "status", status: 401 } },
    { ok: false, error: { kind: "status", status: 503 }, envelope: { error: "private-detail", code: "identity_unavailable" } },
    { ok: false, error: { kind: "network" } },
    { ok: false, error: { kind: "timeout" } },
    { ok: false, error: { kind: "invalid_response" } },
  ] as const)("returns null on a failed lookup %j", async failure => {
    vi.mocked(loadMe).mockResolvedValue(failure);
    expect(await loadSessionRoleAction()).toBeNull();
  });

  it("never throws: token or lookup exceptions collapse to null", async () => {
    vi.mocked(loadMe).mockRejectedValueOnce(new Error("private"));
    await expect(loadSessionRoleAction()).resolves.toBeNull();
    vi.mocked(getActionAccessToken).mockRejectedValueOnce(new Error("private"));
    await expect(loadSessionRoleAction()).resolves.toBeNull();
  });
});
