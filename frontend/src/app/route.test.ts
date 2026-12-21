// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadSessionRoleAction = vi.fn<() => Promise<"candidate" | "recruiter" | null>>();
vi.mock("@/features/identity/session-role", () => ({ loadSessionRoleAction: () => loadSessionRoleAction() }));

const { GET, dynamic } = await import("./route");

beforeEach(() => loadSessionRoleAction.mockReset());

/**
 * The app root has no page (the marketing landing was deleted, odd/tasks/static-marketing-site.md L46/L47):
 * it answers a server-side redirect, so nothing renders before the destination.
 */
describe("app root /", () => {
  it.each([
    ["a visitor without a session", null, "/empresa/login"],
    ["an employer (recruiter, incl. pending onboarding and stakeholders: the dashboard guard routes them)", "recruiter", "/empresa/dashboard"],
    ["a candidate", "candidate", "/candidato/dashboard"],
  ] as const)("redirects %s to %s", async (_who, role, location) => {
    loadSessionRoleAction.mockResolvedValue(role);
    const response = await GET();
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(location);
    expect(await response.text()).toBe("");
  });

  it("never lets a shared cache keep the per-session answer", async () => {
    loadSessionRoleAction.mockResolvedValue("candidate");
    const response = await GET();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(dynamic).toBe("force-dynamic");
  });

  it("resolves the role once per request, server-side", async () => {
    loadSessionRoleAction.mockResolvedValue(null);
    await GET();
    expect(loadSessionRoleAction).toHaveBeenCalledTimes(1);
  });
});
