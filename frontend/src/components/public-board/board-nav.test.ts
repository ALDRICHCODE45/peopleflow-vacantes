import { describe, expect, it } from "vitest";
import { MARKETING_SITE_URL } from "@/lib/marketing-site";
import { TALENT_PANEL_URL, TALENT_UPLOAD_URL } from "@/lib/talent-site";
import { BOARD_FOOTER, BOARD_NAV, siteHref } from "./board-nav";

// The marketing header and footer (marketing/src/lib/nav.ts buildNav/buildFooter) seen from the app: same labels, order and
// descriptions; marketing paths go to MARKETING_SITE_URL, app paths stay relative, Talento pages to their own URLs.
describe("S6 board navigation model", () => {
  it("joins marketing paths to the configured site, and falls back to the site URL itself when it is not absolute", () => {
    expect(MARKETING_SITE_URL).toBe("http://localhost:4321/");
    expect(siteHref("")).toBe("http://localhost:4321/");
    expect(siteHref("candidatos")).toBe("http://localhost:4321/candidatos");
    expect(siteHref("#pipeline")).toBe("http://localhost:4321/#pipeline");
    expect(siteHref("candidatos", "/")).toBe("/");
  });

  it("header: Para empresas · Busca empleo ▾ (Buscar empleo, Deja tu CV) · Vacantes; Ingresar ▾ = Candidato, Empresa", () => {
    expect(BOARD_NAV.employers).toEqual({ label: "Para empresas", href: MARKETING_SITE_URL, description: "Publica vacantes y gestiona tu pipeline" });
    expect(BOARD_NAV.jobs.label).toBe("Busca empleo");
    expect(BOARD_NAV.jobs.options).toEqual([
      { title: "Buscar empleo", href: "http://localhost:4321/candidatos", description: "Con registro: regístrate y postúlate a las vacantes que elijas." },
      { title: "Deja tu CV", href: siteHref("talento"), description: "Talento PeopleFlow, sin registro: podrán contactarte cuando aparezca una vacante para tu perfil." },
    ]);
    expect(BOARD_NAV.board).toEqual({ label: "Vacantes", href: "/vacantes" });
    expect(BOARD_NAV.signIn).toEqual([{ label: "Candidato", href: "/candidato/login" }, { label: "Empresa", href: "/empresa/login" }]);
  });

  it("footer: the marketing columns, links, notes and legal row", () => {
    expect(BOARD_FOOTER.tagline).toBe("De la vacante publicada en la bolsa al candidato contratado en tu pipeline — un solo ecosistema.");
    expect(BOARD_FOOTER.columns).toEqual([
      { title: "Para empresas", links: [
        { label: "Bolsa de trabajo", href: "http://localhost:4321/#bolsa-de-trabajo" },
        { label: "Pipeline", href: "http://localhost:4321/#pipeline" },
        { label: "Registrar empresa", href: "/empresa/registro" },
        { label: "Ingresar como empresa", href: "/empresa/login" },
        { label: "Acceso a la base de talento", href: TALENT_PANEL_URL, note: "Para reclutadores" },
      ] },
      { title: "Buscar empleo", links: [
        { label: "Cómo funciona", href: "http://localhost:4321/candidatos", note: "Con registro" },
        { label: "Vacantes", href: "/vacantes" },
        { label: "Ingresar a mi perfil", href: "/candidato/login" },
      ] },
      { title: "Talento PeopleFlow", links: [
        { label: "Cómo funciona", href: "http://localhost:4321/talento", note: "Sin registro" },
        { label: "Subir mi CV", href: TALENT_UPLOAD_URL },
      ] },
    ]);
    expect(BOARD_FOOTER.legal).toEqual([{ label: "Aviso de privacidad", href: "/aviso-de-privacidad" }, { label: "Términos", href: "/terminos" }]);
  });
});
