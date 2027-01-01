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
    DropdownMenuRadioItem: ({ value, disabled, children }: { value: string; disabled?: boolean; children: React.ReactNode }) => { const change = React.useContext(Radio); return <button role="menuitemradio" aria-checked={false} disabled={disabled} onClick={() => change(value)}>{children}</button>; } };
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
it("a column is looked at step by step from its own count, and says which one while it is", async () => {
  const board = fixture(), user = userEvent.setup(); render(<BoardColumns {...props(board)} />);
  const name = board.stages[1].name, steps = within(screen.getByRole("group", { name: `Ver un paso de ${name}` }));
  expect(steps.getAllByRole("menuitemradio").map(option => option.textContent)).toEqual(["Todos3", "Llamada2", "No contesta0", "Sin paso1"]);
  expect(steps.getByRole("menuitemradio", { name: "No contesta 0" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: /^Ver a todos/ })).not.toBeInTheDocument();
  await user.click(steps.getByRole("menuitemradio", { name: "Sin paso 1" }));
  expect(screen.getByRole("button", { name: "Ver detalle de Caro Díaz" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Ver detalle de Ana Pérez" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: `Ver a todos en ${name}. Ahora solo «Sin paso», 1 de 3` }));
  expect(screen.getByRole("button", { name: `Ver por paso en ${name}: 3 candidatos` })).toHaveFocus();
  expect(screen.getByRole("button", { name: "Ver detalle de Ana Pérez" })).toBeVisible();
});
it("every column with steps offers it the same way, with one person or with nobody, and no other does", () => {
  const board = fixture(); board.participations = board.participations.slice(0, 1); board.stages[1].count = 1;
  render(<BoardColumns {...props(board)} />);
  expect(screen.getAllByRole("button", { name: /^Ver por paso en/ }).map(button => button.getAttribute("aria-label"))).toEqual([`Ver por paso en ${board.stages[1].name}: 1 candidato`, `Ver por paso en ${board.stages[2].name}: 0 candidatos`]);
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
