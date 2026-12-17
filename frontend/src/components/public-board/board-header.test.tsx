import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { IdentityState } from "@/features/identity/identity-session";

const { viewer, path, signOut, steps } = vi.hoisted(() => {
  const steps: string[] = [];
  return {
    steps,
    viewer: { status: "loading", result: undefined } as Pick<IdentityState, "status" | "result">,
    path: { pathname: "/vacantes/abc", search: "q=Go" },
    signOut: vi.fn<(url: string) => Promise<void>>(async () => { steps.push("signOut"); }),
  };
});
vi.mock("@/features/identity/role-hint", () => ({ clearRoleHint: () => { steps.push("clearRoleHint"); } }));
vi.mock("@/features/identity/identity-session", () => ({ useIdentity: () => viewer }));
vi.mock("next/navigation", () => ({ usePathname: () => path.pathname, useSearchParams: () => new URLSearchParams(path.search) }));
vi.mock("@/lib/audit/sign-out", () => ({ signOutWithAudit: signOut }));
// Base UI positioning cannot settle in jsdom (design rules §13.7): the shared controller double stands in; Escape and focus
// return run against the real menu in tests/e2e/public-board-chrome.spec.ts.
vi.mock("@/components/ui/dropdown-menu", async () => {
  const { menuDouble } = await import("@/components/data-table/test-menu");
  return { ...menuDouble, DropdownMenuLabel: ({ children }: { children: React.ReactNode }) => <div>{children}</div> };
});
import { MARKETING_SITE_URL } from "@/lib/marketing-site";
import { PublicBoardHeader } from "./board-header";

function role(value: "candidate" | "recruiter" | null) {
  viewer.status = "ready";
  viewer.result = (value === null
    ? { ok: true, data: { role: null, user: null } }
    : { ok: true, data: { role: value, user: { id: "id", full_name: "Diego Ramírez Soto", email: "diego@example.com" } } }) as IdentityState["result"];
}
const banner = () => screen.getByRole("banner");
const logo = () => within(banner()).getByRole("link", { name: /PeopleFlow/ });
/** Opens the single account control and returns its menu. */
async function openMenu(name: RegExp | string) {
  const trigger = within(banner()).getByRole("button", { name });
  fireEvent.click(trigger);
  return { trigger, menu: await screen.findByRole("menu") };
}
const itemNames = (menu: HTMLElement) => within(menu).getAllByRole("menuitem").map(item => item.textContent?.trim());

beforeEach(() => {
  viewer.status = "loading"; viewer.result = undefined;
  path.pathname = "/vacantes/abc"; path.search = "q=Go";
  signOut.mockClear(); steps.length = 0;
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("S1 header «Marca mínima»", () => {
  it("loading reserves the control's width with a busy status and no private or visitor control", () => {
    render(<PublicBoardHeader />);
    const header = banner();
    expect(within(header).getByRole("status")).toHaveTextContent("Cargando tu sesión");
    expect(header.querySelector("[data-slot=skeleton]")).toHaveClass("w-28", "h-10");
    expect(within(header).queryByRole("button")).toBeNull();
    // The signed-in logo target until the session says otherwise: never a guess at the marketing site.
    expect(logo()).toHaveAttribute("href", "/vacantes");
  });

  it("visitor: the logo goes to the marketing site and «Ingresar ▾» holds sign-in, sign-up, companies and the theme", async () => {
    viewer.status = "unauthenticated";
    render(<PublicBoardHeader />);
    expect(logo()).toHaveAttribute("href", MARKETING_SITE_URL);
    expect(logo()).toHaveAccessibleName("PeopleFlow, ir al sitio de PeopleFlow");
    const { trigger, menu } = await openMenu("Ingresar");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(itemNames(menu)).toEqual(["Ingresar", "Crear cuenta", "Para empresasPublica vacantes y sigue tus procesos", "Tema oscuro"]);
    expect(within(menu).getByRole("menuitem", { name: "Ingresar" })).toHaveAttribute("href", "/candidato/login?next=%2Fvacantes%2Fabc%3Fq%3DGo");
    expect(within(menu).getByRole("menuitem", { name: "Crear cuenta" })).toHaveAttribute("href", "/candidato/registro?next=%2Fvacantes%2Fabc%3Fq%3DGo");
    expect(within(menu).getByRole("menuitem", { name: /Para empresas/ })).toHaveAttribute("href", MARKETING_SITE_URL);
  });

  it("visitor theme item flips the theme and names the next one", async () => {
    viewer.status = "unauthenticated";
    render(<PublicBoardHeader />);
    const { menu } = await openMenu("Ingresar");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Tema oscuro" }));
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    const reopened = await openMenu("Ingresar");
    expect(within(reopened.menu).getByRole("menuitem", { name: "Tema claro" })).toBeVisible();
    document.documentElement.classList.remove("dark"); document.documentElement.removeAttribute("data-theme"); localStorage.clear();
  });

  it("an unsafe return path never reaches the sign-in links", async () => {
    viewer.status = "unauthenticated"; path.pathname = "//evil.example";  path.search = "";
    render(<PublicBoardHeader />);
    const { menu } = await openMenu("Ingresar");
    expect(within(menu).getByRole("menuitem", { name: "Ingresar" })).toHaveAttribute("href", "/candidato/login");
    expect(within(menu).getByRole("menuitem", { name: "Crear cuenta" })).toHaveAttribute("href", "/candidato/registro");
  });

  it("candidate: logo → /vacantes; «DR Diego ▾» opens their space first and ends with Cerrar sesión", async () => {
    role("candidate");
    render(<PublicBoardHeader />);
    expect(logo()).toHaveAttribute("href", "/vacantes");
    expect(logo()).toHaveAccessibleName("PeopleFlow, inicio de la bolsa de vacantes");
    const trigger = within(banner()).getByRole("button", { name: "Cuenta de Diego Ramírez Soto" });
    expect(trigger).toHaveTextContent("DRDiego");
    const { menu } = await openMenu("Cuenta de Diego Ramírez Soto");
    // L11 «Menú cuenta: Sí, agregarla»: «Configuración» opens the candidate settings, next to the theme and the logout.
    expect(itemNames(menu)).toEqual(["Mi panel", "Mis postulaciones", "Guardadas", "Mi perfil", "Mis CV", "Configuración", "Tema oscuro", "Cerrar sesión"]);
    const hrefs = Object.fromEntries(["Mi panel", "Mis postulaciones", "Guardadas", "Mi perfil", "Mis CV", "Configuración"].map(name => [name, within(menu).getByRole("menuitem", { name }).getAttribute("href")]));
    expect(hrefs).toEqual({ "Mi panel": "/candidato/dashboard", "Mis postulaciones": "/candidato/postulaciones", Guardadas: "/candidato/guardadas", "Mi perfil": "/candidato/perfil", "Mis CV": "/candidato/cvs", Configuración: "/candidato/configuracion" });
    expect(within(menu).getByText("diego@example.com")).toBeVisible();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Cerrar sesión" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledWith("/api/auth/cognito/logout?to=candidato"));
    // The layout-only role hint leaves with the session, before it ends (L11).
    expect(steps).toEqual(["clearRoleHint", "signOut"]);
  });

  it("recruiter: logo → /vacantes; menu with Mi panel, Vacantes de mi empresa, Publicar vacante and an employer logout", async () => {
    role("recruiter");
    render(<PublicBoardHeader />);
    expect(logo()).toHaveAttribute("href", "/vacantes");
    const { menu } = await openMenu("Cuenta de Diego Ramírez Soto");
    expect(itemNames(menu)).toEqual(["Mi panel", "Vacantes de mi empresa", "Publicar vacante", "Configuración", "Tema oscuro", "Cerrar sesión"]);
    expect(within(menu).getByRole("menuitem", { name: "Configuración" })).toHaveAttribute("href", "/empresa/configuracion");
    expect(within(menu).getByRole("menuitem", { name: "Mi panel" })).toHaveAttribute("href", "/empresa/dashboard");
    expect(within(menu).getByRole("menuitem", { name: "Vacantes de mi empresa" })).toHaveAttribute("href", "/empresa/vacantes");
    expect(within(menu).getByRole("menuitem", { name: "Publicar vacante" })).toHaveAttribute("href", "/empresa/vacantes/nueva");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Cerrar sesión" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledWith("/api/auth/cognito/logout"));
    expect(steps).toEqual(["clearRoleHint", "signOut"]);
  });

  it("an account without a role gets «Completa tu cuenta» with the return path, never private links", async () => {
    role(null);
    render(<PublicBoardHeader />);
    expect(logo()).toHaveAttribute("href", "/vacantes");
    const { menu } = await openMenu("Tu cuenta");
    expect(itemNames(menu)).toEqual(["Completa tu cuenta", "Tema oscuro", "Cerrar sesión"]);
    expect(within(menu).getByRole("menuitem", { name: "Completa tu cuenta" })).toHaveAttribute("href", "/candidato/ingresar?next=%2Fvacantes%2Fabc%3Fq%3DGo");
  });

  it.each(["loading", "visitor", "candidate", "recruiter", "pending"] as const)("%s: one banner, no sidebar and no viewing-mode copy", (who) => {
    if (who === "visitor") viewer.status = "unauthenticated"; else if (who !== "loading") role(who === "pending" ? null : who);
    const { container } = render(<PublicBoardHeader />);
    expect(screen.getAllByRole("banner")).toHaveLength(1);
    expect(container.querySelector("[data-slot=sidebar], [data-slot=sidebar-wrapper]")).toBeNull();
    expect(container).not.toHaveTextContent(/Vista de candidato|Estás viendo|como las ve un candidato/i);
  });
});
