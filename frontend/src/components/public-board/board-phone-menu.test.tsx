import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { IdentityState } from "@/features/identity/identity-session";

// odd/tasks/public-board-chrome.md S11 (L24–L27; artboard design/board-mobile/01-compacto-con-marca.html): below 768 px the
// board header is the compact 56 px capsule and «Menú» opens a full-screen modal menu (scroll lock, focus trap, Escape
// returns focus) with a simple 48 px list. From 768 px up the header and its panel are S6's, unchanged
// (board-header.test.tsx runs with a wide viewport).

const { viewer, path, signOut, media } = vi.hoisted(() => ({
  viewer: { status: "loading", result: undefined } as Pick<IdentityState, "status" | "result">,
  path: { pathname: "/vacantes" },
  signOut: vi.fn<(url: string) => Promise<void>>(async () => {}),
  media: { phone: true, listeners: new Set<() => void>() },
}));
vi.mock("@/features/identity/role-hint", () => ({ clearRoleHint: () => {} }));
vi.mock("@/features/identity/identity-session", () => ({ useIdentity: () => viewer }));
vi.mock("next/navigation", () => ({ usePathname: () => path.pathname }));
vi.mock("@/lib/audit/sign-out", () => ({ signOutWithAudit: signOut }));
vi.mock("@/components/ui/dropdown-menu", async () => {
  const { menuDouble } = await import("@/components/data-table/test-menu");
  return { ...menuDouble, DropdownMenuLabel: ({ children }: { children: React.ReactNode }) => <div>{children}</div> };
});
import { MARKETING_SITE_URL } from "@/lib/marketing-site";
import { siteHref } from "./board-nav";
import { PublicBoardHeader } from "./board-header";
import { PHONE_QUERY } from "./phone-viewport";

function role(value: "candidate" | "recruiter" | null) {
  viewer.status = "ready";
  viewer.result = (value === null
    ? { ok: true, data: { role: null, user: null } }
    : { ok: true, data: { role: value, user: { id: "id", full_name: "Diego Ramírez Soto", email: "diego@example.com" } } }) as IdentityState["result"];
}
const banner = () => screen.getByRole("banner");
const menuButton = () => within(banner()).getByRole("button", { name: "Menú" });
function openMenu() {
  fireEvent.click(menuButton());
  return screen.getByRole("dialog", { name: "Menú" });
}
const names = (root: HTMLElement, role: "link" | "button") => within(root).getAllByRole(role).map(node => node.textContent?.trim());

beforeEach(() => {
  viewer.status = "loading"; viewer.result = undefined;
  path.pathname = "/vacantes";
  window.history.replaceState(null, "", "/vacantes?q=Go");
  media.phone = true; media.listeners.clear();
  signOut.mockClear();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() { return query === PHONE_QUERY ? media.phone : false; },
    media: query,
    addEventListener: (_: string, listener: () => void) => { if (query === PHONE_QUERY) media.listeners.add(listener); },
    removeEventListener: (_: string, listener: () => void) => { media.listeners.delete(listener); },
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.documentElement.style.overflow = ""; document.body.style.overflow = ""; window.history.replaceState(null, "", "/"); });

describe("S11 compact phone header (below 768 px)", () => {
  it("is a 56 px header: 6 px over a 50 px capsule (rem, so it grows with large text), 44 px logo target, «Menú» with its label", () => {
    render(<PublicBoardHeader />);
    expect(PHONE_QUERY).toBe("(max-width: 767.98px)");
    expect(banner().className).toMatch(/(^|\s)max-md:pt-1\.5(\s|$)/);
    const capsule = banner().querySelector<HTMLElement>("[data-pf-board-capsule]")!;
    for (const token of ["max-md:h-12.5", "max-md:min-h-0", "max-md:rounded-2xl", "max-md:p-0.75", "max-md:pl-3"]) expect(capsule.className.split(/\s+/)).toContain(token);
    const logo = within(banner()).getByRole("link", { name: /^PeopleFlow/ });
    expect(logo.className.split(/\s+/)).toContain("max-md:min-h-11");
    expect(menuButton()).toHaveTextContent("Menú");
    expect(menuButton().className.split(/\s+/)).toContain("max-md:w-auto");
  });

  it("the theme leaves the bar on phones (it lives in the menu)", () => {
    render(<PublicBoardHeader />);
    const theme = within(banner()).getByRole("button", { name: "Cambiar tema" });
    expect(theme.className.split(/\s+/)).toContain("max-md:hidden");
  });
});

describe("S11 full-screen phone menu", () => {
  it("visitor: a modal dialog with Vacantes · Buscar empleo · Deja tu CV · Para empresas (48 px rows), «Ingresar: Candidato / Empresa» and the theme", () => {
    viewer.status = "unauthenticated";
    render(<PublicBoardHeader />);
    const dialog = openMenu();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    // L32: «Menú» and «Cerrar» are borderless on phones.
    expect(menuButton().className.split(/\s+/)).toEqual(expect.arrayContaining(["max-md:border-transparent", "max-md:bg-transparent"]));
    expect(within(dialog).getByRole("button", { name: "Cerrar menú" }).className.split(/\s+/)).toEqual(expect.arrayContaining(["border-transparent", "bg-transparent"]));
    expect(dialog.className).toMatch(/\bfixed\b/);
    expect(dialog.className).toMatch(/\binset-0\b/);
    expect(dialog.className.split(/\s+/)).toContain("md:hidden");
    expect(menuButton()).toHaveAttribute("aria-expanded", "true");
    expect(menuButton()).toHaveAttribute("aria-controls", dialog.id);
    // S6's panel stays for 768–1279 only.
    expect(within(banner()).queryByRole("navigation", { name: "Principal (móvil)" })).toBeNull();
    const site = within(dialog).getByRole("navigation", { name: "Sitio" });
    expect(names(site, "link")).toEqual(["Vacantes", "Buscar empleoCon registro", "Deja tu CVSin registro", "Para empresas"]);
    const [vacantes, jobs, cv, employers] = within(site).getAllByRole("link");
    expect(vacantes).toHaveAttribute("href", "/vacantes");
    expect(vacantes).toHaveAttribute("aria-current", "page");
    expect(jobs).toHaveAttribute("href", siteHref("candidatos"));
    expect(cv).toHaveAttribute("href", siteHref("talento"));
    expect(employers).toHaveAttribute("href", MARKETING_SITE_URL);
    for (const row of [vacantes, jobs, cv, employers]) expect(row.className.split(/\s+/)).toContain("min-h-12");
    const signIn = within(dialog).getByRole("group", { name: "Ingresar" });
    expect(names(signIn, "link")).toEqual(["Candidato", "Empresa"]);
    expect(within(signIn).getByRole("link", { name: "Candidato" })).toHaveAttribute("href", "/candidato/login?next=%2Fvacantes%3Fq%3DGo");
    expect(within(signIn).getByRole("link", { name: "Empresa" })).toHaveAttribute("href", "/empresa/login");
    for (const link of within(signIn).getAllByRole("link")) expect(link.className.split(/\s+/)).toContain("min-h-11");
    const theme = within(dialog).getByRole("button", { name: "Cambiar tema" });
    expect(theme.className.split(/\s+/)).toContain("size-11");
    expect(within(dialog).getByText("Tema")).toBeVisible();
    // The old cards and descriptions are gone from the phone menu.
    expect(dialog).not.toHaveTextContent(/Publica vacantes y gestiona tu pipeline|regístrate y postúlate/);
  });

  it("locks the page scroll while open and restores it on close", () => {
    viewer.status = "unauthenticated";
    document.documentElement.style.overflow = "clip";
    render(<PublicBoardHeader />);
    openMenu();
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.click(screen.getByRole("button", { name: "Cerrar menú" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.documentElement.style.overflow).toBe("clip");
    expect(document.body.style.overflow).toBe("");
  });

  it("traps focus: it starts on «Cerrar», Tab from the last control wraps to the first and Shift+Tab back", () => {
    viewer.status = "unauthenticated";
    render(<PublicBoardHeader />);
    const dialog = openMenu();
    const close = within(dialog).getByRole("button", { name: "Cerrar menú" });
    expect(close).toHaveFocus();
    expect(close).toHaveTextContent("Cerrar");
    const focusables = [...dialog.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")];
    const last = focusables.at(-1)!;
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(focusables[0]).toHaveFocus();
    fireEvent.keyDown(focusables[0], { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
  });

  it("Escape closes it and returns focus to «Menú»; «Cerrar» too", () => {
    viewer.status = "unauthenticated";
    render(<PublicBoardHeader />);
    let dialog = openMenu();
    fireEvent.keyDown(within(dialog).getByRole("link", { name: "Empresa" }), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(menuButton()).toHaveFocus();
    expect(menuButton()).toHaveAttribute("aria-expanded", "false");
    dialog = openMenu();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cerrar menú" }));
    expect(menuButton()).toHaveFocus();
  });

  it("closes when the viewport grows past the phone range (no lock left behind)", () => {
    viewer.status = "unauthenticated";
    render(<PublicBoardHeader />);
    openMenu();
    media.phone = false;
    React.act(() => { for (const listener of media.listeners) listener(); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");
  });

  it("candidate: their account rows (L11 incl. «Configuración») and «Cerrar sesión» replace «Ingresar»; no «Deja tu CV»", async () => {
    role("candidate");
    render(<PublicBoardHeader />);
    const dialog = openMenu();
    expect(within(dialog).getByText("Diego Ramírez Soto")).toBeVisible();
    const account = within(dialog).getByRole("navigation", { name: "Tu cuenta" });
    expect(within(account).getAllByRole("link").map(link => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Mi panel", "/candidato/dashboard"], ["Mis postulaciones", "/candidato/postulaciones"], ["Guardadas", "/candidato/guardadas"],
      ["Mi perfil", "/candidato/perfil"], ["Mis CV", "/candidato/cvs"], ["Configuración", "/candidato/configuracion"],
    ]);
    for (const row of within(account).getAllByRole("link")) expect(row.className.split(/\s+/)).toContain("min-h-12");
    expect(names(within(dialog).getByRole("navigation", { name: "Sitio" }), "link")).toEqual(["Vacantes", "Para empresas"]);
    expect(within(dialog).queryByRole("group", { name: "Ingresar" })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Cambiar tema" })).toBeVisible();
    const logout = within(dialog).getByRole("button", { name: "Cerrar sesión" });
    expect(logout.className.split(/\s+/)).toContain("min-h-12");
    fireEvent.click(logout);
    await waitFor(() => expect(signOut).toHaveBeenCalledWith("/api/auth/cognito/logout?to=candidato"));
  });

  it("recruiter: the company rows and the employer logout", async () => {
    role("recruiter");
    render(<PublicBoardHeader />);
    const dialog = openMenu();
    expect(names(within(dialog).getByRole("navigation", { name: "Tu cuenta" }), "link")).toEqual(["Mi panel", "Vacantes de mi empresa", "Publicar vacante", "Configuración"]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cerrar sesión" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledWith("/api/auth/cognito/logout"));
  });

  it("following a link inside the menu closes it, even when the path doesn't change («Vacantes» on /vacantes)", () => {
    viewer.status = "unauthenticated";
    render(<PublicBoardHeader />);
    const dialog = openMenu();
    const vacantes = within(within(dialog).getByRole("navigation", { name: "Sitio" })).getByRole("link", { name: "Vacantes" });
    vacantes.addEventListener("click", event => event.preventDefault());
    fireEvent.click(vacantes);
    expect(screen.queryByRole("dialog", { name: "Menú" })).toBeNull();
    expect(menuButton()).toHaveAttribute("aria-expanded", "false");
    expect(document.body.style.overflow).toBe("");
  });

  it("loading: the site rows are there and the account row waits with a status", () => {
    render(<PublicBoardHeader />);
    const dialog = openMenu();
    expect(names(within(dialog).getByRole("navigation", { name: "Sitio" }), "link")).toEqual(["Vacantes", "Buscar empleoCon registro", "Deja tu CVSin registro", "Para empresas"]);
    expect(within(dialog).getByRole("status")).toHaveTextContent("Cargando tu sesión");
  });

  it("from 768 px up «Menú» still opens S6's panel, never the dialog", () => {
    media.phone = false;
    viewer.status = "unauthenticated";
    render(<PublicBoardHeader />);
    fireEvent.click(menuButton());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(within(banner()).getByRole("navigation", { name: "Principal (móvil)" })).toBeVisible();
    expect(document.body.style.overflow).toBe("");
  });
});
