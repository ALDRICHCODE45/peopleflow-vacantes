import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sileo } from "sileo";

import { AppToaster } from "@/components/feedback/app-toaster";
import { dismissActionResult, notifyActionResult } from "@/components/feedback/notify";

const navigation = vi.hoisted(() => ({ pathname: "/empresa/vacantes/borrador" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname }));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});
afterEach(() => {
  act(() => sileo.clear());
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  navigation.pathname = "/empresa/vacantes/borrador";
});

describe("application notifications", () => {
  it("mounts one inert host without firing notifications on mount", () => {
    const { container } = render(<AppToaster />);
    expect(container.querySelectorAll('[data-pf-toaster]')).toHaveLength(1);
    expect(container.querySelector('[data-sileo-toast]')).toBeNull();
  });

  it("renders an explicitly requested notification using the app surface token", async () => {
    const { container } = render(<AppToaster />);
    act(() => { sileo.success({ title: "Cambios confirmados", description: "Resultado de prueba." }); });
    expect(await screen.findByText("Cambios confirmados")).toBeInTheDocument();
    expect(screen.getByText("Resultado de prueba.")).toBeInTheDocument();
    expect(container.querySelector('[data-sileo-pill]')).toHaveAttribute("fill", "var(--popover)");
    expect(container.querySelector('[data-sileo-viewport]')).toHaveAttribute("data-position", "bottom-right");
    expect(container.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
  });
});

// Real Sileo store and timers: the regression (L1/L2) lives in Sileo's own scheduling, so these do not mock it.
describe("toast lifetime with the real Sileo store", () => {
  const toast = (title: string) => screen.queryByText(title)?.closest("[data-sileo-toast]") ?? null;
  const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  beforeEach(() => { vi.useFakeTimers(); });

  it("lets an error toast dismiss itself after 12 s instead of staying forever", () => {
    render(<AppToaster />);
    act(() => notifyActionResult({ key: "draft-save", type: "error", title: "La vacante está publicada" }));
    expect(toast("La vacante está publicada")).not.toBeNull();
    advance(11_000);
    expect(toast("La vacante está publicada")).not.toBeNull();
    advance(1_000 + 600);
    expect(toast("La vacante está publicada")).toBeNull();
  });

  it.each(["success", "warning", "info"] as const)("keeps the 6 s life of %s toasts", type => {
    render(<AppToaster />);
    act(() => notifyActionResult({ key: `life-${type}`, type, title: "Resultado" }));
    advance(5_500);
    expect(toast("Resultado")).not.toBeNull();
    advance(500 + 600);
    expect(toast("Resultado")).toBeNull();
  });

  it("lets different keys coexist and dismisses only the requested one", () => {
    render(<AppToaster />);
    act(() => { notifyActionResult({ key: "key-a", type: "error", title: "Error A" }); notifyActionResult({ key: "key-b", type: "error", title: "Error B" }); });
    expect(toast("Error A")).not.toBeNull();
    expect(toast("Error B")).not.toBeNull();
    act(() => dismissActionResult("key-a"));
    advance(600);
    expect(toast("Error A")).toBeNull();
    expect(toast("Error B")).not.toBeNull();
  });

  it("keeps a toast re-emitted right after its key was dismissed", () => {
    render(<AppToaster />);
    act(() => notifyActionResult({ key: "saved-job", type: "success", title: "Vacante guardada" }));
    act(() => dismissActionResult("saved-job"));
    act(() => notifyActionResult({ key: "saved-job", type: "error", title: "No se guardó la vacante" }));
    advance(700);
    expect(toast("No se guardó la vacante")).not.toBeNull();
  });

  it("closes a toast from its visible «Cerrar» control", () => {
    render(<AppToaster />);
    act(() => notifyActionResult({ key: "close", type: "error", title: "No se pudo guardar" }));
    const close = screen.getByText("Cerrar");
    expect(close).toHaveAttribute("data-sileo-button");
    act(() => { close.click(); });
    advance(600);
    expect(toast("No se pudo guardar")).toBeNull();
  });

  it("clears an earlier toast when the route changes (draft editor → /empresa/equipo, L1)", () => {
    const { rerender } = render(<AppToaster />);
    act(() => notifyActionResult({ key: "draft-save", type: "error", title: "La vacante está publicada" }));
    advance(3_000);
    navigation.pathname = "/empresa/equipo";
    rerender(<AppToaster />);
    advance(600);
    expect(toast("La vacante está publicada")).toBeNull();
  });

  it("keeps a result announced together with its own navigation on the next route", () => {
    const { rerender } = render(<AppToaster />);
    act(() => notifyActionResult({ key: "draft-save", type: "error", title: "La vacante está publicada" }));
    advance(3_000);
    // Onboarding: «Cuenta de candidato creada · Te llevamos a tu área de candidato», then the route changes.
    act(() => notifyActionResult({ key: "candidate-account", type: "success", title: "Cuenta de candidato creada" }));
    navigation.pathname = "/candidato/dashboard";
    rerender(<AppToaster />);
    advance(600);
    expect(toast("La vacante está publicada")).toBeNull();
    expect(toast("Cuenta de candidato creada")).not.toBeNull();
  });

  it("does not clear anything on mount or on a re-render without a route change", () => {
    act(() => notifyActionResult({ key: "early", type: "error", title: "Antes del host" }));
    advance(3_000);
    const { rerender } = render(<AppToaster />);
    rerender(<AppToaster />);
    advance(600);
    expect(toast("Antes del host")).not.toBeNull();
  });
});

describe("toast placement styles", () => {
  // User: toasts covered the theme toggle at the top right. The viewport must be pinned to the
  // bottom (pinning `top` as well stretched it to full height and stacked toasts at the top),
  // and lifted above the vacancy editor's floating save bar so they never cover «Publicar».
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
  const block = css.slice(css.indexOf("[data-pf-toaster] [data-sileo-viewport] {"), css.indexOf("}", css.indexOf("[data-pf-toaster] [data-sileo-viewport] {")));
  // Sileo positions the viewport with `[data-sileo-viewport][data-position$="right"] { right: 0 }`
  // (and `^="bottom"` for bottom): same specificity as `[data-pf-toaster] [data-sileo-viewport]`
  // and loaded later, so the offsets must sit on a selector that also matches [data-position].
  const offsetSelector = "[data-pf-toaster] [data-sileo-viewport][data-position] {";
  const offsets = css.slice(css.indexOf(offsetSelector), css.indexOf("}", css.indexOf(offsetSelector)));
  it("anchors the viewport to the bottom edge only, above Sileo's own position rules", () => {
    expect(css).toContain(offsetSelector);
    expect(offsets).toContain("bottom: var(--pf-toast-bottom, env(safe-area-inset-bottom, 0px))");
    expect(offsets).toContain("right: var(--pf-toast-right, env(safe-area-inset-right, 0px))");
    expect(offsets).not.toMatch(/\btop:/);
    expect(block).not.toMatch(/\b(top|right|bottom):/);
  });
  it("stacks toasts above modal backdrops so errors raised with a dialog open stay readable", () => {
    expect(block).toMatch(/z-index: \d{3,};/);
  });
  it("lifts toasts above the editor's floating save bar", () => {
    expect(css).toMatch(/body:has\(\[data-pf-draft-save-bar\]\) \[data-pf-toaster\] \[data-sileo-viewport\]\[data-position\] \{[^}]*bottom: var\(--pf-toast-bottom, calc\(env\(safe-area-inset-bottom, 0px\) \+ 6\.5rem\)\)/);
  });
});

it("reads title first although toasts open from the bottom edge", () => {
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
  const rule = (selector: string) => { const start = css.indexOf(`${selector} {`); expect(start, selector).toBeGreaterThan(-1); return css.slice(start, css.indexOf("}", start)); };
  // Sileo pins these to the bottom and mirrors the drawing for data-edge="top" (a toast that opens upwards).
  for (const part of ["canvas", "header"]) expect(rule(`[data-pf-toaster] [data-sileo-${part}][data-edge="top"]`)).toMatch(/top: 0;\s+bottom: auto;/);
  expect(rule('[data-pf-toaster] [data-sileo-canvas][data-edge="top"]')).not.toContain("scaleY");
  expect(rule('[data-pf-toaster] [data-sileo-content][data-edge="top"]')).toContain("top: var(--sileo-height);");
});
