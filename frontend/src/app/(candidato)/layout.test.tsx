import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const { readCookie, pathnameMock } = vi.hoisted(() => ({
  readCookie: vi.fn(),
  pathnameMock: vi.fn<() => string | null>(() => "/candidato/dashboard"),
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => readCookie(name) }) }));
vi.mock("next/navigation", () => ({ usePathname: () => pathnameMock(), useSearchParams: () => new URLSearchParams() }));

// Layout tests isolate SSR frame ownership; identity behavior is covered by identity/flow.test.tsx.
vi.mock("@/features/identity/identity-session", () => ({ IdentitySessionProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>, useIdentity: () => ({ status: "ready", result: { ok: true, data: { role: "candidate", user: { id: "candidate-id", email: "ximena@example.com", full_name: "Ximena Ruiz" } } } }) }));
vi.mock("@/features/identity/area-guards", () => ({ CandidateGuard: ({ children }: { children: React.ReactNode }) => <section data-testid="candidate-guard">{children}</section> }));

import CandidateLayout from "./layout";
import { CandidateShell } from "@/components/candidate-dashboard/candidate-shell";
vi.mock("@/features/psychometrics/workspace/load", () => ({ loadWorkspaceAssessmentsAction: async () => ({ ok: true, data: { items: [] } }) }));
import DashboardPage, { metadata as dashboardMetadata } from "./candidato/dashboard/page";
import PostulacionesPage, { metadata as postulacionesMetadata } from "./candidato/postulaciones/page";
import GuardadasPage, { metadata as guardadasMetadata } from "./candidato/guardadas/page";
import PerfilPage, { metadata as perfilMetadata } from "./candidato/perfil/page";
import CvsPage, { metadata as cvsMetadata } from "./candidato/cvs/page";
import ConfiguracionPage, { metadata as configuracionMetadata } from "./candidato/configuracion/page";

type Destination = { segment: string; title: string; Page: (props: Record<string, never>) => React.JSX.Element | Promise<React.JSX.Element>; metadata: { title?: unknown } };
const DESTINATIONS: Destination[] = [
  { segment: "dashboard", title: "Dashboard", Page: DashboardPage, metadata: dashboardMetadata },
  { segment: "postulaciones", title: "Postulaciones", Page: PostulacionesPage, metadata: postulacionesMetadata },
  { segment: "guardadas", title: "Vacantes guardadas", Page: GuardadasPage, metadata: guardadasMetadata },
  { segment: "perfil", title: "Perfil", Page: PerfilPage, metadata: perfilMetadata },
  { segment: "cvs", title: "CVs", Page: CvsPage, metadata: cvsMetadata },
  { segment: "configuracion", title: "Configuración", Page: ConfiguracionPage, metadata: configuracionMetadata },
];
const SEGMENTS = DESTINATIONS.map((destination) => destination.segment);
// Every candidate destination now mounts a verified workspace; no route stays a placeholder.
const routeSource = (segment: string) => readFileSync(join(process.cwd(), `src/app/(candidato)/candidato/${segment}/page.tsx`), "utf8");

function stubBrowserApis(innerWidth = 1280) {
  vi.stubGlobal("matchMedia", () => ({
    matches: false, media: "", onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: () => false,
  }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("innerWidth", innerWidth);
}

const renderLayout = async () => render(await CandidateLayout({ children: <p>contenido</p> }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  readCookie.mockReset();
  pathnameMock.mockReturnValue("/candidato/dashboard");
  localStorage.clear();
});

// odd/tasks/public-board-chrome.md S7: the group layout wraps the public board, whose HTML is cached at the CDN and must be
// the same for every viewer, so it reads nothing from the request. The sidebar preference is read by /candidato/*'s own
// layout (candidato/layout.test.tsx).
describe("(candidato) route-group layout reads nothing from the request", () => {
  beforeEach(stubBrowserApis);

  it("never touches cookies or headers and imports no request API", async () => {
    await renderLayout();
    expect(readCookie).not.toHaveBeenCalled();
    expect(readFileSync(join(process.cwd(), "src/app/(candidato)/layout.tsx"), "utf8")).not.toMatch(/next\/headers|cookies\(|headers\(/);
  });

  it("public group children render without a candidate guard", async () => {
    await renderLayout();
    expect(screen.getByText("contenido")).toBeVisible();
    expect(screen.queryByTestId("candidate-guard")).toBeNull();
  });

  it.each(["/vacantes", "/vacantes/0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e", "/vacante-no-encontrada"])("%s gets the board frame and no sidebar", async (pathname) => {
    pathnameMock.mockReturnValue(pathname);
    await renderLayout();
    expect(document.querySelector("[data-pf-public-board]")).not.toBeNull();
    expect(document.querySelector("[data-slot='sidebar-wrapper']")).toBeNull();
  });

  it("leaves /candidato/* to its own layout: no second candidate frame at the group level", async () => {
    await renderLayout();
    expect(document.querySelector("[data-slot='sidebar-wrapper']")).toBeNull();
    expect(screen.getByText("contenido")).toBeInTheDocument();
  });
});

describe("candidate destinations resolve as honest content-only routes", () => {
  beforeEach(stubBrowserApis);

  it.each(DESTINATIONS)("$title declares truthful metadata and exactly one matching heading", async ({ title, Page, metadata }) => {
    expect(metadata.title).toBe(title);
    render(<CandidateShell>{await Page({})}</CandidateShell>);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
    expect(document.querySelectorAll("main")).toHaveLength(1);
  });

  it("mounts the verified dashboard overview instead of a destination preview", async () => {
    render(<CandidateShell>{await DashboardPage()}</CandidateShell>);
    expect(document.querySelector("[data-pf-candidate-overview]")).not.toBeNull();
    expect(document.querySelector('[data-pf-destination="Dashboard"]')).toBeNull();
  });

  it("mounts the verified applications workspace instead of a destination preview", async () => {
    render(<CandidateShell>{await PostulacionesPage({})}</CandidateShell>);
    expect(document.querySelector("[data-pf-applications-workspace]")).not.toBeNull();
    expect(document.querySelector('[data-pf-destination="Postulaciones"]')).toBeNull();
  });

  it("mounts the verified saved vacancies workspace instead of a destination preview", () => {
    render(<CandidateShell><GuardadasPage /></CandidateShell>);
    expect(document.querySelector("[data-pf-saved-vacancies-workspace]")).not.toBeNull();
    expect(document.querySelector('[data-pf-destination="Vacantes guardadas"]')).toBeNull();
  });

  it("mounts the verified local profile workspace instead of a destination preview", () => {
    render(<CandidateShell><PerfilPage /></CandidateShell>);
    expect(document.querySelector("[data-pf-profile-workspace]")).not.toBeNull();
    expect(document.querySelector('[data-pf-destination="Perfil"]')).toBeNull();
  });

  it("mounts the verified CV inventory instead of a destination preview", () => {
    render(<CandidateShell><CvsPage /></CandidateShell>);
    expect(document.querySelector("[data-pf-cv-workspace]")).not.toBeNull();
    expect(document.querySelector('[data-pf-destination="CVs"]')).toBeNull();
  });

  it("mounts the verified settings workspace instead of a destination preview", () => {
    render(<CandidateShell><ConfiguracionPage /></CandidateShell>);
    expect(document.querySelector("[data-pf-settings-workspace]")).not.toBeNull();
    expect(document.querySelector('[data-pf-destination="Configuración"]')).toBeNull();
  });

  it.each(DESTINATIONS)("$title activates only its own sidebar destination", async ({ segment, title, Page }) => {
    pathnameMock.mockReturnValue(`/candidato/${segment}`);
    render(<CandidateShell>{await Page({})}</CandidateShell>);
    const nav = document.querySelector("[data-slot='sidebar-content']") as HTMLElement;
    const active = within(nav).getAllByRole("link").filter((link) => link.hasAttribute("data-active")).map((link) => link.textContent);
    expect(active).toEqual([title]);
  });

  it("keeps every candidate route content-only and free of side effects", () => {
    for (const segment of SEGMENTS) {
      const source = routeSource(segment);
      for (const owned of ["SidebarProvider", "Sidebar", "CandidateShell", "candidate-theme", "next/headers", "next/navigation"]) {
        expect(source, `${segment} must not own ${owned}`).not.toContain(owned);
      }
      for (const fake of ["use client", "fetch(", "localStorage", "document.cookie", "useState", "onClick", "<form", "<input", "window."]) {
        expect(source, `${segment} must not fake ${fake}`).not.toContain(fake);
      }
    }
  });
});
