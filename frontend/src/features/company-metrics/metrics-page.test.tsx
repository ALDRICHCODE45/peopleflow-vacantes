import "@testing-library/jest-dom/vitest";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
vi.mock("./actions", () => ({ loadMetricsAccessAction: vi.fn() }));
import { MetricsRestricted } from "./metrics-page";

afterEach(() => { cleanup(); vi.unstubAllEnvs(); });
it.each([["production", undefined], ["production", "1"], ["development", undefined], ["development", "api"], ["development", "1"]])("points the recruiter to their own history in %s with flag %s", (environment, flag) => {
  vi.stubEnv("NODE_ENV", environment); vi.stubEnv("NEXT_PUBLIC_VACANCY_TEAM_PROTOTYPE", flag);
  render(<MetricsRestricted />);
  expect(screen.getByRole("heading", { name: "Métricas restringidas" })).toBeVisible();
  expect(screen.getByText(/Solo el dueño y los stakeholders de la empresa pueden consultar las métricas\. Tus propios números están en «Mi historial de vacantes»\./)).toBeVisible();
});
