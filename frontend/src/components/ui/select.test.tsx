// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

/** The real list only opens where there is a layout: here it is its own markup. How it looks is checked in a browser. */
vi.mock("@base-ui/react/select", async () => {
  const React = await import("react"), Chosen = React.createContext<{ value?: string; items?: { value: string; label: string }[] }>({});
  const box = (role?: string) => function Box({ children, className, value }: { children?: React.ReactNode; className?: string; value?: string }) { const chosen = React.useContext(Chosen).value; return <div role={role} className={className} aria-selected={role === "option" ? chosen === value : undefined}>{children}</div>; };
  const slot = ({ children, className, ...props }: React.ComponentProps<"div">) => <div data-slot={(props as Record<string, string>)["data-slot"]} className={className}>{children}</div>;
  return { Select: { Root: ({ children, ...props }: { children: React.ReactNode; value?: string; items?: { value: string; label: string }[] }) => <Chosen.Provider value={props}>{children}</Chosen.Provider>, Trigger: slot, Popup: slot, Portal: box(), Positioner: box(), List: box("listbox"), Item: box("option"), ItemText: box(), Icon: () => null, ItemIndicator: () => null, ScrollUpArrow: () => null, ScrollDownArrow: () => null,
    Value: () => { const { value, items } = React.useContext(Chosen); return <span data-slot="select-value">{items?.find(item => item.value === value)?.label}</span>; } } };
});
afterEach(cleanup);

const LONG = "Una opción con muchas más palabras que el botón que la abre";
const show = () => render(<Select value="fit" items={[{ value: "arrival", label: "Llegada" }, { value: "fit", label: "Mejor ajuste" }]}>
  <SelectTrigger aria-label="Orden"><SelectValue /></SelectTrigger>
  <SelectContent><SelectItem value="arrival">{LONG}</SelectItem><SelectItem value="fit" hint="Primero quien cumple más" tag="Nuevo" lead={<i data-testid="face" />}>Mejor ajuste</SelectItem></SelectContent>
</Select>);

it("is as wide as its options ask for, and never cuts their words", async () => {
  show();
  const option = await screen.findByRole("option", { name: LONG }), popup = option.closest("[data-slot=select-content]")!;
  expect(popup).toHaveClass("w-max"); expect(popup.className).not.toContain(" w-(--anchor-width)");
  expect(popup.innerHTML).not.toMatch(/whitespace-nowrap|truncate/);
});

it("says what choosing it means beside the option, and only its name in the button", async () => {
  show();
  const chosen = await screen.findByRole("option", { selected: true });
  expect(chosen).toHaveTextContent("Mejor ajustePrimero quien cumple másNuevo"); expect(within(chosen).getByTestId("face")).toBeInTheDocument();
  expect(document.querySelector("[data-slot=select-value]")).toHaveTextContent(/^Mejor ajuste$/);
});
