import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
// Base UI popup positioning does not complete in jsdom; retain its controlled contract.
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  type State = { items: { value: string | null; label: string }[]; value: string | null; onValueChange: (value: string) => void; name?: string };
  const Context = React.createContext<State | null>(null);
  return {
    Select: ({ children, ...props }: State & { children: React.ReactNode }) => <Context.Provider value={props}>{children}</Context.Provider>,
    SelectTrigger: (props: React.ComponentProps<"select">) => {
      const state = React.useContext(Context)!;
      return <select {...props} name={state.name} value={state.value ?? ""} onChange={event => state.onValueChange(event.target.value)}>{state.items.map(item => <option key={item.label} value={item.value ?? ""}>{item.label}</option>)}</select>;
    },
    SelectValue: () => null, SelectContent: () => null, SelectGroup: () => null, SelectItem: () => null,
  };
});
// Base UI's Popover takes seconds per open in jsdom (its positioner); this keeps the
// controlled contract the island relies on (open/onOpenChange, trigger state, the
// title naming the dialog, Escape). Real focus handling is covered by the e2e specs.
vi.mock("@/components/ui/popover", async () => {
  const React = await import("react");
  type Ctx = { open: boolean; setOpen: (open: boolean) => void; id: string };
  const Context = React.createContext<Ctx | null>(null);
  return {
    Popover: ({ open = false, onOpenChange, children }: { open?: boolean; onOpenChange: (open: boolean) => void; children: React.ReactNode }) => {
      const id = React.useId();
      return <Context.Provider value={{ open, setOpen: onOpenChange, id }}>{children}</Context.Provider>;
    },
    PopoverTrigger: ({ render, children, ...props }: { render: React.ReactElement<Record<string, unknown>>; children: React.ReactNode }) => {
      const ctx = React.useContext(Context)!;
      return React.cloneElement(render, { ...props, "aria-haspopup": "dialog", "aria-expanded": ctx.open, onClick: () => ctx.setOpen(!ctx.open) }, children);
    },
    PopoverContent: ({ children }: { children: React.ReactNode }) => {
      const ctx = React.useContext(Context)!;
      return ctx.open ? <div role="dialog" aria-labelledby={ctx.id} onKeyDown={keyboard => { if (keyboard.key === "Escape") ctx.setOpen(false); }}>{children}</div> : null;
    },
    PopoverTitle: ({ children }: { children: React.ReactNode }) => <h2 id={React.useContext(Context)!.id}>{children}</h2>,
    PopoverDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  };
});
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
// Stable catalog objects: the municipality loader stores each new `data` it sees.
const catalogs = vi.hoisted(() => ({
  geo: { countries: { status: "success", data: { items: [{ id: "MX", name: "México" }] } }, states: { status: "success", data: { items: [{ id: "09", name: "Ciudad de México" }, { id: "14", name: "Jalisco" }] } } },
  municipalities: { status: "success", data: { items: [{ id: "09002", name: "Azcapotzalco" }] } },
  languages: { status: "success", data: { items: [{ code: "en", name: "Inglés" }] }, retry: () => {} },
}));
vi.mock("../../geo/use-geo-catalog", () => ({ useGeoCatalog: () => catalogs.geo, useGeoResource: () => catalogs.municipalities }));
vi.mock("../../languages/use-language-catalog", () => ({ useLanguageCatalog: () => catalogs.languages }));
import { JobsNavigationIsland } from "./JobsNavigationIsland";
import { buildJobsUrl, type JobsQuery } from "../url";
const source = readFileSync(join(process.cwd(), "src/features/jobs/components/JobsNavigationIsland.tsx"), "utf8");
// jsdom implements neither matchMedia nor ResizeObserver, both read by the Base UI positioner of the panels.
beforeEach(() => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, media: "", onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(() => false) })));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); push.mockReset(); vi.unstubAllGlobals(); });
const live = { scroll: false };
const total = { count: 37, capped: false };

function setup(query: JobsQuery = {}, extra: JobsQuery = {}) {
  const routeKey = buildJobsUrl({ ...query, ...extra });
  return render(<JobsNavigationIsland routeKey={routeKey} query={{ ...query, ...extra }} total={total}><ul aria-label="Listado de vacantes" /></JobsNavigationIsland>);
}
// S11 adds the phone chips row (md:hidden, also named «Ubicación», «Salario», «Filtros») to the same HTML; jsdom applies no
// CSS, so these wide-viewport tests reach the desktop bar and the sticky strip's «Filtros» explicitly.
const bar = () => within(screen.getByRole("toolbar", { name: "Filtros" }));
const strip = () => within(document.querySelector<HTMLElement>("[data-jobs-search-strip]")!);
async function openGroup(name: RegExp) {
  fireEvent.click(bar().getByRole("button", { name }));
  return within(await screen.findByRole("dialog"));
}

describe("modality segmented control (single choice)", () => {
  it("is one radiogroup with Todas, Presencial, Híbrido and Remoto; the URL's mode is checked", () => {
    setup({ work_mode: ["hybrid"] });
    const group = screen.getByRole("radiogroup", { name: "Modalidad" });
    expect(within(group).getAllByRole("radio").map(radio => radio.textContent)).toEqual(["Todas", "Presencial", "Híbrido", "Remoto"]);
    expect(within(group).getByRole("radio", { name: "Híbrido" })).toHaveAttribute("aria-checked", "true");
    expect(within(group).getByRole("radio", { name: "Todas" })).toHaveAttribute("aria-checked", "false");
    // Roving tab stop on the checked item.
    expect(within(group).getByRole("radio", { name: "Híbrido" })).toHaveAttribute("tabindex", "0");
    expect(within(group).getByRole("radio", { name: "Remoto" })).toHaveAttribute("tabindex", "-1");
  });
  it("replaces the mode live, resetting pagina and keeping por_pagina and the other filters", () => {
    setup({ work_mode: ["onsite"], contract_type: "indefinite" }, { pagina: "3", por_pagina: "10" });
    fireEvent.click(screen.getByRole("radio", { name: "Remoto" }));
    expect(push).toHaveBeenCalledWith("/vacantes?work_mode=remote&contract_type=indefinite&por_pagina=10", live);
  });
  it("«Todas» clears only the modality", () => {
    setup({ q: "Go", work_mode: ["remote"], contract_type: "indefinite" });
    fireEvent.click(screen.getByRole("radio", { name: "Todas" }));
    expect(push).toHaveBeenCalledWith("/vacantes?q=Go&contract_type=indefinite", live);
  });
  it("arrow keys move and select", () => {
    setup({ work_mode: ["onsite"] });
    fireEvent.keyDown(screen.getByRole("radio", { name: "Presencial" }), { key: "ArrowRight" });
    expect(push).toHaveBeenCalledWith("/vacantes?work_mode=hybrid", live);
  });
  it("shows no separate «Modalidad: …» badge; the quick chips are phone-only (S11)", () => {
    setup({ work_mode: ["remote"] });
    expect(screen.getByRole("group", { name: "Filtros rápidos" }).className.split(/\s+/)).toContain("md:hidden");
    expect(screen.queryByRole("button", { name: /Quitar filtro Modalidad/ })).toBeNull();
    expect(screen.queryByText(/Modalidad: Remoto/)).toBeNull();
  });
});

describe("group buttons and live panels", () => {
  it("shows the four groups with the count of active values in each", () => {
    setup({ state: ["09"], municipality: ["09002"], applicant_country: "MX", work_schedule: "part_time", salary_min: "20000", language: ["en"], seniority: ["junior", "senior"], years_of_experience: "2" });
    expect(bar().getByRole("button", { name: "Ubicación, 3 activos" })).toBeVisible();
    expect(bar().getByRole("button", { name: "Condiciones, 1 activo" })).toBeVisible();
    expect(bar().getByRole("button", { name: "Salario, 1 activo" })).toBeVisible();
    expect(bar().getByRole("button", { name: "Tu perfil, 4 activos" })).toBeVisible();
  });
  it("names a group without values by its name only", () => {
    setup();
    for (const name of ["Ubicación", "Condiciones", "Salario", "Tu perfil"]) expect(bar().getByRole("button", { name })).toHaveAttribute("aria-expanded", "false");
  });
  it("opens a panel with the group's fields that applies each choice live (pagina reset, por_pagina kept)", async () => {
    setup({ work_mode: ["hybrid"] }, { pagina: "2", por_pagina: "50" });
    const panel = await openGroup(/^Condiciones/);
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Condiciones");
    expect(panel.getByRole("radiogroup", { name: "Jornada" })).toBeVisible();
    expect(panel.getByRole("radiogroup", { name: "Tipo de contrato" })).toBeVisible();
    expect(panel.getByRole("radiogroup", { name: "Área profesional" })).toBeVisible();
    fireEvent.click(panel.getByRole("radio", { name: "Medio tiempo" }));
    expect(push).toHaveBeenCalledWith("/vacantes?work_mode=hybrid&work_schedule=part_time&por_pagina=50", live);
  });
  it("keeps the panel open across the navigation and reads «Se aplica al momento · N vacantes» with the new total", async () => {
    const view = setup();
    const panel = await openGroup(/^Condiciones/);
    expect(panel.getByText("Se aplica al momento · 37 vacantes")).toBeVisible();
    fireEvent.click(panel.getByRole("radio", { name: "Indefinido" }));
    expect(panel.getByText("Actualizando…")).toBeVisible();
    view.rerender(<JobsNavigationIsland routeKey="/vacantes?contract_type=indefinite" query={{ contract_type: "indefinite" }} total={{ count: 12, capped: false }}><ul aria-label="Listado de vacantes" /></JobsNavigationIsland>);
    const after = within(screen.getByRole("dialog", { name: "Condiciones" }));
    expect(after.getByText("Se aplica al momento · 12 vacantes")).toBeVisible();
    expect(after.getByRole("radio", { name: "Indefinido" })).toHaveAttribute("aria-checked", "true");
  });
  it("builds a second quick change on top of the first, still pending, navigation", async () => {
    setup();
    const panel = await openGroup(/^Condiciones/);
    fireEvent.click(panel.getByRole("radio", { name: "Medio tiempo" }));
    fireEvent.click(panel.getByRole("radio", { name: "Indefinido" }));
    expect(push).toHaveBeenLastCalledWith("/vacantes?work_schedule=part_time&contract_type=indefinite", live);
  });
  it("clears only its own group with «Limpiar <grupo>»", async () => {
    setup({ work_mode: ["remote"], work_schedule: "part_time", professional_area: "engineering", language: ["en"] });
    const panel = await openGroup(/^Condiciones/);
    fireEvent.click(panel.getByRole("button", { name: "Limpiar condiciones" }));
    expect(push).toHaveBeenCalledWith("/vacantes?work_mode=remote&language=en", live);
  });
  it("closes with its close button or Escape", async () => {
    setup();
    const panel = await openGroup(/^Tu perfil/);
    expect(screen.getByRole("button", { name: "Tu perfil" })).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(panel.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await openGroup(/^Tu perfil/);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("opens one panel at a time", async () => {
    setup();
    await openGroup(/^Salario/);
    fireEvent.click(bar().getByRole("button", { name: "Condiciones" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Condiciones");
  });
});

describe("salary commits on Enter or blur only", () => {
  async function salary(query: JobsQuery = {}) {
    setup(query);
    return openGroup(/^Salario/);
  }
  it("does not navigate while typing; commits on Enter with default units", async () => {
    const panel = await salary({ work_mode: ["remote"] });
    const min = panel.getByLabelText("Salario desde");
    fireEvent.change(min, { target: { value: "30000" } });
    expect(push).not.toHaveBeenCalled();
    fireEvent.keyDown(min, { key: "Enter" });
    expect(push).toHaveBeenCalledWith(buildJobsUrl({ work_mode: "remote", salary_min: "30000" }), live);
  });
  it("commits on blur", async () => {
    const panel = await salary();
    const max = panel.getByLabelText("Salario hasta");
    fireEvent.change(max, { target: { value: "40000" } });
    expect(push).not.toHaveBeenCalled();
    fireEvent.blur(max);
    expect(push).toHaveBeenCalledWith(buildJobsUrl({ salary_max: "40000" }), live);
  });
  it.each(["1,000", "-1", "1e3", "1.234"])("rejects invalid amount %s inline without navigating", async value => {
    const panel = await salary();
    const min = panel.getByLabelText("Salario desde");
    fireEvent.change(min, { target: { value } });
    fireEvent.blur(min);
    expect(push).not.toHaveBeenCalled();
    expect(min).toHaveAttribute("aria-invalid", "true");
    expect(panel.getByText("Escribe un monto sin comas ni signos, con hasta dos decimales.")).toBeVisible();
  });
  it("rejects reversed bounds", async () => {
    const panel = await salary({ salary_min: "40000" });
    const max = panel.getByLabelText("Salario hasta");
    fireEvent.change(max, { target: { value: "30000" } });
    fireEvent.keyDown(max, { key: "Enter" });
    expect(push).not.toHaveBeenCalled();
    expect(panel.getByText("El salario hasta debe ser mayor o igual al salario desde.")).toBeVisible();
  });
  it("applies a unit change live when an amount is set, and keeps it for the next amount otherwise", async () => {
    const panel = await salary({ salary_min: "30000" });
    fireEvent.change(panel.getByRole("combobox", { name: "Moneda" }), { target: { value: "USD" } });
    expect(push).toHaveBeenCalledWith("/vacantes?salary_min=30000&salary_currency=USD&salary_period=monthly&salary_basis=gross", live);
    cleanup(); push.mockReset();
    const empty = await salary();
    fireEvent.change(empty.getByRole("combobox", { name: "Periodo de pago" }), { target: { value: "yearly" } });
    expect(push).not.toHaveBeenCalled();
    const min = empty.getByLabelText("Salario desde");
    fireEvent.change(min, { target: { value: "500000" } });
    fireEvent.blur(min);
    expect(push).toHaveBeenCalledWith("/vacantes?salary_min=500000&salary_currency=MXN&salary_period=yearly&salary_basis=gross", live);
  });
  it("years of experience also commit on Enter or blur only", async () => {
    setup();
    const panel = await openGroup(/^Tu perfil/);
    const years = panel.getByLabelText("Tus años de experiencia");
    fireEvent.change(years, { target: { value: "2.5" } });
    expect(push).not.toHaveBeenCalled();
    fireEvent.blur(years);
    expect(push).toHaveBeenCalledWith("/vacantes?years_of_experience=2.5", live);
  });
});

describe("applied chips", () => {
  it("lists applied values as removable «Name: value» chips, never the modality or the search", () => {
    setup({ q: "Go", work_mode: ["remote"], state: ["09"], work_schedule: "part_time", salary_min: "20000", language: ["en"] });
    const chips = within(screen.getByRole("group", { name: "Filtros activos" })).getAllByRole("button", { name: /^Quitar filtro/ });
    expect(chips.map(chip => chip.getAttribute("aria-label"))).toEqual([
      "Quitar filtro Ubicación: Ciudad de México",
      "Quitar filtro Jornada: Medio tiempo",
      expect.stringMatching(/^Quitar filtro Salario: Desde \$20,000 MXN mensual bruto$/u),
      "Quitar filtro Idiomas: Inglés",
    ]);
  });
  it("removes one value live, resetting the page and keeping por_pagina", () => {
    setup({ state: ["09", "14"], municipality: ["09002"], language: ["en"] }, { pagina: "4", por_pagina: "10" });
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtro Ubicación: Ciudad de México" }));
    expect(push).toHaveBeenCalledWith("/vacantes?state=14&language=en&por_pagina=10", live);
  });
  it("«Limpiar todo» resets every filter but keeps the search, the sort and the page size", () => {
    setup({ q: "Go", work_mode: ["remote"], state: ["09"], salary_min: "1", sort: "salary_desc" }, { pagina: "2", por_pagina: "50" });
    fireEvent.click(screen.getByRole("button", { name: "Limpiar todo" }));
    expect(push).toHaveBeenCalledWith("/vacantes?q=Go&sort=salary_desc&por_pagina=50", live);
  });
  it("renders no chip row and no «Limpiar todo» without applied values", () => {
    setup({ work_mode: ["remote"] });
    expect(screen.queryByRole("group", { name: "Filtros activos" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Limpiar todo" })).toBeNull();
  });
});

describe("desktop applies live: no «Aplicar filtros»", () => {
  it("has no apply button or batch filter form outside the phone sheet", () => {
    setup({ work_schedule: "part_time" });
    expect(screen.queryByRole("button", { name: "Aplicar filtros" })).toBeNull();
    expect(screen.queryByRole("form", { name: "Filtros" })).toBeNull();
    expect(source).not.toContain("Aplicar filtros");
  });
});

describe("pending state and the persistent status", () => {
  it("keeps one status that says the count, «Cargando vacantes» while pending, then the new count", () => {
    const view = setup();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("37 vacantes");
    fireEvent.click(screen.getByRole("radio", { name: "Remoto" }));
    expect(screen.getByRole("status")).toHaveTextContent("Cargando vacantes");
    const results = document.querySelector("[data-jobs-results]")!;
    expect(results).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("list", { name: "Listado de vacantes" }).parentElement).toHaveClass("opacity-50");
    expect(results.querySelector("[data-jobs-progress]")).not.toBeNull();
    view.rerender(<JobsNavigationIsland routeKey="/vacantes?work_mode=remote" query={{ work_mode: ["remote"] }} total={{ count: 5, capped: false }}><ul aria-label="Listado de vacantes" /></JobsNavigationIsland>);
    expect(screen.getByRole("status")).toHaveTextContent("5 vacantes");
    expect(results).not.toHaveAttribute("aria-busy");
    expect(results.querySelector("[data-jobs-progress]")).toBeNull();
  });
  it("shows the total as the header's large count", () => {
    setup();
    expect(document.querySelector("[data-jobs-total]")).toHaveTextContent("37");
    expect(screen.getAllByText("vacantes publicadas").length).toBeGreaterThan(0);
  });
});

// Audit M7 / P7 (design/ui-audit/README.md #4): «con tu búsqueda» only when there is one (a query or a filter).
describe("hero count wording", () => {
  const heroCount = () => document.querySelector("[data-jobs-total]")?.parentElement ?? null;
  const show = (query: JobsQuery, count: number, capped = false) =>
    render(<JobsNavigationIsland routeKey={buildJobsUrl(query)} query={query} total={{ count, capped }}><ul aria-label="Listado de vacantes" /></JobsNavigationIsland>);
  it.each([
    ["nothing asked", {}, 37, false, "37 vacantes publicadas"],
    ["nothing asked, one vacancy", {}, 1, false, "1 vacante publicada"],
    ["nothing asked, a capped total", {}, 1000, true, "1000+ vacantes publicadas"],
    ["only a sort (not a search)", { sort: "salary_desc" }, 37, false, "37 vacantes publicadas"],
    ["only a page", { pagina: "2" }, 37, false, "37 vacantes publicadas"],
    ["a query", { q: "Go" }, 5, false, "5 vacantes con tu búsqueda"],
    ["a query with one result", { q: "Go" }, 1, false, "1 vacante con tu búsqueda"],
    ["a query with no result", { q: "Go" }, 0, false, "0 vacantes con tu búsqueda"],
    ["only the modality", { work_mode: ["remote"] }, 4, false, "4 vacantes con tu búsqueda"],
    ["only a group filter", { contract_type: "indefinite" }, 4, false, "4 vacantes con tu búsqueda"],
    ["only a state", { state: ["09"] }, 0, false, "0 vacantes con tu búsqueda"],
  ] as const)("%s", (_case, query, count, capped, text) => {
    show(query as JobsQuery, count, capped);
    expect(heroCount()).toHaveTextContent(new RegExp(`^${text.replace("+", "\\+")}$`, "u"));
  });
  it("shows no hero count for an empty catalog nobody searched: the empty card says it", () => {
    show({}, 0);
    expect(heroCount()).toBeNull();
    expect(screen.queryByText(/con tu búsqueda/u)).toBeNull();
    // The compact count row's line hides at every width below lg too (it used to show «0 vacantes» from 768 px).
    expect(document.querySelector("[data-jobs-count-line]")).toHaveClass("hidden");
  });
});

describe("brand header: search and location", () => {
  it("submits the search keeping the filters and resetting the page", () => {
    const { container } = setup({ contract_type: "indefinite" }, { pagina: "3" });
    fireEvent.change(screen.getByLabelText("Buscar vacantes"), { target: { value: " Go " } });
    fireEvent.submit(container.querySelector('form[role="search"]')!);
    expect(push).toHaveBeenCalledWith("/vacantes?q=Go&contract_type=indefinite", live);
  });
  it("shows the URL's search when the island stays mounted across a client navigation (browser Back)", () => {
    const view = setup({ q: "frontend" });
    expect(screen.getByLabelText("Buscar vacantes")).toHaveValue("frontend");
    view.rerender(<JobsNavigationIsland routeKey="/vacantes" query={{}}><p>resultados</p></JobsNavigationIsland>);
    expect(screen.getByLabelText("Buscar vacantes")).toHaveValue("");
  });
  describe("focus after a search", () => {
    const field = () => screen.getByLabelText<HTMLInputElement>("Buscar vacantes");
    /** Types and submits, then delivers the results of `q`. */
    function search(typed: string, beforeResults = () => {}) {
      const view = setup();
      field().focus();
      fireEvent.change(field(), { target: { value: typed } });
      fireEvent.submit(view.container.querySelector('form[role="search"]')!);
      beforeResults();
      const q = typed.trim();
      view.rerender(<JobsNavigationIsland routeKey={buildJobsUrl({ q })} query={{ q }} total={total}><p>resultados</p></JobsNavigationIsland>);
    }
    it("stays in the search field, which shows the URL's search", () => {
      search(" Go ");
      expect(field()).toHaveFocus();
      expect(field()).toHaveValue("Go");
    });
    it("keeps what was typed while the results were loading", () => {
      search("Go", () => fireEvent.change(field(), { target: { value: "Go senior" } }));
      expect(field()).toHaveFocus();
      expect(field()).toHaveValue("Go senior");
    });
    it("leaves the field on touch screens, so the keyboard does not cover the results", () => {
      vi.stubGlobal("matchMedia", vi.fn((media: string) => ({ matches: media === "(pointer: coarse)", media, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })));
      search("Go");
      expect(field()).not.toHaveFocus();
    });
    it("returns to «Buscar» when it started the search: browsers drop focus from a disabled button", () => {
      const view = setup();
      const button = within(view.container.querySelector<HTMLElement>('form[role="search"]')!).getByRole<HTMLButtonElement>("button", { name: "Buscar" });
      fireEvent.change(field(), { target: { value: "Go" } });
      button.focus();
      fireEvent.click(button);
      expect(button).toBeDisabled();
      button.blur();
      (document.activeElement as HTMLElement | null)?.blur();
      view.rerender(<JobsNavigationIsland routeKey="/vacantes?q=Go" query={{ q: "Go" }} total={total}><p>resultados</p></JobsNavigationIsland>);
      expect(button).toBeEnabled();
      expect(button).toHaveFocus();
    });
  });
  it("labels the location field and shows the chosen state", () => {
    setup({ state: ["09"] });
    expect(screen.getByRole("combobox", { name: "Estado o municipio" })).toHaveTextContent("Ciudad de México");
  });
});

// odd/tasks/public-board-chrome.md S10 (artboard design/board-signature/04-side-rays.html): the unboxed hero.
describe("board hero «Side Rays»", () => {
  it("is an unboxed hero: mono eyebrow, one display h1 with «trabajo.» in violet, subtitle, the search, then the count", () => {
    setup();
    const heading = screen.getByRole("heading", { level: 1 });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(heading).toHaveTextContent(/^Encuentra tu próximo trabajo\.$/u);
    expect(heading).toHaveAttribute("id", "jobs-title");
    const accent = within(heading).getByText("trabajo.");
    expect(accent.className).toMatch(/text-\(--pf-text-brand\)/);
    const hero = heading.closest("section")!;
    expect(hero).toHaveAttribute("aria-labelledby", "jobs-title");
    // No tinted card any more: the rays are the board's one light.
    expect(hero.className).not.toMatch(/pf-brand-surface/);
    expect(source).not.toMatch(/pf-brand-surface/);
    const eyebrow = within(hero).getByText("Bolsa de trabajo");
    expect(eyebrow.className).toMatch(/\bfont-mono\b/);
    expect(eyebrow.className).toMatch(/\buppercase\b/);
    expect(within(hero).getByText("Busca por puesto y lugar; afina con los filtros de abajo.")).toBeVisible();
    const form = hero.querySelector('form[role="search"]')!;
    const count = within(hero).getByText("vacantes publicadas");
    expect(count).toHaveTextContent(/^37 vacantes publicadas$/u);
    // One count for every width, after the search (it used to sit in the card's corner on desktop and in the title on phones).
    expect(within(hero).getAllByText(/vacantes? (publicadas?|con tu búsqueda)/u)).toHaveLength(1);
    expect(form.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(eyebrow.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("keeps the search form's fields, ids and labels", () => {
    setup();
    const form = document.querySelector('form[role="search"]')!;
    expect(form).toHaveAttribute("data-nav-intent", "search");
    expect(within(form as HTMLElement).getByLabelText("Buscar vacantes")).toHaveAttribute("id", "jobs-search");
    expect(within(form as HTMLElement).getByRole("combobox", { name: "Estado o municipio" })).toBeInTheDocument();
    expect(within(form as HTMLElement).getByRole("button", { name: "Buscar" })).toHaveAttribute("type", "submit");
  });
  it("paints the hero over the rays: the rays layer comes first and the hero's boxes are positioned", () => {
    // The rays are client-only (next/dynamic, ssr: false) and absolutely positioned; anything drawn over them is positioned.
    // S12 (L30): on phones the rays fade out over a tall band ending at the count row (under the chips), not at the chips.
    // S13 (L31): the chips render in every state (the empty catalog too), so the count row is the end anchor in every state.
    expect(source).toMatch(/<BoardRays fadeFrom=\{heroTitleRef\} fadeTo=\{heroEndRef\} compactFadeTo=\{countRowRef\} \/>/u);
    expect(source).toMatch(/<div ref=\{countRowRef\} className="flex items-center justify-between gap-3">/u);
    setup();
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.parentElement!.className).toMatch(/\brelative\b/);
    expect(screen.getByText("vacantes publicadas").className).toMatch(/\brelative\b/);
    expect(document.querySelector('form[role="search"]')!.parentElement!.className).toMatch(/\blg:relative\b/);
  });
});

describe("sort", () => {
  it("offers Recientes, Mayor salario and Menor salario and changes live on page 1", () => {
    setup({ q: "Go", sort: "salary_desc" }, { pagina: "3" });
    const sort = screen.getByRole("combobox", { name: "Ordenar vacantes" });
    expect(within(sort).getAllByRole("option").map(option => option.textContent)).toEqual(["Recientes", "Mayor salario", "Menor salario"]);
    expect(sort).toHaveValue("salary_desc");
    fireEvent.change(sort, { target: { value: "recent" } });
    expect(push).toHaveBeenCalledWith("/vacantes?q=Go", live);
  });
  it("is hidden without a total (a backend without sort) or with zero results", () => {
    render(<JobsNavigationIsland routeKey="/vacantes?sort=salary_desc" query={{ sort: "salary_desc" }}><p /></JobsNavigationIsland>);
    expect(screen.queryByRole("combobox", { name: "Ordenar vacantes" })).toBeNull();
    cleanup();
    render(<JobsNavigationIsland routeKey="/vacantes" query={{}} total={{ count: 0, capped: false }}><p /></JobsNavigationIsland>);
    expect(screen.queryByRole("combobox", { name: "Ordenar vacantes" })).toBeNull();
  });
});

describe("phone sheet (batch)", () => {
  async function openSheet(name: string | RegExp = /^Filtros/) {
    fireEvent.click(strip().getByRole("button", { name }));
    return within(await screen.findByRole("dialog", { name: "Filtros" }));
  }
  it("counts applied values on its trigger and uses the four groups as tabs", async () => {
    setup({ state: ["09"], language: ["en"] });
    const sheet = await openSheet("Filtros (2)");
    expect(sheet.getAllByRole("tab").map(tab => tab.textContent?.replace(/\d+$/u, ""))).toEqual(["Ubicación", "Condiciones", "Salario", "Tu perfil"]);
    expect(sheet.getByRole("button", { name: "Cerrar filtros" })).toBeVisible();
  });
  it("does not navigate while choosing; «Ver vacantes» applies the whole draft on page 1", async () => {
    setup({ work_mode: ["hybrid"] }, { pagina: "3", por_pagina: "10" });
    const sheet = await openSheet();
    fireEvent.click(sheet.getByRole("tab", { name: /Condiciones/ }));
    fireEvent.click(await sheet.findByRole("radio", { name: "Medio tiempo" }));
    fireEvent.click(sheet.getByRole("tab", { name: /Salario/ }));
    fireEvent.change(await sheet.findByLabelText("Salario desde"), { target: { value: "20000" } });
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(sheet.getByRole("button", { name: "Ver vacantes" }));
    expect(push).toHaveBeenCalledWith(buildJobsUrl({ work_mode: "hybrid", work_schedule: "part_time", salary_min: "20000", por_pagina: "10" }), live);
  });
  it("«Limpiar» empties the draft without navigating", async () => {
    setup({ state: ["09"], work_schedule: "part_time" });
    const sheet = await openSheet();
    fireEvent.click(sheet.getByRole("button", { name: "Limpiar" }));
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(sheet.getByRole("button", { name: "Ver vacantes" }));
    expect(push).toHaveBeenCalledWith("/vacantes", live);
  });
  it("keeps invalid bounds open, on the salary tab, without navigating", async () => {
    setup();
    const sheet = await openSheet();
    fireEvent.click(sheet.getByRole("tab", { name: /Salario/ }));
    fireEvent.change(await sheet.findByLabelText("Salario desde"), { target: { value: "40000" } });
    fireEvent.change(sheet.getByLabelText("Salario hasta"), { target: { value: "30000" } });
    fireEvent.click(sheet.getByRole("button", { name: "Ver vacantes" }));
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Filtros" })).toBeVisible();
    expect(sheet.getByLabelText("Salario hasta")).toHaveAttribute("aria-invalid", "true");
  });
});

describe("JobsNavigationIsland boundaries", () => {
  it("keeps one stable island", () => {
    const { container } = setup({ work_mode: ["remote"] });
    expect(container.querySelectorAll("[data-jobs-navigation-island]")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Buscar" })).toBeVisible();
  });
  it("keeps the generic no-query boundary without filters", () => {
    const { container } = render(<JobsNavigationIsland routeKey="/vacantes"><p>contenido</p></JobsNavigationIsland>);
    expect(container.querySelector("[data-jobs-navigation-island]")).toBeNull();
    expect(screen.getByText("contenido")).toBeVisible();
  });
});
