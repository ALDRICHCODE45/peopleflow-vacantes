import * as React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../actions", () => ({ loadMetricsAccessAction: vi.fn(), loadClientsReportAction: vi.fn(), loadRecruitersAction: vi.fn(), loadSummaryAction: vi.fn() }));
vi.mock("@/features/audit-log/download", () => ({ saveBlob: vi.fn() }));
vi.mock("@/features/clients/ui/clients-page", () => ({ CLIENT_PARAM: "cliente" }));
// The real lists need the geometry of a browser; their search and keyboard belong to the shared primitive.
vi.mock("@/components/ui/combobox", () => ({
  Combobox: ({ items, onValueChange, children }: { items: { value: string; label: string }[]; onValueChange: (item: unknown) => void; children: React.ReactNode }) => <div>{children}{items.map(item => <button key={item.value} type="button" onClick={() => onValueChange(item)}>{`Elegir ${item.label}`}</button>)}</div>,
  ComboboxTrigger: ({ children, "aria-label": label }: React.ComponentProps<"button">) => <button type="button" aria-label={label}>{children}</button>,
  ComboboxContent: () => null, ComboboxEmpty: () => null, ComboboxInput: () => null, ComboboxItem: () => null, ComboboxList: () => null,
}));
import { saveBlob } from "@/features/audit-log/download";
import { SizeOverrideContext } from "@/features/process-templates/map/use-container-size";
import { loadClientsReportAction, loadMetricsAccessAction, loadRecruitersAction, loadSummaryAction } from "../actions";
import { card, summary } from "../test-fixtures";
import { ClientsReportPage } from "./clients-page";
import { clientsCsv } from "./csv";
import type { ClientsReport } from "./model";
import { BIMBO, clientsReport, figure, MAREA, RRHH, TEMPLATE } from "./testing";

const load = vi.mocked(loadClientsReportAction), access = vi.mocked(loadMetricsAccessAction);
const at = (search = "") => window.history.replaceState(null, "", `/empresa/metricas/clientes${search}`);
const address = () => Object.fromEntries(new URLSearchParams(window.location.search));
const show = async (over: Partial<ClientsReport> = {}) => {
  load.mockResolvedValue({ ok: true, data: clientsReport(over) });
  render(<SizeOverrideContext.Provider value={{ width: 900, height: 300 }}><ClientsReportPage /></SizeOverrideContext.Provider>);
  await waitFor(() => { expect(load).toHaveBeenCalled(); expect(screen.queryByLabelText("Cargando a tus clientes")).toBeNull(); });
};
const lane = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`), expanded: undefined });
const box = (name: string) => screen.getByRole("heading", { name }).closest("[data-slot=card]") as HTMLElement;
const names = () => within(screen.getByRole("table")).getAllByRole("rowheader").map(one => one.textContent);
beforeEach(() => {
  vi.resetAllMocks(); at(); access.mockResolvedValue({ kind: "allowed", role: "owner" });
  vi.mocked(loadRecruitersAction).mockResolvedValue({ ok: true, data: [card()] }); vi.mocked(loadSummaryAction).mockResolvedValue({ ok: true, data: summary() });
});
afterEach(cleanup);

describe("who asks", () => {
  it("says it in words and gives each one a lane", async () => {
    await show();
    expect(screen.getAllByText("Grupo Bimbo", { selector: "p > b" })[0].closest("p")).toHaveTextContent("Grupo Bimbo es quien más te pide: 6 de 9 vacantes. Y cada vez más: 5 en los últimos tres meses, antes 1. Hotel Marea, cada vez menos: 0, antes 3.");
    expect(screen.getByText(/^9 vacantes para 14 puestos\./)).toBeInTheDocument();
    expect(lane("Grupo Bimbo")).toHaveAccessibleName(/^Grupo Bimbo ?5 en tres meses, antes 1 ?6 vacantes pedidas, ?3 abiertas$/);
  });
  it("opens one in its place, keeps it in the address and closes it", async () => {
    await show();
    await userEvent.click(lane("Grupo Bimbo"));
    expect(address()).toEqual({ open: BIMBO });
    const item = lane("Grupo Bimbo").closest("li") as HTMLElement;
    expect(lane("Grupo Bimbo")).toHaveAttribute("aria-expanded", "true");
    expect(item).toHaveTextContent("6 vacantes para 9 puestos. Sobre todo Logística y transporte, y Tecnología y sistemas.");
    expect(item).toHaveTextContent("Abiertas hoy2Cubiertas3Cerradas sin contratar1");
    expect(item).toHaveTextContent("De 5 candidatos que ya contestó, dijo que sí a 3.");
    expect(item).toHaveTextContent("2 díasen contestarlo normal60%dice que sí2 candidatos esperan su respuesta hoy.");
    expect(item).toHaveTextContent("Le entregas en14 días 4 días másA tiempo3 de 4Contratados5No se quedaron1 de 5Reemplazos1");
    expect(within(item).getByRole("link", { name: "Abrir su ficha" })).toHaveAttribute("href", `/empresa/clientes?cliente=${BIMBO}`);
    expect(within(item).getByRole("link", { name: "Cuánto tardas en entregarle" })).toHaveAttribute("href", expect.stringContaining(`requester_id=${BIMBO}`));
    expect(within(item).getByRole("link", { name: "Ver sus vacantes" })).toHaveAttribute("href", expect.stringContaining("kind=vacancies"));
    await userEvent.click(lane("Grupo Bimbo"));
    expect(address()).toEqual({});
    expect(load).toHaveBeenCalledTimes(1);
  });
  it("says so when nobody was sent to them, and does not lead to what there is not", async () => {
    at(`?open=${RRHH}`); await show();
    const item = lane("RR. HH.").closest("li") as HTMLElement;
    expect(item).toHaveTextContent("En este periodo no ha contestado sobre candidatos que le mandaras por el portal.");
    expect(item).toHaveTextContent("Le entregas en— nada entregado");
    expect(within(item).queryByRole("link", { name: "Cuánto tardas en entregarle" })).toBeNull();
  });
  it("shows eight and the rest behind a button, and always the one that is open", async () => {
    const many = Array.from({ length: 12 }, (_, index) => figure(`20000000-0000-4000-8000-0000000001${String(index).padStart(2, "0")}`, `Cliente ${index}`, { asked: 20 - index }));
    await show({ clients: many });
    expect(screen.queryByRole("button", { name: /^Cliente 9/ })).toBeNull();
    await userEvent.click(screen.getAllByRole("button", { name: "Ver los 12" })[0]);
    expect(lane("Cliente 9")).toBeInTheDocument();
    cleanup(); at(`?open=${many[11].requester!.id}`); await show({ clients: many });
    expect(lane("Cliente 11")).toHaveAttribute("aria-expanded", "true");
  });
});

it("compares who answers fast, without comparing who answered little", async () => {
  await show();
  const rows = within(box("Quién contesta rápido y quién te hace esperar")).getAllByRole("listitem").map(one => one.textContent);
  expect(rows).toEqual(["Grupo Bimbodice que sí al 60%2 díaslo normal", "Hotel Mareadice que sí al 0%6 díaspocas para comparar"]);
});
it("says whom to call first today", async () => {
  await show();
  const rows = within(box("Esperas su respuesta")).getAllByRole("listitem");
  expect(rows.map(one => one.textContent)).toEqual(["Grupo Bimbo2 candidatosJefa de turnohace 7 días, suele tardar 2", "Hotel Marea1 candidatoVacante sin títulodesde hoy"]);
  expect(within(rows[0]).getByRole("link", { name: "Jefa de turno" })).toHaveAttribute("href", expect.stringMatching(/^\/empresa\/vacantes\/.*\/pipeline$/));
});
it("adds up why they say no", async () => {
  await show();
  expect(within(box("Por qué te dicen que no")).getAllByRole("listitem").map(one => one.textContent)).toEqual(["El perfil no es lo que busca3", "Otro motivo2"]);
});
it("puts them side by side by any column, and last who has nothing to say in it", async () => {
  await show();
  expect(names()).toEqual(["Grupo Bimbo", "Hotel Marea", "RR. HH."]);
  await userEvent.click(screen.getByRole("button", { name: "Contesta en" }));
  expect(names()).toEqual(["Hotel Marea", "Grupo Bimbo", "RR. HH."]);
  await userEvent.click(screen.getByRole("button", { name: "Contesta en" }));
  expect(names()).toEqual(["Grupo Bimbo", "Hotel Marea", "RR. HH."]);
  expect(screen.getByRole("columnheader", { name: "Contesta en" })).toHaveAttribute("aria-sort", "ascending");
});
it("hides what nobody can answer yet", async () => {
  await show({ clients: [figure(BIMBO, "Grupo Bimbo"), figure(MAREA, "Hotel Marea")], waiting: [] });
  for (const title of ["Quién contesta rápido y quién te hace esperar", "Esperas su respuesta", "Por qué te dicen que no"]) expect(screen.queryByRole("heading", { name: title })).toBeNull();
  expect(screen.queryByRole("columnheader", { name: "Dice que sí" })).toBeNull();
});

describe("what can be chosen", () => {
  it("is a process, all the clients, all the areas or one, and closes who was open", async () => {
    at(`?open=${BIMBO}`); await show();
    await userEvent.click(screen.getByRole("button", { name: "Elegir Operativos" }));
    expect(address()).toEqual({ open: BIMBO, template: TEMPLATE });
    await userEvent.click(screen.getByRole("button", { name: "Elegir Todas las áreas" }));
    expect(address()).toEqual({ template: TEMPLATE, requester_kind: "internal_area" });
    await waitFor(() => expect(load).toHaveBeenLastCalledWith({ template: TEMPLATE, requester_kind: "internal_area" }));
    await userEvent.click(screen.getByRole("button", { name: "Elegir Todos tus clientes y áreas" }));
    expect(address()).toEqual({ template: TEMPLATE });
  });
  it("explains a period with nobody, and takes the filters away", async () => {
    at("?requester_kind=client"); await show({ clients: [], waiting: [] });
    await userEvent.click(screen.getByRole("button", { name: "Quitar los filtros" }));
    expect(address()).toEqual({});
  });
  it("opens the only one there is, without asking to choose", async () => {
    at(`?requester_kind=client&requester_id=${BIMBO}`); await show({ clients: [clientsReport().clients[0]] });
    expect(lane("Grupo Bimbo")).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByText(/Toca a un cliente/)).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    // Nobody to compare with, and nothing said twice.
    for (const title of ["Quién contesta rápido y quién te hace esperar", "Por qué te dicen que no"]) expect(screen.queryByRole("heading", { name: title })).toBeNull();
    expect(screen.queryByText(/lo normal/)).toBeNull();
    await userEvent.click(lane("Grupo Bimbo"));
    expect(lane("Grupo Bimbo")).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(lane("Grupo Bimbo"));
    expect(lane("Grupo Bimbo")).toHaveAttribute("aria-expanded", "true");
  });
});

it("gives who only looks no way into a vacancy nor a client", async () => {
  access.mockResolvedValue({ kind: "allowed", role: "stakeholder" }); at(`?open=${BIMBO}`); await show();
  expect(screen.queryByRole("link", { name: "Abrir su ficha" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Jefa de turno" })).toBeNull();
  expect(screen.getByRole("link", { name: "Ver sus vacantes" })).toBeInTheDocument();
});
it("downloads one line for each", async () => {
  await show();
  await userEvent.click(screen.getByRole("button", { name: "Descargar" }));
  expect(vi.mocked(saveBlob).mock.calls[0][1]).toBe("metricas-clientes-2026-02-01-2027-01-01.csv");
  const lines = clientsCsv(clientsReport()).trim().split("\r\n");
  expect(lines).toHaveLength(4);
  expect(lines[1]).toBe('Grupo Bimbo,Cliente,6,9,3,2,1,3,1,5,1,"Logística y transporte, Tecnología y sistemas, Otra área",4,14,3,5,2,3,60,2,5,1');
  expect(lines[3]).toBe("RR. HH.,Área interna,1,2,1,1,0,1,0,2,2,Logística y transporte,0,,0,,,,,,0,0");
});
it("never asks for anything for a recruiter", async () => {
  access.mockResolvedValue({ kind: "restricted" }); render(<ClientsReportPage />);
  expect(await screen.findByText("Métricas restringidas")).toBeInTheDocument();
  expect(load).not.toHaveBeenCalled();
});
