import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
vi.mock("next/navigation", () => ({ usePathname: () => "/vacantes/no-existe" }));
vi.mock("@/features/identity/identity-session", () => ({ useIdentity: () => ({ status: "unauthenticated" }) }));
import { MARKETING_SITE_URL } from "@/lib/marketing-site";
import VacanteNoEncontradaLayout from "./layout";

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("«vacante no encontrada» has the board's connected header and the marketing footer (S6)", () => {
  render(<VacanteNoEncontradaLayout><h1>No encontramos esta vacante</h1></VacanteNoEncontradaLayout>);
  const header = screen.getByRole("banner");
  expect(header).toHaveAttribute("data-pf-board-header");
  expect(within(header).getByRole("link", { name: /^PeopleFlow/ })).toHaveAttribute("href", MARKETING_SITE_URL);
  expect(within(header).getByRole("navigation", { name: "Principal" })).toBeVisible();
  const footer = screen.getByRole("contentinfo");
  expect(screen.getByRole("main").compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
});
