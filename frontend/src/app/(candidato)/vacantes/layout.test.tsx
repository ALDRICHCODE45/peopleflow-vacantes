import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
const { pathname, identity } = vi.hoisted(() => ({
  pathname: vi.fn(() => "/vacantes"),
  identity: { current: { status: "loading" } as { status: string; result?: unknown } },
}));
vi.mock("next/navigation", () => ({ usePathname: pathname, useSearchParams: () => new URLSearchParams() }));
vi.mock("@/features/identity/identity-session", () => ({ IdentitySessionProvider: ({ children }: { children: React.ReactNode }) => children, useIdentity: () => identity.current }));
vi.mock("@/features/identity/area-guards", () => ({ CandidateGuard: ({ children }: { children: React.ReactNode }) => <section data-testid="guard">{children}</section> }));
import GroupLayout from "../layout";
import PrivateLayout from "../candidato/layout";
import PublicLayout from "../../(public)/layout";
import VacancyLayout from "@/app/(candidato)/vacantes/layout";

const user = { id: "id", full_name: "Mariana Ortiz", email: "mariana@example.com" };
const VIEWERS = {
  loading: { status: "loading" },
  visitor: { status: "unauthenticated" },
  candidate: { status: "ready", result: { ok: true, data: { role: "candidate", user } } },
  recruiter: { status: "ready", result: { ok: true, data: { role: "recruiter", user } } },
  pending: { status: "ready", result: { ok: true, data: { role: null, user: null } } },
} as const;
const FORBIDDEN = /Vista de candidato|Estás viendo las vacantes como las ve un candidato|como las ve un candidato|Modo candidato/i;
beforeEach(() => {
  pathname.mockReturnValue("/vacantes");
  identity.current = VIEWERS.loading;
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const board = async () => render(await GroupLayout({ children: <VacancyLayout><h1>Contenido de la página</h1></VacancyLayout> }));

it.each(["/vacantes", "/vacantes/abc", "/vacantes/abc/postular"])("%s has the connected header (S6) and no sidebar, for every viewer (S1)", async (path) => {
  pathname.mockReturnValue(path);
  for (const [name, state] of Object.entries(VIEWERS)) {
    identity.current = state;
    const { container, unmount } = await board();
    expect(container.querySelector("[data-slot=sidebar-wrapper], [data-slot=sidebar], [data-sidebar]"), name).toBeNull();
    expect(within(container).queryByRole("button", { name: /toggle sidebar/i }), name).toBeNull();
    expect(within(container).getAllByRole("banner"), name).toHaveLength(1);
    expect(container.querySelector("header[data-pf-board-header]"), name).not.toBeNull();
    expect(container, name).not.toHaveTextContent(FORBIDDEN);
    expect(within(container).getAllByRole("heading", { level: 1 }), name).toHaveLength(1);
    unmount();
  }
});

it.each([
  { path: "/vacantes", footer: true },
  { path: "/vacantes/abc", footer: true },
  // The application form keeps the person on the task: no site-wide exits under it (S6, enclosed checkout).
  { path: "/vacantes/abc/postular", footer: false },
])("$path: the marketing footer under the board is $footer", async ({ path, footer }) => {
  pathname.mockReturnValue(path);
  for (const [name, state] of Object.entries(VIEWERS)) {
    identity.current = state;
    const { container, unmount } = await board();
    const footers = within(container).queryAllByRole("contentinfo");
    expect(footers, name).toHaveLength(footer ? 1 : 0);
    if (footer) {
      // After the content, never inside it.
      expect(screen.getByRole("main").compareDocumentPosition(footers[0]) & Node.DOCUMENT_POSITION_FOLLOWING, name).toBeTruthy();
      expect(within(footers[0]).getByRole("navigation", { name: "Legal" }), name).toBeVisible();
    }
    unmount();
  }
});

it.each([
  { path: "/vacantes", crumb: null },
  { path: "/vacantes/abc", crumb: { current: "Detalle de la vacante", parent: "Vacantes", href: "/vacantes" } },
  { path: "/vacantes/abc/postular", crumb: { current: "Postulación", parent: "Detalle de la vacante", href: "/vacantes/abc" } },
])("$path keeps its way back as a breadcrumb inside the content, never in the bar", async ({ path, crumb }) => {
  pathname.mockReturnValue(path);
  await board();
  const main = screen.getByRole("main");
  const header = screen.getByRole("banner");
  expect(within(header).queryByRole("navigation", { name: "Ruta de navegación" })).toBeNull();
  if (!crumb) { expect(within(main).queryByRole("navigation", { name: "Ruta de navegación" })).toBeNull(); return; }
  const nav = within(main).getByRole("navigation", { name: "Ruta de navegación" });
  const parent = within(nav).getByRole("link", { name: crumb.parent });
  expect(parent).toHaveAttribute("href", crumb.href);
  expect(parent).toHaveClass("min-h-10");
  expect(within(nav).getByText(crumb.current)).toHaveAttribute("aria-current", "page");
  expect(within(nav).queryByRole("heading")).toBeNull();
});

it("candidate-area routes outside /vacantes keep the candidate sidebar", async () => {
  pathname.mockReturnValue("/candidato/dashboard");
  identity.current = VIEWERS.candidate;
  render(await GroupLayout({ children: await PrivateLayout({ children: <h1>Privado</h1> }) }));
  expect(document.querySelectorAll("[data-slot=sidebar-wrapper]")).toHaveLength(1);
  expect(within(screen.getByTestId("guard")).getByRole("heading", { name: "Privado" })).toBeVisible();
  expect(document.querySelector("header[data-pf-board-header]")).toBeNull();
});

it("the companies route group renders children without PeopleFlow chrome or the app frame", () => {
  render(<PublicLayout><h1>Empresa</h1></PublicLayout>);
  expect(screen.getByRole("heading", { name: "Empresa" })).toBeVisible();
  expect(document.querySelector("[data-pf-public-navbar]")).toBeNull();
  expect(document.querySelector("footer")).toBeNull();
  expect(document.querySelector("[data-slot=sidebar-wrapper]")).toBeNull();
});

it("offers «Ir al contenido» before the header, pointing at the main content", async () => {
  await board();
  const skip = screen.getByRole("link", { name: "Ir al contenido" });
  expect(skip).toHaveAttribute("href", "#contenido-vacantes");
  expect(skip).toHaveClass("sr-only", "focus:not-sr-only");
  const content = document.getElementById("contenido-vacantes")!;
  expect(content).toBe(screen.getByRole("main"));
  expect(content).toContainElement(screen.getByRole("heading", { level: 1 }));
  expect(content).toHaveAttribute("tabindex", "-1");
  expect(skip.compareDocumentPosition(screen.getByRole("banner")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByTestId("guard")).toBeNull();
});
