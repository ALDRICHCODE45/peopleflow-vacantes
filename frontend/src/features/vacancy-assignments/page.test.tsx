import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
vi.mock("@/components/ui/dropdown-menu", async () => (await import("@/components/data-table/test-menu")).menuDouble);
vi.mock("@/components/ui/tooltip", async () => (await import("@/components/data-table/test-menu")).tooltipDouble);
vi.mock("./action-client", () => ({ createApiClient: () => ({ getHistory: async () => ({ items: [], next_cursor: null }) }) }));
import { AssignmentHistoryPage } from "./page";
afterEach(() => { cleanup(); vi.unstubAllEnvs(); window.history.replaceState(null, "", "/"); });
it.each([["production", undefined], ["production", "1"], ["production", "api"], ["development", undefined], ["development", "api"]])("reads the real history in %s with flag %s", async (environment, flag) => {
  vi.stubEnv("NODE_ENV", environment);
  vi.stubEnv("NEXT_PUBLIC_VACANCY_TEAM_PROTOTYPE", flag);
  window.history.replaceState(null, "", "/?state=error");
  render(<AssignmentHistoryPage />);
  expect(await screen.findByText("Todavía no has trabajado en vacantes")).toBeTruthy();
});
it("uses fixtures only in development with the fixture flag", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("NEXT_PUBLIC_VACANCY_TEAM_PROTOTYPE", "1");
  window.history.replaceState(null, "", "/?state=error");
  render(<AssignmentHistoryPage />);
  expect(await screen.findByText("No pudimos cargar tu historial")).toBeTruthy();
});
