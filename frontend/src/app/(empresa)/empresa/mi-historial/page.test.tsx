import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
vi.mock("@/components/company-dashboard/site-header", () => ({ SiteHeader: ({ title }: { title: string }) => <header><h1>{title}</h1></header> }));
vi.mock("@/features/vacancy-assignments/page", () => ({ AssignmentHistoryPage: () => <div>Historial propio</div> }));
import Page, { metadata } from "./page";
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });
it.each([["production", undefined], ["production", "1"], ["production", "api"], ["development", undefined], ["development", "api"], ["development", "1"]])("renders the history in %s with flag %s", (environment, flag) => {
  vi.stubEnv("NODE_ENV", environment); vi.stubEnv("NEXT_PUBLIC_VACANCY_TEAM_PROTOTYPE", flag);
  const { container } = render(<Page />);
  expect(metadata.title).toBe("Mi historial de vacantes");
  expect(screen.getByRole("heading", { name: "Mi historial de vacantes" })).toBeInTheDocument();
  expect(container.querySelector('[data-pf-page-content]')).toHaveClass("max-w-screen-2xl", "px-4", "lg:px-6");
  expect(screen.getByText("Historial propio")).toBeInTheDocument();
});
