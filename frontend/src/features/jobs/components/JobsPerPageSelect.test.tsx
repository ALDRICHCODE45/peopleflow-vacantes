import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
// jsdom has no popup geometry: the select becomes a native one that keeps the
// value, items and onValueChange contract (the real trigger text and label are
// covered by JobsResults.test; the open popup by the e2e spec).
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const Context = React.createContext({ value: "", items: [] as { value: string; label: string }[], change: (value: string) => { void value; } });
  return {
    Select: ({ value, items, onValueChange, children }: { value: string; items: { value: string; label: string }[]; onValueChange: (value: string) => void; children: React.ReactNode }) => <Context.Provider value={{ value, items, change: onValueChange }}>{children}</Context.Provider>,
    SelectTrigger: (props: React.ComponentProps<"select">) => { const state = React.useContext(Context); return <select {...props} value={state.value} onChange={event => state.change(event.target.value)}>{state.items.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>; },
    SelectValue: () => null, SelectContent: () => null, SelectGroup: () => null, SelectItem: () => null,
  };
});
import { JobsNavigationContext } from "./jobs-navigation-context";
import { JobsPerPageSelect } from "./JobsPerPageSelect";

afterEach(cleanup);
const sizes = [10, 20, 50].map(size => ({ size, href: size === 20 ? "/vacantes?q=Go" : `/vacantes?q=Go&por_pagina=${size}` }));
const select = () => screen.getByRole("combobox", { name: "Vacantes por página" });

it("offers «10 / 20 / 50 por página» and navigates to page 1 at the chosen size through the island", () => {
  const navigate = vi.fn();
  render(<JobsNavigationContext.Provider value={{ navigate, pending: false }}><JobsPerPageSelect value={20} sizes={sizes} /></JobsNavigationContext.Provider>);
  expect(select()).toHaveValue("20");
  expect([...select().querySelectorAll("option")].map(option => option.textContent)).toEqual(["10 por página", "20 por página", "50 por página"]);
  fireEvent.change(select(), { target: { value: "50" } });
  expect(navigate).toHaveBeenCalledWith("/vacantes?q=Go&por_pagina=50");
  fireEvent.change(select(), { target: { value: "10" } });
  expect(navigate).toHaveBeenLastCalledWith("/vacantes?q=Go&por_pagina=10");
});
it("choosing the current size does not navigate", () => {
  const navigate = vi.fn();
  render(<JobsNavigationContext.Provider value={{ navigate, pending: false }}><JobsPerPageSelect value={50} sizes={sizes} /></JobsNavigationContext.Provider>);
  fireEvent.change(select(), { target: { value: "50" } });
  expect(navigate).not.toHaveBeenCalled();
});
it("marks the select busy while the navigation is pending, and gives phones a 44 px target", () => {
  const { rerender } = render(<JobsNavigationContext.Provider value={{ navigate: vi.fn(), pending: false }}><JobsPerPageSelect value={20} sizes={sizes} /></JobsNavigationContext.Provider>);
  expect(select()).not.toHaveAttribute("aria-busy");
  expect(select()).toHaveClass("min-h-11", "sm:min-h-9");
  rerender(<JobsNavigationContext.Provider value={{ navigate: vi.fn(), pending: true }}><JobsPerPageSelect value={20} sizes={sizes} /></JobsNavigationContext.Provider>);
  expect(select()).toHaveAttribute("aria-busy", "true");
});
it("without the island it falls back to a document navigation", () => {
  const assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, assign });
  render(<JobsPerPageSelect value={20} sizes={sizes} />);
  fireEvent.change(select(), { target: { value: "50" } });
  expect(assign).toHaveBeenCalledWith("/vacantes?q=Go&por_pagina=50");
  vi.unstubAllGlobals();
});
