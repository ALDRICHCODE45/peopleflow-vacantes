// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

type Session = { signedIn: boolean; role: "candidate" | "recruiter" | null };
const loadSession = vi.fn<() => Promise<Session>>();
const site = vi.hoisted(() => ({ url: "https://staging.peopleflow.tech/" }));
vi.mock("@/features/identity/session", () => ({ loadSession: () => loadSession() }));
vi.mock("@/lib/marketing-site", () => ({ get MARKETING_SITE_URL() { return site.url; } }));

const { GET, dynamic } = await import("./route");

beforeEach(() => { loadSession.mockReset(); site.url = "https://staging.peopleflow.tech/"; });

/** The app root has no page (odd/tasks/static-marketing-site.md L46, L47, L48): it answers a server-side redirect, so nothing renders before the destination. */
describe("app root /", () => {
  it.each([
    ["a visitor to the marketing site, which has the doors of both", { signedIn: false, role: null }, "https://staging.peopleflow.tech/"],
    ["an employer to their panel (the dashboard guard routes onboarding and stakeholders)", { signedIn: true, role: "recruiter" }, "/empresa/dashboard"],
    ["a candidate to their panel", { signedIn: true, role: "candidate" }, "/candidato/dashboard"],
    ["somebody with a session whose role could not be read to the login, which knows them, not out of the app", { signedIn: true, role: null }, "/empresa/login"],
  ] as const)("sends %s", async (_who, session, location) => {
    loadSession.mockResolvedValue(session);
    const response = await GET();
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(location);
    expect(await response.text()).toBe("");
  });

  it("never sends a visitor to itself for ever when the marketing site is not configured", async () => {
    site.url = "/";
    loadSession.mockResolvedValue({ signedIn: false, role: null });
    expect((await GET()).headers.get("location")).toBe("/empresa/login");
  });

  it("never lets a shared cache keep the per-session answer", async () => {
    loadSession.mockResolvedValue({ signedIn: true, role: "candidate" });
    const response = await GET();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(dynamic).toBe("force-dynamic");
  });

  it("resolves the session once per request, server-side", async () => {
    loadSession.mockResolvedValue({ signedIn: false, role: null });
    await GET();
    expect(loadSession).toHaveBeenCalledTimes(1);
  });
});
