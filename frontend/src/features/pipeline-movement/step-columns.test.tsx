import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { boardFixture } from "./board-fixture";
import { BoardColumns } from "./board-columns";
import { substateDimension, stepsFor, stepsIn } from "./substates";
import { useFold } from "./use-fold";
import { applyParticipationToBoard, sinceOf } from "./helpers";
import type { Board } from "./model";

// The real floating list cannot be placed in jsdom (the browser walk opens it).
vi.mock("@/components/ui/dropdown-menu", async () => {
  const React = await import("react"), Radio = React.createContext<(value: string) => void>(() => {});
  const Same = ({ children }: { children?: React.ReactNode }) => <>{children}</>;
  return { DropdownMenu: Same, DropdownMenuContent: Same, DropdownMenuGroup: Same, DropdownMenuLabel: Same, DropdownMenuSeparator: () => null, DropdownMenuItem: Same,
    DropdownMenuTrigger: ({ render: trigger, children }: { render: React.ReactElement; children: React.ReactNode }) => React.cloneElement(trigger, {}, children),
    DropdownMenuRadioGroup: ({ onValueChange, children, ...rest }: { onValueChange: (value: string) => void; children: React.ReactNode }) => <Radio.Provider value={onValueChange}><div role="group" {...rest}>{children}</div></Radio.Provider>,
    DropdownMenuRadioItem: ({ value, children }: { value: string; children: React.ReactNode }) => { const change = React.useContext(Radio); return <button role="menuitemradio" aria-checked={false} onClick={() => change(value)}>{children}</button>; } };
});

/** Ana, Beto and Caro in Screening, which has two steps; «En proceso» has one with the same name. */
function fixture(): Board {
  const board = boardFixture(), [ana] = board.participations;
  board.stages[2].kind = "in_process";
  board.substates = [{ id: "s-call", name: "Llamada", stage_id: "screen" }, { id: "s-wait", name: "No contesta", stage_id: "screen" }, { id: "p-call", name: "Llamada", stage_id: "interview" }];
  const person = (id: string, name: string, substate_id: string | null) => ({ ...ana, id, substate_id, stage_id: "screen", candidate: { ...ana.candidate, id, full_name: name } });
  board.participations = [person("a", "Ana Pérez", "s-call"), person("b", "Beto Ruiz", "s-call"), person("c", "Caro Díaz", null)];
  board.stages.forEach(stage => { stage.count = stage.id === "screen" ? 3 : 0; });
  return board;
}
const props = (board: Board) => ({ board, pending: new Set<string>(), locked: false, notices: {}, onMove: vi.fn(), onDetail: vi.fn(), onDisposition: vi.fn(), onSubstate: vi.fn() });
function Folding({ board, ...rest }: ReturnType<typeof props>) { const folding = useFold(20); return <BoardColumns {...rest} board={board} folding={folding} />; }
const column = (name: RegExp) => screen.getByRole("region", { name });
beforeEach(() => localStorage.clear());
afterEach(cleanup);

it("each column has its own steps, and one that does not say its column is of «En proceso»", () => {
  const board = fixture(); board.substates.push({ id: "old", name: "Oferta" });
  expect(stepsIn(board, "screen").map(step => step.id)).toEqual(["s-call", "s-wait"]);
  expect(stepsIn(board, "interview").map(step => step.id)).toEqual(["p-call", "old"]);
  expect(stepsIn(board, "new")).toEqual([]);
  expect(stepsFor(board, { ...board.participations[0], discard: { reason: { group: "recruiter", key: "profile_mismatch" }, previous_stage_id: "screen", recovery_stage_id: "screen", discarded_at: "2026-10-16T12:00:00Z" } })).toEqual([]);
});
it("the filter tells two steps with the same name apart", () => {
  expect(substateDimension(fixture()).options.map(option => option.label)).toEqual([`Llamada (${fixture().stages[1].name})`, `No contesta (${fixture().stages[1].name})`, `Llamada (${fixture().stages[2].name})`, "Sin paso"]);
});
it("the step is changed on the card, among those of its column", async () => {
  const given = props(fixture()), user = userEvent.setup(); render(<BoardColumns {...given} />);
  expect(screen.getByRole("button", { name: "Paso de Ana Pérez: Llamada" })).toBeEnabled();
  const steps = within(screen.getByRole("group", { name: "Paso de Ana Pérez" }));
  expect(steps.getAllByRole("menuitemradio").map(option => option.textContent)).toEqual(["Llamada", "No contesta", "Sin paso"]);
  await user.click(steps.getByRole("menuitemradio", { name: "No contesta" }));
  expect(given.onSubstate).toHaveBeenCalledExactlyOnceWith("a", "s-wait"); expect(given.onDetail).not.toHaveBeenCalled();
});
it("a column is looked at step by step, and says how many of how many", async () => {
  const user = userEvent.setup(); render(<BoardColumns {...props(fixture())} />);
  const steps = screen.getByRole("group", { name: /^Ver un paso de/ });
  // Nobody is in «No contesta»: it is not offered.
  expect(within(steps).getAllByRole("button").map(button => button.textContent)).toEqual(["Todos 3", "Llamada 2", "Sin paso 1"]);
  expect(within(steps).queryByRole("button", { name: /^Ver .* más$/ })).not.toBeInTheDocument();
  await user.click(within(steps).getByRole("button", { name: "Sin paso 1" }));
  expect(screen.getByRole("button", { name: "Ver detalle de Caro Díaz" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Ver detalle de Ana Pérez" })).not.toBeInTheDocument();
  expect(screen.getByText("1 de 3")).toBeVisible();
  await user.click(within(steps).getByRole("button", { name: "Todos 3" }));
  expect(screen.getByRole("button", { name: "Ver detalle de Ana Pérez" })).toBeVisible();
});
it("many steps never push the people down: the first ones, and the rest when asked", async () => {
  const board = fixture(), user = userEvent.setup(), [ana] = board.participations;
  board.substates = ["Uno", "Dos", "Tres", "Cuatro", "Cinco"].map(name => ({ id: name, name, stage_id: "screen" }));
  board.participations = board.substates.map(step => ({ ...ana, id: step.id, substate_id: step.id, candidate: { ...ana.candidate, id: step.id, full_name: `En ${step.name}` } }));
  render(<BoardColumns {...props(board)} />);
  const steps = screen.getByRole("group", { name: /^Ver un paso de/ }), shown = () => within(steps).getAllByRole("button").map(button => button.textContent);
  expect(shown()).toEqual(["Todos 5", "Uno 1", "Dos 1", "Tres 1", "+2"]);
  await user.click(within(steps).getByRole("button", { name: "Ver 2 pasos más" }));
  await user.click(within(steps).getByRole("button", { name: "Cinco 1" }));
  await user.click(within(steps).getByRole("button", { name: "Ver menos pasos" }));
  expect(shown()).toEqual(["Todos 5", "Uno 1", "Dos 1", "Tres 1", "Cinco 1", "+1"]);
  expect(screen.getByRole("button", { name: "Ver detalle de En Cinco" })).toBeVisible();
});
it("a change of step is not a new stay: what was missing still is, and the card stays where it was", () => {
  const board = fixture(), [ana, beto] = board.participations, stay = "2026-10-01T12:00:00Z", now = "2026-10-20T12:00:00Z";
  Object.assign(ana, { moved_at: stay, stage_since: stay, interview_due: { with: "recruiter" }, stalled: true, business_days_in_stage: 9 }); Object.assign(beto, { moved_at: "2026-10-10T12:00:00Z" });
  const next = applyParticipationToBoard(board, { ...ana, interview_due: undefined, stalled: undefined, business_days_in_stage: undefined, stage_since: undefined, substate_id: "s-wait", moved_at: now, coverage: board.coverage, delivery: board.delivery });
  const after = next.participations.find(({ id }) => id === "a")!;
  expect(after).toMatchObject({ substate_id: "s-wait", moved_at: now, stage_since: stay, interview_due: { with: "recruiter" }, stalled: true, business_days_in_stage: 9 });
  expect(next.participations.findIndex(({ id }) => id === "a")).toBeGreaterThan(next.participations.findIndex(({ id }) => id === "b"));
  // Another column is: nothing of the one before goes along.
  const moved = applyParticipationToBoard(next, { ...after, interview_due: undefined, stalled: undefined, business_days_in_stage: undefined, stage_since: undefined, stage_id: "interview", substate_id: null, moved_at: now, coverage: board.coverage, delivery: board.delivery }).participations.find(({ id }) => id === "a")!;
  expect(sinceOf(moved)).toBe(now); expect(moved.interview_due).toBeUndefined(); expect(moved.stalled).toBeUndefined();
});
it("what is empty is folded, opened one by one, and folded again", () => {
  const board = fixture(); render(<Folding {...props(board)} />);
  const name = board.stages[0].name;
  expect(screen.getAllByRole("button", { name: /^Abrir .*, vacía$/ })).toHaveLength(4);
  fireEvent.click(screen.getByRole("button", { name: `Abrir ${name}, vacía` }));
  expect(screen.getAllByRole("button", { name: /^Abrir .*, vacía$/ })).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: `Plegar ${name}` }));
  expect(screen.getByRole("button", { name: `Abrir ${name}, vacía` })).toBeVisible();
  // The one with people is never folded.
  expect(screen.queryByRole("button", { name: `Plegar ${board.stages[1].name}` })).not.toBeInTheDocument();
  expect(column(new RegExp(`^Candidatos en ${board.stages[1].name}`))).toBeVisible();
});
it("a phone offers the columns with somebody, and the empty ones behind a button", async () => {
  const board = fixture(), user = userEvent.setup(); render(<BoardColumns {...props(board)} />);
  const tabs = screen.getByRole("group", { name: "Elegir columna" });
  expect(within(tabs).getAllByRole("button").map(button => button.textContent)).toEqual([`${board.stages[1].name}3`, "4 vacías"]);
  await user.click(within(tabs).getByRole("button", { name: "4 vacías" }));
  expect(within(tabs).getAllByRole("button")).toHaveLength(6);
  await user.click(within(tabs).getByRole("button", { name: new RegExp(`^${board.stages[0].name}`) }));
  expect(within(tabs).getByRole("button", { name: new RegExp(`^${board.stages[0].name}`) })).toHaveAttribute("aria-pressed", "true");
});
