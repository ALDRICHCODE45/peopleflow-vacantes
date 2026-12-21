import { afterEach, expect, it, vi } from "vitest";
import Page from "./page";
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));
vi.mock("@/features/vacancy-team/prototype", () => ({ TeamPrototype: vi.fn(() => null) }));
vi.mock("@/features/vacancy-team/api", () => ({ TeamApi: vi.fn(() => null) }));
afterEach(() => vi.unstubAllEnvs());
const params = Promise.resolve({ jobId: "10000000-0000-4000-8000-000000000001" });
it.each([["production", undefined], ["production", ""], ["production", "api"], ["production", "other"], ["production", "1"], ["development", undefined], ["development", ""], ["development", "api"]])("renders the real team in %s with flag %s", async (environment, flag) => {
  vi.stubEnv("NODE_ENV", environment); vi.stubEnv("NEXT_PUBLIC_VACANCY_TEAM_PROTOTYPE", flag);
  const { TeamApi } = await import("@/features/vacancy-team/api");
  const element = await Page({ params, searchParams: Promise.resolve({ fixture: "shared" }) });
  expect(element.type).toBe(TeamApi);
  expect(element.props).toEqual({ vacancyId: (await params).jobId });
});
it("has no route without a vacancy id", async () => {
  vi.stubEnv("NODE_ENV", "production");
  await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_NOT_FOUND");
});
it("selects a fixture only after explicit development opt-in", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("NEXT_PUBLIC_VACANCY_TEAM_PROTOTYPE", "1");
  expect((await Page({ searchParams: Promise.resolve({ fixture: "shared" }) })).props).toMatchObject({ fixture: "shared" });
  expect((await Page({ searchParams: Promise.resolve({ fixture: "unknown" }) })).props).toMatchObject({ fixture: "owner" });
});
