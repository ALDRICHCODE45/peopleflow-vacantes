import "@testing-library/jest-dom/vitest";
import { useState, type ComponentProps } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import type { ComboboxContent } from "./combobox";
import { MultiSelect, type MultiSelectProps } from "./multi-select";

// jsdom's anchored portal repositions in a loop once open, so opened cases render the
// content in place. Base UI then sees the search outside a popup and names the field a button.
const popup = vi.hoisted(() => ({ real: false }));
vi.mock("./combobox", async importOriginal => {
  const actual = await importOriginal<typeof import("./combobox")>();
  return { ...actual, ComboboxContent: (props: ComponentProps<typeof ComboboxContent>) => popup.real ? <actual.ComboboxContent {...props} /> : <div>{props.children}</div> };
});
beforeEach(() => { popup.real = false; });

const OPTIONS = [{ value: "09", label: "Ciudad de México" }, { value: "14", label: "Jalisco" }, { value: "19", label: "Nuevo León" }];

function mount(initial: string[], props: Partial<MultiSelectProps> = {}) {
  const changed = vi.fn();
  function Host() {
    const [value, setValue] = useState(initial);
    return <MultiSelect label="Estado" options={OPTIONS} value={value} onChange={next => { changed(next); setValue(next); }} {...props} />;
  }
  render(<Host />);
  return { changed, user: userEvent.setup(), field: screen.getByRole(popup.real ? "combobox" : "button", { name: "Estado" }) };
}

it("names the first choice, counts the rest and describes the whole selection", () => {
  popup.real = true;
  const { field } = mount(["14", "19", "09"]);
  expect(field).toHaveAttribute("tabindex", "0");
  expect(field).toHaveTextContent(/^Jalisco\+2$/);
  expect(field).toHaveAccessibleDescription("3 seleccionados: Jalisco, Nuevo León, Ciudad de México");
});

it("keeps the popup open while choosing, then counts and clears from the footer", async () => {
  const { field, user, changed } = mount([]);
  expect(field).toHaveTextContent("Todas las opciones");
  await user.click(field);
  await user.click(await screen.findByRole("option", { name: "Jalisco" }));
  await user.click(screen.getByRole("option", { name: "Nuevo León" }));
  expect(changed).toHaveBeenLastCalledWith(["14", "19"]);
  expect(screen.getByRole("option", { name: "Jalisco" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText("2 seleccionados")).toHaveAttribute("role", "status");
  await user.click(screen.getByRole("button", { name: "Limpiar" }));
  expect(changed).toHaveBeenLastCalledWith([]);
  expect(screen.queryByRole("button", { name: "Limpiar" })).toBeNull();
  expect(screen.getByRole("combobox", { name: "Buscar estado" })).toHaveFocus();
});

it("says when the search finds nothing and Escape keeps the selection", async () => {
  const { field, user, changed } = mount(["14"]);
  await user.click(field);
  await user.type(await screen.findByRole("combobox", { name: "Buscar estado" }), "zzz");
  expect(await screen.findByText("Sin coincidencias.")).toBeInTheDocument();
  await user.keyboard("{Escape}{Escape}");
  expect(changed).not.toHaveBeenCalled();
});

it("does not blame the search when there are no options yet", async () => {
  const { field, user } = mount([], { options: [] });
  await user.click(field);
  expect(await screen.findByText("Las opciones aún no están disponibles.")).toBeInTheDocument();
  expect(screen.queryByText("Sin coincidencias.")).toBeNull();
});

it("keeps a value its catalog no longer has, and lets the chip remove it", async () => {
  const { field, user, changed } = mount(["99", "14"], { chips: true });
  expect(field).toHaveTextContent("2 opciones");
  await user.click(within(screen.getByRole("list")).getByRole("button", { name: "Quitar Opción no disponible" }));
  expect(changed).toHaveBeenLastCalledWith(["14"]);
  expect(field).toHaveFocus();
});

it("at the limit only selected options stay available", async () => {
  const { field, user } = mount(["14"], { max: 1 });
  await user.click(field);
  expect(await screen.findByRole("option", { name: "Nuevo León" })).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByRole("option", { name: "Jalisco" })).not.toHaveAttribute("aria-disabled", "true");
  expect(screen.getByText("1 de 1")).toHaveAttribute("role", "status");
});
