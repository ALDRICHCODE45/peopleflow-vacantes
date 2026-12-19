import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import * as React from "react";
import { renderToString } from "react-dom/server";
import { cleanup, render, waitFor } from "@testing-library/react";
import { BOARD_RAYS_LOOKS, BoardRays } from "./board-rays";
import { PHONE_QUERY } from "./phone-viewport";

// odd/tasks/public-board-chrome.md S10: the board's Side Rays layer. Nothing in the server HTML (S7: the same bytes for
// every viewer), then a decorative layer from the page's top edge, faded out between the two anchors the hero passes.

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
    const bottom = this.dataset.anchor === "from" ? 380 : this.dataset.anchor === "to" ? 520 : this.dataset.anchor === "chips" ? 450 : 0;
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
    // Document coordinates: anchors' bottoms plus the scroll offset.
    expect(layer.style.height).toBe("620px");
    expect(layer.className).toMatch(/\bpf-board-rays\b/);
    expect(layer.style.getPropertyValue("--pf-rays-fade-from")).toBe("480px");
    expect(layer.style.getPropertyValue("--pf-rays-fade-to")).toBe("620px");
  });

  it("S11 phones: the compact anchor (the chips row) ends the fade, a ≈ 200 px backdrop; from 768 px up the usual one", async () => {
    placeAnchors();
    vi.stubGlobal("scrollY", 0);
    const stub = (phone: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === PHONE_QUERY && phone, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    stub(true);
    const { container, unmount } = render(<CompactHarness />);
    const layer = await waitFor(() => { const node = container.querySelector<HTMLElement>("[data-board-rays]"); expect(node).not.toBeNull(); return node!; });
    expect(layer.style.height).toBe("450px");
    expect(layer.style.getPropertyValue("--pf-rays-fade-from")).toBe("380px");
    unmount();
    stub(false);
    const wide = render(<CompactHarness />);
    await waitFor(() => expect(wide.container.querySelector<HTMLElement>("[data-board-rays]")?.style.height).toBe("520px"));
  });

  it("uses the brand violets: dark #B266FF / #9336EA, light #7B22C9 / #5B1899 in light mode at 0.75", () => {
    expect(BOARD_RAYS_LOOKS).toEqual({
      dark: { rayColor1: "#B266FF", rayColor2: "#9336EA" },
      light: { rayColor1: "#7B22C9", rayColor2: "#5B1899", lightMode: true, opacity: 0.75 },
    });
  });
});
