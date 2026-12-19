import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import * as React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToString } from "react-dom/server";
import { cleanup, render, waitFor } from "@testing-library/react";
import { BOARD_RAYS_LOOKS, BOARD_RAYS_PHONE_LOOKS, BoardRays } from "./board-rays";
import { PHONE_QUERY } from "./phone-viewport";

// odd/tasks/public-board-chrome.md S10: the board's Side Rays layer. Nothing in the server HTML (S7: the same bytes for
// every viewer), then a decorative layer from the page's top edge, faded out between the two anchors the hero passes.
// S12 (L30): the fade never ends in a hard edge: an eased (smoothstep) band over the last ≥ 40 % of the layer (≥ 60 % on
// phones), fully transparent at the layer's bottom.

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function Harness() {
  const from = React.useRef<HTMLDivElement>(null);
  const to = React.useRef<HTMLParagraphElement>(null);
  return <div>
    <BoardRays fadeFrom={from} fadeTo={to} />
    <div ref={from} data-anchor="from" />
    <p ref={to} data-anchor="to" />
  </div>;
}

function CompactHarness() {
  const from = React.useRef<HTMLDivElement>(null);
  const to = React.useRef<HTMLParagraphElement>(null);
  const chips = React.useRef<HTMLDivElement>(null);
  return <div>
    <BoardRays fadeFrom={from} fadeTo={to} compactFadeTo={chips} />
    <div ref={from} data-anchor="from" />
    <p ref={to} data-anchor="to" />
    <div ref={chips} data-anchor="chips" />
  </div>;
}

function placeAnchors() {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const bottom = this.dataset.anchor === "from" ? 380 : this.dataset.anchor === "to" ? 520 : this.dataset.anchor === "chips" ? 600 : 0;
    return { top: bottom - 20, bottom, left: 0, right: 0, width: 0, height: 20, x: 0, y: bottom - 20, toJSON: () => ({}) } as DOMRect;
  });
}

describe("BoardRays", () => {
  it("renders nothing on the server", () => {
    expect(renderToString(<Harness />)).not.toMatch(/data-board-rays|canvas/);
  });

  it("is a decorative layer from the page's top edge, faded out from the first anchor's bottom to the second's", async () => {
    placeAnchors();
    vi.stubGlobal("scrollY", 100);
    const { container } = render(<Harness />);
    const layer = await waitFor(() => { const node = container.querySelector<HTMLElement>("[data-board-rays]"); expect(node).not.toBeNull(); return node!; });
    expect(layer).toHaveAttribute("aria-hidden", "true");
    expect(layer.className).toMatch(/\bpointer-events-none\b/);
    expect(layer.className).toMatch(/\babsolute\b/);
    expect(layer.className).toMatch(/\binset-x-0\b/);
    expect(layer.className).toMatch(/\btop-0\b/);
    expect(layer.className).toMatch(/\boverflow-hidden\b/);
    // Document coordinates: anchors' bottoms plus the scroll offset. S12: the fade starts at the first anchor's bottom or
    // earlier, so the band is at least the layer's last 40 % (620 × 0.6 = 372).
    expect(layer.style.height).toBe("620px");
    expect(layer.className).toMatch(/\bpf-board-rays\b/);
    expect(layer.style.getPropertyValue("--pf-rays-fade-from")).toBe("372px");
    expect(layer.style.getPropertyValue("--pf-rays-fade-to")).toBe("620px");
  });

  it("S11 phones: the compact anchor ends the fade; from 768 px up the usual one", async () => {
    placeAnchors();
    vi.stubGlobal("scrollY", 0);
    const stub = (phone: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === PHONE_QUERY && phone, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    stub(true);
    const { container, unmount } = render(<CompactHarness />);
    const layer = await waitFor(() => { const node = container.querySelector<HTMLElement>("[data-board-rays]"); expect(node).not.toBeNull(); return node!; });
    expect(layer.style.height).toBe("600px");
    // S12: on phones the band is the layer's last 60 % (600 × 0.4 = 240), not the short title-to-anchor step.
    expect(layer.style.getPropertyValue("--pf-rays-fade-from")).toBe("240px");
    expect(layer.style.getPropertyValue("--pf-rays-fade-to")).toBe("600px");
    unmount();
    stub(false);
    const wide = render(<CompactHarness />);
    await waitFor(() => expect(wide.container.querySelector<HTMLElement>("[data-board-rays]")?.style.height).toBe("520px"));
    // From 768 px up the band is at least the last 40 % (520 × 0.6 = 312), so the title (380) no longer starts a short step.
    expect(wide.container.querySelector<HTMLElement>("[data-board-rays]")!.style.getPropertyValue("--pf-rays-fade-from")).toBe("312px");
  });

  it("S12 phones: an end anchor that is not rendered (empty catalog: no count row, the count hidden) never collapses the layer", async () => {
    // display: none anchors measure as an all-zero box; the old code ended the layer at 1 px (or 1 px under the title).
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const bottom = this.dataset.anchor === "from" ? 122 : 0;
      return { top: bottom ? bottom - 30 : 0, bottom, left: 0, right: 0, width: bottom ? 350 : 0, height: bottom ? 30 : 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    vi.stubGlobal("scrollY", 0);
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === PHONE_QUERY, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    for (const view of [render(<CompactHarness />), render(<Harness />)]) {
      const layer = await waitFor(() => { const node = view.container.querySelector<HTMLElement>("[data-board-rays]"); expect(node).not.toBeNull(); return node!; });
      // The title's bottom plus the phone tail (150), faded over its last 60 %.
      expect(layer.style.height).toBe("272px");
      expect(layer.style.getPropertyValue("--pf-rays-fade-to")).toBe("272px");
      expect(layer.style.getPropertyValue("--pf-rays-fade-from")).toBe("109px");
      view.unmount();
    }
  });

  it("S12 phones: an end anchor right under the title (a short row) still leaves the full tail", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const bottom = this.dataset.anchor === "from" ? 122 : this.dataset.anchor === "chips" ? 190 : 0;
      return { top: bottom - 20, bottom, left: 0, right: 0, width: 300, height: 20, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    vi.stubGlobal("scrollY", 0);
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === PHONE_QUERY, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    const { container } = render(<CompactHarness />);
    await waitFor(() => expect(container.querySelector<HTMLElement>("[data-board-rays]")?.style.height).toBe("272px"));
  });

  it("S12 from 768 px: an end anchor that is not rendered falls back to the title's bottom plus 140 px", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const bottom = this.dataset.anchor === "from" ? 330 : 0;
      return { top: bottom ? bottom - 30 : 0, bottom, left: 0, right: 0, width: bottom ? 900 : 0, height: bottom ? 30 : 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    vi.stubGlobal("scrollY", 0);
    const { container } = render(<Harness />);
    const layer = await waitFor(() => { const node = container.querySelector<HTMLElement>("[data-board-rays]"); expect(node).not.toBeNull(); return node!; });
    expect(layer.style.height).toBe("470px");
    expect(layer.style.getPropertyValue("--pf-rays-fade-from")).toBe("282px");
  });

  it("S12: a first anchor already high enough keeps its own fade start (desktop look unchanged when the band is tall)", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const bottom = this.dataset.anchor === "from" ? 200 : this.dataset.anchor === "to" ? 520 : 0;
      return { top: bottom - 20, bottom, left: 0, right: 0, width: 0, height: 20, x: 0, y: bottom - 20, toJSON: () => ({}) } as DOMRect;
    });
    vi.stubGlobal("scrollY", 0);
    const { container } = render(<Harness />);
    const layer = await waitFor(() => { const node = container.querySelector<HTMLElement>("[data-board-rays]"); expect(node).not.toBeNull(); return node!; });
    expect(layer.style.getPropertyValue("--pf-rays-fade-from")).toBe("200px");
  });

  it("S12: the mask is an eased gradient (no crease at either end of the band, opaque above it, transparent at the layer's bottom)", () => {
    const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
    const block = /@utility pf-board-rays \{([\s\S]*?)\n\}/u.exec(css)?.[1] ?? "";
    const mask = /(?:^|\n)\s*mask-image:\s*([^;]+);/u.exec(block)?.[1] ?? "";
    expect(block).toContain(`-webkit-mask-image: ${mask};`);
    // Each stop: an alpha at a fraction of the band between --pf-rays-fade-from and --pf-rays-fade-to.
    const stops = [...mask.matchAll(/rgb\(0 0 0 \/ ([\d.]+)\) (var\(--pf-rays-fade-from\)|var\(--pf-rays-fade-to\)|calc\(var\(--pf-rays-fade-from\) \+ var\(--pf-rays-band\) \* ([\d.]+)\))/gu)]
      .map(([, alpha, , at]) => [at === undefined ? NaN : Number(at), Number(alpha)] as const)
      .map(([at, alpha], index) => [Number.isNaN(at) ? (index === 0 ? 0 : 1) : at, alpha] as const);
    expect(stops.length).toBeGreaterThanOrEqual(9);
    expect(stops[0]).toEqual([0, 1]);
    expect(stops.at(-1)).toEqual([1, 0]);
    for (let i = 1; i < stops.length; i += 1) {
      const [at0, a0] = stops[i - 1]!;
      const [at1, a1] = stops[i]!;
      expect(at1).toBeGreaterThan(at0);
      expect(a1).toBeLessThan(a0);
      // Smoothstep: never steeper than 1.6 × a linear ramp, and gentle at both ends (no visible line where it starts or stops).
      expect((a0 - a1) / (at1 - at0)).toBeLessThanOrEqual(1.6);
    }
    expect((stops[0]![1] - stops[1]![1]) / stops[1]![0]).toBeLessThanOrEqual(0.5);
    expect(stops.at(-2)![1] / (1 - stops.at(-2)![0])).toBeLessThanOrEqual(0.5);
    expect(css).toMatch(/--pf-rays-band: calc\(var\(--pf-rays-fade-to\) - var\(--pf-rays-fade-from\)\);/u);
  });

  it("uses the brand violets: dark #B266FF / #9336EA, light #7B22C9 / #5B1899 in light mode at 0.75", () => {
    expect(BOARD_RAYS_LOOKS).toEqual({
      dark: { rayColor1: "#B266FF", rayColor2: "#9336EA" },
      light: { rayColor1: "#7B22C9", rayColor2: "#5B1899", lightMode: true, opacity: 0.75 },
    });
  });

  it("S12 phones: the light look is dimmer (0.35) so the violet «trabajo.» right under the source keeps ≥ 3:1; dark unchanged", () => {
    expect(BOARD_RAYS_PHONE_LOOKS).toEqual({
      dark: { rayColor1: "#B266FF", rayColor2: "#9336EA" },
      light: { rayColor1: "#7B22C9", rayColor2: "#5B1899", lightMode: true, opacity: 0.35 },
    });
  });
});
