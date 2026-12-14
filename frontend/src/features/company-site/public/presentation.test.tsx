import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import "@testing-library/jest-dom/vitest";
import { CompanySitePage } from "./company-site-page";
import { CompanySitePresentation } from "./company-site-presentation";
import { loadPreviewData, resolveOfficeLabels } from "./preview-data";
import { publishedFixture } from "./fixtures.test-support";
import { defaultBlock } from "../defaults";
import { PALETTE_PRESETS } from "../palettes";
import { siteBrandTokens } from "./theme-tokens";
import * as geo from "@/features/geo/client";
import * as read from "./read";
import { listItem, vacancyDetail, legacyDetail } from "@/features/jobs/api/public-fixtures";
import type { PublicJobItem } from "@/features/jobs/types";
vi.mock("next/font/google", () => ({ Fraunces: () => ({ variable: "editorial" }), Plus_Jakarta_Sans: () => ({ variable: "modern" }) }));
vi.mock("@/features/geo/client", () => ({ getCountries: vi.fn(), getStates: vi.fn(), getMunicipalities: vi.fn() }));
vi.mock("./read", () => ({ listCompanyJobs: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
it("server wrapper and shared presentation produce identical public markup, without editor affordances", async () => {
  const data = publishedFixture();
  const office = defaultBlock("offices");
  if (office.type !== "offices") throw new Error("fixture");
  office.content.items = [{ name: "Sede central", location: { country: "MX", state: "09", municipality: "09002" }, address: "Calle Uno", map_url: null }];
  data.site.blocks.push(office);
  const jobsBlock = data.site.blocks.find(block => block.type === "jobs")!;
  jobsBlock.variant = "by_area";
  const jobs: PublicJobItem[] = [listItem(vacancyDetail), listItem(legacyDetail), { ...listItem(vacancyDetail), id: "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7daa", title: "Diseño de producto", professional_area: "design_creative" }];
  vi.mocked(geo.getCountries).mockResolvedValue({ ok: true, data: { items: [{ id: "MX", name: "México" }] } });
  vi.mocked(geo.getStates).mockResolvedValue({ ok: true, data: { items: [{ id: "09", name: "Ciudad de México" }] } });
  vi.mocked(geo.getMunicipalities).mockResolvedValue({ ok: true, data: { items: [{ id: "09002", name: "Azcapotzalco" }] } });
  const labels = new Map([[JSON.stringify(office.content.items[0].location), "Azcapotzalco, Ciudad de México, México"]]);
  const server = renderToStaticMarkup(await CompanySitePage({ data, jobs }));
  const shared = renderToStaticMarkup(<CompanySitePresentation site={data.site} company={data.company} jobs={jobs} officeLabels={labels} />);
  for (const job of jobs) { expect(shared).toContain(job.title); expect(shared).toContain(`/vacantes/${job.id}`); }
  expect(shared).toContain("Azcapotzalco");
  expect(geo.getMunicipalities).toHaveBeenCalledWith("09");
  expect(shared).toBe(server);
  expect(shared).not.toContain("data-editor");
  expect(shared).not.toContain("Editar Portada");
});
it.each([false, true])("does not display the profile's site_slug in public/editor presentation (editor=%s)", editor => {
  const data = publishedFixture();
  const props = { site: data.site, company: data.company, jobs: [], officeLabels: new Map<string, string>(), ...(editor ? { onSelectBlock: vi.fn() } : {}) };
  const original = renderToStaticMarkup(<CompanySitePresentation {...props} />);
  const withLocator = renderToStaticMarkup(<CompanySitePresentation {...props} company={{ ...data.company, ...{ site_slug: "profile-locator-only" } }} />);
  expect(withLocator).toBe(original);
  expect(withLocator).not.toContain("profile-locator-only");
});
it.each(PALETTE_PRESETS)("keeps $name computed tokens identical across server rendering and hydration", async palette => {
  const data = publishedFixture();
  data.site.theme = { ...data.site.theme, brand_color: palette.brand_color, accent_color: palette.accent_color, background_color: palette.background_color };
  const ui = await CompanySitePage({ data, jobs: [] });
  const server = renderToString(ui);
  const parsed = new DOMParser().parseFromString(server, "text/html");
  const container = document.createElement("div"); container.append(...parsed.body.childNodes);
  document.body.append(container);
  const tokenNames = Object.keys(siteBrandTokens(palette.brand_color, palette.accent_color, palette.background_color));
  const before = tokenNames.map(name => (container.firstElementChild as HTMLElement).style.getPropertyValue(name));
  const hydrated = render(ui, { container, hydrate: true });
  expect(tokenNames.map(name => (hydrated.container.firstElementChild as HTMLElement).style.getPropertyValue(name))).toEqual(before);
  const root = hydrated.container.firstElementChild as HTMLElement;
  expect(root).toHaveAttribute("data-site-palette", "true");
  for (const [name, value] of Object.entries(siteBrandTokens(palette.brand_color, palette.accent_color, palette.background_color))) expect(root.style.getPropertyValue(name)).toBe(value);
});
it("only editor mode exposes selectable empty sections and selected outline", () => {
  const data = publishedFixture(); const story = defaultBlock("story"); data.site.blocks.push(story);
  const select = vi.fn();
  const { container } = render(<CompanySitePresentation site={data.site} company={data.company} jobs={[]} officeLabels={new Map()} selectedBlockId={story.id} onSelectBlock={select} />);
  const section = container.querySelector(`[id="bloque-${story.id}"]`)!;
  expect(section).toHaveAttribute("data-editor-selected", "true");
  fireEvent.click(section); expect(select).toHaveBeenCalledWith(story.id);
  fireEvent.keyDown(section, { key: "Enter" }); expect(select).toHaveBeenCalledTimes(2);
});
describe("drag insertion line (S4)", () => {
  // hero, story, faq, jobs, closing
  function site(change: (blocks: ReturnType<typeof defaultBlock>[]) => void = () => {}) {
    const data = publishedFixture();
    data.site.blocks = [data.site.blocks.find(block => block.type === "hero")!, defaultBlock("story"), defaultBlock("faq"), data.site.blocks.find(block => block.type === "jobs")!, defaultBlock("closing")];
    change(data.site.blocks);
    return data;
  }
  function draw(data: ReturnType<typeof site>, dragPreview: { activeId: string; toIndex: number; allowed: boolean } | null, editor = true) {
    return render(<CompanySitePresentation site={data.site} company={data.company} jobs={[]} officeLabels={new Map()} dragPreview={dragPreview} {...(editor ? { onSelectBlock: vi.fn() } : {})} />).container;
  }
  const line = (container: HTMLElement) => container.querySelectorAll("[data-editor-drop-line]");
  const typeOf = (node: Element | null | undefined) => node?.getAttribute("data-block-type") ?? null;
  it.each([
    ["moving up", "closing", 1, "hero", "story"],
    ["moving down", "story", 3, "jobs", "closing"],
    ["moving down by one", "story", 2, "faq", "jobs"],
    ["to the end", "story", 4, "closing", null],
  ] as const)("draws one line at the landing gap when %s, ignoring the dragged section's own slot", (_case, type, toIndex, before, after) => {
    const data = site(); const dragged = data.site.blocks.find(block => block.type === type)!;
    const container = draw(data, { activeId: dragged.id, toIndex, allowed: true });
    expect(line(container)).toHaveLength(1);
    const drop = line(container)[0];
    expect(drop).toHaveAttribute("aria-hidden", "true");
    expect(drop).toHaveTextContent("Soltar aquí");
    expect(typeOf(drop.previousElementSibling)).toBe(before);
    expect(typeOf(drop.nextElementSibling)).toBe(after);
    expect(container.querySelector(`[id="bloque-${dragged.id}"]`)).toHaveAttribute("data-editor-dragging", "true");
    expect(container.querySelectorAll("[data-editor-dragging]")).toHaveLength(1);
  });
  it("marks the dragged section without dimming its text (axe color-contrast mid-drag)", () => {
    const data = site(); const story = data.site.blocks[1];
    const container = draw(data, { activeId: story.id, toIndex: 3, allowed: true });
    const dragged = container.querySelector(`[id="bloque-${story.id}"]`) as HTMLElement;
    expect(dragged.className).not.toMatch(/opacity/);
    expect(dragged).toHaveClass("data-editor-dragging:after:border-dashed", "data-editor-dragging:after:border-(--editor-primary)");
    for (const section of container.querySelectorAll<HTMLElement>("section")) expect(section.className).not.toMatch(/opacity-\d/);
  });
  it("skips hidden sections when finding the gap", () => {
    const data = site(blocks => { blocks[1] = { ...blocks[1], hidden: true }; });
    const closing = data.site.blocks[4];
    const container = draw(data, { activeId: closing.id, toIndex: 2, allowed: true });
    expect(typeOf(line(container)[0].previousElementSibling)).toBe("hero");
    expect(typeOf(line(container)[0].nextElementSibling)).toBe("faq");
  });
  it("draws nothing when idle, unchanged or forbidden", () => {
    const data = site(); const story = data.site.blocks[1];
    for (const preview of [null, { activeId: story.id, toIndex: 1, allowed: true }, { activeId: story.id, toIndex: 0, allowed: false }]) {
      const container = draw(data, preview);
      expect(line(container)).toHaveLength(0);
      cleanup();
    }
  });
  it("never renders drag affordances on the public page", () => {
    const data = site(); const story = data.site.blocks[1];
    const container = draw(data, { activeId: story.id, toIndex: 3, allowed: true }, false);
    expect(line(container)).toHaveLength(0);
    expect(container.querySelector("[data-editor-dragging]")).toBeNull();
    expect(container.innerHTML).not.toContain("Soltar aquí");
  });
});
it("resolves office labels through the shared catalogs, preserving fallback on failure", async () => {
  const office = defaultBlock("offices");
  if (office.type !== "offices") throw new Error("fixture");
  office.content.items = [{ name: "Sede", location: { country: "MX", state: "09", municipality: "09002" }, address: null, map_url: null }];
  vi.mocked(geo.getCountries).mockResolvedValue({ ok: true, data: { items: [{ id: "MX", name: "México" }] } });
  vi.mocked(geo.getStates).mockResolvedValue({ ok: true, data: { items: [{ id: "09", name: "Ciudad de México" }] } });
  vi.mocked(geo.getMunicipalities).mockResolvedValue({ ok: true, data: { items: [{ id: "09002", name: "Azcapotzalco" }] } });
  expect((await resolveOfficeLabels([office])).get(JSON.stringify(office.content.items[0].location))).toBe("Azcapotzalco, Ciudad de México, México");
  vi.mocked(geo.getCountries).mockResolvedValue({ ok: false, error: "no_response" });
  expect((await resolveOfficeLabels([office])).size).toBe(0);
});
it("loads preview jobs with honest availability instead of treating a failed catalog as empty", async () => {
  const data = publishedFixture();
  vi.mocked(read.listCompanyJobs).mockResolvedValue({ ok: true, data: { items: [], next_cursor: null } });
  expect(await loadPreviewData(data.company, data.site.blocks)).toEqual({ company: data.company, jobs: [], jobsAvailable: true, officeLabels: new Map() });
  expect(read.listCompanyJobs).toHaveBeenCalledWith(data.company.id);
  vi.mocked(read.listCompanyJobs).mockResolvedValue({ ok: false, error: "unavailable" });
  const preview = await loadPreviewData(data.company, data.site.blocks);
  render(<CompanySitePresentation site={data.site} {...preview} />);
  expect(screen.getByText("No pudimos cargar las vacantes")).toBeVisible();
  expect(screen.queryByText("Por ahora no hay vacantes abiertas")).toBeNull();
});
it("shows the company logo whole in the shared square tile, on a light plate also in dark mode (L11)", () => {
  // Base UI preloads the logo with `new Image()`: decoded at once here.
  vi.stubGlobal("Image", class { complete = true; naturalWidth = 1; });
  try {
    const data = publishedFixture();
    render(<CompanySitePresentation site={data.site} company={data.company} jobs={[]} officeLabels={new Map()} />);
    const header = document.querySelector("header")!;
    const tile = header.querySelector("[data-company-logo-tile]")!;
    expect(tile).toHaveAttribute("data-size", "header");
    // The careers header shows the brand at its natural aspect (a wide wordmark is unreadable in a 40 px square).
    expect(tile).toHaveAttribute("data-shape", "auto");
    expect(tile.className).not.toMatch(/rounded-full/);
    const image = within(header as HTMLElement).getByRole("img", { name: "Logo de Nexo" });
    expect(image).toHaveAttribute("src", data.company.logo_url);
    expect(image).toHaveClass("object-contain", "bg-white");
  } finally { vi.unstubAllGlobals(); }
});
it("on phones a wide logo and a long name never run under the menu: the name wraps (2 lines), the menu never shrinks (L16)", () => {
  const data = publishedFixture();
  const name = "Andamios y Estructuras Metálicas del Norte de México";
  render(<CompanySitePresentation site={data.site} company={{ ...data.company, name }} jobs={[]} officeLabels={new Map()} />);
  const header = document.querySelector("header")!;
  const [brand, actions] = Array.from(header.children) as HTMLElement[];
  // The brand group may shrink below the phone width (it kept its full width before and pushed the name under ☰)…
  expect(brand).toHaveClass("min-w-0", "xl:shrink-0");
  expect(brand).not.toHaveClass("shrink-0");
  // …the actions (☰ and share) keep theirs while the section links are hidden.
  expect(actions).toHaveClass("max-xl:shrink-0");
  const title = within(brand).getByText(name);
  expect(title).toHaveClass("min-w-0", "line-clamp-2");
  // Clamped only visually: the full name stays in the text (and in the tooltip).
  expect(title).toHaveTextContent(name);
  expect(title).toHaveAttribute("title", name);
  expect(brand.querySelector("[data-company-logo-tile]")).toHaveClass("max-sm:max-w-24");
});
it("a published site whose logo was removed (logo_url: null) shows the company initial instead of an image", () => {
  const data = publishedFixture();
  render(<CompanySitePresentation site={data.site} company={{ ...data.company, logo_url: null }} jobs={[]} officeLabels={new Map()} />);
  const header = document.querySelector("header")!;
  expect(header.querySelector("img")).toBeNull();
  expect(header).toHaveTextContent(/^N\s*Nexo/);
  expect(header.querySelector("[data-company-logo-tile]")).not.toBeNull();
});
