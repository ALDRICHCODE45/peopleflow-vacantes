import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
const reload = vi.hoisted(() => ({ reloadPage: vi.fn() }));
vi.mock("./reload-page", () => reload);
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { legacyDetail, listItem, vacancyDetail } from "../api/public-fixtures";
import type { PublicJobItem } from "../types";
import { JobsResults } from "./JobsResults";
import { MARKETING_SITE_URL } from "@/lib/marketing-site";
import { TALENT_UPLOAD_URL } from "@/lib/talent-site";
const listOf = (items: PublicJobItem[]) => ({ ok: true as const, data: { items, next_cursor: null } });
afterEach(cleanup);

// odd/tasks/public-board-chrome.md S11 (artboard design/board-mobile/01 frames d/e): below 768 px the empty catalog is
// «Aún no hay vacantes» + one support line + «Deja tu CV» (primary) + «Ir al inicio»; no results with filters keeps
// «Limpiar filtros» and adds «Deja tu CV». Every action 44 px. From 768 px up the states are unchanged.
describe("S11 phone states", () => {
  const tokens = (node: Element) => node.className.split(/\s+/);
  it("empty catalog: one-line title, one support line, «Deja tu CV» (primary) then «Ir al inicio»", () => {
    const { container } = render(<JobsResults result={listOf([])} query={{}} />);
    const phone = container.querySelector<HTMLElement>("[data-phone-state]")!;
    expect(tokens(phone)).toContain("md:hidden");
    const view = within(phone);
    expect(view.getByRole("heading", { level: 2 })).toHaveTextContent(/^Aún no hay vacantes$/u);
    expect(phone.querySelectorAll("p")).toHaveLength(1);
    expect(view.getByText("Deja tu CV sin registrarte y podrán contactarte cuando aparezca una vacante para tu perfil.")).toBeVisible();
    const links = view.getAllByRole("link");
    expect(links.map(link => [link.textContent, link.getAttribute("href")])).toEqual([["Deja tu CV", TALENT_UPLOAD_URL], ["Ir al inicio", MARKETING_SITE_URL]]);
    expect(links[0]).toHaveClass("bg-primary");
    expect(links[1]).toHaveClass("border-border");
    for (const link of links) expect(tokens(link)).toEqual(expect.arrayContaining(["min-h-11", "w-full"]));
  });
  it("no results with filters: «Limpiar filtros» and, on phones only, «Deja tu CV»; 44 px actions", () => {
    const { container } = render(<JobsResults result={listOf([])} query={{ q: "react", work_mode: "remote" }} />);
    expect(container.querySelector("[data-phone-state]")).toBeNull();
    const card = container.querySelector<HTMLElement>('[data-slot="card"]')!;
    expect(tokens(card)).toContain("max-md:[&_[data-slot=button]]:min-h-11");
    const links = within(card).getAllByRole("link");
    expect(links.map(link => [link.textContent, link.getAttribute("href")])).toEqual([["Limpiar filtros", "/vacantes?q=react"], ["Deja tu CV", TALENT_UPLOAD_URL]]);
    // The phone-only extra action never shows from 768 px up (the card is otherwise S6's).
    expect(tokens(card)).toContain("md:[&_[data-slot=empty-content]_a:nth-of-type(2)]:hidden");
  });
  // Artboard 01 frame e note: «Limpiar filtros» keeps the search; like «Limpiar todo» in the applied row it clears every
  // filter (modality included) and keeps the search, the order and the page size.
  const clearHref = (query: Parameters<typeof JobsResults>[0]["query"]) => {
    render(<JobsResults result={listOf([])} query={query} />);
    const href = screen.getByRole("link", { name: "Limpiar filtros" }).getAttribute("href");
    cleanup();
    return href;
  };
  it("«Limpiar filtros» keeps the search, the order and the page size and clears every filter", () => {
    expect(clearHref({
      q: "montacargas", state: ["31"], municipality: ["31050"], work_mode: ["onsite"], applicant_country: "MX", work_schedule: "full_time",
      contract_type: "indefinite", professional_area: "engineering", salary_min: "1000", salary_currency: "USD", salary_period: "monthly",
      salary_basis: "gross", language: ["en"], seniority: ["senior"], years_of_experience: "3", education_level: "bachelor", sort: "salary_desc", por_pagina: "50",
    })).toBe("/vacantes?q=montacargas&sort=salary_desc&por_pagina=50");
    expect(clearHref({ q: "react", work_mode: "remote" })).toBe("/vacantes?q=react");
  });
  it("without a search, or with only a search (no filter to clear), «Limpiar filtros» goes to the full catalog", () => {
    expect(clearHref({ state: ["19"], seniority: ["senior"] })).toBe("/vacantes");
    expect(clearHref({ work_mode: "remote", sort: "salary_asc" })).toBe("/vacantes?sort=salary_asc");
    expect(clearHref({ q: "react" })).toBe("/vacantes");
  });
});

describe("S11 one count on phones", () => {
  it("the page position line («Página X de Y · Mostrando…») is screen-reader-only below 768 px, still the focus target", () => {
    const items = Array.from({ length: 20 }, (_, index) => listItem({ ...vacancyDetail, id: `${vacancyDetail.id.slice(0, -2)}${String(index).padStart(2, "0")}` }));
    const { container } = render(<JobsResults result={{ ok: true as const, data: { items, next_cursor: null, total: { count: 76, capped: false } } }} query={{}} />);
    const line = container.querySelector<HTMLElement>("[data-jobs-position]")!;
    expect(line.className.split(/\s+/)).toContain("max-md:sr-only");
    expect(line).toHaveAttribute("tabindex", "-1");
  });
});

describe("JobsResults v2 composition", () => {
  it("keeps wire order and delegates both sources to the same public card", () => {
    const { container } = render(<JobsResults result={listOf([listItem(vacancyDetail), listItem(legacyDetail)])} query={{}} />);
    expect(screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual([vacancyDetail.title, legacyDetail.title]);
    expect(container.querySelectorAll('li > [data-slot="card"]')).toHaveLength(2);
    expect(screen.getByRole("link", { name: vacancyDetail.title })).toHaveAttribute("href", `/vacantes/${vacancyDetail.id}`);
    expect(screen.getAllByText("Acme").every((node) => node.closest("a") === null)).toBe(true);
    expect(container).not.toHaveTextContent(/Hace 5 h|Verificada/);
    expect(screen.getByText("Habilidades")).toBeVisible();
    expect(screen.getByText("Go")).toBeVisible();
  });
  it("retries the current search with a full reload, not a client navigation to the same URL", () => {
    reload.reloadPage.mockClear();
    render(<JobsResults result={{ ok: false, error: { kind: "status", retryable: true, status: 503 } }} query={{ q: "frontend", contract_type: "indefinite" }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudieron cargar las vacantes");
    // A same-URL client navigation or router.refresh() sometimes received the
    // recovered payload without applying it (e2e, ~15%); a new document always
    // renders the server result.
    expect(screen.queryByRole("link", { name: "Intentar de nuevo" })).toBeNull();
    const retry = screen.getByRole("button", { name: "Intentar de nuevo" });
    fireEvent.click(retry);
    expect(reload.reloadPage).toHaveBeenCalledOnce();
    expect(retry).toBeDisabled();
    expect(screen.getByRole("link", { name: "Ver todas las vacantes" })).toHaveAttribute("href", "/vacantes");
    expect(screen.queryByRole("list")).toBeNull();
  });
  it("keeps an Empty state with a reset and no list", () => {
    const { container } = render(<JobsResults result={listOf([])} query={{ q: "react" }} />);
    expect(container.querySelector('[data-slot="empty"]')).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Sin resultados", level: 2 })).toHaveClass("text-xl", "font-semibold");
    expect(screen.getByText("No encontramos vacantes para «react». Limpia los filtros para consultar el catálogo.")).toBeVisible();
    expect(container.querySelector('[data-slot="empty-icon"]')).toHaveClass("bg-muted");
    expect(container.querySelector('.lucide-search-x')).not.toBeNull();
    expect(screen.getByRole("link", { name: "Limpiar filtros" })).toHaveClass("w-full", "sm:w-auto");
    expect(screen.getByRole("link", { name: "Limpiar filtros" })).toHaveAttribute("href", "/vacantes");
    expect(screen.queryByRole("list", { name: "Listado de vacantes" })).toBeNull();
  });
  it.each([{}, { q: "   ", work_mode: [] }])("distinguishes a truly empty catalog: %j", query => {
    const { container: page } = render(<JobsResults result={listOf([])} query={query} />);
    // S11 adds a phone-only state (md:hidden) to the same HTML; this is the one from 768 px up.
    const container = page.querySelector<HTMLElement>('[data-slot="card"]')!;
    expect(container.className.split(/\s+/)).toContain("max-md:hidden");
    const screen = within(container);
    expect(screen.getByRole("heading", { name: "Todavía no hay vacantes publicadas", level: 2 })).toBeVisible();
    expect(screen.getByText("Las oportunidades aparecerán aquí cuando las empresas las publiquen. No hay ninguna disponible por ahora; puedes volver al inicio de PeopleFlow.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Ir al inicio" })).toHaveAttribute("href", MARKETING_SITE_URL);
    // S6 / L14 Q3: «Deja tu CV» as the secondary (outlined) way out, to the Talento PeopleFlow upload.
    const cv = screen.getByRole("link", { name: "Deja tu CV" });
    expect(cv).toHaveAttribute("href", TALENT_UPLOAD_URL);
    expect(cv).toHaveClass("border-border");
    expect(screen.getAllByRole("link").map(link => link.textContent)).toEqual(["Ir al inicio", "Deja tu CV"]);
    expect(within(page).queryByRole("link", { name: /filtros/i })).toBeNull();
    expect(container.querySelector('[data-slot="empty-icon"]')).toHaveClass("bg-muted");
    expect(container.querySelector('.lucide-briefcase')).not.toBeNull();
  });
  it.each(["", "Diseño"])("names active filters with query %j", q => {
    render(<JobsResults result={listOf([])} query={{ q, work_mode: "remote" }} />);
    expect(screen.getByRole("heading", { name: "Sin resultados", level: 2 })).toBeVisible();
    expect(screen.getByText(q ? "No encontramos vacantes para «Diseño» con la modalidad «Remoto». Limpia los filtros para consultar el catálogo." : "No hay vacantes que coincidan con la modalidad «Remoto». Limpia los filtros para consultar el catálogo.")).toBeVisible();
    // S11: the search stays; only the filters go.
    expect(screen.getByRole("link", { name: "Limpiar filtros" })).toHaveAttribute("href", q ? "/vacantes?q=Dise%C3%B1o" : "/vacantes");
  });
  it.each([{}, { q: "Diseño", work_mode: "remote", state: ["09", "14"] }])("recovers a page past the end without a total, without claiming catalog emptiness: %j", filters => {
    const { container } = render(<JobsResults result={listOf([])} query={{ ...filters, pagina: "3", por_pagina: "50" }} />);
    expect(screen.getByRole("heading", { name: "No hay más vacantes en esta búsqueda", level: 2 })).toBeVisible();
    expect(screen.getByText("Vuelve al inicio de la búsqueda conservando tus filtros.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Volver al inicio de la búsqueda" })).toHaveAttribute("href", filters.q ? "/vacantes?q=Dise%C3%B1o&state=09&state=14&work_mode=remote&por_pagina=50" : "/vacantes?por_pagina=50");
    expect(screen.queryByRole("link", { name: "Limpiar filtros" })).toBeNull();
    expect(container.querySelector('[data-slot="empty-icon"]')).toHaveClass("bg-muted");
    expect(container.querySelector('.lucide-search-x')).not.toBeNull();
  });

  const many = (length: number) => Array.from({ length }, (_, index) => listItem({ ...vacancyDetail, id: `${vacancyDetail.id.slice(0, -2)}${String(index).padStart(2, "0")}` }));
  const pageOf = (length: number, count: number, capped = false) => ({ ok: true as const, data: { items: many(length), next_cursor: null, total: { count, capped } } });
  const pager = () => screen.getByRole("navigation", { name: "Paginación de vacantes" });
  const numbers = () => within(pager()).getByRole("list", { name: "Páginas" });

  it("numbered pager: «Mostrando a–b de N», the per-page select, arrows and the page numbers with gaps", () => {
    const query = { q: "Go", work_mode: "hybrid", pagina: "6" };
    render(<JobsResults result={pageOf(20, 240)} query={query} />);
    const nav = pager();
    expect(nav).toHaveTextContent("Mostrando 101–120 de 240 vacantes");
    expect(within(nav).getByRole("combobox", { name: "Vacantes por página" })).toHaveTextContent("20 por página");
    // 12 pages, current 6: 1 2 3 4 5 6 7 8 … 11 12 (the one-page gap 2→4 shows page 3).
    const items = within(numbers()).getAllByRole("listitem").map(item => item.textContent);
    expect(items).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "…", "11", "12"]);
    const gap = within(numbers()).getAllByRole("listitem")[8];
    expect(gap.querySelector("a")).toBeNull();
    const current = within(numbers()).getByRole("link", { name: "Página 6" });
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current).toHaveAttribute("href", "/vacantes?q=Go&work_mode=hybrid&pagina=6");
    expect(current).toHaveClass("bg-primary", "text-primary-foreground");
    const other = within(numbers()).getByRole("link", { name: "Página 11" });
    expect(other).not.toHaveAttribute("aria-current");
    expect(other).toHaveAttribute("href", "/vacantes?q=Go&work_mode=hybrid&pagina=11");
    expect(within(numbers()).getByRole("link", { name: "Página 1" })).toHaveAttribute("href", "/vacantes?q=Go&work_mode=hybrid");
    // Every page is a real link the island intercepts (focus and scroll after the change).
    for (const link of within(nav).getAllByRole("link")) expect(link).toHaveAttribute("data-jobs-page-link", "true");
    expect(within(nav).getByRole("link", { name: "Primera página" })).toHaveAttribute("href", "/vacantes?q=Go&work_mode=hybrid");
    const previous = within(nav).getByRole("link", { name: "Página anterior" });
    expect(previous).toHaveAttribute("href", "/vacantes?q=Go&work_mode=hybrid&pagina=5");
    expect(previous).toHaveAttribute("rel", "prev");
    const next = within(nav).getByRole("link", { name: "Página siguiente" });
    expect(next).toHaveAttribute("href", "/vacantes?q=Go&work_mode=hybrid&pagina=7");
    expect(next).toHaveAttribute("rel", "next");
    expect(within(nav).getByRole("link", { name: "Última página" })).toHaveAttribute("href", "/vacantes?q=Go&work_mode=hybrid&pagina=12");
    // Phone: «Página X de Y» between the arrows instead of the numbers; 44 px targets.
    expect(numbers()).toHaveClass("hidden", "sm:flex");
    expect(within(nav).getByText("Página 6 de 12")).toHaveClass("sm:hidden");
    expect(next).toHaveClass("size-11", "sm:size-9");
    // Pending cue inside the activated link, shown only while the island marks it busy.
    const spinner = next.querySelector('[data-slot="spinner"]')!;
    expect(spinner).toHaveAttribute("aria-hidden", "true");
    expect(spinner).toHaveClass("hidden", "group-aria-busy/page:block");
  });
  it("first page: «Primera página» and «Página anterior» are disabled buttons, never links", () => {
    render(<JobsResults result={{ ok: true, data: { items: many(20), next_cursor: "n", total: { count: 76, capped: false } } }} query={{}} />);
    const nav = pager();
    expect(nav).toHaveTextContent("Mostrando 1–20 de 76 vacantes");
    for (const name of ["Primera página", "Página anterior"]) {
      expect(within(nav).queryByRole("link", { name })).toBeNull();
      expect(within(nav).getByRole("button", { name })).toBeDisabled();
    }
    expect(within(nav).getByRole("link", { name: "Página siguiente" })).toHaveAttribute("href", "/vacantes?pagina=2");
    expect(within(nav).getByRole("link", { name: "Última página" })).toHaveAttribute("href", "/vacantes?pagina=4");
    expect(within(numbers()).getAllByRole("listitem").map(item => item.textContent)).toEqual(["1", "2", "3", "4"]);
  });
  it("last page: «Página siguiente» and «Última página» are disabled buttons", () => {
    render(<JobsResults result={pageOf(16, 76)} query={{ pagina: "4" }} />);
    const nav = pager();
    expect(nav).toHaveTextContent("Mostrando 61–76 de 76 vacantes");
    for (const name of ["Página siguiente", "Última página"]) {
      expect(within(nav).queryByRole("link", { name })).toBeNull();
      expect(within(nav).getByRole("button", { name })).toBeDisabled();
    }
    expect(within(nav).getByRole("link", { name: "Página anterior" })).toHaveAttribute("href", "/vacantes?pagina=3");
  });
  it("a single page still shows the pager: range, page 1 current and every arrow disabled", () => {
    render(<JobsResults result={pageOf(2, 2)} query={{}} />);
    const nav = pager();
    expect(nav).toHaveTextContent("Mostrando 1–2 de 2 vacantes");
    expect(within(nav).getByText("Página 1 de 1")).toBeInTheDocument();
    expect(within(nav).getAllByRole("link").map(link => link.getAttribute("aria-label"))).toEqual(["Página 1"]);
    for (const name of ["Primera página", "Página anterior", "Página siguiente", "Última página"]) expect(within(nav).getByRole("button", { name })).toBeDisabled();
    expect(within(nav).getByRole("combobox", { name: "Vacantes por página" })).toBeEnabled();
  });
  it("per-page sizes: 10, 20, 50 with the current one shown, and the range follows it", () => {
    render(<JobsResults result={pageOf(26, 76)} query={{ pagina: "2", por_pagina: "50" }} />);
    const nav = pager();
    expect(nav).toHaveTextContent("Mostrando 51–76 de 76 vacantes");
    expect(within(nav).getByRole("combobox", { name: "Vacantes por página" })).toHaveTextContent("50 por página");
    expect(within(numbers()).getByRole("link", { name: "Página 1" })).toHaveAttribute("href", "/vacantes?por_pagina=50");
  });
  it("position line above the list when there is more than one page; controls below", () => {
    const { container } = render(<JobsResults result={{ ok: true, data: { items: many(20), next_cursor: "n", total: { count: 137, capped: false } } }} query={{ q: "Go", pagina: "3" }} />);
    const position = container.querySelector("[data-jobs-position]")!;
    expect(position).toHaveTextContent("Página 3 de 7 · Mostrando 41–60 de 137 vacantes");
    expect(position).toHaveAttribute("tabindex", "-1");
    const list = screen.getByRole("list", { name: "Listado de vacantes" });
    expect(position.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(list.compareDocumentPosition(pager()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("capped totals read «1,000+» and the last page is ceil(1000 / limit)", () => {
    render(<JobsResults result={{ ok: true, data: { items: many(10), next_cursor: "n", total: { count: 1000, capped: true } } }} query={{ por_pagina: "10" }} />);
    const nav = pager();
    expect(nav).toHaveTextContent("Mostrando 1–10 de 1,000+ vacantes");
    expect(within(nav).getByRole("link", { name: "Última página" })).toHaveAttribute("href", "/vacantes?pagina=100&por_pagina=10");
    expect(within(numbers()).getAllByRole("listitem").map(item => item.textContent)).toEqual(["1", "2", "3", "…", "99", "100"]);
  });
  it("shows a short notice when an invalid page link was reset to page 1", () => {
    render(<JobsResults result={{ ok: true, data: { items: [listItem(vacancyDetail)], next_cursor: null } }} query={{ q: "Go" }} notice="invalid-page" />);
    expect(screen.getByRole("status")).toHaveTextContent("Ese enlace de resultados ya no era válido; te mostramos la primera página.");
  });
  it("stays server-rendered without transport, cache or prototype enrichment", () => {
    const source = readFileSync(join(process.cwd(), "src/features/jobs/components/JobsResults.tsx"), "utf8");
    expect(source).not.toMatch(/use client|\bfetch\s*\(|react-query|useState|useEffect|enrichJob/u);
    expect(source).toContain("./VacancyCard");
  });
});
