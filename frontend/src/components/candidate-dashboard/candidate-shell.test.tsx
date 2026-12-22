import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// The shell never navigates itself, so the suite drives the pathname hook directly.
const { pathnameMock } = vi.hoisted(() => ({ pathnameMock: vi.fn<() => string | null>(() => "/candidato/dashboard") }));
vi.mock("next/navigation", () => ({ usePathname: () => pathnameMock() }));
// useLinkStatus only reports a pending navigation inside a real router; the suite drives it.
const { linkStatusMock } = vi.hoisted(() => ({ linkStatusMock: vi.fn(() => ({ pending: false })) }));
vi.mock("next/link", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/link")>()), useLinkStatus: () => linkStatusMock() }));
// Auth is covered by identity/flow.test.tsx; this suite tests the shared frame
// with an API identity, not the old prototype candidate.
vi.mock("@/features/identity/identity-session", () => ({ useIdentity: () => ({ result: { ok: true, data: { role: "candidate", user: { id: "id", full_name: "Ana Pérez", email: "ana@example.com" } } } }) }));
// The header bell (T3.6) reads the candidate inbox through server actions; the frame only needs a stable count.
vi.mock("@/features/notifications/actions", () => ({
  getCandidateUnreadCountAction: vi.fn(async () => ({ ok: true, data: { unread_count: 0, unread_notifications: 0 } })),
  listCandidateNotificationsAction: vi.fn(async () => ({ ok: false, reason: "no_response", reference: {} })),
}));

import { CandidateShell } from "./candidate-shell";
import { CandidateHeader } from "./candidate-header";
import { isActiveCandidateDestination } from "./candidate-sidebar";

// Sources as text for the coupling, palette and layout contracts. The candidate
// theme module is optional: the PeopleFlow violet primary lives in globals.css, so
// the correct state is no candidate-scoped override at all.
const source = (file: string) => {
  const path = join(process.cwd(), "src/components/candidate-dashboard", file);
  return existsSync(path) ? readFileSync(path, "utf8") : "";
};
const SHELL = source("candidate-shell.tsx"), SIDEBAR = source("candidate-sidebar.tsx");
const HEADER = source("candidate-header.tsx"), THEME = source("candidate-theme.module.css");
const SOURCES = [SHELL, SIDEBAR, HEADER, THEME];
const NAV = [["Dashboard", "/candidato/dashboard"], ["Postulaciones", "/candidato/postulaciones"], ["Vacantes guardadas", "/candidato/guardadas"], ["Perfil", "/candidato/perfil"], ["CVs", "/candidato/cvs"], ["Configuración", "/candidato/configuracion"]] as const;
const GROUPS = [["Mi búsqueda", ["Dashboard", "Postulaciones", "Vacantes guardadas"]], ["Mi perfil", ["Perfil", "CVs", "Configuración"]]] as const;

// jsdom implements neither matchMedia nor ResizeObserver; the sidebar reads the first.
function stubBrowserApis(innerWidth = 1280) {
  vi.stubGlobal("matchMedia", () => ({
    matches: false, media: "", onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: () => false,
  }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("innerWidth", innerWidth);
}

const sidebar = () => document.querySelector("[data-slot='sidebar']") as HTMLElement;
const navLinks = () => within(document.querySelector("[data-slot='sidebar-content']") as HTMLElement).getAllByRole("link");
const cookie = (name: string) => document.cookie.split("; ").find((e) => e.startsWith(`${name}=`))?.split("=")[1];
const activeLabels = () => NAV.map(([label]) => label).filter((label) => screen.getByRole("link", { name: label }).hasAttribute("data-active"));
function renderShell(pathname: string | null = "/candidato/dashboard", defaultOpen?: boolean, innerWidth = 1280) {
  pathnameMock.mockReturnValue(pathname);
  stubBrowserApis(innerWidth);
  return render(<CandidateShell defaultOpen={defaultOpen}><CandidateHeader /><p>contenido de la ruta</p></CandidateShell>);
}

afterEach(() => {
  cleanup(); vi.unstubAllGlobals();
  localStorage.clear();
  document.cookie = "sidebar_state=; max-age=0; path=/";
});

describe("candidate shell frame", () => {
  it("mounts one provider, clips the inset and keeps the native icon-rail geometry", async () => {
    const user = userEvent.setup();
    renderShell();
    expect(document.querySelectorAll("[data-slot='sidebar-wrapper']")).toHaveLength(1);
    expect(document.querySelectorAll("[data-slot='sidebar-inset']")).toHaveLength(1);
    expect(sidebar()).toHaveAttribute("data-variant", "inset");
    expect(screen.getByText("contenido de la ruta")).toBeInTheDocument();
    const wrapper = document.querySelector("[data-slot='sidebar-wrapper']") as HTMLElement;
    const inset = document.querySelector("[data-slot='sidebar-inset']") as HTMLElement;
    expect(wrapper.className).toContain("bg-primary/5");
    expect(inset.className).toContain("overflow-x-clip");
    expect(inset.className).not.toContain("overflow-x-hidden");
    expect(wrapper).toHaveClass("md:py-3");
    for (const token of ["md:overflow-clip", "md:peer-data-[variant=inset]:my-0", "md:peer-data-[variant=inset]:mr-3", "md:peer-data-[variant=inset]:rounded-3xl", "md:ring-1", "md:ring-primary/15", "md:peer-data-[variant=inset]:shadow-md"]) {
      expect(inset.className).toContain(token);
    }
    expect(SHELL).toContain('"--sidebar-width": "calc(var(--spacing) * 72)"');
    expect(SHELL).toContain('"--header-height": "calc(var(--spacing) * 12)"');
    expect(cookie("sidebar_state")).toBeUndefined();

    await user.click(screen.getByRole("button", { name: /toggle sidebar/i }));
    expect(sidebar()).toHaveAttribute("data-state", "collapsed");
    expect(sidebar()).toHaveAttribute("data-collapsible", "icon");

    // Candidate destinations reuse the employer's shared 40px default geometry:
    // no 48px `size="lg"` rows and no candidate-only icon-rail override.
    const destinations = navLinks();
    const brand = screen.getByRole("link", { name: "PeopleFlow" });
    for (const target of [brand, ...destinations]) {
      expect(target).toHaveAttribute("data-size", "default");
      expect(target.className).toContain("h-10");
      expect(target.className).toContain("group-data-[collapsible=icon]:size-10!");
      expect(target.className).toContain("group-data-[collapsible=icon]:mx-auto");
      expect(target.className).toContain("group-data-[collapsible=icon]:justify-center");
      expect(target.className).not.toContain("group-data-[collapsible=icon]:size-8!");
      expect(target.className).not.toContain("h-12");
    }
    expect(brand.className).toContain("data-[slot=sidebar-menu-button]:p-1.5!");
    expect(brand.querySelector("[data-brand='wordmark']")).toHaveAttribute("aria-hidden", "true");
    expect(within(brand).getByRole("img", { name: "PeopleFlow" }).querySelectorAll("img")).toHaveLength(2);
    for (const [label] of NAV) expect(screen.getByRole("link", { name: label })).toHaveAccessibleName(label);
    for (const target of destinations) {
      expect(target).toHaveAttribute("data-base-ui-tooltip-trigger");
      expect(target.querySelector("svg")).not.toBeNull();
    }
    expect(SIDEBAR).not.toContain("ICON_RAIL_TARGET");
    expect(SIDEBAR).not.toContain("group-data-[collapsible=icon]:size-10!");
    expect(SIDEBAR).not.toContain('size="lg"');
    expect(cookie("sidebar_state")).toBe("false");
  });

  it("honors a server-derived collapsed preference without touching the cookie", () => {
    renderShell("/candidato/perfil", false);
    expect(sidebar()).toHaveAttribute("data-state", "collapsed");
    expect(navLinks()).toHaveLength(7);
    expect(cookie("sidebar_state")).toBeUndefined();
  });

  it("opens the mobile offcanvas drawer on the same destinations", async () => {
    const user = userEvent.setup();
    renderShell("/candidato/perfil", undefined, 375);
    await user.click(screen.getByRole("button", { name: /toggle sidebar/i }));
    const drawer = await screen.findByRole("dialog");
    expect(drawer).toHaveAccessibleName("Navegación");
    expect(within(drawer).getByRole("link", { name: "Vacantes" })).toHaveAttribute("href", "/vacantes");
    expect(navLinks().map((link) => link.textContent)).toEqual(["Vacantes", ...NAV.map(([label]) => label)]);
    expect(within(drawer).getByRole("link", { name: "Perfil" })).toHaveAttribute("data-active");
    // The drawer keeps the shared account trigger, not a direct footer link.
    expect(within(drawer).getByRole("button", { name: /Ana Pérez/ })).toBeInTheDocument();
    expect(within(drawer).queryByRole("link", { name: /Ana Pérez/ })).toBeNull();
    expect(cookie("sidebar_state")).toBeUndefined();
  });
});

describe("candidate navigation", () => {
  it.each([true, false])("offers Vacantes as the first real destination (open=%s)", (defaultOpen) => {
    // The board itself has no candidate frame (public-board-chrome S1): the link leads out of the candidate area to it.
    renderShell("/candidato/dashboard", defaultOpen);
    const action = screen.getByRole("link", { name: "Vacantes" });
    expect(action).toHaveAttribute("href", "/vacantes");
    expect(action).not.toHaveAttribute("data-active");
    expect(action).toHaveAttribute("data-base-ui-tooltip-trigger");
    expect(document.querySelector("[data-slot='sidebar-content'] [data-slot='sidebar-menu-button']")).toBe(action);
    expect(navLinks()).toHaveLength(7);
  });

  it("swaps the Vacantes icon for the official spinner only while its navigation is pending", () => {
    renderShell("/candidato/dashboard");
    const link = screen.getByRole("link", { name: "Vacantes" });
    const icon = link.querySelector(".tabler-icon-search")!;
    const spinner = link.querySelector("[data-slot='spinner']")!;
    // Always rendered in the icon slot (no layout shift), hidden and still until pending.
    expect(spinner).toHaveAttribute("aria-hidden", "true");
    expect(spinner).toHaveClass("opacity-0", "animate-none");
    expect(icon).not.toHaveClass("opacity-0");
    cleanup();
    linkStatusMock.mockReturnValue({ pending: true });
    renderShell("/candidato/dashboard");
    const pendingLink = screen.getByRole("link", { name: "Vacantes" });
    // Shown after 100 ms, so a fast navigation never flashes it (official useLinkStatus guidance).
    expect(pendingLink.querySelector("[data-slot='spinner']")).toHaveClass("opacity-100", "delay-100", "animate-spin");
    expect(pendingLink.querySelector(".tabler-icon-search")).toHaveClass("opacity-0", "delay-100");
    linkStatusMock.mockReturnValue({ pending: false });
  });

  it("lists the six destinations in order, grouped, as resolved Next links", () => {
    renderShell();
    const groupNodes = Array.from(document.querySelectorAll("[data-slot='sidebar-group']"));
    const groupLabels = Array.from(document.querySelectorAll("[data-slot='sidebar-group-label']")).map((node) => node.textContent?.trim());
    expect(groupLabels).toEqual(GROUPS.map(([label]) => label));
    for (const [label, expected] of GROUPS) {
      const group = groupNodes.find((node) => node.querySelector("[data-slot='sidebar-group-label']")?.textContent?.trim() === label) as HTMLElement;
      expect(within(group).getAllByRole("link").map((link) => link.textContent)).toEqual([...expected]);
    }
    expect(navLinks().map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Vacantes", "/vacantes"], ...NAV]);
    for (const link of navLinks()) expect(link.getAttribute("href")).not.toBe("#");
    expect(SIDEBAR).not.toMatch(/href=["']?#/);
    expect(SIDEBAR).toMatch(/import Link(, \{ useLinkStatus \})? from "next\/link"/);
    expect(SIDEBAR).toContain('from "next/navigation"');
  });

  it("activates on the exact route and its descendants only", () => {
    expect(isActiveCandidateDestination("/candidato/perfil", "/candidato/perfil")).toBe(true);
    expect(isActiveCandidateDestination("/candidato/perfil", "/candidato/perfil/editar")).toBe(true);
    expect(isActiveCandidateDestination("/candidato/cvs", "/candidato/cvs/")).toBe(true);
    expect(isActiveCandidateDestination("/candidato/perfil", "/candidato/perfiles")).toBe(false);
    expect(isActiveCandidateDestination("/candidato/perfil", null)).toBe(false);
  });

  it.each(["/vacantes", "/vacantes/abc", "/vacantes/abc/postular", "/vacante-no-encontrada"])("%s renders without the candidate frame (public-board-chrome S1)", (pathname) => {
    pathnameMock.mockReturnValue(pathname); stubBrowserApis(1280);
    render(<CandidateShell><p>contenido de la ruta</p></CandidateShell>);
    expect(document.querySelector("[data-slot=sidebar-wrapper], [data-slot=sidebar]")).toBeNull();
    expect(document.querySelector("[data-pf-public-board]")).not.toBeNull();
  });

  it.each([
    ["/candidato/dashboard", "Dashboard"], ["/candidato/postulaciones", "Postulaciones"], ["/candidato/postulaciones/abc-123", "Postulaciones"],
    ["/candidato/guardadas", "Vacantes guardadas"], ["/candidato/guardadas/abc-123", "Vacantes guardadas"],
    ["/candidato/perfil", "Perfil"], ["/candidato/cvs", "CVs"], ["/candidato/configuracion/seguridad", "Configuración"],
  ])("activates only %s on the %s destination", (pathname, expected) => {
    renderShell(pathname);
    expect(activeLabels()).toEqual([expected]);
  });

  it.each(["/candidato/mensajes", "/candidato/perfiles", "/candidato/postulaciones-archivadas", "/candidato/vacantes-guardadas", "/empresa/dashboard", "/", "", null])("leaves every destination inactive on %s", (pathname) => {
    renderShell(pathname);
    expect(activeLabels()).toEqual([]);
  });
});

describe("candidate identity", () => {
  it("adopts the shared NavUser account composition for the candidate identity", () => {
    renderShell();
    const footer = document.querySelector("[data-slot='sidebar-footer']") as HTMLElement;
    // Shared composition: shadcn Avatar + DropdownMenu trigger, not a plain link
    // and not a hand-rolled initials span.
    expect(within(footer).queryByRole("link", { name: /Ana Pérez/ })).toBeNull();
    expect(within(footer).getByRole("button", { name: /Ana Pérez/ })).toBeInTheDocument();
    expect(footer.querySelector("[data-pf-action-status-slot]")).toBeNull();
    expect(within(footer).queryByRole("status")).toBeNull();
    expect(footer.querySelector("[data-slot='avatar']")).not.toBeNull();
    expect(within(footer).getByText("AP")).toBeInTheDocument();
    expect(within(footer).getByText("ana@example.com")).toBeInTheDocument();
    expect(SIDEBAR).toContain('from "./candidate-nav-user"');
    expect(SIDEBAR).toContain("<CandidateNavUser");
    expect(SIDEBAR).not.toContain("CANDIDATE_IDENTITY");
    expect(SIDEBAR).not.toContain("candidateInitials");
    expect(SIDEBAR).not.toContain("bg-sidebar-primary");
    expect(SIDEBAR).not.toContain('"XB"');
    // Candidate menu entries stay real candidate routes; employer-only actions never leak in.
    for (const employerOnly of ["Cerrar sesión", "Plan y facturación", "Notificaciones", "IconLogout", "IconCreditCard", "IconNotification"]) {
      expect(SIDEBAR, employerOnly).not.toContain(employerOnly);
    }
  });

  it("keeps hiring-side identity, demo copy, fake actions and coupling out", () => {
    renderShell();
    const forbidden = [
      "Nexo Labs", "Tomás Ríos", "Talent Lead", "Acme Inc.", "Camila Núñez", "Nueva vacante", "Cerrar sesión", "Plan y facturación", "Notificaciones", "m@example.com", "EmployerShell", "AppSidebar", "SiteHeader",
      "employer", "dashboard-01-theme", "IconLogout", "IconCreditCard", "document.cookie", "next/headers", "cookies(", "useRouter", "next/dist", "window.location", "fetch(", "onClick",
      "localStorage", "try {", "catch {",
    ];
    for (const value of forbidden) {
      expect(screen.queryByText(value), value).toBeNull();
      for (const file of SOURCES) expect(file, `${value} in the candidate frame`).not.toContain(value);
    }
  });
});

describe("candidate route header", () => {
  it("keeps Dashboard as the default title with one canonical theme control", () => {
    renderShell();
    const header = document.querySelector("header")!;
    const heading = within(header).getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Dashboard");
    expect(heading).not.toHaveAttribute("aria-current");
    expect(within(header).queryByRole("navigation")).toBeNull();
    expect(within(header).getByRole("button", { name: /toggle sidebar/i })).toBeInTheDocument();
    expect(header.querySelector("[data-slot='separator']")).not.toBeNull();
    expect(document.querySelectorAll("[data-pf-theme-toggle]")).toHaveLength(1);
    expect(within(header).getAllByRole("button", { name: /^Notificaciones/ })).toHaveLength(1);
    expect(HEADER).toContain('import { ThemeToggle } from "@/components/theme/theme-toggle"');
    expect(HEADER).not.toMatch(/useState|localStorage|pf-theme/);
  });

  it("renders a linked parent crumb with the current label as the page heading", () => {
    stubBrowserApis();
    render(<CandidateShell><CandidateHeader title="Perfil" parent={{ label: "Mi perfil", href: "/candidato/perfil" }} /></CandidateShell>);
    const header = document.querySelector("header")!;
    const nav = within(header).getByRole("navigation", { name: "Ruta de navegación" });
    expect(within(nav).getByRole("link", { name: "Mi perfil" })).toHaveAttribute("href", "/candidato/perfil");
    const heading = within(header).getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Perfil");
    expect(heading).toHaveAttribute("aria-current", "page");
    expect(nav.contains(heading)).toBe(false);
    expect(HEADER).toContain('import Link from "next/link"');
  });
});

describe("candidate PeopleFlow violet primary", () => {
  it("inherits the global violet primary instead of a candidate-scoped override", () => {
    // globals.css owns the violet preset for `--primary`/`--sidebar-primary`; any
    // candidate-scoped restatement silently repaints the whole profile.
    expect([...THEME.matchAll(/(--[a-z-]+)\s*:/gu)].map(([, token]) => token)).toEqual([]);
    for (const cyan of ["#0e7490", "#22d3ee", "#0c0912"]) expect(THEME.toLowerCase(), cyan).not.toContain(cyan);
    for (const file of SOURCES) expect(file.toLowerCase()).not.toMatch(/#0e7490|#22d3ee|#0c0912/u);
    expect(SHELL).not.toContain("--primary");
    // The frame keeps its tint, which now derives from the peopleflow violet primary.
    renderShell();
    expect(document.querySelector("[data-slot='sidebar-wrapper']")).toHaveClass("bg-primary/5");
  });
});

// The card frame: from md the inset is a viewport-tall card whose four corners stay
// visible; the header bar is pinned inside it and only the content region scrolls.
// Below md nothing changes: the document keeps its normal scroll.
describe("candidate shell scroll card", () => {
  const scrollArea = () => document.querySelector("[data-slot='candidate-scroll-area']") as HTMLElement;
  const mdTokens = (el: Element) => el.className.split(/\s+/);
  const baseTokens = (el: Element) => mdTokens(el).filter((token) => !token.includes(":"));

  it("sizes the inset to the viewport from md and scrolls only the content region inside it", async () => {
    renderShell();
    const inset = document.querySelector("[data-slot='sidebar-inset']") as HTMLElement;
    await waitFor(() => expect(scrollArea()).not.toBeNull());
    // The inset className stays shared with the employer frame (employer-shell.test.tsx parity).
    expect(inset.className).not.toMatch(/md:h-|overflow-y|overflow-hidden/);
    expect(scrollArea().parentElement).toBe(inset);
    // 1.5rem = the provider's md:py-3 on both edges, so the card bottom never leaves the viewport.
    expect(scrollArea()).toHaveClass("flex", "flex-1", "flex-col", "md:h-[calc(100dvh-1.5rem-var(--header-height))]", "md:flex-none", "md:min-h-0", "md:overflow-y-auto", "md:overscroll-contain", "md:mt-(--header-height)", "md:rounded-b-3xl");
    expect(within(scrollArea()).getByText("contenido de la ruta")).toBeInTheDocument();
    // Phones keep the document scroll: no unprefixed height, overflow or offset tokens.
    for (const el of [inset, scrollArea()]) {
      expect(baseTokens(el).filter((token) => /^(h-|overflow-y|overscroll|mt-)/.test(token))).toEqual([]);
    }
  });

  it("pins the header bar at the top of the card instead of scrolling it", async () => {
    renderShell();
    const header = await waitFor(() => document.querySelector("header") as HTMLElement);
    // The header renders inside the scroll region (pages own it), but from md its containing
    // block is the positioned inset, so it neither scrolls nor gets clipped by the region.
    expect(header).toHaveClass("md:absolute", "md:inset-x-0", "md:top-0", "md:z-10", "md:rounded-t-3xl", "md:bg-background");
    expect(baseTokens(header)).not.toContain("absolute");
    expect(scrollArea()).not.toHaveClass("relative");
  });

  it("returns the content region to the top on a route change, not on a same-route render", async () => {
    const { rerender } = renderShell("/candidato/dashboard");
    await waitFor(() => expect(scrollArea()).not.toBeNull());
    scrollArea().scrollTop = 480;
    rerender(<CandidateShell><CandidateHeader /><p>contenido de la ruta</p></CandidateShell>);
    await waitFor(() => expect(scrollArea().scrollTop).toBe(480));
    pathnameMock.mockReturnValue("/candidato/perfil");
    rerender(<CandidateShell><CandidateHeader title="Perfil" /><p>otra ruta</p></CandidateShell>);
    await waitFor(() => expect(scrollArea().scrollTop).toBe(0));
  });
});
