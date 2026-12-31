import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { usePathname } from "next/navigation";
import { VACANCY_CONFIG_SECTIONS } from "@/features/employer-vacancies/vacancy-config/sections";
import Page from "./page";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: vi.fn(() => "/empresa/vacantes/123e4567-e89b-42d3-a456-426614174000/configuracion"),
  useRouter: vi.fn(() => ({ replace })),
}));
vi.mock("@/features/employer-vacancies/vacancy-config/section-facts", () => ({ useSectionFacts: () => ({}) }));
vi.mock("@/features/employer-vacancies/vacancy-config/shell", () => ({
  sectionSkeletons: () => <div data-testid="skeleton-proceso" />,
}));

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn((query: string) => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), media: query })),
  });
});
afterEach(cleanup);

it("shows the mobile section list with all four sections as links with visible focus", () => {
  render(<Page />);
  const nav = screen.getByRole("navigation", { name: "Apartados de configuración" });
  const links = within(nav).getAllByRole("link");
  expect(links).toHaveLength(VACANCY_CONFIG_SECTIONS.length);
  for (const [i, section] of VACANCY_CONFIG_SECTIONS.entries()) {
    expect(links[i]).toHaveTextContent(section.title);
    expect(links[i]).toHaveTextContent(section.fallback);
    expect(links[i]).toHaveAttribute("href", `/empresa/vacantes/123e4567-e89b-42d3-a456-426614174000/configuracion/${section.slug}`);
    expect(links[i].className).toContain("focus-visible:");
  }
});

it("redirects to proceso on desktop (md breakpoint and up)", () => {
  vi.mocked(window.matchMedia).mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as MediaQueryList);
  render(<Page />);
  expect(replace).toHaveBeenCalledExactlyOnceWith("/empresa/vacantes/123e4567-e89b-42d3-a456-426614174000/configuracion/proceso");
});

it("does not redirect on mobile", () => {
  render(<Page />);
  expect(replace).not.toHaveBeenCalled();
});

it("hides the mobile list on md with the md:hidden class", () => {
  render(<Page />);
  const container = screen.getByRole("navigation", { name: "Apartados de configuración" }).parentElement!;
  expect(container).toHaveClass("md:hidden");
});

it("shows skeleton content on desktop while the redirect navigates", () => {
  render(<Page />);
  const skeleton = screen.getByTestId("skeleton-proceso");
  expect(skeleton.closest(".hidden.md\\:flex")).not.toBeNull();
});
