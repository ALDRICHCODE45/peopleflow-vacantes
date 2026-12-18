import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { MARKETING_SITE_URL } from "@/lib/marketing-site";
import { TALENT_PANEL_URL, TALENT_UPLOAD_URL } from "@/lib/talent-site";
import { PublicBoardFooter } from "./board-footer";

afterEach(cleanup);

const pairs = (root: HTMLElement) => within(root).getAllByRole("link").map(link => [link.textContent, link.getAttribute("href")]);

describe("S6 footer: the marketing site's Footer.astro under the board", () => {
  it("brand → site and the tagline, then three columns as navigation landmarks with their headings", () => {
    render(<PublicBoardFooter />);
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: "PeopleFlow, inicio" })).toHaveAttribute("href", MARKETING_SITE_URL);
    expect(footer).toHaveTextContent("De la vacante publicada en la bolsa al candidato contratado en tu pipeline — un solo ecosistema.");
    expect(within(footer).getAllByRole("heading", { level: 2 }).map(heading => heading.textContent)).toEqual(["Para empresas", "Buscar empleo", "Talento PeopleFlow"]);
    expect(pairs(within(footer).getByRole("navigation", { name: "Para empresas" }))).toEqual([
      ["Bolsa de trabajo", `${MARKETING_SITE_URL}#bolsa-de-trabajo`],
      ["Pipeline", `${MARKETING_SITE_URL}#pipeline`],
      ["Registrar empresa", "/empresa/registro"],
      ["Ingresar como empresa", "/empresa/login"],
      ["Acceso a la base de talentoPara reclutadores", TALENT_PANEL_URL],
    ]);
    expect(pairs(within(footer).getByRole("navigation", { name: "Buscar empleo" }))).toEqual([
      ["Cómo funcionaCon registro", `${MARKETING_SITE_URL}candidatos`],
      ["Vacantes", "/vacantes"],
      ["Ingresar a mi perfil", "/candidato/login"],
    ]);
    expect(pairs(within(footer).getByRole("navigation", { name: "Talento PeopleFlow" }))).toEqual([
      ["Cómo funcionaSin registro", `${MARKETING_SITE_URL}talento`],
      ["Subir mi CV", TALENT_UPLOAD_URL],
    ]);
  });

  it("legal row: copyright and the app's legal pages", () => {
    render(<PublicBoardFooter />);
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent(`© ${new Date().getFullYear()} PeopleFlow — Todos los derechos reservados.`);
    expect(pairs(within(footer).getByRole("navigation", { name: "Legal" }))).toEqual([["Aviso de privacidad", "/aviso-de-privacidad"], ["Términos", "/terminos"]]);
  });

  it("the footer's headings never compete with the page's single h1", () => {
    render(<PublicBoardFooter />);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });
});
