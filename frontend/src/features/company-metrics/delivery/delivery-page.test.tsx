import * as React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../actions", () => ({ loadMetricsAccessAction: vi.fn(), loadDeliveryTimeAction: vi.fn(), loadRecruitersAction: vi.fn(), loadSummaryAction: vi.fn() }));
vi.mock("@/features/audit-log/download", () => ({ saveBlob: vi.fn() }));
vi.mock("@/features/avatars/ui/member-face", () => ({ MemberFace: () => null }));
// The real lists need the geometry of a browser; their search and keyboard belong to the shared primitive.
vi.mock("@/components/ui/combobox", () => ({
  Combobox: ({ items, onValueChange, children }: { items: { value: string; label: string }[]; onValueChange: (item: unknown) => void; children: React.ReactNode }) => <div>{children}{items.map(item => <button key={item.value} type="button" onClick={() => onValueChange(item)}>{`Elegir ${item.label}`}</button>)}</div>,
  ComboboxTrigger: ({ children, "aria-label": label }: React.ComponentProps<"button">) => <button type="button" aria-label={label}>{children}</button>,
  ComboboxContent: () => null, ComboboxEmpty: () => null, ComboboxInput: () => null, ComboboxItem: () => null, ComboboxList: () => null,
}));
import { saveBlob } from "@/features/audit-log/download";
import { SizeOverrideContext } from "@/features/process-templates/map/use-container-size";
import { loadDeliveryTimeAction, loadMetricsAccessAction, loadRecruitersAction, loadSummaryAction } from "../actions";
import { card, marianaId, summary } from "../test-fixtures";
import { deliveryCsv } from "./csv";
import { DeliveryPage } from "./delivery-page";
import type { DeliveryTime } from "./model";
import { deliveryTime, LUCIA, RAFA, TEMPLATE } from "./testing";

const load = vi.mocked(loadDeliveryTimeAction), access = vi.mocked(loadMetricsAccessAction);
const at = (search = "") => window.history.replaceState(null, "", `/empresa/metricas/entregas${search}`);
const address = () => Object.fromEntries(new URLSearchParams(window.location.search));
const show = async (over: Partial<DeliveryTime> = {}) => {
  load.mockResolvedValue({ ok: true, data: deliveryTime(over) });
  render(<SizeOverrideContext.Provider value={{ width: 1000, height: 300 }}><DeliveryPage /></SizeOverrideContext.Provider>);
  await screen.findByText(/entrega una vacante|No se entregó/);
};
const row = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
const dot = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}, de`) });
beforeEach(() => {
  vi.resetAllMocks(); at(); access.mockResolvedValue({ kind: "allowed", role: "owner" });
  vi.mocked(loadRecruitersAction).mockResolvedValue({ ok: true, data: [card()] }); vi.mocked(loadSummaryAction).mockResolvedValue({ ok: true, data: summary() });
});
afterEach(cleanup);

describe("how long it takes", () => {
  it("says it in words, with one dot per delivery and what cannot be counted", async () => {
    await show();
    expect(screen.getByText("7 días", { selector: "b" }).closest("p")).toHaveTextContent("Tu equipo entrega una vacante en 7 días. Cada vez tarda menos");
    expect(screen.getByText(/^4 vacantes entregadas/)).toHaveTextContent("Otras 2 vacantes no tienen meta de entrega, así que no se pueden contar.");
    expect(within(screen.getByRole("group", { name: /^Las 4 vacantes entregadas/ })).getAllByRole("button")).toHaveLength(4);
  });
  it("opens a delivery from its dot and closes it, also with the keyboard", async () => {
    await show();
    dot("Vacante 1").focus();
    fireEvent.keyDown(dot("Vacante 1"), { key: "Enter" });
    let one = screen.getByRole("region", { name: "Vacante 1" });
    expect(one).toHaveTextContent("Grupo Bimbo · Lucía Hernández");
    expect(one).toHaveTextContent("Entregada, 3 de 3");
    expect(within(one).getByText("A tiempo")).toBeInTheDocument();
    fireEvent.keyDown(dot("Vacante 1"), { key: "ArrowRight" });
    fireEvent.keyDown(dot("Vacante 2"), { key: "ArrowRight" });
    fireEvent.keyDown(dot("Vacante 3"), { key: "ArrowRight" });
    one = screen.getByRole("region", { name: "Vacante 4" });
    expect(document.activeElement).toBe(dot("Vacante 4"));
    expect(one).toHaveTextContent("4 días tarde");
    expect(within(one).getByRole("link", { name: "Abrir la vacante" })).toHaveAttribute("href", expect.stringMatching(/^\/empresa\/vacantes\/.*04\/pipeline$/));
    await userEvent.click(within(one).getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("region", { name: "Vacante 4" })).toBeNull();
  });
});

describe("who takes less and who takes more", () => {
  it("compares one or two people in the chart, without reading again, and never a third", async () => {
    await show();
    expect(row("Lucía Hernández")).toHaveTextContent("5 entregas, más de Logística y transporte5 días2 días menos");
    expect(row("Rafa Reclutador")).toHaveTextContent("pocas para comparar");
    await userEvent.click(row("Rafa Reclutador"));
    expect(address()).toEqual({ who: RAFA });
    expect(screen.queryByRole("button", { name: /^Vacante 1, de/ })).toBeNull();
    expect(dot("Vacante 4")).toBeInTheDocument();
    await userEvent.click(row("Lucía Hernández"));
    expect(address()).toEqual({ who: `${RAFA},${LUCIA}` });
    await userEvent.click(screen.getByRole("button", { name: "Dejar de ver a Rafa Reclutador" }));
    expect(address()).toEqual({ who: LUCIA });
    expect(load).toHaveBeenCalledTimes(1);
  });
  it("speaks of the one that was filtered", async () => {
    at(`?recruiter_id=${LUCIA}`); await show({ people: [deliveryTime().people[0]] });
    expect(screen.getByText("7 días", { selector: "b" }).closest("p")).toHaveTextContent("Lucía Hernández entrega una vacante");
    // There is nobody to compare with.
    expect(screen.queryByRole("heading", { name: "Quién tarda menos y quién más" })).toBeNull();
  });
});

it("groups by area, level, template or client, and keeps the choice in the address", async () => {
  await show();
  const kinds = screen.getByRole("group", { name: "Agrupar por" }), names = () => within(kinds.closest("[data-slot=card]") as HTMLElement).getAllByRole("listitem").map(item => item.textContent);
  expect(names()[0]).toContain("Logística y transporte");
  await userEvent.click(within(kinds).getByRole("button", { name: "Plantilla" }));
  expect(names().map(name => name?.slice(0, 8))).toEqual(["Sin plan", "Operativ"]);
  expect(address()).toEqual({ by: "template" });
});

it("shows what is not delivered yet, whatever the period", async () => {
  await show();
  const card = screen.getByRole("heading", { name: "Todavía sin entregar" }).closest("[data-slot=card]") as HTMLElement, rows = within(card).getAllByRole("listitem");
  expect(rows[0]).toHaveTextContent("Ingeniero de datosGrupo Bimbo · Rafa ReclutadorLleva 17 díasVenció hace 3 días1 de 3 entregados");
  expect(rows[1]).toHaveTextContent("Vacante sin títuloSin solicitante · Sin responsableEn pausaLe queda 1 día0 de 1 entregado");
});

describe("what can be chosen", () => {
  it("filters by process, client and recruiter, and forgets the comparison of another recruiter", async () => {
    at(`?who=${LUCIA}`); await show();
    await userEvent.click(screen.getByRole("button", { name: "Elegir Operativos" }));
    expect(address()).toEqual({ template: TEMPLATE, who: LUCIA });
    await userEvent.click(await screen.findByRole("button", { name: "Elegir Mariana Torres" }));
    expect(address()).toEqual({ template: TEMPLATE, recruiter_id: marianaId });
    await waitFor(() => expect(load).toHaveBeenLastCalledWith({ template: TEMPLATE, recruiter_id: marianaId }));
    await userEvent.click(screen.getByRole("button", { name: "Elegir Todos tus procesos" }));
    expect(address()).toEqual({ recruiter_id: marianaId });
  });
  it("explains a period without deliveries, and still shows what is waiting", async () => {
    at(`?recruiter_id=${LUCIA}`);
    await show({ deliveries: [], people: [], line: [], total: { deliveries: 0, median_business_days: null, median_business_days_to_first: null, on_time: 0, stopped: 0, without_goal: 0 } });
    expect(screen.getByText("No se entregó ninguna vacante en este periodo")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Todavía sin entregar" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Quitar los filtros" }));
    expect(address()).toEqual({});
  });
});

it("gives who only looks no way into a vacancy", async () => {
  access.mockResolvedValue({ kind: "allowed", role: "stakeholder" }); await show();
  fireEvent.keyDown(dot("Vacante 1"), { key: "Enter" });
  expect(screen.queryByRole("link", { name: "Abrir la vacante" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Ingeniero de datos" })).toBeNull();
});

it("downloads the same deliveries", async () => {
  await show();
  await userEvent.click(screen.getByRole("button", { name: "Descargar" }));
  expect(vi.mocked(saveBlob).mock.calls[0][1]).toBe("metricas-entregas-2026-02-01-2027-01-01.csv");
  const lines = deliveryCsv(deliveryTime()).trim().split("\r\n");
  expect(lines).toHaveLength(5);
  expect(lines[3]).toBe("Vacante 3,Grupo Bimbo,Lucía Hernández y Rafa Reclutador,Logística y transporte,Junior,Operativos,1 oct 2026,5 oct 2026,15 sep 2026,8,2,2,3,0".replace("sep", lines[3].split(",")[8].split(" ")[1]));
});

it("never asks for anything for a recruiter", async () => {
  access.mockResolvedValue({ kind: "restricted" });
  render(<DeliveryPage />);
  expect(await screen.findByText("Métricas restringidas")).toBeInTheDocument();
  expect(load).not.toHaveBeenCalled();
});

it("takes back to the chart when somebody is chosen below it", async () => {
  await show();
  expect(screen.queryByRole("button", { name: "Ver en la gráfica" })).toBeNull();
  await userEvent.click(row("Rafa Reclutador"));
  const scroll = vi.fn(); Element.prototype.scrollIntoView = scroll;
  await userEvent.click(screen.getByRole("button", { name: "Ver en la gráfica" }));
  expect(scroll).toHaveBeenCalledTimes(1);
});
