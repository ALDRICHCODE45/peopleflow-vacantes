import * as React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../actions", () => ({ loadMetricsAccessAction: vi.fn(), loadProcessAction: vi.fn(), loadProcessPeopleAction: vi.fn(), loadRecruitersAction: vi.fn(), loadSummaryAction: vi.fn() }));
vi.mock("@/features/audit-log/download", () => ({ saveBlob: vi.fn() }));
// The real lists need the geometry of a browser; their search and keyboard belong to the shared primitive.
vi.mock("@/components/ui/combobox", () => ({
  Combobox: ({ items, onValueChange, children }: { items: { value: string; label: string }[]; onValueChange: (item: unknown) => void; children: React.ReactNode }) => <div>{children}{items.map(item => <button key={item.value} type="button" onClick={() => onValueChange(item)}>{`Elegir ${item.label}`}</button>)}</div>,
  ComboboxTrigger: ({ children, "aria-label": label }: React.ComponentProps<"button">) => <button type="button" aria-label={label}>{children}</button>,
  ComboboxContent: () => null, ComboboxEmpty: () => null, ComboboxInput: () => null, ComboboxItem: () => null, ComboboxList: () => null,
}));
import { saveBlob } from "@/features/audit-log/download";
import { SizeOverrideContext } from "@/features/process-templates/map/use-container-size";
import { loadMetricsAccessAction, loadProcessAction, loadProcessPeopleAction, loadRecruitersAction, loadSummaryAction } from "../actions";
import { card, clientId, marianaId, summary } from "../test-fixtures";
import type { ProcessReport } from "./model";
import { ProcessPage } from "./process-page";
import { column, keyOf, peoplePage, person, report, TEMPLATE, VACANCY } from "./testing";

const load = vi.mocked(loadProcessAction), people = vi.mocked(loadProcessPeopleAction);
const at = (search = "") => window.history.replaceState(null, "", `/empresa/metricas/proceso${search}`);
const address = () => Object.fromEntries(new URLSearchParams(window.location.search));
const answer = (over: Partial<ProcessReport> = {}, template = TEMPLATE) => load.mockResolvedValue({ ok: true, data: { report: report(over), template } });
const show = async (width = 1200) => {
  render(<SizeOverrideContext.Provider value={{ width, height: 800 }}><ProcessPage /></SizeOverrideContext.Provider>);
  await screen.findAllByText(/entraron y|Todas tus columnas|no tiene vacantes|Todavía no hay/);
};
const lane = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}:`) });

beforeEach(() => {
  vi.resetAllMocks(); at();
  vi.mocked(loadMetricsAccessAction).mockResolvedValue({ kind: "allowed", role: "owner" });
  vi.mocked(loadRecruitersAction).mockResolvedValue({ ok: true, data: [card()] });
  vi.mocked(loadSummaryAction).mockResolvedValue({ ok: true, data: summary() });
  people.mockResolvedValue({ ok: true, data: peoplePage() });
  answer();
});
afterEach(cleanup);

describe("the river", () => {
  it("says what matters most in words, and every column says its figures without seeing it", async () => {
    await show();
    expect(screen.getByText("Entrevista", { selector: "b" }).closest("p")).toHaveTextContent("Donde más se detiene tu gente es en Entrevista: tarda 6 días y tu límite es de 4.");
    expect(lane("Entrevista")).toHaveAccessibleName("Entrevista: 74 personas llegaron y 46 siguieron; tardan 6 días, tu límite es de 4 días; hoy están 12, 6 detenidas");
    expect(lane("Placement")).toHaveAccessibleName("Placement: 8 personas contratadas");
    expect(within(lane("Entrevista")).getByText("55 de 63")).toBeInTheDocument();
    expect(within(lane("Entrevista")).getByText("2 pasos")).toBeInTheDocument();
  });

  it("opens where people stop, with who is there, and another column when it is touched", async () => {
    await show();
    expect(lane("Entrevista")).toHaveAttribute("aria-pressed", "true");
    const open = screen.getByRole("region", { name: "Entrevista" });
    expect(within(open).getByText("Qué pasó con las 74")).toBeInTheDocument();
    expect(within(open).getByRole("link", { name: "Ver 46 personas: siguieron" })).toHaveAttribute("href", `/empresa/metricas/proceso/personas?template=${TEMPLATE}&column=${keyOf(2)}&what=moved_on`);
    expect(within(open).getByText("Perfil no adecuado")).toBeInTheDocument();
    expect(await within(open).findByText("Óscar Jiménez")).toBeInTheDocument();
    expect(people).toHaveBeenCalledWith({ query: { template: TEMPLATE, column: keyOf(2), what: "here_now", sort: "business_days", order: "desc" }, few: true });
    await userEvent.click(lane("Nuevos"));
    expect(address()).toEqual({ column: keyOf(1) });
    expect(screen.getByRole("region", { name: "Nuevos" })).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("falls on a phone: nothing open until it is touched, in its place, and touched again it closes", async () => {
    await show(360);
    expect(screen.queryByRole("region", { name: "Entrevista" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tabla" })).toBeNull();
    await userEvent.click(lane("Entrevista"));
    expect(lane("Entrevista")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("group", { name: "El recorrido de tu gente" })).toContainElement(screen.getByRole("region", { name: "Entrevista" }));
    await userEvent.click(lane("Entrevista"));
    expect(screen.queryByRole("region", { name: "Entrevista" })).toBeNull();
    expect(address()).toEqual({});
  });

  it("does not say «0%» where nobody has left yet", async () => {
    answer({ columns: [column({ key: keyOf(1), name: "Nuevos", moved_on: 0, left: 0, arrived: 3, here: 3, median_business_days: null }), column({ key: keyOf(2), name: "Entrevista" })] });
    await show();
    expect(screen.queryByText("0%")).toBeNull();
  });

  it("keeps the figures when the names cannot be read", async () => {
    people.mockResolvedValue({ ok: false, reason: "server_error", reference: {} });
    await show();
    expect(await screen.findByText(/No pudimos leer los nombres/)).toBeInTheDocument();
    people.mockResolvedValue({ ok: true, data: peoplePage([person()]) });
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Óscar Jiménez")).toBeInTheDocument();
  });
});

describe("the same in a table", () => {
  it("has the figures of the river, and each row opens with its steps and what was configured", async () => {
    at("?view=table"); await show();
    const row = screen.getByRole("row", { name: /^Entrevista/ });
    expect(within(row).getAllByRole("cell").map(cell => cell.textContent)).toEqual(["74", "4662%", "—", "19", "6 días", "4 días", "12", "6"]);
    await userEvent.click(within(row).getByRole("button", { name: "Entrevista" }));
    expect(screen.getByRole("row", { name: /^Por agendar/ })).toHaveTextContent("744 días");
    expect(screen.getByRole("row", { name: /^Entrevista con tu equipo/ })).toHaveTextContent("55 se hicieron · 5 no llegaron · 3 por venir");
    expect(screen.getByRole("row", { name: /^Todo el proceso/ })).toHaveTextContent("2128 contratadas0100");
  });
  it("is chosen without reading the figures again", async () => {
    await show();
    await userEvent.click(screen.getByRole("button", { name: "Tabla" }));
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(address()).toEqual({ view: "table" });
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("what can be chosen", () => {
  it("changes of process without keeping the vacancy or the column of the other", async () => {
    at(`?vacancy_id=${VACANCY}&column=${keyOf(2)}`); await show();
    await userEvent.click(screen.getByRole("button", { name: "Elegir Sin plantilla" }));
    expect(address()).toEqual({ template: "none" });
    await waitFor(() => expect(load).toHaveBeenLastCalledWith({ template: "none" }));
  });
  it("filters by client, recruiter and vacancy, and keeps the column", async () => {
    at(`?column=${keyOf(2)}`); await show();
    await userEvent.click(await screen.findByRole("button", { name: "Elegir Grupo Bimbo" }));
    expect(address()).toEqual({ column: keyOf(2), requester_kind: "client", requester_id: clientId });
    await userEvent.click(screen.getByRole("button", { name: "Elegir Mariana Torres" }));
    await userEvent.click(screen.getByRole("button", { name: "Elegir Jefe de almacén" }));
    expect(address()).toMatchObject({ recruiter_id: marianaId, vacancy_id: VACANCY, requester_id: clientId });
    await userEvent.click(screen.getByRole("button", { name: "Elegir Todo tu equipo" }));
    expect(address()).toEqual({ column: keyOf(2), requester_kind: "client", requester_id: clientId });
  });
  it("offers the other processes when this one has nothing with those filters", async () => {
    at(`?template=${TEMPLATE}&recruiter_id=${marianaId}`); answer({ columns: [] }); await show();
    expect(screen.getByText("Este proceso no tiene vacantes con esos filtros")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ver todos tus procesos" }));
    expect(address()).toEqual({ template: "all", recruiter_id: marianaId });
  });
  it("explains a company without vacancies", async () => {
    answer({ columns: [], processes: [], choices: { processes: [], vacancies: [] } }, "all"); await show();
    expect(screen.getByText("Todavía no hay vacantes publicadas")).toBeInTheDocument();
  });
});

describe("every process", () => {
  const columns = [
    column({ key: keyOf(1), name: "Entrevista", arrived: 115, median_business_days: 4, processes: [{ template_id: TEMPLATE, name: "Mandos medios", arrived: 74, median_business_days: 6 }, { template_id: null, name: "", arrived: 41, median_business_days: 2 }] }),
    column({ key: keyOf(2), name: "Referencias", arrived: 0, here_now: 0, here: 0, moved_on: 0, left: 0 }),
  ];
  it("compares them, and the same column between them", async () => {
    at("?template=all"); answer({ columns }, "all"); await show();
    expect(screen.getByRole("link", { name: "Mandos medios" })).toHaveAttribute("href", `/empresa/metricas/proceso?template=${TEMPLATE}`);
    expect(screen.getByRole("row", { name: /^Mandos medios/ })).toHaveTextContent("Entrevista6 días, límite 4");
    await userEvent.click(screen.getByRole("button", { name: /^Entrevista/ }));
    expect(screen.getByRole("row", { name: /^Sin plantilla 41/ })).toHaveTextContent("412 días");
    expect(screen.getByText(/En las demás no llegó nadie/).closest("p")).toHaveTextContent("Referencias.");
  });
});

it("downloads what is on the screen", async () => {
  await show();
  await userEvent.click(screen.getByRole("button", { name: "Descargar" }));
  const [blob, name] = vi.mocked(saveBlob).mock.calls[0];
  expect(name).toBe("metricas-proceso-2026-10-04-2027-01-01.csv");
  expect(blob.size).toBeGreaterThan(200);
});

it("never asks for anything for a recruiter", async () => {
  vi.mocked(loadMetricsAccessAction).mockResolvedValue({ kind: "restricted" });
  render(<ProcessPage />);
  expect(await screen.findByText("Métricas restringidas")).toBeInTheDocument();
  expect(load).not.toHaveBeenCalled();
});
