import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Route awareness comes from the App Router pathname hook; the suite drives it
// directly instead of mounting the router. The create action still navigates
// through a native GET form, so no imperative navigation is exercised here.
const { pathnameMock, identityMock, companyMock, signOutMock, endSessionMock, notifyMock } = vi.hoisted(() => ({
  pathnameMock: vi.fn<() => string | null>(() => "/empresa/dashboard"),
  identityMock: vi.fn(),
  companyMock: vi.fn(),
  signOutMock: vi.fn<(options: { callbackUrl: string }) => Promise<void>>(async () => {}),
  endSessionMock: vi.fn(async () => {}),
  notifyMock: vi.fn(),
}));
vi.mock("next/navigation", () => ({ usePathname: () => pathnameMock() }));
vi.mock("@/features/identity/identity-session", () => ({ useIdentity: identityMock }));
vi.mock("@/features/employer-company/actions", () => ({ loadCompanyStateAction: companyMock }));
// The Base UI menu popup cannot be driven in jsdom without hanging (see nav-user.test),
// so the real NavUser renders as usual and a probe exposes the logout props the
// sidebar hands it; nav-user.tsx owns the menu item that consumes them.
vi.mock("./nav-user", async (importOriginal) => {
  const original = await importOriginal<typeof import("./nav-user")>();
  return {
    ...original,
    NavUser: (props: React.ComponentProps<typeof original.NavUser>) => (
      <>
        <original.NavUser {...props} />
        {props.onLogout && (
          <button
            type="button"
            data-testid="account-logout"
            disabled={props.logoutPending}
            aria-busy={props.logoutPending || undefined}
            aria-describedby={props.logoutStatusId}
            onClick={props.onLogout}
          >
            Cerrar sesión
          </button>
        )}
      </>
    ),
  };
});
const inboxCountMock = vi.hoisted(() => vi.fn(async (): Promise<unknown> => ({ ok: true, data: { todo: 0 } })));
vi.mock("@/features/inbox/actions", () => ({ countInboxAction: inboxCountMock }));
vi.mock("next-auth/react", () => ({ signOut: signOutMock }));
vi.mock("@/lib/audit/session-actions", () => ({ endSessionAction: endSessionMock }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: notifyMock }));

import { AppSidebar } from "./app-sidebar";
import { SidebarProvider } from "./ui/sidebar";
import { CompanyMembershipProvider } from "@/features/employer-company/company-membership-context";

const CREATE_VACANCY_ROUTE = "/empresa/vacantes/borradores/nuevo";

// Vitest runs from frontend/, so cwd-relative paths keep the assertions stable.
const source = readFileSync(
  join(process.cwd(), "src/components/company-dashboard/app-sidebar.tsx"),
  "utf8",
);

const PRINCIPAL_ITEMS = [
  "Dashboard",
  "Bandeja",
  "Calendario",
  "Vacantes",
  "Base de talento",
] as const;
const ORGANIZATION_ITEMS = [
  "Equipo",
  "Clientes",
  "Plantillas",
  "Sitio de empleo",
  "Configuración",
] as const;

// Every visible navigation destination is backed by a real App Router page.
const RESOLVED_DESTINATIONS = {
  Dashboard: "/empresa/dashboard",
  Bandeja: "/empresa/bandeja",
  Calendario: "/empresa/calendario",
  Vacantes: "/empresa/vacantes",
  "Base de talento": "/empresa/talento",
  Equipo: "/empresa/equipo",
  Clientes: "/empresa/clientes",
  Plantillas: "/empresa/plantillas",
  "Sitio de empleo": "/empresa/sitio",
  "Configuración": "/empresa/configuracion",
} as const;
const REMOVED_ITEMS = ["Mensajes", "Reportes"] as const;
const ALL_ITEMS = Object.keys(RESOLVED_DESTINATIONS);

// jsdom implements neither matchMedia nor ResizeObserver; the sidebar reads the
// first through `useIsMobile`, so it is stubbed to the desktop branch.
function stubBrowserApis() {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: false,
      media: "",
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    })),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("innerWidth", 1280);
}

function renderSidebar(pathname: string | null = "/empresa/dashboard") {
  pathnameMock.mockReturnValue(pathname);
  return render(
    <SidebarProvider>
      <AppSidebar />
    </SidebarProvider>,
  );
}

/** The nav label's control, whether it is a resolved link or an inert button. */
function navControl(label: string): HTMLElement {
  return (
    screen.queryByRole("link", { name: label }) ??
    screen.getByRole("button", { name: label })
  );
}

/** The nav labels currently carrying the active state. */
function activeLabels(): string[] {
  return ALL_ITEMS.filter((label) =>
    navControl(label).hasAttribute("data-active"),
  );
}

/** Returns the `[data-slot="sidebar-group"]` element carrying `label`. */
function groupLabeled(label: string): HTMLElement {
  const labels = Array.from(
    document.querySelectorAll("[data-slot='sidebar-group-label']"),
  );
  const match = labels.find((node) => node.textContent?.trim() === label);
  expect(match, `${label} group label`).toBeDefined();
  return match!.closest("[data-slot='sidebar-group']") as HTMLElement;
}

/**
 * Recruiting destinations of `group` in render order. Resolved items are links
 * and unresolved items are inert buttons, so the order check reads both roles
 * and skips the native create action that lives inside the same group.
 */
function groupDestinations(label: string): string[] {
  return Array.from(
    groupLabeled(label).querySelectorAll("[data-slot='sidebar-menu-button']"),
  )
    .filter((node) => node.closest("form") === null)
    .map((node) => node.textContent?.trim() ?? "");
}

const realIdentity = {
  status: "ready",
  result: { ok: true, data: { role: "recruiter", user: { id: "user-1", full_name: "Ana Pérez", email: "ana@empresa.mx" } } },
};
const realCompany = {
  kind: "exists", role: "owner", industryLabel: "Tecnología",
  company: { id: "company-1", name: "Empresa Real", rfc: "ABC123456789", industry_id: "i", status: "active", location: null, updated_at: "2026-10-20T12:00:00Z" },
};
beforeEach(() => {
  signOutMock.mockReset().mockResolvedValue(undefined);
  endSessionMock.mockReset().mockResolvedValue(undefined);
  notifyMock.mockReset();
  identityMock.mockReturnValue(realIdentity);
  companyMock.mockReset().mockReturnValue(new Promise(() => {}));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("company dashboard sidebar identity", () => {
  beforeEach(stubBrowserApis);

  it("replaces the stock company glyph and name with the PeopleFlow wordmark", () => {
    renderSidebar();

    expect(screen.queryByText("Acme Inc.")).toBeNull();
    expect(document.querySelector("svg.tabler-icon-inner-shadow-top")).toBeNull();

    const brand = screen.getByRole("link", { name: "PeopleFlow" });
    expect(brand).toHaveAttribute("href", "/empresa/dashboard");

    const marks = Array.from(brand.querySelectorAll("[data-brand='wordmark'] img"));
    expect(marks.map((img) => img.getAttribute("src"))).toEqual([
      expect.stringContaining("peopleflow-light"),
      expect.stringContaining("peopleflow-dark"),
    ]);
    // One mark per color scheme: the sidebar must stay correct in both themes
    // through the canonical brand classes, not through a hard-coded variant.
    expect(marks[0].className).toContain("brand-mark-light");
    expect(marks[1].className).toContain("brand-mark-dark");
  });

  it("fits the wordmark into the approved sidebar header geometry", () => {
    renderSidebar();

    const brand = screen.getByRole("link", { name: "PeopleFlow" });

    // The wordmark is 24px tall inside the shared 40px row with the approved
    // 6px padding override (28px of room), slightly larger than the old 20px glyph.

    expect(brand.className).toContain("h-10");
    expect(brand.className).toContain("data-[slot=sidebar-menu-button]:p-1.5!");

    for (const mark of Array.from(brand.querySelectorAll("[data-brand='wordmark'] img"))) {
      expect(mark.className).toContain("h-6");
      expect(mark.className).toContain("w-auto");
      expect(mark.className).not.toContain("h-8");
    }
  });

  it("keeps every sidebar row on the shared 40px hit target", () => {
    renderSidebar();

    const rows = Array.from(
      document.querySelectorAll("[data-slot='sidebar-menu-button']"),
    );
    expect(rows.length).toBeGreaterThan(0);

    for (const row of rows) {
      // Shared 40px targets fit inside the rail with equal horizontal insets.
      expect(row.className).toContain("h-10");
      expect(row.className).toContain("group-data-[collapsible=icon]:size-10!");
      expect(row.className).toContain("group-data-[collapsible=icon]:mx-auto");
      expect(row.className).toContain("group-data-[collapsible=icon]:justify-center");
      expect(row.className).not.toContain("h-8");
      expect(row.className).not.toContain("group-data-[collapsible=icon]:size-8!");
    }
  });

  it("introduces no raw color value", () => {
    expect(source).not.toMatch(/oklch\(|#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\s*\(/);
  });
});

describe("company dashboard sidebar navigation", () => {
  beforeEach(stubBrowserApis);

  it("labels the two recruiting groups", () => {
    renderSidebar();

    const labels = Array.from(
      document.querySelectorAll("[data-slot='sidebar-group-label']"),
    ).map((node) => node.textContent?.trim());

    expect(labels).toEqual(["Principal", "Organización"]);
  });

  it("lists the primary recruiting destinations in order", () => {
    renderSidebar();

    // Recruiting destinations keep their shared order, with no dead entry.
    expect(groupDestinations("Principal")).toEqual([...PRINCIPAL_ITEMS]);
  });

  it("lists the organization destinations in order", () => {
    renderSidebar();

    // Organization destinations, including settings, are all real links.
    expect(groupDestinations("Organización")).toEqual([...ORGANIZATION_ITEMS]);
  });

  it("renders the careers-site destination as a link with its contextual Tabler icon", () => {
    renderSidebar();

    const link = screen.getByRole("link", { name: "Sitio de empleo" });
    expect(link).toHaveAttribute("href", "/empresa/sitio");
    // One icon library per surface: the destinations keep Tabler marks.
    expect(link.querySelector("svg.tabler-icon")).not.toBeNull();
    expect(link.querySelector("svg.tabler-icon-world")).not.toBeNull();
    expect(link.querySelector("svg.lucide")).toBeNull();
  });

  it("binds every destination to an existing page and removes unresolved entries", () => {
    renderSidebar();

    for (const [label, href] of Object.entries(RESOLVED_DESTINATIONS)) {
      expect(
        screen.getByRole("link", { name: label }),
        `${label} destination`,
      ).toHaveAttribute("href", href);
      expect(existsSync(join(process.cwd(), "src/app/(empresa)", href.slice(1), "page.tsx")), href).toBe(true);
    }
    for (const label of REMOVED_ITEMS) {
      expect(screen.queryByRole("button", { name: label })).toBeNull();
      expect(screen.queryByRole("link", { name: label })).toBeNull();
    }
  });

  it.each([
    ["/empresa/dashboard", "Dashboard"],
    ["/empresa/vacantes", "Vacantes"],
    // Nested vacancy routes keep their section active.
    ["/empresa/vacantes/nueva", "Vacantes"],
    ["/empresa/vacantes/borradores/nuevo", "Vacantes"],
    ["/empresa/vacantes/abc-123/pipeline", "Vacantes"],
    ["/empresa/vacantes/", "Vacantes"],
    ["/empresa/equipo", "Equipo"],
    ["/empresa/equipo/maria-lopez", "Equipo"],
    ["/empresa/talento", "Base de talento"],
    ["/empresa/sitio", "Sitio de empleo"],
    ["/empresa/sitio/identidad", "Sitio de empleo"],
    ["/empresa/configuracion", "Configuración"],
  ])("activates only %s on the %s section", (pathname, expected) => {
    renderSidebar(pathname);

    expect(activeLabels()).toEqual([expected]);
  });

  it("does not activate a section for a sibling route that shares its prefix", () => {
    // None of these is a child of its similarly named section route.
    for (const pathname of [
      "/empresa/vacantes-archivadas",
      "/empresa/sitio-archivado",
      "/empresa/equipo-externo",
    ]) {
      renderSidebar(pathname);

      expect(activeLabels(), `${pathname} sibling`).toEqual([]);
      cleanup();
    }
  });

  it("activates nothing on an unmatched employer route", () => {
    renderSidebar("/empresa/reportes");

    expect(activeLabels()).toEqual([]);
  });

  it("never activates a destination for an empty or unrelated pathname", () => {
    for (const pathname of ["#", "", "/", null]) {
      renderSidebar(pathname);
      expect(activeLabels()).toEqual([]);
      cleanup();
    }
  });

  it("renames the quick-create action to the recruiting call to action", () => {
    renderSidebar();

    const cta = screen.getByRole("button", { name: "Nueva vacante" });
    // Solid violet is reserved for the page's own primary action.
    expect(cta.className).not.toMatch(/(^|\s)bg-primary(\s|$)/);
    expect(cta.className).toContain("border-border");
    expect(cta.className).toContain("min-w-8");

    expect(screen.queryByText("Quick Create")).toBeNull();
    expect(screen.queryByRole("button", { name: /inbox/i })).toBeNull();
  });

  it("drops the stock demo navigation definitions", () => {
    renderSidebar();

    for (const stock of [
      "Lifecycle",
      "Analytics",
      "Projects",
      "Team",
      "Documents",
      "Data Library",
      "Reports",
      "Word Assistant",
      "Settings",
      "Get Help",
      "Search",
      "Active Proposals",
      "Archived",
    ]) {
      expect(screen.queryByText(stock), `${stock} stock entry`).toBeNull();
    }

    for (const dead of [
      "navClouds",
      "Active Proposals",
      "Word Assistant",
      "Data Library",
      "IconCamera",
      "IconFileAi",
      "IconFileWord",
      "IconDatabase",
    ]) {
      expect(source, `${dead} dead definition`).not.toContain(dead);
    }
  });
});

describe("company dashboard sidebar create action", () => {
  beforeEach(stubBrowserApis);

  it("keeps the create action on native button semantics instead of a link", () => {
    renderSidebar();

    const cta = screen.getByRole("button", { name: "Nueva vacante" });

    expect(cta.tagName).toBe("BUTTON");
    // `SidebarMenuButton` defaults to a button and declares no type, so the
    // submit role has to be explicit for the surrounding form to be used.
    expect(cta).toHaveAttribute("type", "submit");
    expect(cta.closest("a")).toBeNull();
    expect(cta).not.toHaveAttribute("href");
    expect(screen.queryByRole("link", { name: "Nueva vacante" })).toBeNull();
  });

  it("opens the canonical draft editor through a native GET form", () => {
    renderSidebar();

    const cta = screen.getByRole("button", { name: "Nueva vacante" });
    const form = cta.closest("form");

    expect(form, "surrounding create-vacancy form").not.toBeNull();
    expect(form!.getAttribute("action")).toBe(CREATE_VACANCY_ROUTE);
    expect(form!.getAttribute("method")).toBe("get");
    // Native submission: the action is a real destination, so the control keeps
    // working without the client runtime.
    expect(form!.querySelector("a")).toBeNull();
  });

  it("declares no router, click handler or document navigation", () => {
    // Progressive enhancement only: route awareness is limited to the App Router
    // pathname hook; no imperative navigation, click handling, render-time
    // exception control flow or private Next context may appear.
    for (const forbidden of [
      "useRouter",
      "useSearchParams",
      "next/dist",
      "onClick",
      "window.location",
      "try {",
      "catch {",
    ]) {
      expect(
        source,
        `app-sidebar.tsx must not declare ${forbidden}`,
      ).not.toContain(forbidden);
    }

    // The destination is bound declaratively to the form action.
    expect(source).toContain(`action="${CREATE_VACANCY_ROUTE}"`);
    // The only App Router hook the sidebar owns is the pathname.
    expect(source).toContain('from "next/navigation"');
    expect(source).toContain("usePathname");
  });

  it("resolves real destinations through Next links", () => {
    renderSidebar("/empresa/vacantes");

    // The router-backed destinations use `next/link`, so client navigation and
    // prefetching stay with the framework instead of raw anchors.
    expect(source).toContain('import Link from "next/link"');
    expect(screen.getByRole("link", { name: "Vacantes" }).tagName).toBe("A");
  });

  it("keeps only real links alongside the native creation form", () => {
    renderSidebar();
    expect(document.querySelectorAll("[data-slot='sidebar-content'] a")).toHaveLength(10);
    expect(document.querySelectorAll("[data-slot='sidebar-content'] button")).toHaveLength(1);
    expect(document.querySelectorAll("a[href='#']")).toHaveLength(0);

    // The create form is the only form in the shell, and it wraps only the
    // create action.
    const forms = document.querySelectorAll("form");
    expect(forms).toHaveLength(1);
    expect(forms[0].textContent).toContain("Nueva vacante");
  });

  it("supplies useful account destinations instead of the generic placeholder menu", () => {
    // Base UI menu positioning cannot settle in jsdom (see nav-user.test).
    // Browser coverage exercises the actual portal and keyboard navigation.
    expect(source).toContain("menuItems={ACCOUNT_MENU}");
    for (const [label, href] of [["Configuración", "/empresa/configuracion"], ["Equipo", "/empresa/equipo"], ["Sitio de empleo", "/empresa/sitio"]]) {
      expect(source).toContain(`title: "${label}", href: "${href}"`);
    }
  });
});

describe("company dashboard sidebar account identity", () => {
  beforeEach(stubBrowserApis);

  it("renders the signed-in name, email, initials and real company, never the prototype account", async () => {
    companyMock.mockResolvedValue(realCompany);
    renderSidebar();

    const trigger = screen.getByRole("button", { name: /Ana Pérez/ });
    expect(trigger).toHaveTextContent("ana@empresa.mx");
    expect(await screen.findByText("Empresa Real")).toBeInTheDocument();
    expect(trigger).toHaveTextContent("Empresa Real");
    expect(screen.getByText("AP")).toHaveAttribute("data-slot", "avatar-fallback");
    expect(document.body).not.toHaveTextContent(/Tomás Ríos|tomas\.rios|Talent Lead|Nexo Labs/);
    expect(companyMock).toHaveBeenCalledTimes(1);
  });

  it("reserves the account block while identity is loading, without a placeholder name (audit M2)", () => {
    identityMock.mockReturnValue({ status: "loading" });
    renderSidebar();
    expect(screen.queryByRole("button", { name: /Mi cuenta/ })).toBeNull();
    expect(document.querySelector("[data-pf-nav-user-skeleton]")).toHaveAttribute("aria-hidden", "true");
    expect(document.body).not.toHaveTextContent(/Ana Pérez|ana@empresa.mx|Tomás|Nexo Labs|Talent Lead/);
    expect(companyMock).not.toHaveBeenCalled();
  });

  it("stays neutral when an identity result has no user", () => {
    identityMock.mockReturnValue({ status: "ready", result: { ok: true, data: { role: "recruiter" } } });
    renderSidebar();
    expect(screen.getByRole("button", { name: /Mi cuenta/ })).toBeInTheDocument();
    expect(companyMock).not.toHaveBeenCalled();
  });

  it("shows real identity without a company line while membership is loading", () => {
    companyMock.mockReturnValue(new Promise(() => {}));
    renderSidebar();
    expect(screen.getByRole("button", { name: /Ana Pérez/ })).toHaveTextContent("ana@empresa.mx");
    expect(document.body).not.toHaveTextContent(/Empresa Real|Nexo Labs|Talent Lead/);
  });

  it("omits the company line for a non-member", async () => {
    companyMock.mockResolvedValue({ kind: "none", industries: [] });
    await act(async () => { renderSidebar(); });
    const trigger = screen.getByRole("button", { name: /Ana Pérez/ });
    expect(trigger).toHaveTextContent("ana@empresa.mx");
    expect(trigger.querySelectorAll(".grid > span")).toHaveLength(2);
    expect(document.body).not.toHaveTextContent(/Empresa Real|Nexo Labs|Talent Lead| · /);
  });

  it.each(["none", "unauthenticated", "server_error", "no_response", "unrecognized_response"])("keeps identity without inventing a company on %s", async kind => {
    companyMock.mockResolvedValue({ kind, reference: {} });
    await act(async () => { renderSidebar(); });
    expect(screen.getByRole("button", { name: /Ana Pérez/ })).toHaveTextContent("ana@empresa.mx");
    expect(document.body).not.toHaveTextContent(/Empresa Real|Nexo Labs|Talent Lead/);
  });

  it("keeps identity and omits company when the company request rejects", async () => {
    companyMock.mockRejectedValue(new Error("private upstream detail"));
    await act(async () => { renderSidebar(); });
    expect(screen.getByRole("button", { name: /Ana Pérez/ })).toHaveTextContent("ana@empresa.mx");
    expect(document.body).not.toHaveTextContent(/Empresa Real|Nexo Labs|private upstream detail/);
  });

  it("shows a signed-in candidate's identity without company lookup or employer navigation", () => {
    identityMock.mockReturnValue({ ...realIdentity, result: { ok: true, data: { ...realIdentity.result.data, role: "candidate" } } });
    renderSidebar();
    expect(screen.getByRole("button", { name: /Ana Pérez/ })).toHaveTextContent("ana@empresa.mx");
    expect(screen.queryByRole("link", { name: "Vacantes" })).toBeNull();
    expect(companyMock).not.toHaveBeenCalled();
  });

  it("discards a previous account's company and ignores its late response after switching accounts", async () => {
    let resolvePrevious!: (state: typeof realCompany) => void;
    companyMock.mockReturnValueOnce(new Promise(resolve => { resolvePrevious = resolve; }));
    const view = renderSidebar();
    identityMock.mockReturnValue({ ...realIdentity, result: { ok: true, data: { ...realIdentity.result.data, user: { id: "user-2", full_name: "Luz Díaz", email: "luz@otra.mx" } } } });
    companyMock.mockResolvedValue({ kind: "none", industries: [] });
    await act(async () => { view.rerender(<SidebarProvider><AppSidebar /></SidebarProvider>); });
    await act(async () => { resolvePrevious(realCompany); });
    expect(screen.getByRole("button", { name: /Luz Díaz/ })).toHaveTextContent("luz@otra.mx");
    expect(document.body).not.toHaveTextContent(/Ana Pérez|Empresa Real/);
    expect(companyMock).toHaveBeenCalledTimes(2);
  });

  it("clears membership through sign-out even when the same account signs back in", async () => {
    companyMock.mockResolvedValueOnce(realCompany);
    const view = renderSidebar();
    expect(await screen.findByText("Empresa Real")).toBeInTheDocument();
    identityMock.mockReturnValue({ status: "unauthenticated" });
    view.rerender(<SidebarProvider><AppSidebar /></SidebarProvider>);
    expect(screen.getByRole("button", { name: /Mi cuenta/ })).toBeInTheDocument();
    expect(screen.queryByText("Empresa Real")).toBeNull();
    identityMock.mockReturnValue(realIdentity);
    view.rerender(<SidebarProvider><AppSidebar /></SidebarProvider>);
    expect(screen.getByRole("button", { name: /Ana Pérez/ })).toHaveTextContent("ana@empresa.mx");
    expect(screen.queryByText("Empresa Real")).toBeNull();
  });

  it("never embeds prototype account data in the sidebar", () => {
    expect(source).not.toMatch(/Tomás Ríos|tomas\.rios|Talent Lead|Nexo Labs/);
  });

  it("carries no stock avatar in the account data source", () => {
    // PDC-03: identity renders from initials only, so neither the field nor the
    // asset path may survive in the sidebar data.
    expect(source).not.toContain("/avatars");
    expect(source).not.toMatch(/\bavatar\b/i);
  });

  it("renders the initials fallback instead of an avatar image", () => {
    renderSidebar();

    expect(document.querySelectorAll("[data-slot='avatar-image']")).toHaveLength(0);
    // The only images left in the sidebar are the PeopleFlow wordmark marks.
    expect(
      document.querySelectorAll("img[src*='avatars']"),
    ).toHaveLength(0);

    const fallback = screen.getByText("AP");
    expect(fallback).toHaveAttribute("data-slot", "avatar-fallback");
    expect(fallback.className).toContain("bg-primary");
    expect(fallback.className).toContain("text-primary-foreground");
  });

  it("keeps the employer identity out of the PeopleFlow product brand slot", () => {
    renderSidebar();

    const brand = screen.getByRole("link", { name: "PeopleFlow" });
    expect(brand.textContent).not.toMatch(/Nexo|Tomás|Talent/);
  });
});

describe("company dashboard sidebar talent base visibility", () => {
  beforeEach(stubBrowserApis);

  it("hides «Base de talento» when the owner restricted it, keeping every other destination", async () => {
    companyMock.mockResolvedValue({ ...realCompany, role: "recruiter", canViewTalentBase: false });
    await act(async () => { renderSidebar(); });
    expect(screen.queryByRole("link", { name: "Base de talento" })).toBeNull();
    for (const label of ALL_ITEMS.filter(item => item !== "Base de talento")) expect(navControl(label)).toBeInTheDocument();
  });

  it("keeps «Base de talento» while the membership is loading and when access is granted", async () => {
    renderSidebar();
    expect(screen.getByRole("link", { name: "Base de talento" })).toHaveAttribute("href", "/empresa/talento");
    cleanup();
    companyMock.mockResolvedValue({ ...realCompany, role: "recruiter", canViewTalentBase: true });
    await act(async () => { renderSidebar(); });
    expect(screen.getByRole("link", { name: "Base de talento" })).toHaveAttribute("href", "/empresa/talento");
  });
});

describe("company dashboard sidebar audit entry (owner only)", () => {
  beforeEach(stubBrowserApis);

  it("shows «Auditoría» to the owner, last in Organización, linking to the audit page", async () => {
    companyMock.mockResolvedValue({ ...realCompany, role: "owner" });
    await act(async () => { renderSidebar(); });
    const link = screen.getByRole("link", { name: "Auditoría" });
    expect(link).toHaveAttribute("href", "/empresa/auditoria");
    expect(link.querySelector("svg.tabler-icon")).not.toBeNull();
    expect(groupDestinations("Organización")).toEqual([...ORGANIZATION_ITEMS, "Auditoría"]);
    expect(existsSync(join(process.cwd(), "src/app/(empresa)/empresa/auditoria/page.tsx"))).toBe(true);
  });

  it("activates only «Auditoría» on its own route and nested routes", async () => {
    companyMock.mockResolvedValue({ ...realCompany, role: "owner" });
    await act(async () => { renderSidebar("/empresa/auditoria"); });
    expect(screen.getByRole("link", { name: "Auditoría" })).toHaveAttribute("data-active");
    expect(activeLabels()).toEqual([]);
  });

  it("hides it from a recruiter and leaves every other entry as it was", async () => {
    companyMock.mockResolvedValue({ ...realCompany, role: "recruiter", canViewTalentBase: true });
    await act(async () => { renderSidebar(); });
    expect(screen.queryByRole("link", { name: "Auditoría" })).toBeNull();
    expect(groupDestinations("Principal")).toEqual([...PRINCIPAL_ITEMS]);
    expect(groupDestinations("Organización")).toEqual([...ORGANIZATION_ITEMS]);
  });

  it.each([
    ["while the membership is loading", () => companyMock.mockReturnValue(new Promise(() => {}))],
    ["when the membership is not found", () => companyMock.mockResolvedValue({ kind: "none", industries: [] })],
    ["when the membership read fails", () => companyMock.mockResolvedValue({ kind: "server_error", reference: {} })],
    ["when the membership read rejects", () => companyMock.mockRejectedValue(new Error("boom"))],
  ])("never shows it %s", async (_name, arrange) => {
    arrange();
    await act(async () => { renderSidebar(); });
    expect(screen.queryByRole("link", { name: "Auditoría" })).toBeNull();
    expect(groupDestinations("Organización")).toEqual([...ORGANIZATION_ITEMS]);
  });

  it("never shows it to a candidate", async () => {
    identityMock.mockReturnValue({ ...realIdentity, result: { ok: true, data: { ...realIdentity.result.data, role: "candidate" } } });
    companyMock.mockResolvedValue({ ...realCompany, role: "owner" });
    await act(async () => { renderSidebar(); });
    expect(screen.queryByRole("link", { name: "Auditoría" })).toBeNull();
  });

  it("keeps «Base de talento» restriction and the owner's entry independent", async () => {
    companyMock.mockResolvedValue({ ...realCompany, role: "owner", canViewTalentBase: true });
    await act(async () => { renderSidebar(); });
    expect(screen.getByRole("link", { name: "Base de talento" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Auditoría" })).toBeInTheDocument();
  });
});

describe("company dashboard sidebar sign-out (S3)", () => {
  beforeEach(stubBrowserApis);

  const logoutControl = () => screen.queryByTestId("account-logout");

  it("hands the account menu a «Cerrar sesión» action for an employer", () => {
    renderSidebar();
    expect(logoutControl()).toBeInTheDocument();
  });

  it("records the end of the session before NextAuth signs out through the Cognito logout", async () => {
    renderSidebar();
    await act(async () => { fireEvent.click(logoutControl()!); });

    expect(endSessionMock).toHaveBeenCalledTimes(1);
    expect(signOutMock).toHaveBeenCalledWith({ callbackUrl: "/api/auth/cognito/logout" });
    expect(endSessionMock.mock.invocationCallOrder[0]).toBeLessThan(signOutMock.mock.invocationCallOrder[0]);
    expect(notifyMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();
    expect(logoutControl()).not.toBeDisabled();
  });

  it("reports a sign-out failure without disclosing the exception", async () => {
    signOutMock.mockRejectedValueOnce(new Error("private-token"));
    renderSidebar();
    await act(async () => { fireEvent.click(logoutControl()!); });

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("No se cerró la sesión. Intenta nuevamente desde el menú.");
    expect(logoutControl()).toHaveAttribute("aria-describedby", status.id);
    expect(notifyMock).toHaveBeenCalledWith(expect.objectContaining({ type: "error" }));
    expect(document.body).not.toHaveTextContent(/private-token/);
    expect(JSON.stringify(notifyMock.mock.calls)).not.toContain("private-token");
    expect(logoutControl()).not.toBeDisabled();
  });

  it("shows the pending state and ignores a second click while the first sign-out is running", async () => {
    let finish!: () => void;
    signOutMock.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    renderSidebar();
    await act(async () => { fireEvent.click(logoutControl()!); });
    expect(logoutControl()).toBeDisabled();
    expect(logoutControl()).toHaveAttribute("aria-busy", "true");

    await act(async () => { fireEvent.click(logoutControl()!); });
    expect(endSessionMock).toHaveBeenCalledTimes(1);
    expect(signOutMock).toHaveBeenCalledTimes(1);
    await act(async () => { finish(); });
  });
});

describe("company dashboard sidebar metrics (stakeholder-metrics-v1 §1.2, D2, F8)", () => {
  beforeEach(stubBrowserApis);

  it("gives the owner «Métricas» in Organización, before «Auditoría»", async () => {
    companyMock.mockResolvedValue({ ...realCompany, role: "owner", canViewTalentBase: true, canViewMetrics: true });
    await act(async () => { renderSidebar(); });
    expect(screen.getByRole("link", { name: "Métricas" })).toHaveAttribute("href", "/empresa/metricas");
    expect(groupDestinations("Organización")).toEqual([...ORGANIZATION_ITEMS, "Métricas", "Auditoría"]);
    expect(groupDestinations("Principal")).toEqual([...PRINCIPAL_ITEMS]);
  });

  it("never shows «Métricas» to a recruiter (D2), leaving the rest as it was", async () => {
    companyMock.mockResolvedValue({ ...realCompany, role: "recruiter", canViewTalentBase: true, canViewMetrics: false });
    await act(async () => { renderSidebar(); });
    expect(screen.queryByRole("link", { name: "Métricas" })).toBeNull();
    expect(groupDestinations("Organización")).toEqual([...ORGANIZATION_ITEMS]);
  });

  it("reduces the stakeholder shell to Métricas plus the account menu, with no recruiting entry or create action", async () => {
    companyMock.mockResolvedValue({ ...realCompany, role: "stakeholder", canViewTalentBase: false, canViewMetrics: true });
    await act(async () => { renderSidebar("/empresa/metricas"); });
    expect(groupDestinations("Empresa Real")).toEqual(["Métricas", "Vacantes"]);
    expect(screen.getByRole("link", { name: "Métricas" })).toHaveAttribute("data-active");
    expect(screen.getByRole("link", { name: "Vacantes" })).not.toHaveAttribute("data-active");
    for (const label of [...PRINCIPAL_ITEMS.filter(item => item !== "Vacantes"), ...ORGANIZATION_ITEMS, "Auditoría"]) expect(screen.queryByRole("link", { name: label })).toBeNull();
    expect(screen.queryByRole("button", { name: "Nueva vacante" })).toBeNull();
    expect(screen.getByRole("link", { name: "PeopleFlow" })).toHaveAttribute("href", "/empresa/metricas");
    expect(screen.getByText("Stakeholder · Empresa Real")).toBeInTheDocument();
    expect(screen.getByTestId("account-logout")).toBeInTheDocument();
  });

  // S12: the stakeholder's own read-only «Vacantes» list; owners and recruiters keep the portfolio entry only.
  it("gives the stakeholder a «Vacantes» entry that opens the read-only list, not the recruiter portfolio", async () => {
    companyMock.mockResolvedValue({ ...realCompany, role: "stakeholder", canViewTalentBase: false, canViewMetrics: true });
    await act(async () => { renderSidebar("/empresa/stakeholder/vacantes"); });
    expect(screen.getByRole("link", { name: "Vacantes" })).toHaveAttribute("href", "/empresa/stakeholder/vacantes");
    expect(screen.getByRole("link", { name: "Vacantes" })).toHaveAttribute("data-active");
    expect(screen.getByRole("link", { name: "Métricas" })).not.toHaveAttribute("data-active");
    expect(document.querySelector('a[href="/empresa/vacantes"]')).toBeNull();
  });

  it("keeps «Vacantes» lit while a stakeholder reads the Documentos tab of one vacancy", async () => {
    companyMock.mockResolvedValue({ ...realCompany, role: "stakeholder", canViewTalentBase: false, canViewMetrics: true });
    await act(async () => { renderSidebar("/empresa/vacantes/123e4567-e89b-42d3-a456-426614174000/documentos"); });
    expect(screen.getByRole("link", { name: "Vacantes" })).toHaveAttribute("data-active");
  });

  it.each(["owner", "recruiter"] as const)("keeps one «Vacantes» entry, the portfolio, for a %s", async role => {
    companyMock.mockResolvedValue({ ...realCompany, role, canViewTalentBase: true, canViewMetrics: role === "owner" });
    await act(async () => { renderSidebar(); });
    expect(screen.getAllByRole("link", { name: "Vacantes" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Vacantes" })).toHaveAttribute("href", "/empresa/vacantes");
    expect(document.querySelector('a[href="/empresa/stakeholder/vacantes"]')).toBeNull();
  });

  it("shows no employer navigation on the invitation page to someone who is not a stakeholder yet", async () => {
    companyMock.mockResolvedValue({ kind: "none", industries: [] });
    await act(async () => { renderSidebar("/empresa/invitacion"); });
    expect(screen.queryByRole("button", { name: "Nueva vacante" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Vacantes" })).toBeNull();
  });
});

// Audit M2 (design/ui-audit/README.md #7): «Métricas», «Auditoría» and the account name appeared after the navigation was
// painted (identity, then the membership, resolve in the browser). Until both are known inside the employer frame the
// sidebar reserves its rows with skeletons of the same height; destinations never get inserted above or between rows.
describe("company dashboard sidebar while the session resolves", () => {
  beforeEach(stubBrowserApis);

  function renderFramed(pathname = "/empresa/equipo") {
    pathnameMock.mockReturnValue(pathname);
    return render(<CompanyMembershipProvider><SidebarProvider><AppSidebar /></SidebarProvider></CompanyMembershipProvider>);
  }
  const skeletonRows = () => document.querySelectorAll("[data-pf-nav-skeleton] [data-sidebar=menu-button]");
  const navLinks = () => Array.from(document.querySelectorAll("[data-sidebar=content] a[data-sidebar=menu-button]")).map(link => link.textContent?.trim());

  it.each([
    ["identity is loading", () => identityMock.mockReturnValue({ status: "loading" })],
    ["the membership is loading", () => companyMock.mockReturnValue(new Promise(() => {}))],
  ])("shows no destination, only reserved rows, while %s", async (_case, arrange) => {
    arrange();
    await act(async () => { renderFramed(); });
    expect(navLinks()).toEqual([]);
    expect(screen.queryByRole("button", { name: "Nueva vacante" })).toBeNull();
    // Nueva vacante + three principal rows, and the owner's six organization rows (the longest list).
    expect(skeletonRows()).toHaveLength(11);
    expect(document.querySelector("[data-pf-nav-skeleton]")).toHaveAttribute("aria-hidden", "true");
    expect(document.querySelector("[data-sidebar=content]")).toHaveAttribute("aria-busy", "true");
    expect(document.querySelector("[data-pf-nav-user-skeleton]")).not.toBeNull();
    expect(screen.queryByText("Mi cuenta")).toBeNull();
  });

  it("paints an owner's whole navigation at once when the membership arrives, Métricas and Auditoría included", async () => {
    let resolve!: (value: unknown) => void;
    companyMock.mockReturnValue(new Promise(done => { resolve = done; }));
    await act(async () => { renderFramed(); });
    expect(navLinks()).toEqual([]);
    await act(async () => { resolve({ ...realCompany, role: "owner", canViewTalentBase: true, canViewMetrics: true }); });
    expect(skeletonRows()).toHaveLength(0);
    expect(document.querySelector("[data-sidebar=content]")).not.toHaveAttribute("aria-busy");
    expect(navLinks()).toEqual(["Dashboard", "Bandeja", "Calendario", "Vacantes", "Base de talento", "Equipo", "Clientes", "Plantillas", "Sitio de empleo", "Configuración", "Métricas", "Auditoría"]);
    expect(screen.getByRole("button", { name: /Ana Pérez/ })).toHaveTextContent("Empresa Real");
  });

  it("says how many things wait in the inbox, and says nothing when there are none or it could not ask", async () => {
    companyMock.mockResolvedValue({ ...realCompany, role: "recruiter", canViewTalentBase: true, canViewMetrics: false });
    inboxCountMock.mockResolvedValueOnce({ ok: true, data: { todo: 5 } });
    await act(async () => { renderFramed(); });
    expect(screen.getByRole("link", { name: /^Bandeja ?, 5 por hacer$/ })).toHaveAttribute("href", "/empresa/bandeja");
    cleanup();
    inboxCountMock.mockResolvedValueOnce({ ok: false, code: "uncertain", reference: {} });
    await act(async () => { renderFramed(); });
    expect(screen.getByRole("link", { name: "Bandeja" })).toBeInTheDocument();
  });

  it("asks for no inbox on behalf of a stakeholder", async () => {
    inboxCountMock.mockClear();
    companyMock.mockResolvedValue({ ...realCompany, role: "stakeholder", canViewTalentBase: false, canViewMetrics: true });
    await act(async () => { renderFramed(); });
    expect(inboxCountMock).not.toHaveBeenCalled();
    expect(navLinks()).not.toContain("Bandeja");
    expect(navLinks()).not.toContain("Calendario");
  });

  it("paints a recruiter's shorter list in the same rows (the spare reserved rows just go)", async () => {
    companyMock.mockResolvedValue({ ...realCompany, role: "recruiter", canViewTalentBase: true, canViewMetrics: false });
    await act(async () => { renderFramed(); });
    expect(skeletonRows()).toHaveLength(0);
    expect(navLinks()).toEqual(["Dashboard", "Bandeja", "Calendario", "Vacantes", "Base de talento", "Equipo", "Clientes", "Plantillas", "Sitio de empleo", "Configuración"]);
  });

  it("falls back to the navigation it can show when the membership read fails, instead of waiting forever", async () => {
    companyMock.mockResolvedValue({ kind: "server_error", reference: {} });
    await act(async () => { renderFramed(); });
    expect(skeletonRows()).toHaveLength(0);
    expect(navLinks()).toEqual(["Dashboard", "Bandeja", "Calendario", "Vacantes", "Base de talento", "Equipo", "Clientes", "Plantillas", "Sitio de empleo", "Configuración"]);
  });
});
