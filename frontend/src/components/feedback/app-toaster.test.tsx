import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppToaster } from "./app-toaster";
import { dismissActionResult, dismissStaleResults, notifyActionResult, type ActionResultOptions } from "./notify";

const navigation = vi.hoisted(() => ({ pathname: "/empresa/vacantes/borrador" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname }));

// The real manager and its timers: what matters here is how long a notice lives and what it turns into.
const notice = (title: string) => screen.queryByText(title)?.closest<HTMLElement>("[data-pf-toast]:not([data-ending-style])") ?? null;
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const say = (options: Partial<ActionResultOptions> & { title: string }) => act(() => notifyActionResult({ key: "a", type: "success", ...options }));
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { act(() => dismissStaleResults(Infinity)); cleanup(); vi.useRealTimers(); navigation.pathname = "/empresa/vacantes/borrador"; });

describe("a notice", () => {
  it("is told politely, in a region with a name, and there is none on mount", () => {
    render(<AppToaster />);
    const region = screen.getByRole("region", { name: "Avisos" });
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region.querySelector("[data-pf-toast]")).toBeNull();
  });

  it("shows everything at once, is not a dialog, and its X is there for everybody", () => {
    render(<AppToaster />);
    say({ type: "error", title: "No se guardó", description: "Tus cambios siguen aquí.", reference: { status: 500, code: "internal_error" }, action: { title: "Reintentar", onClick: vi.fn() } });
    const card = within(screen.getByRole("group", { name: "No se guardó" }));
    expect(card.getByText("Tus cambios siguen aquí.")).toBeInTheDocument();
    expect(card.getByText("HTTP 500 · internal_error")).toBeInTheDocument();
    expect(card.getByRole("button", { name: "Reintentar" })).toBeEnabled();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(card.getByRole("button", { name: "Cerrar aviso" }));
    expect(notice("No se guardó")).toBeNull();
  });

  it("carries the initials of whom it is about", () => {
    render(<AppToaster />);
    say({ title: "Renata pasó a Screening", person: "Renata Íñiguez Ávila" });
    expect(within(notice("Renata pasó a Screening")!).getByText("RÍ")).toBeInTheDocument();
  });

  it.each([["success", 6_000], ["error", 12_000]] as const)("lets a %s go after %i ms", async (type, life) => {
    render(<AppToaster />);
    say({ type, title: "Resultado" });
    await pass(life - 500);
    expect(notice("Resultado")).not.toBeNull();
    await pass(1_000);
    expect(notice("Resultado")).toBeNull();
  });

  it("changes in its place when the same key says something else", () => {
    render(<AppToaster />);
    say({ type: "error", title: "No se guardó", description: "Vuelve a intentar." });
    say({ title: "Guardado" });
    expect(document.querySelectorAll("[data-pf-toast]")).toHaveLength(1);
    expect(notice("Guardado")).not.toBeNull();
    expect(screen.queryByText("Vuelve a intentar.")).toBeNull();
  });

  it("closes only the one it is asked to, and tells again what comes right after", () => {
    render(<AppToaster />);
    say({ title: "Uno" }); say({ key: "b", title: "Otro" });
    act(() => dismissActionResult("a"));
    expect([notice("Uno"), notice("Otro")].map(Boolean)).toEqual([false, true]);
    say({ title: "Uno otra vez" });
    expect(notice("Uno otra vez")).not.toBeNull();
  });
});

describe("its action", () => {
  it("runs once and closes the notice", () => {
    const onClick = vi.fn();
    render(<AppToaster />);
    say({ title: "Sección eliminada", action: { title: "Deshacer", onClick } });
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(notice("Sección eliminada")).toBeNull();
  });

  it("says that it is working, and the notice becomes the result", async () => {
    let end = () => {};
    render(<AppToaster />);
    say({ title: "Entrevista agendada", action: { title: "Deshacer", onClick: () => new Promise<void>(done => { end = done; }).then(() => notifyActionResult({ key: "a", type: "success", title: "Deshecho" })) } });
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    expect(screen.getByRole("button", { name: "Deshacer" })).toBeDisabled();
    expect(notice("Entrevista agendada")).not.toBeNull();
    await act(async () => end());
    expect(notice("Entrevista agendada")).toBeNull();
    expect(notice("Deshecho")).not.toBeNull();
  });

  it("closes the notice when its work ends without anything to say, even if it failed", async () => {
    render(<AppToaster />);
    say({ title: "Entrevista agendada", action: { title: "Deshacer", onClick: () => Promise.reject(new Error("sin conexión")) } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Deshacer" })); });
    expect(notice("Entrevista agendada")).toBeNull();
  });
});

describe("a change of page", () => {
  it("takes away what was said before, and keeps what announces that change", async () => {
    const { rerender } = render(<AppToaster />);
    say({ type: "error", title: "La vacante está publicada" });
    await pass(3_000);
    say({ key: "b", title: "Cuenta de candidato creada" });
    rerender(<AppToaster />);
    expect(notice("La vacante está publicada")).not.toBeNull();
    navigation.pathname = "/candidato/dashboard";
    rerender(<AppToaster />);
    expect([notice("La vacante está publicada"), notice("Cuenta de candidato creada")].map(Boolean)).toEqual([false, true]);
  });

  it("tells what was given before the host was there", () => {
    say({ title: "Antes" });
    render(<AppToaster />);
    expect(notice("Antes")).not.toBeNull();
  });
});

describe("where it sits", () => {
  const read = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8");
  it("is over dialogs, at the bottom, and moves with the bars and panels of the page", () => {
    const css = read("components/feedback/app-toaster.module.css"), viewport = css.slice(css.indexOf(".viewport {"), css.indexOf("}", css.indexOf(".viewport {")));
    expect(viewport).toMatch(/z-index: \d{3,};/);
    expect(viewport).toContain("bottom: var(--pf-toast-bottom, calc(env(safe-area-inset-bottom, 0px) + var(--pf-toast-lift, 1rem)))");
    expect(viewport).toContain("right: var(--pf-toast-right,");
    expect(viewport).not.toMatch(/\btop:/);
    expect(read("app/globals.css")).toContain("body:has([data-pf-draft-save-bar]) { --pf-toast-lift: 6.5rem; }");
  });
  it("moves only for who did not ask for less motion", () => {
    const css = read("components/feedback/app-toaster.module.css"), still = css.slice(0, css.indexOf("@media (prefers-reduced-motion: no-preference)"));
    expect(still).not.toMatch(/transition|animation/);
  });
});
