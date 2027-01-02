import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../actions", () => ({ loadMetricsAccessAction: vi.fn(), loadProcessPeopleAction: vi.fn() }));
import { loadMetricsAccessAction, loadProcessPeopleAction } from "../actions";
import { reportCsv } from "./csv";
import { ProcessPeoplePage } from "./people-page";
import { column, keyOf, peoplePage, person, report, TEMPLATE, VACANCY } from "./testing";

const load = vi.mocked(loadProcessPeopleAction);
const FROM = `template=${TEMPLATE}&view=table&column=${keyOf(2)}`;
const at = (search: string) => window.history.replaceState(null, "", `/empresa/metricas/proceso/personas?${search}`);
const address = () => Object.fromEntries(new URLSearchParams(window.location.search));
beforeEach(() => {
  vi.resetAllMocks(); at(FROM);
  vi.mocked(loadMetricsAccessAction).mockResolvedValue({ kind: "allowed", role: "owner" });
  load.mockResolvedValue({ ok: true, data: peoplePage() });
});
afterEach(cleanup);
const show = async () => { render(<ProcessPeoplePage />); await screen.findByRole("heading", { level: 2, name: "Las personas de Entrevista" }); };

it("says who was there, how long and where they went", async () => {
  load.mockResolvedValue({ ok: true, data: peoplePage([
    person(),
    person({ participation_id: "2", candidate: { id: "2", full_name: "Elena Ruiz" }, left_at: "2026-12-23T16:00:00Z", business_days: 1, too_long: false, outcome: "moved_on", to: "Terna al cliente", step: null }),
    person({ participation_id: "3", candidate: { id: "3", full_name: "" }, left_at: "2026-12-11T16:00:00Z", business_days: 0, too_long: false, outcome: "left", reason: { group: "candidate", key: "accepted_other_offer" }, step: null }),
  ]) });
  await show();
  expect(screen.getByText("74 personas").closest("p")).toHaveTextContent("74 personas llegaron a Entrevista.");
  const rows = screen.getAllByRole("row").slice(1).map(row => within(row).getAllByRole("cell").map(cell => cell.textContent));
  expect(rows[0].slice(1)).toEqual(["Jefe de almacénGrupo Bimbo", "16 dic 2026", "—", "11 días", "Sigue aquíPor decidir"]);
  expect(rows[1].slice(2)).toEqual(["16 dic 2026", "23 dic 2026", "1 día", "Siguióa Terna al cliente"]);
  expect(rows[2][0]).toContain("Candidato sin nombre");
  expect(rows[2].slice(4)).toEqual(["Menos de un día", "SalióAceptó otra oferta"]);
});

it("goes back to the report as it was left", async () => {
  await show();
  expect(screen.getByRole("link", { name: "Tu proceso" })).toHaveAttribute("href", `/empresa/metricas/proceso?${FROM}`);
});

it("narrows to what happened with them, orders them, and leaves out what nobody did", async () => {
  await show();
  const tabs = screen.getByRole("group", { name: "Cuáles" });
  expect(within(tabs).getAllByRole("button").map(tab => tab.textContent)).toEqual(["Todas 74", "Siguieron 46", "Salieron 19", "Llegaron al límite 42", "Están hoy 12", "Detenidas hoy 6"]);
  await userEvent.click(within(tabs).getByRole("button", { name: "Salieron 19" }));
  expect(address()).toMatchObject({ what: "left", view: "table" });
  await waitFor(() => expect(load).toHaveBeenLastCalledWith({ query: { template: TEMPLATE, view: "table", column: keyOf(2), what: "left" } }));
  await userEvent.click(screen.getByRole("button", { name: "Estuvo" }));
  expect(address()).toMatchObject({ sort: "business_days", order: "desc" });
});

it("opens the vacancy for the owner, and the report of that vacancy for who only looks", async () => {
  await show();
  expect(screen.getByRole("link", { name: "Jefe de almacén" })).toHaveAttribute("href", `/empresa/vacantes/${VACANCY}/pipeline`);
  cleanup();
  vi.mocked(loadMetricsAccessAction).mockResolvedValue({ kind: "allowed", role: "stakeholder" });
  await show();
  expect(screen.getByRole("link", { name: "Jefe de almacén" })).toHaveAttribute("href", `/empresa/metricas/proceso?template=${TEMPLATE}&vacancy_id=${VACANCY}&view=table&column=${keyOf(2)}`);
});

it("explains an address without a column, and reads nothing", async () => {
  at("template=all");
  render(<ProcessPeoplePage />);
  expect(await screen.findByText("No encontramos esta columna")).toBeInTheDocument();
  expect(load).not.toHaveBeenCalled();
});

it("writes the report for a sheet: one line per column, and nothing that could run as a formula", () => {
  const [header, entrevista, odd] = reportCsv({ columns: [report().columns[1], column({ name: "=SUMA(A1), \"rara\"", median_business_days: null })] }).split("\r\n");
  expect(header.startsWith("﻿Columna,Llegaron,Siguieron")).toBe(true);
  expect(entrevista).toBe("Entrevista,74,46,0,19,9,0,0,6,4 días,42,12,6,Por agendar: 74; Por decidir: 55,\"Entrevista con tu equipo: 55 se hicieron, 5 no llegaron, 3 por venir\"");
  expect(odd.startsWith("\"'=SUMA(A1), \"\"rara\"\"\",74")).toBe(true);
});
