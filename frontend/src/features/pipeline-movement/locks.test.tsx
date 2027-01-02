// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";

const { move, notify, schedule, open } = vi.hoisted(() => ({ move: vi.fn(), notify: vi.fn(), schedule: vi.fn(), open: vi.fn() }));
vi.mock("./actions", () => ({ loadBoardAction: vi.fn(), loadHistoryAction: vi.fn(), loadParticipationAction: vi.fn(), moveParticipationAction: move, loadPlacementCreditsAction: vi.fn() }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: notify, dismissActionResult: vi.fn() }));
vi.mock("./use-board-column-order", () => ({ useBoardColumnOrder: (_id: string, value: unknown) => ({ board: value, busy: false, confirmation: null }) }));
vi.mock("@/features/jobs/drafts/pipeline/delivery-actions", () => ({ loadDeliveryStatusAction: vi.fn(async () => ({ ok: false })) }));
vi.mock("@/features/approvals/actions", () => ({ askApprovalAction: vi.fn(async () => ({ ok: true, data: null })) }));
const { interviews } = vi.hoisted(() => ({ interviews: { current: null as unknown } }));
vi.mock("@/features/interviews/board/state", () => ({ useVacancyInterviews: () => interviews.current }));
import { loadBoardAction } from "./actions";
import { boardFixture, vacancyId } from "./board-fixture";
import { CardLock } from "./locks";
import type { Board, Participation } from "./model";
import { MoveDialog } from "./move-dialog";
import { useMovementBoard } from "./use-movement-board";

const both = [{ kind: "interview_done", met: false }, { kind: "checklist_done", met: false }];
function boardWith(needs: Participation["needs"], can = true, stage = "new"): Board {
  const board = boardFixture();
  board.participations[0] = { ...board.participations[0], id: "person", stage_id: stage, needs };
  board.stages = board.stages.map(one => ({ ...one, count: Number(one.id === stage) }));
  return can ? { ...board, can_skip_needs: true } : board;
}
const review = vi.fn();
function Moves() {
  const state = useMovementBoard(vacancyId);
  return <>{state.board?.stages.map(stage => <button key={stage.id} onClick={() => state.requestMove("person", stage.id)}>a {stage.name}</button>)}
    <output>{state.board?.participations[0].stage_id}</output>
    {state.board && <MoveDialog state={state} board={state.board} onReview={review} finalFocus={() => null} />}</>;
}
const user = userEvent.setup(), press = (name: string | RegExp) => user.click(screen.getByRole("button", { name }));
async function show(board: Board) {
  vi.mocked(loadBoardAction).mockResolvedValue({ ok: true, data: board });
  render(<Moves />);
  await screen.findByRole("button", { name: "a Revisión" });
}
const moved = (board: Board, stage: string) => {
  const { profile, screening_answers, expected_salary, needs, ...item } = board.participations[0];
  void [profile, screening_answers, expected_salary, needs];
  return { ok: true, data: { ...item, stage_id: stage, version: "2", coverage: board.coverage, delivery: board.delivery } };
};
beforeEach(() => { interviews.current = null; });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("says what is missing instead of asking to confirm, and staying is what comes first", async () => {
  await show(boardWith([{ kind: "interview_done", met: true }, { kind: "checklist_done", met: false }, { kind: "test_finished", met: false }]));
  await press("a Revisión");
  const dialog = screen.getByRole("alertdialog", { name: "A Ana Pérez le faltan 2 cosas para pasar" });
  expect(dialog).toHaveTextContent("Lo pide la columna «Entrada».");
  expect(within(dialog).getAllByRole("listitem").map(item => item.textContent)).toEqual(["Su entrevistaYa se hizo", "Lo obligatorio de la checklistTodavía le falta algoRevisarla", "La pruebaTodavía no la terminaVer la prueba"]);
  expect(screen.getByRole("button", { name: "Dejar en «Entrada»" })).toHaveFocus();
  await press("Ver la prueba");
  expect(review).toHaveBeenCalledWith("person", "psychometrics");
  await press("Dejar en «Entrada»");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(move).not.toHaveBeenCalled();
});

it("goes on anyway only with a reason, and sends it trimmed", async () => {
  const board = boardWith(both);
  await show(board);
  await press("a Revisión"); await press("Pasar de todos modos");
  const dialog = screen.getByRole("alertdialog", { name: "¿Pasar a Ana Pérez de todos modos?" });
  expect(dialog).toHaveTextContent("Se va a «Revisión» sin lo que pide «Entrada».");
  const go = screen.getByRole("button", { name: "Pasar a «Revisión»" });
  expect(go).toBeDisabled();
  await user.type(screen.getByRole("textbox", { name: "Por qué Ana pasa así" }), "   ");
  expect(go).toBeDisabled();
  await user.type(screen.getByRole("textbox"), "Ya la conozco ");
  move.mockResolvedValueOnce(moved(board, "screen"));
  await user.click(go);
  expect(move).toHaveBeenCalledWith(expect.objectContaining({ participationId: "person", body: { to_stage_id: "screen", skip_reason: "Ya la conozco" } }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByRole("status")).toHaveTextContent("screen");
});

it("does not offer it to who may not, and tells them whom to ask", async () => {
  await show(boardWith(both, false));
  await press("a Revisión");
  expect(screen.queryByRole("button", { name: "Pasar de todos modos" })).toBeNull();
  expect(screen.getByText("Si tiene que pasar así, pídeselo a quien lleva la vacante.")).toBeInTheDocument();
});

it("asks nothing when they have it all, nor to go back", async () => {
  await show(boardWith(both, true, "screen"));
  await press("a Entrada");
  expect(screen.getByRole("alertdialog", { name: "¿Mover a Ana Pérez a Entrada?" })).toBeInTheDocument();
  cleanup();
  await show(boardWith([{ kind: "interview_done", met: true }]));
  await press("a Revisión");
  expect(screen.getByRole("alertdialog", { name: "¿Mover a Ana Pérez a Revisión?" })).toBeInTheDocument();
});

it("when only the server knows it, the same window says it and nothing is announced", async () => {
  const board = boardWith(undefined);
  await show(board);
  await press("a Revisión");
  move.mockResolvedValueOnce({ ok: false, reason: "stage_needs_pending", lock: { stage_id: "x", stage_name: "Entrada", needs: [{ kind: "files", met: false }], can_skip: true }, reference: { status: 409 } });
  await press("Mover");
  expect(await screen.findByRole("alertdialog", { name: "A Ana Pérez le falta 1 cosa para pasar" })).toHaveTextContent("Algo más que pide la columna");
  expect(notify).not.toHaveBeenCalled();
  await press("Pasar de todos modos");
  await user.type(screen.getByRole("textbox"), "Urge");
  move.mockResolvedValueOnce({ ok: false, reason: "stage_needs_forbidden", reference: { status: 403 } });
  await press("Pasar a «Revisión»");
  expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "error", title: "No se movió a Ana Pérez", description: "No se movió: le falta algo que pide su columna, y solo quien lleva la vacante puede pasarlo así." }));
});

it("puts the interview a time from there, or asks how it went", async () => {
  interviews.current = { now: new Date("2027-01-04T18:00:00Z"), preparing: null, schedule, open, nextOf: () => undefined };
  await show(boardWith([both[0]]));
  await press("a Revisión"); await press("Agendar");
  expect(schedule).toHaveBeenCalledWith(expect.objectContaining({ id: "person" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  const held = { id: "i", starts_at: "2027-01-04T15:00:00Z", duration_minutes: 30 };
  interviews.current = { ...interviews.current as object, nextOf: () => held };
  cleanup();
  await show(boardWith([both[0]]));
  await press("a Revisión");
  expect(screen.getByRole("alertdialog")).toHaveTextContent("Ya pasó. Falta decir cómo fue");
  await press("Decir cómo fue");
  expect(open).toHaveBeenCalledWith(held);
});

it("looks at who has to say yes, and at what is still without an answer", async () => {
  const needs = ["team_approved", "client_approved"].map(kind => ({ kind, met: false }));
  const board = boardWith(needs);
  board.participations[0].approval = { id: "a", status: "waiting", answerer_name: "Olga Duarte", note: null, asked_at: "2026-10-16T12:00:00Z", due_at: "2026-10-18T12:00:00Z", late: false, settled: false, answered_by_name: null, reason_code: null, comment: null };
  await show(board);
  await press("a Revisión");
  expect(within(screen.getByRole("alertdialog")).getAllByRole("listitem").map(item => item.textContent)).toEqual(["El sí del encargadoEspera a OlgaVer", "El sí de tu clienteTodavía no se lo envías"]);
  await press("Ver");
  expect(review).toHaveBeenCalledWith("person", "summary");
});

it("says it once on the card, with its name when it is only one thing", () => {
  const item = boardWith(both).participations[0], line = (needs: Participation["needs"], turn: Parameters<typeof CardLock>[0]["turn"] = null) => { cleanup(); return render(<CardLock item={{ ...item, needs }} turn={turn} />).container.textContent; };
  expect(line(both)).toBe("Faltan 2 cosas para pasar");
  expect(line([both[1]])).toBe("Falta completar su checklist");
  expect(line([{ kind: "checklist_done", met: true }])).toBe("");
  expect(line(undefined)).toBe("");
  expect(line([{ kind: "client_approved", met: false }])).toBe("Falta el sí de tu cliente");
  // Who has to meet all of the checklist has to answer it: it is one thing.
  expect(line([{ kind: "checklist_answered", met: false }, { kind: "checklist_done", met: false }])).toBe("Falta completar su checklist");
  expect(line([{ kind: "client_approved", met: false }], { kind: "send", text: "", detail: "", action: "Enviar" })).toBe("");
  const asks = { kind: "schedule", text: "Falta agendar su entrevista", detail: "", action: "Agendar" } as const;
  expect(line([both[0]], asks)).toBe("");
  expect(line(both, asks)).toBe("");
});
