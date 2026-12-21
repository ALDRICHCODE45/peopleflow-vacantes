import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import { JobsNavigationIsland } from "../../../../features/jobs/components/JobsNavigationIsland";
import { legacyDetail, listItem } from "../../../../features/jobs/api/public-fixtures";

const { push, redirect, read } = vi.hoisted(() => ({ push: vi.fn(), redirect: vi.fn((url: string) => { throw new Error(`redirect:${url}`); }), read: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), redirect }));
vi.mock("../../../../features/jobs/api/listJobs", () => ({ listJobsQueryOptions: (query: unknown) => ({ queryKey: ["jobs", query], queryFn: read }) }));
const reload = vi.hoisted(() => ({ reloadPage: vi.fn() }));
vi.mock("@/features/jobs/components/reload-page", () => reload);
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const vacancyList = <ul aria-label="Listado de vacantes" />;

describe("/vacantes v2 page", () => {
  it("titles the tab «Vacantes de empleo» (the root template appends «| PeopleFlow»)", async () => {
    const { metadata } = await import("./page");
    expect(metadata.title).toBe("Vacantes de empleo");
    expect(metadata.description).toMatch(/filtra por ubicación/u);
  });
  it("describes the actual public filters without claiming a tech-only catalog", async () => {
    const { metadata } = await import("./page");
    expect(metadata.description).toBe("Explora vacantes publicadas y filtra por ubicación, modalidad, jornada, tipo de contrato y área profesional.");
    // The brand header lives in the island, which stays mounted across navigations.
    const island = readFileSync(join(process.cwd(), "src/features/jobs/components/JobsNavigationIsland.tsx"), "utf8").replace(/\s+/g, " ");
    // S10 hero: «trabajo.» is the headline's violet word (its own span).
    for (const text of ["Bolsa de trabajo", "Encuentra tu próximo <span", ">trabajo.</span>", "Busca por puesto y lugar; afina con los filtros de abajo."]) expect(island).toContain(text);
    expect(island).not.toMatch(/senioridad|en tech|tiempo real/i);
    const page = readFileSync(join(process.cwd(), "src/app/(candidato)/vacantes/(listado)/page.tsx"), "utf8");
    expect(page).not.toMatch(/<JobsNavigationIsland key=/u);
  });
  it("redirects stale, invalid and duplicate filters before the query function runs", async () => {
    const Page = (await import("./page")).default;
    await expect(Page({ searchParams: Promise.resolve({ q: " Go ", currency: "MXN", language: "en", work_schedule: ["full_time", "part_time"], contract_type: "bad", work_mode: "hybrid" }) })).rejects.toThrow("redirect:/vacantes?q=Go&work_mode=hybrid");
    expect(read).not.toHaveBeenCalled();
  });
  it("keeps guardar when redirecting non-canonical filters before reading", async () => {
    const Page = (await import("./page")).default;
    await expect(Page({ searchParams: Promise.resolve({ q: " Go ", guardar: legacyDetail.id }) })).rejects.toThrow(`redirect:/vacantes?q=Go&guardar=${legacyDetail.id}`);
    expect(read).not.toHaveBeenCalled();
  });
  it("does not redirect canonical filters with guardar", async () => {
    read.mockResolvedValue({ ok: true, data: { items: [listItem(legacyDetail)], next_cursor: null } });
    const Page = (await import("./page")).default;
    render(await Page({ searchParams: Promise.resolve({ work_mode: "remote", guardar: legacyDetail.id }) }));
    expect(redirect).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: legacyDetail.title })).toBeVisible();
  });
  it("renders valid public results from one request-scoped read", async () => {
    read.mockResolvedValue({ ok: true, data: { items: [listItem(legacyDetail)], next_cursor: null } });
    const Page = (await import("./page")).default;
    render(await Page({ searchParams: Promise.resolve({ work_mode: "remote" }) }));
    expect(read).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: legacyDetail.title })).toBeVisible();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Encuentra tu próximo trabajo.");
  });
  it("redirects a link with several modalities to the first in canonical order before reading", async () => {
    const Page = (await import("./page")).default;
    await expect(Page({ searchParams: Promise.resolve({ work_mode: ["hybrid", "remote"], q: "Go" }) })).rejects.toThrow("redirect:/vacantes?q=Go&work_mode=remote");
    expect(read).not.toHaveBeenCalled();
  });
  it("renders the modality as one single-choice segmented control", () => {
    render(<JobsNavigationIsland routeKey="/vacantes" query={{}}>{vacancyList}</JobsNavigationIsland>);
    const group = screen.getByRole("radiogroup", { name: "Modalidad" });
    expect(within(group).getAllByRole("radio").map(radio => radio.textContent)).toEqual(["Todas", "Presencial", "Híbrido", "Remoto"]);
    expect(within(group).getByRole("radio", { name: "Todas" })).toHaveAttribute("aria-checked", "true");
    // S11: the quick chips exist for phones only (md:hidden).
    expect(screen.getByRole("group", { name: "Filtros rápidos" }).className.split(/\s+/)).toContain("md:hidden");
  });
  it("commits «Presencial» as the onsite modality, keeping the scroll", () => {
    render(<JobsNavigationIsland routeKey="/vacantes" query={{}}>{vacancyList}</JobsNavigationIsland>);
    fireEvent.click(screen.getByRole("radio", { name: "Presencial" }));
    expect(push).toHaveBeenCalledWith("/vacantes?work_mode=onsite", { scroll: false });
  });
  it("makes the modality reflect the URL and commits on page 1, keeping the page size", () => {
    render(<JobsNavigationIsland routeKey="/vacantes?contract_type=indefinite&pagina=3&por_pagina=50" query={{ contract_type: "indefinite", pagina: "3", por_pagina: "50" }}>{vacancyList}</JobsNavigationIsland>);
    expect(screen.getByRole("radio", { name: "Todas" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Remoto" }));
    expect(push).toHaveBeenCalledWith("/vacantes?work_mode=remote&contract_type=indefinite&por_pagina=50", { scroll: false });
  });
});

describe("/vacantes synchronous boundaries", () => {
  it("keeps the client route error with the shared heading and a reload retry", async () => {
    const ErrorBoundary = (await import("../error")).default;
    const reset = vi.fn();
    const { container } = render(<ErrorBoundary error={new Error("upstream")} reset={reset} />);
    expect(container.querySelector('[data-slot="empty"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Reintentar" })).toHaveClass("min-h-10");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudieron cargar las vacantes");
    expect(screen.getByText("No se mostró ninguna vacante. Vuelve a intentarlo; si el problema sigue, prueba de nuevo en unos minutos.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Reintentar" })).toHaveClass("bg-primary");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(reload.reloadPage).toHaveBeenCalledOnce();
    expect(reset).not.toHaveBeenCalled();
  });
  it.each(["Buscar", "Aplicar filtros"])("announces and isolates pending %s navigation", (label) => {
    const fixture = (routeKey: string) => <JobsNavigationIsland routeKey={routeKey}>
      <form action="/vacantes?q=pending-search"><button>Buscar</button></form>
      <form action="/vacantes?contract_type=indefinite"><button>Aplicar filtros</button></form>
      <Link href="/vacantes?pagina=2">Siguiente</Link>
    </JobsNavigationIsland>;
    const { rerender } = render(fixture("/vacantes"));
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(screen.getByRole("status")).toHaveTextContent("Cargando vacantes");
    // Announced only: the visible cue is the spinner over the results.
    expect(screen.getByRole("status")).toHaveClass("sr-only");
    expect(screen.getByRole("button", { name: label })).toBeDisabled();
    expect(screen.getByRole("button", { name: label === "Buscar" ? "Aplicar filtros" : "Buscar" })).toBeEnabled();
    expect(push).toHaveBeenCalledWith(label === "Buscar" ? "/vacantes?q=pending-search" : "/vacantes?contract_type=indefinite");
    rerender(fixture("/vacantes?q=new"));
    expect(screen.getByRole("status")).toHaveTextContent("");
    expect(screen.getByRole("button", { name: label })).toBeEnabled();
  });
  it("marks only the page link busy and preserves surrounding controls", () => {
    render(<JobsNavigationIsland routeKey="/vacantes"><button>Buscar</button><Link href="/vacantes?pagina=2">Siguiente</Link></JobsNavigationIsland>);
    const link = screen.getByRole("link", { name: "Siguiente" });
    fireEvent.click(link);
    expect(link).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Buscar" })).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando vacantes");
    expect(push).toHaveBeenCalledWith("/vacantes?pagina=2");
  });
  it("dims the results under a thin purple progress bar while a filter navigation is pending", () => {
    const fixture = (routeKey: string) => <JobsNavigationIsland routeKey={routeKey} query={{}}>{vacancyList}</JobsNavigationIsland>;
    const { container, rerender } = render(fixture("/vacantes"));
    const results = container.querySelector("[data-jobs-results]")!;
    expect(results).not.toHaveAttribute("aria-busy");
    expect(results.querySelector("[data-jobs-progress]")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Remoto" }));
    expect(results).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("list", { name: "Listado de vacantes" }).parentElement).toHaveClass("opacity-50");
    const progress = results.querySelector("[data-jobs-progress]")!;
    expect(progress).toHaveAttribute("aria-hidden", "true");
    expect(progress.firstElementChild).toHaveClass("bg-brand-solid");
    expect(screen.getByRole("status")).toHaveTextContent("Cargando vacantes");
    rerender(fixture("/vacantes?work_mode=remote"));
    expect(results).not.toHaveAttribute("aria-busy");
    expect(results.querySelector("[data-jobs-progress]")).toBeNull();
    expect(screen.getByRole("list", { name: "Listado de vacantes" }).parentElement).not.toHaveClass("opacity-50");
  });
  it("leaves the page-link cue to its own link instead of covering the results", () => {
    const { container } = render(<JobsNavigationIsland routeKey="/vacantes" query={{}}>{vacancyList}<Link href="/vacantes?pagina=2" data-jobs-page-link="true">Siguiente</Link></JobsNavigationIsland>);
    fireEvent.click(screen.getByRole("link", { name: "Siguiente" }));
    expect(push).toHaveBeenCalledWith("/vacantes?pagina=2", { scroll: false });
    expect(screen.getByRole("link", { name: "Siguiente" })).toHaveAttribute("aria-busy", "true");
    const results = container.querySelector("[data-jobs-results]")!;
    expect(results).toHaveAttribute("aria-busy", "true");
    expect(results.querySelector("[data-jobs-results-pending]")).toBeNull();
    expect(screen.getByRole("list", { name: "Listado de vacantes" }).parentElement).not.toHaveClass("opacity-50");
    expect(screen.getByRole("status")).toHaveTextContent("Cargando vacantes");
  });
  it("shows the total as the header's count only when the payload has it («1000+» when capped)", async () => {
    const Page = (await import("./page")).default;
    read.mockResolvedValue({ ok: true, data: { items: [listItem(legacyDetail)], next_cursor: null } });
    const { container, unmount } = render(await Page({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("heading", { name: "Vacantes disponibles" })).toBeVisible();
    expect(container.querySelector("[data-jobs-total]")).toBeNull();
    unmount();
    read.mockResolvedValue({ ok: true, data: { items: [listItem(legacyDetail)], next_cursor: null, total: { count: 137, capped: false } } });
    const withTotal = render(await Page({ searchParams: Promise.resolve({}) }));
    expect(withTotal.container.querySelector("[data-jobs-total]")).toHaveTextContent(/^137$/u);
    expect(screen.getByRole("status")).toHaveTextContent("137 vacantes");
    withTotal.unmount();
    read.mockResolvedValue({ ok: true, data: { items: [listItem(legacyDetail)], next_cursor: null, total: { count: 1000, capped: true } } });
    const capped = render(await Page({ searchParams: Promise.resolve({}) }));
    expect(capped.container.querySelector("[data-jobs-total]")).toHaveTextContent(/^1000\+$/u);
  });
  it("redirects old cursor links to page 1 of the same search, and clamps pagina, before reading", async () => {
    const Page = (await import("./page")).default;
    await expect(Page({ searchParams: Promise.resolve({ q: "Go", pagina: "3", previo: "c2", cursor: "c3" }) })).rejects.toThrow("redirect:/vacantes?q=Go");
    await expect(Page({ searchParams: Promise.resolve({ cursor: "c2", por_pagina: "50" }) })).rejects.toThrow("redirect:/vacantes?por_pagina=50");
    await expect(Page({ searchParams: Promise.resolve({ pagina: "51" }) })).rejects.toThrow("redirect:/vacantes?pagina=50");
    await expect(Page({ searchParams: Promise.resolve({ pagina: "1", por_pagina: "20" }) })).rejects.toThrow("redirect:/vacantes");
    expect(read).not.toHaveBeenCalled();
  });
  it("reads the page and page size from the URL", async () => {
    read.mockResolvedValue({ ok: true, data: { items: [listItem(legacyDetail)], next_cursor: null, total: { count: 76, capped: false } } });
    const Page = (await import("./page")).default;
    render(await Page({ searchParams: Promise.resolve({ q: "Go", pagina: "8", por_pagina: "10" }) }));
    expect(read.mock.calls[0][0].queryKey[1]).toEqual({ q: "Go", pagina: "8", por_pagina: "10" });
    expect(screen.getByRole("navigation", { name: "Paginación de vacantes" })).toHaveTextContent("Mostrando 71–71 de 76 vacantes");
  });
  it("redirects a page past the end (no items, total > 0) to the last real page, keeping guardar", async () => {
    read.mockResolvedValue({ ok: true, data: { items: [], next_cursor: null, total: { count: 76, capped: false } } });
    const Page = (await import("./page")).default;
    await expect(Page({ searchParams: Promise.resolve({ q: "Go", pagina: "9", por_pagina: "10" }) })).rejects.toThrow("redirect:/vacantes?q=Go&pagina=8&por_pagina=10");
    await expect(Page({ searchParams: Promise.resolve({ pagina: "7", guardar: legacyDetail.id }) })).rejects.toThrow(`redirect:/vacantes?pagina=4&guardar=${legacyDetail.id}`);
  });
  it("resets an invalid page link (a 400 that is not invalid_filter) to page 1 with a short notice", async () => {
    const replaceState = vi.spyOn(window.history, "replaceState");
    read.mockResolvedValueOnce({ ok: false, error: { kind: "status", status: 400, retryable: false }, envelope: { code: "invalid_request" } })
      .mockResolvedValueOnce({ ok: true, data: { items: [listItem(legacyDetail)], next_cursor: "fresh", total: { count: 30, capped: false } } });
    const Page = (await import("./page")).default;
    render(await Page({ searchParams: Promise.resolve({ q: "Go", pagina: "3", por_pagina: "10" }) }));
    expect(read).toHaveBeenCalledTimes(2);
    expect(read.mock.calls[1][0].queryKey[1]).toEqual({ q: "Go" });
    expect(screen.getByText("Ese enlace de resultados ya no era válido; te mostramos la primera página.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Página siguiente" })).toHaveAttribute("href", "/vacantes?q=Go&pagina=2");
    expect(screen.queryByRole("link", { name: "Página anterior" })).toBeNull();
    expect(replaceState).toHaveBeenCalledWith(null, "", "/vacantes?q=Go");
    replaceState.mockRestore();
  });
  it("keeps the invalid-filter error for a 400 that is not about the page", async () => {
    read.mockResolvedValueOnce({ ok: false, error: { kind: "status", status: 400, retryable: false }, envelope: { code: "invalid_filter" } });
    const Page = (await import("./page")).default;
    render(await Page({ searchParams: Promise.resolve({ q: "Go", pagina: "2" }) }));
    expect(read).toHaveBeenCalledOnce();
    expect(screen.getByText("No se pudieron aplicar los filtros")).toBeVisible();
    expect(screen.queryByText(/ya no era válido/)).toBeNull();
  });
  // odd/tasks/public-board-chrome.md S7/L16: the list is shared at the CDN for 60 s, so a failed read must never answer 200
  // (it would replace the good copy): it throws to the route's error boundary (vacantes/error.tsx) and Next answers 500.
  it.each([
    ["a 5xx", { kind: "status", status: 503, retryable: true }],
    ["a timeout", { kind: "timeout", retryable: true }],
    ["a network error", { kind: "network", retryable: true }],
    ["an unrecognized payload", { kind: "invalid_response", retryable: false }],
    ["a 400 without the documented envelope", { kind: "status", status: 400, retryable: false }],
  ])("hands %s to the route error boundary instead of rendering a 200 error card", async (_label, error) => {
    read.mockResolvedValueOnce({ ok: false, error });
    const Page = (await import("./page")).default;
    await expect(Page({ searchParams: Promise.resolve({ q: "Go" }) })).rejects.toThrow("Las vacantes no pudieron cargarse");
  });
  it("hands a failed page-1 retry of an invalid page link to the route error boundary too", async () => {
    read.mockResolvedValueOnce({ ok: false, error: { kind: "status", status: 400, retryable: false }, envelope: { code: "invalid_request" } })
      .mockResolvedValueOnce({ ok: false, error: { kind: "status", status: 500, retryable: true } });
    const Page = (await import("./page")).default;
    await expect(Page({ searchParams: Promise.resolve({ q: "Go", pagina: "3" }) })).rejects.toThrow("Las vacantes no pudieron cargarse");
    expect(read).toHaveBeenCalledTimes(2);
  });
  it("after a page change moves focus to the position line and scrolls to the top of the results", async () => {
    const { JobsResults } = await import("../../../../features/jobs/components/JobsResults");
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const page1 = { ok: true as const, data: { items: [listItem(legacyDetail)], next_cursor: "c2", total: { count: 30, capped: false } } };
    const { container, rerender } = render(<JobsNavigationIsland routeKey="/vacantes" query={{}}><JobsResults result={page1} query={{}} /></JobsNavigationIsland>);
    // A first load never steals focus.
    expect(document.activeElement).toBe(document.body);
    fireEvent.click(screen.getByRole("link", { name: "Página 2" }));
    expect(push).toHaveBeenCalledWith("/vacantes?pagina=2", { scroll: false });
    // The island stays mounted across the navigation (it is not keyed by the route).
    const page2 = { ok: true as const, data: { items: [listItem(legacyDetail)], next_cursor: null, total: { count: 30, capped: false } } };
    const query = { pagina: "2" };
    rerender(<JobsNavigationIsland routeKey="/vacantes?pagina=2" query={query}><JobsResults result={page2} query={query} /></JobsNavigationIsland>);
    const position = container.querySelector("[data-jobs-position]")!;
    expect(position).toHaveTextContent("Página 2 de 2 · Mostrando 21–21 de 30 vacantes");
    expect(document.activeElement).toBe(position);
    expect(scrollIntoView).toHaveBeenCalled();
  });
  it("lends its router path to controls inside the results (the per-page select): page-change push, pending state, then focus", async () => {
    const { useJobsNavigation } = await import("../../../../features/jobs/components/jobs-navigation-context");
    function PerPageProbe() {
      const { navigate, pending } = useJobsNavigation();
      return <button type="button" aria-busy={pending || undefined} onClick={() => navigate("/vacantes?q=Go&por_pagina=50")}>50 por página</button>;
    }
    const { container } = render(<JobsNavigationIsland routeKey="/vacantes?q=Go&pagina=3" query={{ q: "Go", pagina: "3" }}>{vacancyList}<PerPageProbe /></JobsNavigationIsland>);
    fireEvent.click(screen.getByRole("button", { name: "50 por página" }));
    // Like a page link: no jump to the top; the next page's position line takes focus.
    expect(push).toHaveBeenCalledWith("/vacantes?q=Go&por_pagina=50", { scroll: false });
    expect(container.querySelector("[data-jobs-results]")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Cargando vacantes");
    expect(screen.getByRole("button", { name: "50 por página" })).toHaveAttribute("aria-busy", "true");
  });
  it("renders the per-page select inside the pager, wired to the page size", async () => {
    const { JobsResults } = await import("../../../../features/jobs/components/JobsResults");
    const result = { ok: true as const, data: { items: [listItem(legacyDetail)], next_cursor: "n", total: { count: 76, capped: false } } };
    const query = { q: "Go", pagina: "3", por_pagina: "10" };
    render(<JobsNavigationIsland routeKey="/vacantes?q=Go&pagina=3&por_pagina=10" query={query}><JobsResults result={result} query={query} /></JobsNavigationIsland>);
    const nav = screen.getByRole("navigation", { name: "Paginación de vacantes" });
    expect(within(nav).getByRole("combobox", { name: "Vacantes por página" })).toHaveTextContent("10 por página");
  });
  it("drops the page (keeping the page size) when a filter is committed from a deep page", () => {
    const routeKey = "/vacantes?q=Go&pagina=4&por_pagina=10";
    render(<JobsNavigationIsland routeKey={routeKey} query={{ q: "Go", pagina: "4", por_pagina: "10" }}>{vacancyList}</JobsNavigationIsland>);
    // Page state and the search are not sheet filters: no count.
    expect(within(document.querySelector<HTMLElement>("[data-jobs-search-strip]")!).getByRole("button", { name: "Filtros" })).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Modalidad" })).getByRole("radio", { name: "Remoto" }));
    expect(push).toHaveBeenCalledWith("/vacantes?q=Go&work_mode=remote&por_pagina=10", { scroll: false });
  });
  it("redirects an invalid sort to the canonical URL and reads with a valid one", async () => {
    const Page = (await import("./page")).default;
    await expect(Page({ searchParams: Promise.resolve({ q: "Go", sort: "price" }) })).rejects.toThrow("redirect:/vacantes?q=Go");
    await expect(Page({ searchParams: Promise.resolve({ sort: "recent" }) })).rejects.toThrow("redirect:/vacantes");
    expect(read).not.toHaveBeenCalled();
    read.mockResolvedValue({ ok: true, data: { items: [listItem(legacyDetail)], next_cursor: null } });
    render(await Page({ searchParams: Promise.resolve({ sort: "salary_desc" }) }));
    expect(read).toHaveBeenCalledOnce();
  });
  it("shows the current sort in the «Ordenar» select; the sort is not a filter (Todas stays checked, no count)", () => {
    render(<JobsNavigationIsland routeKey="/vacantes?q=Go&sort=salary_desc&pagina=3" query={{ q: "Go", sort: "salary_desc", pagina: "3" }} total={{ count: 12, capped: false }}>{vacancyList}</JobsNavigationIsland>);
    expect(screen.getByRole("combobox", { name: "Ordenar vacantes" })).toHaveTextContent("Mayor salario");
    expect(screen.getByRole("radio", { name: "Todas" })).toHaveAttribute("aria-checked", "true");
    expect(within(document.querySelector<HTMLElement>("[data-jobs-search-strip]")!).getByRole("button", { name: "Filtros" })).toBeVisible();
  });
  it("hides the sort control when the response carries no total (a backend without sort), even with ?sort= in the URL", () => {
    render(<JobsNavigationIsland routeKey="/vacantes?sort=salary_desc" query={{ sort: "salary_desc" }}>{vacancyList}</JobsNavigationIsland>);
    expect(screen.queryByRole("combobox", { name: "Ordenar vacantes" })).toBeNull();
  });
  it("hides the sort control when the total is zero", () => {
    render(<JobsNavigationIsland routeKey="/vacantes" query={{}} total={{ count: 0, capped: false }}>{vacancyList}</JobsNavigationIsland>);
    expect(screen.queryByRole("combobox", { name: "Ordenar vacantes" })).toBeNull();
  });
});
