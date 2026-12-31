// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { tellNews } from "@/lib/news";
import { loadBoardAction, moveParticipationAction } from "./actions";
import { boardFixture } from "./board-fixture";
import { useMovementBoard } from "./use-movement-board";

vi.mock("./actions", () => ({ loadBoardAction: vi.fn(), moveParticipationAction: vi.fn(), discardParticipationAction: vi.fn(), recoverParticipationAction: vi.fn(), setParticipationSubstateAction: vi.fn() }));
vi.mock("@/features/jobs/drafts/pipeline/delivery-actions", () => ({ loadDeliveryStatusAction: vi.fn(async () => ({ ok: false })) }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: vi.fn() }));
vi.mock("./use-board-column-order", () => ({ useBoardColumnOrder: (_id: string, board: unknown) => ({ board, busy: false }) }));

const elsewhere = () => { const board = boardFixture(); return { ...board, participations: board.participations.map((one, index) => index ? one : { ...one, stage_id: board.stages[2].id, version: String(Number(one.version) + 1) }) }; };
beforeEach(() => { vi.resetAllMocks(); vi.mocked(loadBoardAction).mockResolvedValue({ ok: true, data: boardFixture() }); });
afterEach(cleanup);
async function shown() { const hook = renderHook(() => useMovementBoard("v")); await waitFor(() => expect(hook.result.current.board).not.toBeNull()); vi.mocked(loadBoardAction).mockClear(); return hook.result; }

it("shows what somebody else moved as soon as there is news, without stopping whoever works here", async () => {
  const result = await shown();
  let answer!: (value: { ok: true; data: ReturnType<typeof boardFixture> }) => void;
  vi.mocked(loadBoardAction).mockReturnValue(new Promise(resolve => { answer = resolve; }) as never);
  act(() => tellNews());
  expect(result.current).toMatchObject({ reading: false, stale: false });
  await act(async () => { answer({ ok: true, data: elsewhere() }); });
  expect(result.current.board!.participations[0].stage_id).toBe(boardFixture().stages[2].id);
});

it("keeps what is on screen when it cannot be read, and reads again on coming back to the page", async () => {
  const result = await shown();
  vi.mocked(loadBoardAction).mockResolvedValueOnce({ ok: false, reason: "no_response", reference: {} } as never);
  await act(async () => { tellNews(); });
  expect(result.current).toMatchObject({ failure: null, stale: false });
  expect(result.current.board).not.toBeNull();
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(loadBoardAction).toHaveBeenCalledTimes(2);
});

it("waits while somebody is being discarded", async () => {
  const result = await shown();
  act(() => result.current.requestDisposition(result.current.board!.participations[0].id, "discard"));
  await act(async () => { tellNews(); });
  expect(loadBoardAction).not.toHaveBeenCalled();
  expect(moveParticipationAction).not.toHaveBeenCalled();
});
