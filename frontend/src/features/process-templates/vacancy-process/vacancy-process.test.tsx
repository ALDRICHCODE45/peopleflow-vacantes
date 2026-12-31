// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import * as React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { told } from "@/components/feedback/testing";
import { SizeOverrideContext } from "../map/use-container-size";
import { approval } from "../testing";
import type { Impact, VacancyProcess as Process } from "./model";
import { VacancyProcess } from "./vacancy-process";

const { load, preview, save, refresh } = vi.hoisted(() => ({ load: vi.fn(), preview: vi.fn(), save: vi.fn(), refresh: vi.fn() }));
vi.mock("../actions", () => ({ loadProcessAction: load, previewProcessAction: preview, saveProcessAction: save }));
vi.mock("@/components/feedback/notify", () => import("@/components/feedback/testing"));
vi.mock("@/features/employer-vacancies/vacancy-config/process-origin", () => ({ ProcessOrigin: ({ place }: { place: (origin: React.ReactNode, save: React.ReactNode) => React.ReactNode }) => place(null, <button>Guardar como plantilla</button>) }));
vi.mock("@/features/employer-vacancies/vacancy-config/section-facts", () => ({ useRefreshFacts: () => refresh }));
vi.mock("@/features/employer-vacancies/vacancy-config/load-reason", () => ({ pipelineLoadReason: (code: string) => code }));
vi.mock("@/features/jobs/drafts/reopen/error-state", () => ({ DraftEditErrorState: ({ reason, onRetry }: { reason: string; onRetry: () => void }) => <button onClick={onRetry}>{`fallo ${reason}`}</button> }));
vi.mock("@/features/jobs/drafts/ui/draft-leave-guard", () => ({ DraftLeaveGuard: ({ dirty }: { dirty: boolean }) => <i data-testid="guard" data-dirty={dirty} /> }));
vi.mock("@/features/vacancy-checklist/editor/criterion-dialog", () => ({ CriterionFields: () => null }));
vi.mock("@/components/ui/select", () => {
  type Props = { value: string; items: { value: string; label: string }[]; onValueChange: (value: string) => void; children: React.ReactNode };
  const Context = React.createContext<Props | null>(null);
  return { Select: (props: Props) => <Context.Provider value={props}>{props.children}</Context.Provider>, SelectValue: () => null, SelectContent: () => null, SelectGroup: () => null, SelectItem: () => null,
    SelectTrigger: ({ "aria-label": label }: { "aria-label": string }) => { const context = React.useContext(Context)!; return <select aria-label={label} value={context.value} onChange={event => context.onValueChange(event.target.value)}>{context.items.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</select>; } };
});

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, V = uuid(1), ids = Object.fromEntries(approval.columns.map((one, i) => [one.key, uuid(10 + i)]));
const process = (over: Partial<Process> = {}): Process => ({ version: "v1", can_edit: true, read_only_reason: null, definition: approval, ids, step_ids: Object.fromEntries(approval.substates.map((step, i) => [step, uuid(50 + i)])), people: { new: 4, own_1: 2 }, steps_in_use: ["Oferta"], ...over });
const calm: Impact = { moves: [], not_applicable: [], recovery: [], approvals_closed: [], interviews_missing: [], touches_people: false };
const two = [{ participation_id: uuid(70), full_name: "Mariana Ríos" }, { participation_id: uuid(71), full_name: "Diego Sosa" }];
const touched: Impact = { ...calm, touches_people: true, moves: [{ from: { id: ids.own_1, name: "Validación interna" }, people: two, to: ["new", "screening", "screening_ok", "own_2", "own_3", "in_process"] }] };

beforeEach(() => {
  for (const one of [load, preview, save, refresh]) one.mockReset(); for (const one of Object.values(told)) one.mockClear?.();
  load.mockResolvedValue({ ok: true, data: process() }); preview.mockResolvedValue({ ok: true, data: calm }); save.mockImplementation(async (_: string, body: { definition: Process["definition"] }) => ({ ok: true, data: process({ version: "v2", definition: body.definition }) }));
  vi.stubGlobal("PointerEvent", MouseEvent); vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const show = async (width = 1140) => { render(<SizeOverrideContext.Provider value={{ width, height: 700 }}><VacancyProcess vacancyId={V} /></SizeOverrideContext.Provider>); await act(async () => {}); };
const button = (name: string | RegExp) => screen.getByRole("button", { name }), bar = () => screen.queryByRole("region", { name: "Cambios sin guardar" }), press = async (name: string | RegExp) => { await act(async () => { fireEvent.click(button(name)); }); };
const panel = () => within(screen.getByRole("complementary", { name: "Lo que estás cambiando" }));
const rename = async (name = "Filtro", from = "Screening") => { await press(from); fireEvent.change(panel().getByRole("textbox", { name: "Nombre en tu tablero" }), { target: { value: name } }); };
const takeAway = async () => { await press("Validación interna"); await press("Quitar columna"); };

it("draws the process with who is in each column, and there is no name to write nor bar while nothing changed", async () => {
  await show(); expect(screen.getByRole("heading", { level: 2, name: "Proceso" })).toBeVisible(); expect(screen.getByText("4").textContent).toBe("4 personas ahora"); expect(screen.getByText("2").textContent).toBe("2 personas ahora");
  expect(screen.queryByRole("textbox", { name: "Nombre de la plantilla" })).toBeNull(); expect(bar()).toBeNull(); expect(screen.getByTestId("guard")).toHaveAttribute("data-dirty", "false");
});
it("saves what touches nobody without asking, says it once, and goes on from what was saved", async () => {
  await show(); await rename(); expect(bar()).toHaveTextContent("1 cambio sin guardar"); await press("Guardar");
  expect(screen.queryByRole("dialog")).toBeNull(); expect(save).toHaveBeenCalledExactlyOnceWith(V, expect.objectContaining({ version: "v1", ids, moves: [], confirm_impact: false }));
  expect(save.mock.calls[0][1].definition.columns[1]).toEqual({ ...approval.columns[1], name: "Filtro" }); expect(told.success).toHaveBeenCalledOnce(); expect(refresh).toHaveBeenCalledOnce(); expect(bar()).toBeNull();
  await rename("Otro", "Filtro"); await press("Guardar"); expect(save.mock.calls[1][1].version).toBe("v2");
});
it("of a column that goes away with people, says who they are and asks where to, before saving anything", async () => {
  preview.mockResolvedValue({ ok: true, data: touched }); await show(); await takeAway(); await press("Guardar");
  const dialog = within(screen.getByRole("dialog", { name: "Esto toca a personas que ya están" })); expect(dialog.getByText("Mariana Ríos y Diego Sosa")).toBeVisible(); expect(dialog.getByRole("listitem")).toHaveTextContent("están en «Validación interna», que quitaste"); expect(save).not.toHaveBeenCalled();
  const where = dialog.getByRole("combobox", { name: "A dónde pasan de «Validación interna»" }); expect(where).toHaveValue("screening_ok"); expect(within(where).queryByRole("option", { name: /Placement/ })).toBeNull();
  fireEvent.change(where, { target: { value: "new" } }); await act(async () => { fireEvent.click(dialog.getByRole("button", { name: "Guardar" })); });
  expect(save).toHaveBeenCalledExactlyOnceWith(V, expect.objectContaining({ moves: [{ from: ids.own_1, to: "new" }], confirm_impact: true })); expect(save.mock.calls[0][1].ids).not.toHaveProperty("own_1"); expect(screen.queryByRole("dialog")).toBeNull();
});
it("keeping on changing saves nothing and loses nothing", async () => {
  preview.mockResolvedValue({ ok: true, data: touched }); await show(); await takeAway(); await press("Guardar"); await press("Seguir cambiando");
  expect(save).not.toHaveBeenCalled(); expect(screen.queryByRole("button", { name: "Validación interna" })).toBeNull(); expect(bar()).toHaveTextContent("1 cambio sin guardar"); expect(told.error).not.toHaveBeenCalled();
  await press("Descartar"); expect(button("Validación interna")).toBeInTheDocument(); expect(bar()).toBeNull();
});
it("says the rest of what it touches, each with what follows", async () => {
  const one = [two[0]]; preview.mockResolvedValue({ ok: true, data: { ...calm, touches_people: true, interviews_missing: [{ column: "screening", people: two }], approvals_closed: [{ column: "own_1", people: one }], not_applicable: [{ column: "own_2", people: one }], recovery: [{ from: { id: ids.own_3, name: "Entrevista" }, to: "own_2", people: one }] } });
  await show(); await rename(); await press("Guardar"); const said = screen.getAllByRole("listitem").filter(item => item.closest("[role=dialog]")).map(item => item.textContent);
  expect(said).toEqual(["A Mariana Ríos y Diego Sosa les falta agendar la entrevista de «Filtro»Aparecen en «Por agendar» de tu calendario.", "Se cancela la pregunta por Mariana Ríos en «Validación interna»El encargado ya no la verá en su bandeja.",
    "«Visto bueno del cliente» no aplica para Mariana RíosYa pasó de ahí. Se queda donde está.", "Si recuperas a Mariana Ríos, vuelve a «Visto bueno del cliente»Salió de «Entrevista», que quitaste."]);
});
it("when somebody else saved, nothing is lost until it is decided", async () => {
  save.mockResolvedValue({ ok: false, code: "vacancy_process_changed", reference: {} }); await show(); await rename(); await press("Guardar");
  expect(await screen.findByRole("alertdialog", { name: "Alguien más cambió este proceso" })).toBeInTheDocument(); await press("Quedarme aquí"); expect(button("Filtro")).toBeInTheDocument(); expect(bar()).not.toBeNull();
  await press("Guardar"); load.mockResolvedValue({ ok: true, data: process({ version: "v9" }) }); await press("Ver cómo quedó"); await waitFor(() => expect(button("Screening")).toBeInTheDocument()); expect(bar()).toBeNull();
});
it.each([["stage_occupied", /Alguien acaba de llegar/], ["substate_in_use", /en un paso que quitaste/], ["uncertain", /No sabemos si se guardó/], ["something_else", /Algo salió mal/]])("when it cannot be saved (%s) says why and keeps what is written", async (code, why) => {
  save.mockResolvedValue({ ok: false, code, reference: {} }); await show(); await rename(); await press("Guardar"); expect(told.error.mock.lastCall![0].description).toMatch(why); expect(told.error.mock.lastCall![0].description).toMatch(/Lo que cambiaste sigue aquí/); expect(button("Filtro")).toBeInTheDocument();
});
it.each([["not_responsible", 1], ["finished", 0]])("whoever cannot change it (%s) sees it, and why", async (read_only_reason, said) => {
  load.mockResolvedValue({ ok: true, data: process({ can_edit: false, read_only_reason }) }); await show();
  expect(screen.queryAllByText(/Lo cambian el dueño y quien lleva la vacante/)).toHaveLength(said); expect(screen.queryByRole("button", { name: /Agregar|^Guardar$/ })).toBeNull(); await press("Screening"); expect(panel().queryByRole("textbox")).toBeNull();
});
it("what belongs to another section is seen here and changed there", async () => {
  load.mockResolvedValue({ ok: true, data: process({ definition: { ...approval, columns: approval.columns.map(one => one.key === "screening" ? { ...one, checklist: true } : one) } }) }); await show();
  await press("Visto bueno del cliente"); await act(async () => { fireEvent.click(panel().getByRole("button", { name: /Tu entrega/ })); });
  expect(panel().getByText("3 candidatos en 5 días hábiles")).toBeVisible(); expect(panel().queryByRole("switch")).toBeNull(); expect(panel().getByRole("button", { name: "Cambiar en Entrega y plazas" })).toHaveAttribute("href", `/empresa/vacantes/${V}/configuracion/entrega`);
});
it("a step that somebody has is not taken away", async () => {
  await show(); await press("En proceso"); await act(async () => { fireEvent.click(panel().getByRole("button", { name: /^Pasos/ })); });
  await press("Quitar Oferta"); expect(told.info.mock.lastCall![0].title).toBe("Todavía hay alguien en «Oferta»"); expect(bar()).toBeNull(); await press("Quitar Primer día"); expect(bar()).toHaveTextContent("1 cambio");
});
it("on a phone the path is a list, and what is not saved stays under the thumb", async () => {
  await show(390); expect(button("Ver el recorrido")).toBeInTheDocument(); fireEvent.click(document.querySelector("[data-open='column:screening']")!); fireEvent.change(screen.getByRole("textbox", { name: "Nombre en tu tablero" }), { target: { value: "Filtro" } }); fireEvent.click(screen.getByRole("button", { name: "Cerrar" })); await act(async () => {}); expect(bar()).toHaveTextContent("1 cambio sin guardar"); expect(screen.getAllByText("Guardar")).toHaveLength(1);
});
it("a failed reading can be tried again", async () => {
  load.mockResolvedValueOnce({ ok: false, code: "uncertain", reference: {} }); await show(); await press("fallo no_response"); expect(button("Screening")).toBeInTheDocument();
});
it("floats over everything without losing what was changed, saves from there, and goes back to its place", async () => {
  vi.stubGlobal("innerWidth", 1366); await show(); await rename(); await press("Agrandar");
  const big = screen.getByRole("dialog", { name: "Proceso" }), page = document.body.firstElementChild!; expect(big).toHaveAttribute("aria-modal", "true"); expect(page).toHaveAttribute("inert"); expect(page).not.toContainElement(big);
  // What was open goes on open, and what is not saved is said once, there.
  expect(within(big).getByRole("textbox", { name: "Nombre en tu tablero" })).toHaveValue("Filtro"); expect(within(big).getByRole("region", { name: "Cambios sin guardar" })).toHaveTextContent("1 cambio sin guardar");
  await act(async () => { fireEvent.click(within(big).getByRole("button", { name: "Guardar" })); }); expect(save).toHaveBeenCalledOnce(); expect(screen.getByRole("dialog", { name: "Proceso" })).toBeInTheDocument();
  // Escape goes one step back each time.
  fireEvent.keyDown(window, { key: "Escape" }); expect(screen.getByRole("dialog", { name: "Proceso" })).toBeInTheDocument(); expect(screen.queryByRole("textbox", { name: "Nombre en tu tablero" })).toBeNull();
  fireEvent.keyDown(window, { key: "Escape" }); expect(screen.queryByRole("dialog")).toBeNull(); expect(page).not.toHaveAttribute("inert"); expect(page).toContainElement(button("Filtro")); await waitFor(() => expect(button("Agrandar")).toHaveFocus());
});
it("a window where the map does not fit offers no floating map, and leaving while it floats frees the page", async () => {
  vi.stubGlobal("innerWidth", 820); await show(700); expect(screen.queryByRole("button", { name: /Agrandar|en grande/ })).toBeNull(); cleanup();
  vi.stubGlobal("innerWidth", 1366); await show(700); await press("Ver el mapa en grande"); const page = document.body.firstElementChild!; expect(page).toHaveAttribute("inert"); cleanup(); expect(page).not.toHaveAttribute("inert"); expect(document.documentElement.style.overflow).toBe("");
});
