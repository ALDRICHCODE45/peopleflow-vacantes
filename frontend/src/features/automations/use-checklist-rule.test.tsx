// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { told } from "@/components/feedback/testing";
import { proposedItem } from "@/features/inbox/testing";
import { boardFixture } from "@/features/pipeline-movement/board-fixture";
import type { Board } from "@/features/pipeline-movement/model";
import { RULE_MS } from "./model";

const { settings, history, inbox, undo, accept, context } = vi.hoisted(() => ({ settings: vi.fn(), history: vi.fn(), inbox: vi.fn(), undo: vi.fn(), accept: vi.fn(), context: { value: null as unknown } }));
vi.mock("@/components/feedback/notify", () => import("@/components/feedback/testing"));
vi.mock("@/features/process-templates/actions", () => ({ loadVacancySettingsAction: settings }));
vi.mock("@/features/pipeline-movement/actions", () => ({ loadHistoryAction: history }));
vi.mock("@/features/inbox/actions", () => ({ loadInboxAction: inbox }));
vi.mock("./actions", () => ({ undoRunAction: undo, acceptRunAction: accept }));
vi.mock("@/features/vacancy-checklist/board/state", () => ({ useBoardChecklist: () => context.value }));
import { useChecklistRule } from "./use-checklist-rule";

const RUN = "00000000-0000-4000-8000-000000000099", ok = (data: unknown) => ({ ok: true, data });
const criteria = ["a", "b"].map(id => ({ id, kind: "manual", label: id, importance: "required", params: {} }));
const mark = (criterion_id: string, marked_at = "1") => ({ participation_id: "person", criterion_id, verdict: "met", note: null, marked_at, marked_by: { id: "", full_name: "" } });
const checklist = (marks: unknown[], pending: string[] = []) => ({ checklist: { criteria }, marks, reading: false, pending: new Set(pending) });
const board = (stage = "new"): Board => { const value = boardFixture(); value.participations[0] = { ...value.participations[0], stage_id: stage }; return value; };
const rule = (over: object = {}) => settings.mockResolvedValue(ok({ automations: [{ stage_id: "new", stage_name: "Entrada", next_name: "Revisión", kind: "advance", when: "checklist_done", mode: "auto", enabled: true, applies: true, ...over }] }));
const moved = (over: object = {}) => history.mockResolvedValue(ok({ items: [
  { kind: "intake", at: "2026-10-01T00:00:00Z", actor: { kind: "candidate" } },
  { kind: "move", from_stage_id: "new", at: "2026-10-02T00:00:00Z", actor: { kind: "system" }, automation: { run_id: RUN, trigger: "checklist_done", can_undo: true }, ...over },
] }));

/** The board as it is, and as it is once the rule acted. */
function follow(after = board("screen")) {
  let current = board();
  const reload = vi.fn(async () => { current = after; hook.rerender(); return true; }), acted = vi.fn();
  context.value = checklist([mark("a")]);
  const hook = renderHook(() => useChecklistRule("v", { board: current, reload }, acted));
  return { reload, acted, unmount: hook.unmount, put: async (value: unknown) => { context.value = value; await act(async () => { hook.rerender(); }); } };
}
const pass = (ms = RULE_MS) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => { vi.useFakeTimers(); rule(); moved(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.resetAllMocks(); });

it("reads the board again when the last mark moved somebody, says it, and takes it back", async () => {
  const { put, reload, acted } = follow();
  await put(checklist([mark("a"), mark("b")], ["person:b"]));
  expect(settings).not.toHaveBeenCalled();
  await put(checklist([mark("a"), mark("b")]));
  await pass(RULE_MS - 1); expect(reload).not.toHaveBeenCalled();
  await pass(1); expect([reload.mock.calls.length, acted.mock.calls.length]).toEqual([1, 1]);
  const notice = told.success.mock.calls[0][0];
  expect(notice).toMatchObject({ key: "pipeline-move-person", title: "Ana pasó en automático a «Revisión»", description: "Cumple todo lo obligatorio de la checklist", action: { title: "Deshacer" } });
  undo.mockResolvedValue(ok(null));
  await act(async () => { await notice.action!.onClick(); });
  expect(undo).toHaveBeenCalledWith("v", RUN);
  expect(told.success.mock.lastCall![0].title).toBe("Ana volvió a «Entrada»");
  expect(reload).toHaveBeenCalledTimes(2);
});

it("asks right there what the rule proposes, and says it only if it is so", async () => {
  rule({ mode: "propose" });
  const item = proposedItem("checklist_done"); item.candidates[0].participation_id = "person"; item.proposal!.run_id = RUN;
  inbox.mockResolvedValue(ok({ items: [item] }));
  const { put } = follow(board());
  await put(checklist([mark("a"), mark("b")])); await pass();
  const notice = told.info.mock.calls[0][0];
  expect(notice).toMatchObject({ title: "¿Pasas a Ana a «Revisión»?", action: { title: "Sí, pasar" } });
  accept.mockResolvedValue({ ok: false, code: "automation_already_solved", reference: {} });
  await act(async () => { await notice.action!.onClick(); });
  expect(told.error.mock.calls[0][0].description).toMatch(/^Alguien se adelantó/);
  cleanup(); vi.clearAllMocks();
  inbox.mockResolvedValue(ok({ items: [] }));
  const other = follow(board()); await other.put(checklist([mark("a"), mark("b")])); await pass();
  expect(told.info).not.toHaveBeenCalled();
});

it("counts again with every mark, and is quiet when no rule did it", async () => {
  const { put, reload } = follow();
  await put(checklist([mark("a"), mark("b")])); await pass(RULE_MS - 1000);
  await put(checklist([mark("a"), mark("b", "2")])); await pass(1000);
  expect(told.success).not.toHaveBeenCalled();
  // Moved by hand meanwhile, or nothing since the rule that brought them here.
  for (const [again, over] of [["2", { automation: undefined, actor: { kind: "recruiter" } }], ["3", { from_stage_id: "before" }]] as const) {
    moved(over); await put(checklist([mark("a"), mark("b", `${again}!`)]));
    await pass(); expect(reload).toHaveBeenCalled();
    expect(told.success).not.toHaveBeenCalled();
  }
});

it("does nothing with something missing, without a rule, in another column, with it off, or once the board is gone", async () => {
  const one = follow(); await one.put(checklist([mark("a", "2")])); await pass(); expect(settings).not.toHaveBeenCalled(); cleanup();
  for (const over of [{ enabled: false }, { applies: false }, { stage_id: "screen" }, { when: "test_finished" }]) { rule(over); const { put, reload } = follow(); await put(checklist([mark("a"), mark("b")])); await pass(); expect(reload).not.toHaveBeenCalled(); cleanup(); }
  rule(); const gone = follow(); await gone.put(checklist([mark("a"), mark("b")])); gone.unmount(); await pass(); expect(gone.reload).not.toHaveBeenCalled();
});
