import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env/server", () => ({ serverEnv: { apiBaseUrl: "https://api.example.test", apiTimeoutMs: 1000 } }));
vi.mock("@/lib/auth/action-session", () => ({ getActionAccessToken: vi.fn(async () => "token") }));
import { getActionAccessToken } from "@/lib/auth/action-session";
import { loadVacancyPermissionsAction } from "./vacancy-permissions-actions";

const a = "0198f5a2-7c1b-7ddd-9c2e-aaaaaaaaaaaa";
const b = "0198f5a2-7c1b-7ddd-9c2e-bbbbbbbbbbbb";
const fetchMock = vi.fn();
function respond(data: unknown, status = 200) { fetchMock.mockImplementation(async () => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } })); }
beforeEach(() => { vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); vi.mocked(getActionAccessToken).mockResolvedValue("token"); });

describe("GET /v2/me/company/vacancy-permissions (contract vacancy-permissions-v1, L8)", () => {
  it("asks once, no-store, with the bearer and the ids as one comma list, and returns the manageable ids", async () => {
    respond({ items: [{ id: b, allowed_actions: ["pause", "close"] }] });
    expect(await loadVacancyPermissionsAction([a, b])).toEqual({ ok: true, ids: [b] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://api.example.test/v2/me/company/vacancy-permissions?ids=${a},${b}`);
    expect(init.cache).toBe("no-store");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer token");
  });
  it("lowercases and de-duplicates before asking (any uppercase rejects the whole request)", async () => {
    respond({ items: [] });
    expect(await loadVacancyPermissionsAction([a.toUpperCase(), a, b])).toEqual({ ok: true, ids: [] });
    expect(fetchMock.mock.calls[0][0]).toBe(`https://api.example.test/v2/me/company/vacancy-permissions?ids=${a},${b}`);
  });
  it.each([
    ["no ids", []],
    ["more than 50 ids", Array.from({ length: 51 }, (_, index) => `0198f5a2-7c1b-7ddd-9c2e-${String(index).padStart(12, "0")}`)],
    ["a malformed id", [a, "not-a-uuid"]],
  ])("never sends %s", async (_, ids) => {
    expect(await loadVacancyPermissionsAction(ids)).toEqual({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([[401, "unauthenticated"], [403, "forbidden"], [403, "company_inactive"], [400, "invalid_request"], [500, "internal_error"]])("a %s %s grants nothing", async (status, code) => {
    respond({ error: "x", code }, status);
    expect(await loadVacancyPermissionsAction([a])).toEqual({ ok: false });
  });
  it("an unexpected body, a network failure or a missing session grants nothing", async () => {
    respond({ items: [{ id: a }] });
    expect(await loadVacancyPermissionsAction([a])).toEqual({ ok: false });
    fetchMock.mockRejectedValue(new Error("down"));
    expect(await loadVacancyPermissionsAction([a])).toEqual({ ok: false });
    fetchMock.mockReset();
    vi.mocked(getActionAccessToken).mockResolvedValue(undefined as unknown as string);
    expect(await loadVacancyPermissionsAction([a])).toEqual({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
