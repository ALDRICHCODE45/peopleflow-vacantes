import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/vacantes", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/features/identity/identity-session", () => ({ useIdentity: () => ({ status: "unauthenticated" }) }));
import VacancyLayout from "@/app/(candidato)/vacantes/layout";
import VacanteNoEncontradaLayout from "@/app/(candidato)/vacante-no-encontrada/layout";
import { PublicBoardFooter } from "./board-footer";
import { PublicBoardHeader } from "./board-header";

// odd/tasks/public-board-chrome.md S8 (L18): one content width with the marketing site (marketing/src/styles/tokens.css
// `--content-width: 1216px`, `--gutter: 32px`, 20 px below 640): the capsule's outer edges are the content's edges at every
// breakpoint, and the gap from the bar to the first content is the site's hero rhythm (88 px, 36 px below 768).
// tests/e2e/public-board-chrome.spec.ts measures the rendered edges.
const GUTTER = ["px-5", "sm:px-8"];
const CONTAINER = ["mx-auto", "w-full", "max-w-[1280px]", ...GUTTER];

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("S8 one content width for the site and the board", () => {
  it("header: the site's gutters around a capsule exactly as wide as the content (1216 px)", () => {
    render(<PublicBoardHeader />);
    const header = screen.getByRole("banner");
    expect(header).toHaveClass(...GUTTER);
    expect(header.className).not.toMatch(/\b(?:xl:)?px-(?:3|6)\b/);
    const capsule = header.querySelector("[data-pf-board-capsule]");
    expect(capsule).toHaveClass("mx-auto", "max-w-[1216px]");
    expect(capsule?.className).not.toMatch(/max-w-\[1180px\]/);
    // The phone menu lines up with the capsule.
    expect(header.querySelector("#pf-board-mobile-menu")).toHaveClass("left-5", "right-5", "sm:left-8", "sm:right-8");
  });

  it.each([
    ["/vacantes*", () => <VacancyLayout><h1>Vacantes</h1></VacancyLayout>],
    ["/vacante-no-encontrada", () => <VacanteNoEncontradaLayout><h1>No encontrada</h1></VacanteNoEncontradaLayout>],
  ])("%s: the content uses the site's container and the site's header→content gap", (_, ui) => {
    render(ui());
    const main = screen.getByRole("main");
    expect(main).toHaveClass(...CONTAINER, "pt-9", "md:pt-[88px]");
    expect(main.className).not.toMatch(/max-w-7xl|\bpx-4\b|lg:px-6|\bpy-6\b/);
  });

  it("footer: the same container", () => {
    render(<PublicBoardFooter />);
    expect(screen.getByRole("contentinfo").firstElementChild).toHaveClass(...CONTAINER);
  });
});
