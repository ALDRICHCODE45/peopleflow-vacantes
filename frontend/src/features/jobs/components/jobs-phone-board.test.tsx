import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

// odd/tasks/public-board-chrome.md S11 (L24–L27; artboard design/board-mobile/01-compacto-con-marca.html): /vacantes below
// 768 px. The phone markup is part of the shared HTML (S7: the same bytes for every viewer and width) and CSS `max-md:` /
// `md:hidden` picks it; behaviour that only exists on phones (sheet contents, the hiding search bar) asks the viewport.
// From 768 px up nothing changes (JobsNavigationIsland.test.tsx runs wide).

vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  type State = { items: { value: string | null; label: string }[]; value: string | null; onValueChange: (value: string) => void };
  const Context = React.createContext<State | null>(null);
  return {
    Select: ({ children, ...props }: State & { children: React.ReactNode }) => <Context.Provider value={props}>{children}</Context.Provider>,
    SelectTrigger: ({ children, ...props }: React.ComponentProps<"button">) => <button type="button" {...props}>{children}</button>,
    SelectValue: () => null, SelectContent: () => null, SelectGroup: () => null, SelectItem: () => null,
  };
});
vi.mock("@/components/ui/popover", async () => {
  const React = await import("react");
  return {
    Popover: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    PopoverTrigger: ({ render, children, ...props }: { render: React.ReactElement<Record<string, unknown>>; children: React.ReactNode }) => React.cloneElement(render, props, children),
    PopoverContent: () => null, PopoverTitle: () => null, PopoverDescription: () => null,
  };
});
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const catalogs = vi.hoisted(() => ({
  geo: { countries: { status: "success", data: { items: [{ id: "MX", name: "México" }] } }, states: { status: "success", data: { items: [{ id: "09", name: "Ciudad de México" }, { id: "14", name: "Jalisco" }] } } },
  municipalities: { status: "success", data: { items: [{ id: "09002", name: "Azcapotzalco" }] } },
  languages: { status: "success", data: { items: [{ code: "en", name: "Inglés" }] }, retry: () => {} },
}));
vi.mock("../../geo/use-geo-catalog", () => ({ useGeoCatalog: () => catalogs.geo, useGeoResource: () => catalogs.municipalities }));
vi.mock("../../languages/use-language-catalog", () => ({ useLanguageCatalog: () => catalogs.languages }));
import { JobsNavigationIsland } from "./JobsNavigationIsland";
import { buildJobsUrl, type JobsQuery } from "../url";
import { PHONE_QUERY } from "@/components/public-board/phone-viewport";

const viewport = vi.hoisted(() => ({ phone: true }));
let intersect: ((entries: Array<Partial<IntersectionObserverEntry>>) => void) | null = null;
beforeEach(() => {
  viewport.phone = true;
  vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query === PHONE_QUERY ? viewport.phone : false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class { constructor(callback: (entries: Array<Partial<IntersectionObserverEntry>>) => void) { intersect = callback; } observe() {} disconnect() {} });
  vi.stubGlobal("scrollY", 0);
});
afterEach(() => { cleanup(); push.mockReset(); vi.unstubAllGlobals(); intersect = null; });
const live = { scroll: false };
const total = { count: 37, capped: false };
const classes = (node: Element) => node.className.split(/\s+/);

function setup(query: JobsQuery = {}, totals: { count: number; capped: boolean } | undefined = total) {
  return render(<JobsNavigationIsland routeKey={buildJobsUrl(query)} query={query} total={totals}><ul aria-label="Listado de vacantes" /></JobsNavigationIsland>);
}
const chips = () => screen.getByRole("group", { name: "Filtros rápidos" });
const strip = () => document.querySelector<HTMLElement>("[data-jobs-search-strip]")!;
async function openSheet(name: RegExp | string = /^Filtros/) {
  fireEvent.click(within(chips()).getByRole("button", { name }));
  return within(await screen.findByRole("dialog", { name: "Filtros" }));
}

describe("S13 phone hero (L31: presence back)", () => {
  it("shows the mono eyebrow, a 34 px display h1 on about two lines and the subtitle (not S11's 24 px line, not S10's 40 px)", () => {
    setup();
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent(/^Encuentra tu próximo trabajo\.$/u);
    for (const token of ["max-md:text-[2.125rem]", "max-md:leading-[1.08]", "max-md:tracking-[-0.035em]", "text-balance"]) expect(classes(h1)).toContain(token);
    expect(classes(h1)).not.toContain("max-md:text-2xl");
    const eyebrow = screen.getByText("Bolsa de trabajo");
    expect(classes(eyebrow)).not.toContain("max-md:hidden");
    expect(classes(eyebrow)).toEqual(expect.arrayContaining(["font-mono", "uppercase"]));
    const subtitle = screen.getByText("Busca por puesto y lugar; afina con los filtros de abajo.");
    expect(classes(subtitle)).not.toContain("max-md:hidden");
    // Order: eyebrow, h1, subtitle, then the search.
    expect(eyebrow.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(h1.compareDocumentPosition(subtitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(subtitle.compareDocumentPosition(document.querySelector('form[role="search"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("puts a 48 px search capsule under it (same form, field, id and label)", () => {
    setup();
    const form = document.querySelector<HTMLElement>('form[role="search"]')!;
    expect(classes(form)).toContain("max-md:rounded-[1.125rem]");
    const input = screen.getByLabelText("Buscar vacantes");
    expect(input).toHaveAttribute("id", "jobs-search");
    // 46 px field + the group's 1 px borders = the artboard's 48 px capsule.
    expect(classes(input)).toContain("max-md:min-h-11.5");
    expect(classes(input.closest("[data-slot=input-group]")!)).toContain("max-md:min-h-12");
  });
});

describe("S11 chips row", () => {
  it("is one scrolling row of 44 px chips: Filtros · Presencial · Híbrido · Remoto · Ubicación · Salario, no «Todas»", () => {
    setup();
    const row = chips();
    expect(classes(row)).toEqual(expect.arrayContaining(["md:hidden", "overflow-x-auto"]));
    const buttons = within(row).getAllByRole("button");
    expect(buttons.map(button => button.textContent?.trim())).toEqual(["Filtros", "Presencial", "Híbrido", "Remoto", "Ubicación", "Salario"]);
    expect(within(row).queryByRole("button", { name: "Todas" })).toBeNull();
    for (const button of buttons) expect(classes(button)).toContain("min-h-11");
    // Not more Base UI sheet triggers: in the row hidden from 768 px up they made a desktop panel commit jump to the top.
    expect(row.querySelector("[data-slot=sheet-trigger]")).toBeNull();
    for (const name of ["Filtros", "Ubicación", "Salario"]) expect(within(row).getByRole("button", { name })).toHaveAttribute("aria-haspopup", "dialog");
    // The modality segment and the desktop toolbar step aside on phones.
    expect(classes(screen.getByRole("toolbar", { name: "Filtros" }))).toContain("max-md:hidden");
  });
  it("«Filtros (n)» counts the applied group values", () => {
    setup({ state: ["09"], language: ["en"] });
    const filters = within(chips()).getByRole("button", { name: "Filtros (2)" });
    expect(filters).toHaveTextContent("Filtros2");
  });
  it("modality is single-select with today's URL param: none pressed is every modality", () => {
    setup();
    for (const name of ["Presencial", "Híbrido", "Remoto"]) expect(within(chips()).getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(within(chips()).getByRole("button", { name: "Presencial" }));
    expect(push).toHaveBeenLastCalledWith("/vacantes?work_mode=onsite", live);
  });
  it("pressing another modality replaces it; pressing the pressed one removes it (page reset, por_pagina kept)", () => {
    setup({ work_mode: ["onsite"], q: "Go", pagina: "3", por_pagina: "10" });
    expect(within(chips()).getByRole("button", { name: "Presencial" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(chips()).getByRole("button", { name: "Remoto" }));
    expect(push).toHaveBeenLastCalledWith(buildJobsUrl({ q: "Go", work_mode: ["remote"], por_pagina: "10" }), live);
    cleanup(); push.mockReset();
    setup({ work_mode: ["onsite"], q: "Go" });
    fireEvent.click(within(chips()).getByRole("button", { name: "Presencial" }));
    expect(push).toHaveBeenLastCalledWith("/vacantes?q=Go", live);
  });
  it("«Ubicación» and «Salario» open the filters sheet at their section; an active group reads as such", async () => {
    setup({ salary_min: "15000" });
    const salary = within(chips()).getByRole("button", { name: "Salario, 1 activo" });
    expect(salary).toHaveAttribute("data-active");
    const sheet = await openSheet("Ubicación");
    await waitFor(() => expect(sheet.getByRole("heading", { name: "Ubicación" })).toHaveFocus());
  });
  it("leaves room in the horizontal scroller for the 2 px focus ring set 2 px out (audit #6: it was clipped top and bottom)", () => {
    setup();
    expect(classes(chips())).toEqual(expect.arrayContaining(["overflow-x-auto", "py-1", "-mt-3", "-mb-1"]));
  });
  it("S13: is always shown, the empty catalog too (search and every chip), without a «0 vacantes» line there", () => {
    setup({}, { count: 0, capped: false });
    expect(within(chips()).getAllByRole("button").map(button => button.textContent?.trim())).toEqual(["Filtros", "Presencial", "Híbrido", "Remoto", "Ubicación", "Salario"]);
    expect(screen.getByLabelText("Buscar vacantes")).toBeInTheDocument();
    // The empty card already says «Aún no hay vacantes»: no count line (at any width below lg since audit #4), no sort.
    expect(classes(document.querySelector("[data-jobs-count-line]")!)).toContain("hidden");
    expect(screen.queryByRole("button", { name: "Ordenar vacantes" })).toBeNull();
  });
  it("S13: no results for a search keeps the chips and one «0 vacantes» line", () => {
    setup({ q: "nada" }, { count: 0, capped: false });
    expect(chips()).toBeInTheDocument();
    const line = document.querySelector<HTMLElement>("[data-jobs-count-line]")!;
    expect(line).toHaveTextContent("0 vacantes");
    expect(classes(line)).not.toContain("max-md:hidden");
  });
});

describe("S11 one count line", () => {
  it("«N vacantes · Orden: Recientes ▾»: the hero's count leaves phones, the one live status stays", () => {
    setup();
    const hero = document.querySelector("[data-jobs-total]")!.parentElement!;
    expect(classes(hero)).toContain("max-md:hidden");
    const line = document.querySelector<HTMLElement>("[data-jobs-count-line]")!;
    expect(line).toHaveTextContent("37 vacantes");
    expect(within(line.parentElement!).getByRole("button", { name: "Ordenar vacantes" })).toHaveTextContent("Orden:");
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("37 vacantes");
  });
});

describe("S11 sticky search: hides going down, only the capsule and «Filtros» come back going up", () => {
  it("rests in place without «Filtros»; once stuck, scrolling down hides it and scrolling up shows it with «Filtros»", () => {
    setup();
    const bar = strip();
    const trigger = within(bar).getByRole("button", { name: "Filtros" });
    expect(classes(trigger)).toContain("max-md:hidden");
    expect(classes(bar)).toEqual(expect.arrayContaining(["max-md:data-[hidden]:not-focus-within:-translate-y-full", "motion-reduce:transition-none"]));
    act(() => intersect!([{ isIntersecting: false, boundingClientRect: { top: -10 } as DOMRect }]));
    expect(bar).toHaveAttribute("data-stuck");
    expect(classes(trigger)).not.toContain("max-md:hidden");
    act(() => { vi.stubGlobal("scrollY", 400); window.dispatchEvent(new Event("scroll")); });
    act(() => { vi.stubGlobal("scrollY", 600); window.dispatchEvent(new Event("scroll")); });
    expect(bar).toHaveAttribute("data-hidden");
    act(() => { vi.stubGlobal("scrollY", 560); window.dispatchEvent(new Event("scroll")); });
    expect(bar).not.toHaveAttribute("data-hidden");
    act(() => intersect!([{ isIntersecting: true, boundingClientRect: { top: 200 } as DOMRect }]));
    expect(bar).not.toHaveAttribute("data-stuck");
  });
  it("never hides from 768 px up", () => {
    viewport.phone = false;
    setup();
    act(() => intersect!([{ isIntersecting: false, boundingClientRect: { top: -10 } as DOMRect }]));
    act(() => { vi.stubGlobal("scrollY", 400); window.dispatchEvent(new Event("scroll")); });
    act(() => { vi.stubGlobal("scrollY", 900); window.dispatchEvent(new Event("scroll")); });
    expect(strip()).not.toHaveAttribute("data-hidden");
  });
});

describe("S11 filters sheet (near-full, batch)", () => {
  it("holds the applied filters, «Ordenar», «Modalidad» and the four groups, with a fixed «Limpiar» + «Ver N vacantes»", async () => {
    setup({ state: ["09"], work_mode: ["onsite"] });
    const sheet = await openSheet("Filtros (1)");
    expect(sheet.getAllByRole("heading", { level: 3 }).map(heading => heading.textContent)).toEqual(["Ordenar", "Modalidad", "Ubicación", "Condiciones", "Salario", "Tu perfil"]);
    const applied = sheet.getByRole("group", { name: "Filtros aplicados" });
    expect(within(applied).getAllByRole("button").map(button => button.getAttribute("aria-label"))).toEqual(["Quitar Modalidad: Presencial", "Quitar Ubicación: Ciudad de México"]);
    expect(sheet.queryByRole("tab")).toBeNull();
    expect(sheet.getByRole("button", { name: "Limpiar" })).toBeVisible();
    expect(sheet.getByRole("button", { name: "Ver 37 vacantes" })).toBeVisible();
    const dialog = screen.getByRole("dialog", { name: "Filtros" });
    expect(classes(dialog)).toContain("data-[side=bottom]:h-[calc(100dvh-3.5rem)]");
  });
  it("edits a draft: no navigation until «Ver vacantes» (no count before applying, no new read)", async () => {
    setup({ work_mode: ["hybrid"], pagina: "3", por_pagina: "10" });
    const sheet = await openSheet();
    fireEvent.click(within(sheet.getByRole("radiogroup", { name: "Ordenar" })).getByRole("radio", { name: "Mayor salario" }));
    fireEvent.click(within(sheet.getByRole("group", { name: "Modalidad" })).getByRole("button", { name: "Remoto" }));
    fireEvent.click(await sheet.findByRole("radio", { name: "Medio tiempo" }));
    expect(push).not.toHaveBeenCalled();
    expect(sheet.queryByRole("button", { name: /^Ver \d+ vacantes$/ })).toBeNull();
    fireEvent.click(sheet.getByRole("button", { name: "Ver vacantes" }));
    expect(push).toHaveBeenCalledWith(buildJobsUrl({ sort: "salary_desc", work_mode: ["remote"], work_schedule: "part_time", por_pagina: "10" }), live);
  });
  it("removing an applied chip edits the draft only", async () => {
    setup({ state: ["09"] });
    const sheet = await openSheet();
    fireEvent.click(sheet.getByRole("button", { name: "Quitar Ubicación: Ciudad de México" }));
    expect(push).not.toHaveBeenCalled();
    expect(sheet.queryByRole("group", { name: "Filtros aplicados" })).toBeNull();
    fireEvent.click(sheet.getByRole("button", { name: "Ver vacantes" }));
    expect(push).toHaveBeenCalledWith("/vacantes", live);
  });
  it("«Limpiar» empties every filter of the draft (modality too) and keeps the search and the order", async () => {
    setup({ q: "Go", sort: "salary_asc", state: ["09"], work_mode: ["remote"], work_schedule: "part_time" });
    const sheet = await openSheet();
    fireEvent.click(sheet.getByRole("button", { name: "Limpiar" }));
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(sheet.getByRole("button", { name: "Ver vacantes" }));
    expect(push).toHaveBeenCalledWith(buildJobsUrl({ q: "Go", sort: "salary_asc" }), live);
  });
  it("keeps invalid salary bounds open and focuses the field", async () => {
    setup();
    const sheet = await openSheet();
    fireEvent.change(sheet.getByLabelText("Salario desde"), { target: { value: "40000" } });
    fireEvent.change(sheet.getByLabelText("Salario hasta"), { target: { value: "30000" } });
    fireEvent.click(sheet.getByRole("button", { name: "Ver vacantes" }));
    expect(push).not.toHaveBeenCalled();
    expect(sheet.getByLabelText("Salario hasta")).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(sheet.getByLabelText("Salario hasta")).toHaveFocus());
  });
  it("from 768 px up the same trigger opens S6's tabbed sheet", async () => {
    viewport.phone = false;
    setup();
    fireEvent.click(within(strip()).getByRole("button", { name: "Filtros" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Filtros" }));
    expect(sheet.getAllByRole("tab")).toHaveLength(4);
  });
});
