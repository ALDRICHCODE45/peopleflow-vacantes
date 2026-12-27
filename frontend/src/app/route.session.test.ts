// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/action-session", () => ({ getActionAccessToken: vi.fn() }));
vi.mock("@/features/identity/me-client", () => ({ loadMe: vi.fn() }));
import { getActionAccessToken } from "@/lib/auth/action-session";
import { loadMe } from "@/features/identity/me-client";
import { GET } from "./route";
import { MARKETING_SITE_URL } from "@/lib/marketing-site";

const user = { id: "6f1c2a8e-0000-4000-8000-000000000001", email: "ana@example.com", full_name: "Ana" };
beforeEach(() => { vi.resetAllMocks(); vi.mocked(getActionAccessToken).mockResolvedValue("private-access"); });
const location = async () => (await GET()).headers.get("location");

/** The root through the real session-role resolver: only the session and `/v2/me` are faked. */
describe("app root / with the session resolver", () => {
  it("sends a visitor (no session token) to the marketing site without calling the API", async () => {
    vi.mocked(getActionAccessToken).mockResolvedValue(null);
    expect(await location()).toBe(MARKETING_SITE_URL);
    expect(loadMe).not.toHaveBeenCalled();
  });

  it.each([["recruiter", "/empresa/dashboard"], ["candidate", "/candidato/dashboard"]] as const)("sends a signed-in %s to %s", async (role, path) => {
    vi.mocked(loadMe).mockResolvedValue({ ok: true, data: { role, user } });
    expect(await location()).toBe(path);
  });

  it("sends a session without an account role to the employer login", async () => {
    vi.mocked(loadMe).mockResolvedValue({ ok: true, data: { role: null, user: null } });
    expect(await location()).toBe("/empresa/login");
  });

  it("sends a session whose role cannot be read to the employer login, never leaking the failure", async () => {
    vi.mocked(loadMe).mockResolvedValue({ ok: false, error: { kind: "status", status: 503 }, envelope: { error: "private-detail", code: "identity_unavailable" } });
    const response = await GET();
    expect(response.headers.get("location")).toBe("/empresa/login");
    expect(await response.text()).toBe("");
  });

  it("sends a resolver crash to the employer login", async () => {
    vi.mocked(getActionAccessToken).mockRejectedValue(new Error("boom"));
    expect(await location()).toBe("/empresa/login");
  });
});
