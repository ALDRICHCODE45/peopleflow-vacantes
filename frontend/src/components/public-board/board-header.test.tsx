import * as React from "react";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { IdentityState } from "@/features/identity/identity-session";

const { viewer, path, signOut, steps } = vi.hoisted(() => {
  const steps: string[] = [];
  return {
    steps,
    viewer: { status: "loading", result: undefined } as Pick<IdentityState, "status" | "result">,
    path: { pathname: "/vacantes" },
    signOut: vi.fn<(url: string) => Promise<void>>(async () => { steps.push("signOut"); }),
  };
});
vi.mock("@/features/identity/role-hint", () => ({ clearRoleHint: () => { steps.push("clearRoleHint"); } }));
vi.mock("@/features/identity/identity-session", () => ({ useIdentity: () => viewer }));
vi.mock("next/navigation", () => ({ usePathname: () => path.pathname }));
vi.mock("@/lib/audit/sign-out", () => ({ signOutWithAudit: signOut }));
// Base UI positioning cannot settle in jsdom (design rules §13.7): the shared controller double stands in; Escape and focus
// return of the account menu run against the real menu in tests/e2e/public-board-chrome.spec.ts. The site's disclosures
// (Busca empleo, Ingresar, the phone menu) are plain buttons + panels and run for real here.
vi.mock("@/components/ui/dropdown-menu", async () => {
  const { menuDouble } = await import("@/components/data-table/test-menu");
  return { ...menuDouble, DropdownMenuLabel: ({ children }: { children: React.ReactNode }) => <div>{children}</div> };
});
import { MARKETING_SITE_URL } from "@/lib/marketing-site";
import { siteHref } from "./board-nav";
import { PublicBoardHeader } from "./board-header";

function role(value: "candidate" | "recruiter" | null) {
  viewer.status = "ready";
  viewer.result = (value === null
    ? { ok: true, data: { role: null, user: null } }
    : { ok: true, data: { role: value, user: { id: "id", full_name: "Diego Ramírez Soto", email: "diego@example.com" } } }) as IdentityState["result"];
}
type Who = "loading" | "visitor" | "candidate" | "recruiter" | "pending";
function as(who: Who) {
  if (who === "visitor") viewer.status = "unauthenticated";
  else if (who !== "loading") role(who === "pending" ? null : who);
}
const banner = () => screen.getByRole("banner");
const logo = () => within(banner()).getByRole("link", { name: /^PeopleFlow/ });
const desktopNav = () => within(banner()).getByRole("navigation", { name: "Principal" });
const slot = () => banner().querySelector<HTMLElement>("[data-pf-session-slot]")!;
const linkNames = (root: HTMLElement) => within(root).getAllByRole("link").map(link => link.textContent?.trim());
/** Opens the account control (Base UI menu double) and returns its menu. */
async function openMenu(name: RegExp | string) {
  const trigger = within(slot()).getByRole("button", { name });
  fireEvent.click(trigger);
  return { trigger, menu: await screen.findByRole("menu") };
}
const itemNames = (menu: HTMLElement) => within(menu).getAllByRole("menuitem").map(item => item.textContent?.trim());
function openPhoneMenu() {
  const button = within(banner()).getByRole("button", { name: "Menú" });
  fireEvent.click(button);
  return { button, panel: within(banner()).getByRole("navigation", { name: "Principal (móvil)" }) };
}

beforeEach(() => {
  viewer.status = "loading"; viewer.result = undefined;
  path.pathname = "/vacantes";
  window.history.replaceState(null, "", "/vacantes/abc?q=Go");
  signOut.mockClear(); steps.length = 0;
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

describe("S6 connected header: the marketing site's nav on the board", () => {
  it.each(["loading", "visitor", "candidate", "recruiter", "pending"] as const)("%s: same logo, nav, theme and phone menu button; the logo goes to the site", (who) => {
    as(who);
    render(<PublicBoardHeader />);
    // L14 Q2: «Al sitio» for everyone, including while the session resolves.
    expect(logo()).toHaveAttribute("href", MARKETING_SITE_URL);
    expect(logo()).toHaveAccessibleName("PeopleFlow, ir al sitio de PeopleFlow");
    const nav = desktopNav();
    expect(linkNames(nav)).toEqual(["Para empresas", "Vacantes"]);
    expect(within(nav).getByRole("link", { name: "Para empresas" })).toHaveAttribute("href", MARKETING_SITE_URL);
    const jobs = within(nav).getByRole("button", { name: "Busca empleo" });
    expect(jobs).toHaveAttribute("aria-expanded", "false");
    // Order: Para empresas · Busca empleo ▾ · Vacantes.
    const order = [...nav.querySelectorAll("a, button")].filter(node => !node.closest("[hidden]")).map(node => node.textContent?.trim());
    expect(order).toEqual(["Para empresas", "Busca empleo", "Vacantes"]);
    expect(within(banner()).getByRole("button", { name: "Cambiar tema" })).toBeVisible();
    expect(within(banner()).getByRole("button", { name: "Menú" })).toHaveAttribute("aria-expanded", "false");
    // L14: no audience switch and no «Crear cuenta» in the bar; no viewing-mode label (S1).
    expect(banner()).not.toHaveTextContent(/Busco empleo|Quiero contratar|Crear cuenta|Vista de candidato|Estás viendo/);
    expect(screen.getAllByRole("banner")).toHaveLength(1);
  });

  it("«Vacantes» is the current item: the page on the list, the section on a vacancy", () => {
    render(<PublicBoardHeader />);
    expect(within(desktopNav()).getByRole("link", { name: "Vacantes" })).toHaveAttribute("aria-current", "page");
    expect(within(desktopNav()).getByRole("link", { name: "Vacantes" })).toHaveAttribute("href", "/vacantes");
    cleanup();
    path.pathname = "/vacantes/abc";
    render(<PublicBoardHeader />);
    expect(within(desktopNav()).getByRole("link", { name: "Vacantes" })).toHaveAttribute("aria-current", "true");
  });

  it("«Busca empleo ▾» opens the site's two options with their descriptions; Escape closes it and returns focus", () => {
    render(<PublicBoardHeader />);
    const button = within(desktopNav()).getByRole("button", { name: "Busca empleo" });
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const panel = document.getElementById(button.getAttribute("aria-controls")!)!;
    expect(panel).toBeVisible();
    const options = within(panel).getAllByRole("link");
    expect(options.map(option => option.textContent)).toEqual([
      "Buscar empleoCon registro: regístrate y postúlate a las vacantes que elijas.",
      "Deja tu CVTalento PeopleFlow, sin registro: podrán contactarte cuando aparezca una vacante para tu perfil.",
    ]);
    expect(options[0]).toHaveAttribute("href", `${MARKETING_SITE_URL}candidatos`);
    expect(options[1]).toHaveAttribute("href", siteHref("talento"));
    options[1].focus();
    fireEvent.keyDown(options[1], { key: "Escape" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(panel).not.toBeVisible();
    expect(button).toHaveFocus();
  });

  it("one disclosure at a time, and a click outside closes it", () => {
    as("visitor");
    render(<PublicBoardHeader />);
    const jobs = within(desktopNav()).getByRole("button", { name: "Busca empleo" });
    const signIn = within(slot()).getByRole("button", { name: "Ingresar" });
    fireEvent.click(jobs);
    fireEvent.click(signIn);
    expect(jobs).toHaveAttribute("aria-expanded", "false");
    expect(signIn).toHaveAttribute("aria-expanded", "true");
    fireEvent.pointerDown(document.body);
    expect(signIn).toHaveAttribute("aria-expanded", "false");
  });

  it("loading: the session slot keeps the fixed width with a busy status and no control", () => {
    render(<PublicBoardHeader />);
    expect(within(slot()).getByRole("status")).toHaveTextContent("Cargando tu sesión");
    expect(within(slot()).queryByRole("button")).toBeNull();
    expect(slot().querySelector("[data-slot=skeleton]")).not.toBeNull();
  });

  it("the session slot has the same footprint for every viewer (no shift when the session lands)", () => {
    const classes = (["loading", "visitor", "candidate", "recruiter", "pending"] as const).map(who => {
      as(who);
      const { unmount } = render(<PublicBoardHeader />);
      const value = slot().className;
      unmount();
      return value;
    });
    expect(new Set(classes).size).toBe(1);
    expect(classes[0]).toMatch(/\bw-44\b/);
  });

  it("visitor: «Ingresar ▾» holds the site's Candidato / Empresa; the candidate login keeps this page as its return path", () => {
    as("visitor");
    render(<PublicBoardHeader />);
    const button = within(slot()).getByRole("button", { name: "Ingresar" });
    fireEvent.click(button);
    const panel = document.getElementById(button.getAttribute("aria-controls")!)!;
    expect(linkNames(panel)).toEqual(["Candidato", "Empresa"]);
    expect(within(panel).getByRole("link", { name: "Candidato" })).toHaveAttribute("href", "/candidato/login?next=%2Fvacantes%2Fabc%3Fq%3DGo");
    expect(within(panel).getByRole("link", { name: "Empresa" })).toHaveAttribute("href", "/empresa/login");
    fireEvent.keyDown(button, { key: "Escape" });
    expect(button).toHaveFocus();
    expect(panel).not.toBeVisible();
  });

  it("an unsafe return path never reaches the sign-in links", () => {
    as("visitor");
    window.history.replaceState(null, "", "/api/evil");
    render(<PublicBoardHeader />);
    const button = within(slot()).getByRole("button", { name: "Ingresar" });
    fireEvent.click(button);
    expect(within(document.getElementById(button.getAttribute("aria-controls")!)!).getByRole("link", { name: "Candidato" })).toHaveAttribute("href", "/candidato/login");
  });

  it("candidate: «DR Diego ▾» replaces «Ingresar» with their account menu (S1 contents + «Configuración»)", async () => {
    role("candidate");
    render(<PublicBoardHeader />);
    expect(within(slot()).queryByRole("button", { name: "Ingresar" })).toBeNull();
    const trigger = within(slot()).getByRole("button", { name: "Cuenta de Diego Ramírez Soto" });
    expect(trigger).toHaveTextContent("DRDiego");
    const { menu } = await openMenu("Cuenta de Diego Ramírez Soto");
    // The theme is the bar's own toggle (as on the site), so the menu no longer repeats it.
    expect(itemNames(menu)).toEqual(["Mi panel", "Mis postulaciones", "Guardadas", "Mi perfil", "Mis CV", "Configuración", "Cerrar sesión"]);
    const hrefs = Object.fromEntries(["Mi panel", "Mis postulaciones", "Guardadas", "Mi perfil", "Mis CV", "Configuración"].map(name => [name, within(menu).getByRole("menuitem", { name }).getAttribute("href")]));
    expect(hrefs).toEqual({ "Mi panel": "/candidato/dashboard", "Mis postulaciones": "/candidato/postulaciones", Guardadas: "/candidato/guardadas", "Mi perfil": "/candidato/perfil", "Mis CV": "/candidato/cvs", Configuración: "/candidato/configuracion" });
    expect(within(menu).getByText("diego@example.com")).toBeVisible();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Cerrar sesión" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledWith("/api/auth/cognito/logout?to=candidato"));
    // The layout-only role hint leaves with the session, before it ends (L11).
    expect(steps).toEqual(["clearRoleHint", "signOut"]);
  });

  it("recruiter: menu with Mi panel, Vacantes de mi empresa, Publicar vacante, Configuración and an employer logout", async () => {
    role("recruiter");
    render(<PublicBoardHeader />);
    const { menu } = await openMenu("Cuenta de Diego Ramírez Soto");
    expect(itemNames(menu)).toEqual(["Mi panel", "Vacantes de mi empresa", "Publicar vacante", "Configuración", "Cerrar sesión"]);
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
    const { menu } = await openMenu("Tu cuenta");
    expect(itemNames(menu)).toEqual(["Completa tu cuenta", "Cerrar sesión"]);
    expect(within(menu).getByRole("menuitem", { name: "Completa tu cuenta" })).toHaveAttribute("href", "/candidato/ingresar?next=%2Fvacantes%2Fabc%3Fq%3DGo");
  });

  it("a failed logout keeps the session and says so", async () => {
    role("candidate");
    signOut.mockRejectedValueOnce(new Error("network"));
    render(<PublicBoardHeader />);
    const { menu } = await openMenu("Cuenta de Diego Ramírez Soto");
    await act(async () => { fireEvent.click(within(menu).getByRole("menuitem", { name: "Cerrar sesión" })); });
    await waitFor(() => expect(screen.getByText("No se cerró la sesión. Intenta nuevamente desde el menú.")).toBeInTheDocument());
    expect(within(slot()).getByRole("button", { name: "Cuenta de Diego Ramírez Soto" })).toBeVisible();
  });
});

describe("S6 phone menu (below 1280 px, the site's MobileMenu)", () => {
  it("visitor: Para empresas, Busca empleo (2), Vacantes, then Ingresar (Candidato | Empresa); Escape closes and returns focus", () => {
    as("visitor");
    render(<PublicBoardHeader />);
    expect(within(banner()).queryByRole("navigation", { name: "Principal (móvil)" })).toBeNull();
    const { button, panel } = openPhoneMenu();
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(linkNames(panel)).toEqual([
      "Para empresasPublica vacantes y gestiona tu pipeline›",
      "Buscar empleoCon registro: regístrate y postúlate a las vacantes que elijas.›",
      "Deja tu CVTalento PeopleFlow, sin registro: podrán contactarte cuando aparezca una vacante para tu perfil.›",
      "Vacantes›",
      "Candidato",
      "Empresa",
    ]);
    expect(within(panel).getByRole("link", { name: /^Vacantes/ })).toHaveAttribute("aria-current", "page");
    expect(within(panel).getByRole("list", { name: "Busca empleo" })).toBeVisible();
    expect(within(panel).getByRole("list", { name: "Ingresar" })).toBeVisible();
    expect(within(panel).getByRole("link", { name: "Candidato" })).toHaveAttribute("href", "/candidato/login?next=%2Fvacantes%2Fabc%3Fq%3DGo");
    expect(within(panel).getByRole("link", { name: /^Deja tu CV/ })).toHaveAttribute("href", siteHref("talento"));
    fireEvent.keyDown(within(panel).getByRole("link", { name: "Empresa" }), { key: "Escape" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
    expect(within(banner()).queryByRole("navigation", { name: "Principal (móvil)" })).toBeNull();
  });

  it("candidate: the «Ingresar» group becomes «Tu cuenta» with their links, Configuración and Cerrar sesión", async () => {
    role("candidate");
    render(<PublicBoardHeader />);
    const { panel } = openPhoneMenu();
    const account = within(panel).getByRole("list", { name: "Tu cuenta" });
    expect(within(account).getAllByRole("link").map(link => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Mi panel", "/candidato/dashboard"], ["Mis postulaciones", "/candidato/postulaciones"], ["Guardadas", "/candidato/guardadas"],
      ["Mi perfil", "/candidato/perfil"], ["Mis CV", "/candidato/cvs"], ["Configuración", "/candidato/configuracion"],
    ]);
    expect(within(panel).getByText("Diego Ramírez Soto")).toBeVisible();
    expect(within(panel).queryByRole("link", { name: "Candidato" })).toBeNull();
    fireEvent.click(within(account).getByRole("button", { name: "Cerrar sesión" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledWith("/api/auth/cognito/logout?to=candidato"));
  });

  it("recruiter: «Tu cuenta» with the company links and the employer logout", async () => {
    role("recruiter");
    render(<PublicBoardHeader />);
    const { panel } = openPhoneMenu();
    const account = within(panel).getByRole("list", { name: "Tu cuenta" });
    expect(linkNames(account)).toEqual(["Mi panel", "Vacantes de mi empresa", "Publicar vacante", "Configuración"]);
    fireEvent.click(within(account).getByRole("button", { name: "Cerrar sesión" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledWith("/api/auth/cognito/logout"));
  });

  it("loading: the account group waits with a status, the site's links are already there", () => {
    render(<PublicBoardHeader />);
    const { panel } = openPhoneMenu();
    expect(within(panel).getByRole("status")).toHaveTextContent("Cargando tu sesión");
    expect(linkNames(panel)).toHaveLength(4);
  });
});

describe("S7: the header renders from data the server has without a session", () => {
  it("no cookie, header or search-params read in the board chrome (cacheable HTML)", () => {
    const dir = join(process.cwd(), "src/components/public-board");
    const sources = readdirSync(dir).filter(name => /\.tsx?$/.test(name) && !/\.test\./.test(name)).map(name => readFileSync(join(dir, name), "utf8"));
    expect(sources.length).toBeGreaterThan(1);
    for (const source of sources) {
      expect(source).not.toMatch(/next\/headers|document\.cookie|useSearchParams/);
    }
  });
});

describe("a vacancy below lg (vacancy-phone S3)", () => {
  it("stays on top with the way back and room for the title and «Compartir»; the logo returns on desktop", () => {
    path.pathname = "/vacantes/abc";
    render(<PublicBoardHeader />);
    expect(banner()).toHaveClass("max-lg:sticky", "max-lg:top-0");
    expect(within(banner()).getByRole("link", { name: "Volver a vacantes" })).toHaveAttribute("href", "/vacantes");
    expect(logo()).toHaveClass("max-lg:hidden");
    expect(banner().querySelector("[data-pf-board-title]")).toHaveAttribute("aria-hidden", "true");
    expect(banner().querySelector("[data-pf-board-share]")).toBeEmptyDOMElement();
  });
  it.each(["/vacantes", "/vacantes/abc/postular"])("leaves %s as it was", (pathname) => {
    path.pathname = pathname;
    render(<PublicBoardHeader />);
    expect(banner()).not.toHaveClass("max-lg:sticky");
    expect(within(banner()).queryByRole("link", { name: "Volver a vacantes" })).toBeNull();
    expect(logo()).not.toHaveClass("max-lg:hidden");
  });
});
