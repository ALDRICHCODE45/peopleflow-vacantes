import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionStatus } from "./action-status";
import { SheetActions } from "./sheet-actions";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("SheetActions", () => {
  it("is the foot of the panel, with its result line", () => {
    render(<SheetActions status={<ActionStatus id="result" tone="error" text="No se guardó" />}><button>Guardar</button></SheetActions>);
    const foot = screen.getByRole("button", { name: "Guardar" }).closest("[data-slot=sheet-footer]");
    expect(foot).toHaveTextContent("No se guardó");
  });

  it("puts the result line above the actions on a phone and in a narrow panel, and leaves no gap without one", () => {
    const view = render(<SheetActions status="Cambios sin guardar"><button>Guardar</button></SheetActions>);
    const row = () => screen.getByRole("button").closest("[data-pf-action-bar]")?.parentElement as HTMLElement;
    expect(row()).toHaveClass("max-sm:[&>*]:flex-col", "@max-[28rem]/foot:[&>*]:flex-col");
    expect(row()).not.toHaveClass("[&>*>:last-child]:hidden");
    view.rerender(<SheetActions><button>Guardar</button></SheetActions>);
    expect(row()).toHaveClass("[&>*>:last-child]:hidden");
  });

  it.each([
    [844, 300, "300px"], [844, 0, ""],
    // No room for the field: the foot stays, and the keyboard saves.
    [568, 300, ""],
  ])("in %i px with a keyboard of %i rises %s", (height, covered, expected) => {
    const viewport = Object.assign(new EventTarget(), { scale: 1, offsetTop: 0, height });
    vi.stubGlobal("visualViewport", viewport);
    vi.stubGlobal("innerHeight", height);
    Element.prototype.scrollIntoView = vi.fn();
    render(<SheetActions><button>Guardar</button></SheetActions>);
    act(() => { viewport.height = height - covered; viewport.dispatchEvent(new Event("resize")); });
    expect((screen.getByRole("button").closest("[data-slot=sheet-footer]") as HTMLElement).style.getPropertyValue("--keyboard")).toBe(expected);
  });
});
