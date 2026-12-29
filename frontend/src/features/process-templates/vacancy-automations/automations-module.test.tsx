// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { dismissActionResult, told } from "@/components/feedback/testing";
import { ConfigLifecycleProvider } from "@/features/employer-vacancies/vacancy-config/lifecycle";
import type { Lifecycle } from "@/features/vacancy-lifecycle/model";
import type { VacancyAutomation, VacancyTemplate } from "../model";

const { load, adjust } = vi.hoisted(() => ({ load: vi.fn(), adjust: vi.fn() }));
vi.mock("../actions", () => ({ loadVacancySettingsAction: load, adjustAutomationAction: adjust }));
vi.mock("@/components/feedback/notify", () => import("@/components/feedback/testing"));
vi.mock("@/features/approvals/ui/answerer-card", () => ({ AnswererCard: () => <p>Quién da el visto bueno</p> }));
import { VacancyAutomationsModule } from "./automations-module";

const id = "aaaaaaaa-0000-4000-8000-000000000001", refused = (code: string) => ({ ok: false, code, reference: {} });
const rule = (over: Partial<VacancyAutomation> = {}): VacancyAutomation => ({ stage_id: "s1", stage_name: "Screening", next_name: "Screening OK", kind: "advance", when: "checklist_done", mode: "auto", to: null, text: null, enabled: true, applies: true, ...over });
const test = (over: Partial<VacancyAutomation> = {}) => rule({ stage_id: "s2", stage_name: "Screening OK", next_name: "En proceso", when: "test_finished", mode: "propose", ...over });
const notice = (over: Partial<VacancyAutomation> = {}) => rule({ stage_id: "s3", stage_name: "En proceso", next_name: null, kind: "notice", when: null, mode: null, to: "team", text: "Llámale hoy", ...over });
const settings = (automations: VacancyAutomation[], version = 1) => ({ ok: true, data: { template: { id: null, version: 1, name: "Directo" }, settings: {}, can_change: false, version, automations } as unknown as VacancyTemplate });
const row = (index = 0) => within(screen.getAllByRole("listitem")[index]), words = (index = 0) => screen.getAllByRole("listitem")[index].textContent;
async function show(automations: VacancyAutomation[], process: Lifecycle["process"] = "active") {
  load.mockResolvedValue(settings(automations));
  const lifecycle = { publication: "published", process, version: "1" } as Lifecycle;
  await act(async () => { render(<ConfigLifecycleProvider lifecycle={lifecycle}><VacancyAutomationsModule draftId={id} /></ConfigLifecycleProvider>); });
}
beforeEach(() => { vi.stubGlobal("PointerEvent", MouseEvent); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.resetAllMocks(); dismissActionResult.mockClear(); });

it("says each one in words, with how it acts", async () => {
  await show([rule(), test(), notice(), notice({ stage_id: "s4", to: "responsible" })]);
  expect([words(0), words(1), words(2)]).toEqual(["Palomeas todo lo obligatorioDe «Screening» a «Screening OK»Pasa soloTe lo propone", "Termina la pruebaDe «Screening OK» a «En proceso»Pasa soloTe lo propone", "Alguien llega a «En proceso»Avisa a todo su equipo: «Llámale hoy»"]);
  expect(words(3)).toContain("Avisa a quien es responsable");
  expect([row(0).getByRole("button", { name: "Pasa solo" }), row(1).getByRole("button", { name: "Te lo propone" })].map(one => one.getAttribute("aria-pressed"))).toEqual(["true", "true"]);
});

it("shows what is off, what does not apply and the client's yes without what makes no sense for them", async () => {
  await show([rule({ enabled: false }), notice({ enabled: false }), test({ applies: false }), rule({ stage_id: "s5", applies: false, next_name: "Placement" }), rule({ stage_id: "s6", when: "client_approved", mode: "propose" })]);
  expect([words(0), words(1)]).toEqual(["Palomeas todo lo obligatorioDe «Screening» a «Screening OK». Apagada: lo mueves tú", "Alguien llega a «En proceso»Avisa a todo su equipo: «Llámale hoy». Apagada: no avisa"]);
  expect([words(2), words(3)]).toEqual(["Termina la pruebaEn «Screening OK» no aplica: le falta lo que esperaba", "Palomeas todo lo obligatorioEn «Screening» no aplica: contratar siempre lo confirmas tú"]);
  expect([row(0), row(2), row(4)].map(one => one.queryAllByRole("switch").length)).toEqual([1, 0, 0]);
  expect(row(4).getAllByRole("button")).toHaveLength(2);
});

it("says what follows the client's no, and turns it off in this vacancy", async () => {
  const back = (over: Partial<VacancyAutomation> = {}) => rule({ stage_id: "s7", stage_name: "Visto bueno", next_name: "Screening", kind: "return", when: "client_rejected", mode: null, ...over });
  await show([back(), back({ stage_id: "s8", applies: false, next_name: null })]);
  expect([words(0), words(1)]).toEqual(["Tu cliente dice que noDe «Visto bueno» regresa a «Screening»", "Tu cliente dice que noEn «Visto bueno» no aplica: ya no está antes la columna a la que regresaba"]);
  expect([row(0), row(1)].map(one => [one.queryAllByRole("switch").length, one.queryAllByRole("button").length])).toEqual([[1, 0], [0, 0]]);
  adjust.mockResolvedValueOnce(settings([back({ enabled: false })], 2));
  await userEvent.click(row(0).getByRole("switch"));
  expect(adjust).toHaveBeenLastCalledWith(id, "s7", "return", { version: 1, enabled: false });
  expect(words(0)).toBe("Tu cliente dice que noSe queda en «Visto bueno» y te pregunta");
});

it("saves each change by itself and says it", async () => {
  await show([rule(), test()]);
  adjust.mockResolvedValueOnce(settings([rule({ enabled: false }), test()], 2));
  await userEvent.click(row(0).getByRole("switch"));
  expect(adjust).toHaveBeenLastCalledWith(id, "s1", "advance", { version: 1, enabled: false });
  expect(row(0).getByRole("switch")).toHaveFocus();
  adjust.mockResolvedValueOnce(settings([rule(), test()], 3));
  await userEvent.click(row(0).getByRole("switch"));
  adjust.mockResolvedValueOnce(settings([rule({ mode: "propose" }), test()], 4));
  await userEvent.click(row(0).getByRole("button", { name: "Te lo propone" }));
  expect(adjust).toHaveBeenLastCalledWith(id, "s1", "advance", { version: 3, enabled: true, mode: "propose" });
  // Pressing what is already chosen asks for nothing.
  await userEvent.click(row(0).getByRole("button", { name: "Te lo propone" }));
  expect(adjust).toHaveBeenCalledTimes(3);
  expect(told.success.mock.calls.map(([one]) => one.title)).toEqual(["Apagada solo en esta vacante", "Encendida en esta vacante", "Ahora te lo propone"]);
});

it("sends two quick changes one after the other, over the version the first one left", async () => {
  await show([rule(), test()]);
  let first!: (value: unknown) => void;
  adjust.mockReturnValueOnce(new Promise(resolve => { first = resolve; })).mockResolvedValueOnce(settings([rule({ enabled: false }), test({ enabled: false })], 3));
  await userEvent.click(row(0).getByRole("switch")); await userEvent.click(row(1).getByRole("switch"));
  expect(adjust).toHaveBeenCalledTimes(1);
  expect([row(0), row(1)].map(one => one.getByRole("switch").getAttribute("aria-checked"))).toEqual(["false", "false"]);
  await act(async () => first(settings([rule({ enabled: false }), test()], 2)));
  expect(adjust.mock.calls.map(call => call[3].version)).toEqual([1, 2]);
  expect([row(0), row(1)].map(one => one.getByRole("switch").getAttribute("aria-checked"))).toEqual(["false", "false"]);
});

it("goes back when it was not saved, and shows what somebody else left", async () => {
  await show([rule(), test()]);
  adjust.mockRejectedValueOnce(new Error("offline"));
  await userEvent.click(row(0).getByRole("switch"));
  expect(row(0).getByRole("switch")).toBeChecked();
  expect(told.error.mock.calls[0][0]).toMatchObject({ title: "No se guardó el cambio", description: "Sigue como estaba. Vuelve a intentar." });
  adjust.mockResolvedValueOnce(refused("process_settings_changed")).mockResolvedValueOnce(settings([rule(), test()], 8)); load.mockResolvedValueOnce(settings([rule({ mode: "propose" }), test()], 7));
  await userEvent.click(row(0).getByRole("switch"));
  expect(told.warning.mock.calls[0][0]).toMatchObject({ title: "Alguien la cambió antes" });
  expect(row(0).getByRole("button", { name: "Te lo propone" })).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(row(0).getByRole("switch"));
  expect(adjust.mock.lastCall?.[3].version).toBe(7);
});

it("only reads in a finished vacancy", async () => {
  await show([rule()], "finished");
  expect(screen.getByText(/está en solo lectura/)).toBeInTheDocument();
  expect(row(0).getByRole("switch")).toHaveAttribute("disabled");
  expect(row(0).getByRole("button", { name: "Te lo propone" })).toHaveAttribute("disabled");
});

it("says where they come from when there is none, and asks again when it could not read them", async () => {
  await show([]);
  expect(screen.getByRole("heading", { name: "Esta vacante no hace nada sola" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Ver plantillas" })).toHaveAttribute("href", "/empresa/plantillas");
  cleanup();
  load.mockRejectedValueOnce(new Error("offline"));
  render(<VacancyAutomationsModule draftId={id} />);
  expect(await screen.findByRole("heading", { name: "No hubo respuesta del servidor" })).toBeInTheDocument();
  load.mockResolvedValue(settings([rule()]));
  await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(await screen.findByText("Palomeas todo lo obligatorio")).toBeInTheDocument();
});

it("says what follows the answer of the team, and asks who answers only while it is on", async () => {
  const yes = rule({ stage_id: "s7", stage_name: "Validación interna", next_name: "En proceso", kind: "approval", when: "team_approved" }), no = rule({ stage_id: "s7", stage_name: "Validación interna", next_name: "Screening", kind: "return", when: "team_rejected", mode: null });
  await show([yes, no]);
  expect([words(0), words(1)]).toEqual(["El encargado dice que síDe «Validación interna» a «En proceso»Pasa soloTe lo propone", "El encargado dice que noDe «Validación interna» regresa a «Screening»"]);
  expect(screen.getByText("Quién da el visto bueno")).toBeVisible();
  adjust.mockResolvedValue(settings([{ ...yes, enabled: false }, no], 2));
  await act(async () => { row(0).getByRole("switch").click(); });
  expect(adjust.mock.calls[0]).toContain("approval");
  expect(words(0)).toContain("Apagado: no se le pregunta a nadie");
  expect(screen.queryByText("Quién da el visto bueno")).toBeNull();
});
