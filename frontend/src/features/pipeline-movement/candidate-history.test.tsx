import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { CandidateSheet } from "./candidate-sheet";
import { loadHistoryAction, loadParticipationAction } from "./actions";
import { boardFixture, detailFixture, historyFixture, vacancyId } from "./board-fixture";
import { historySchema, type History } from "./model";
import type { Trigger } from "@/features/automations/model";


vi.mock("./actions", () => ({ loadHistoryAction: vi.fn(), loadParticipationAction: vi.fn() }));
vi.mock("@/features/vacancy-documents/actions", () => ({ loadDocumentOverviewAction: vi.fn() }));
vi.mock("@/components/feedback/notify", () => import("@/components/feedback/testing"));
vi.mock("@/features/languages/use-language-catalog", () => ({ useLanguageCatalog: () => ({ status: "success", data: { items: [] } }) }));
vi.mock("@/features/automations/actions", () => ({ undoRunAction: vi.fn(), acceptRunAction: vi.fn(), dismissRunAction: vi.fn(), finishArrivalsAction: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(loadParticipationAction).mockResolvedValue({ ok: true, data: detailFixture() });
  vi.mocked(loadHistoryAction).mockResolvedValue({ ok: true, data: historyFixture() });
});
afterEach(cleanup);

const stageNew = "00000000-0000-4000-8000-000000000001";
const stageScreen = "00000000-0000-4000-8000-000000000002";

const automationEntry = (overrides?: Partial<{ trigger: Trigger; can_undo: boolean; actor: History["items"][number] extends { actor: infer A } ? A : never }>) => ({
  kind: "move" as const,
  from_stage_id: "new",
  to_stage_id: "screen",
  hire: false,
  departure: false,
  actor: overrides?.actor ?? { kind: "system" as const, id: null, full_name: "Sistema" },
  at: "2026-10-19T14:42:00Z",
  automation: { run_id: "00000000-0000-4000-8000-000000000099", trigger: overrides?.trigger ?? ("checklist_done" as const), can_undo: overrides?.can_undo ?? true },
});

// --- Schema ---

describe("historySchema with automation", () => {
  const schemaEntry = (auto?: unknown) => ({
    kind: "move" as const,
    from_stage_id: stageNew,
    to_stage_id: stageScreen,
    hire: false,
    departure: false,
    actor: { kind: "system" as const, id: null, full_name: "Sistema" },
    at: "2026-10-19T14:42:00Z",
    ...(auto !== undefined ? { automation: auto } : {}),
  });

  it("parses a move entry that carries an automation field", () => {
    const history = { items: [schemaEntry({ run_id: "00000000-0000-4000-8000-000000000099", trigger: "checklist_done", can_undo: true })] };
    const parsed = historySchema.parse(history);
    const last = parsed.items[0];
    expect(last.kind).toBe("move");
    if (last.kind === "move") expect(last.automation).toEqual(expect.objectContaining({ trigger: "checklist_done", can_undo: true }));
  });

  it("tolerates an unknown trigger", () => {
    const history = { items: [schemaEntry({ run_id: "00000000-0000-4000-8000-000000000099", trigger: "future_trigger_v99", can_undo: true })] };
    const parsed = historySchema.parse(history);
    const last = parsed.items[0];
    expect(last.kind).toBe("move");
    if (last.kind === "move") expect(last.automation).toBeNull();
  });

  it("tolerates a completely malformed automation", () => {
    const history = { items: [schemaEntry({ bad: true })] };
    const parsed = historySchema.parse(history);
    const last = parsed.items[0];
    expect(last.kind).toBe("move");
    if (last.kind === "move") expect(last.automation).toBeNull();
  });
});

// --- Rendering ---

function SheetHarness({ onMove, onReload, locked, finished }: { onMove?: (id: string, target: string) => void; onReload?: () => void; locked?: boolean; finished?: boolean }) {
  const [open, setOpen] = useState(true);
  const board = finished
    ? { ...boardFixture(), lifecycle: { ...boardFixture().lifecycle, process: "finished" as const, process_finished_at: "2026-11-01T00:00:00Z" } }
    : boardFixture();
  return open ? <CandidateSheet vacancyId={vacancyId} vacancyTitle="Software Developer" item={board.participations[0]} board={board} onClose={() => setOpen(false)} onMove={onMove} onReload={onReload} locked={locked} /> : null;
}

async function openHistory(history: History) {
  vi.mocked(loadHistoryAction).mockResolvedValue({ ok: true, data: history });
  render(<SheetHarness onMove={vi.fn()} onReload={vi.fn()} />);
  fireEvent.click(await screen.findByRole("tab", { name: "Historial" }));
}

describe("automation entry rendering", () => {
  it("system + automation: Zap icon, «Pasó en automático a …», reason, no avatar, no name", async () => {
    await openHistory({ items: [automationEntry()] });
    expect(await screen.findByText(/Pasó en automático a «Revisión»/)).toBeVisible();
    expect(screen.getByText(/Cumple todo lo obligatorio de la checklist/)).toBeVisible();
    expect(screen.queryByText("Sistema")).not.toBeInTheDocument();
    expect(screen.queryByText("Automático: el cliente lo aprobó")).not.toBeInTheDocument();
  });

  it("system without automation: shows «Automático: el cliente lo aprobó» as today", async () => {
    const entry = { kind: "move" as const, from_stage_id: "new", to_stage_id: "screen", hire: false, departure: false, actor: { kind: "system" as const, id: null, full_name: "Sistema" }, at: "2026-10-18T12:00:00Z" };
    await openHistory({ items: [entry] });
    expect(await screen.findByText("Automático: el cliente lo aprobó")).toBeVisible();
    cleanup();
    // Since the no can also move them, each one says which answer it was; one that this page cannot read is told as before.
    for (const [client_answer, words] of [["approved", "lo aprobó"], ["rejected", "dijo que no"]] as const) {
      await openHistory({ items: [{ ...entry, client_answer }] });
      expect(await screen.findByText(`Automático: el cliente ${words}`)).toBeVisible();
      cleanup();
    }
    const read = historySchema.parse({ items: [{ ...entry, from_stage_id: stageNew, to_stage_id: stageScreen, client_answer: "maybe" }] }).items[0];
    expect(read).toMatchObject({ kind: "move", client_answer: null });
  });

  it("says what they lacked when somebody moved them anyway, and why", async () => {
    const entry = { ...automationEntry(), automation: undefined };
    await openHistory({ items: [{ ...entry, skipped: { needs: ["interview_done", "checklist_done"], reason: "Ya la conozco" } }] });
    expect(await screen.findByText("Pasó sin su entrevista ni la checklist completa")).toBeVisible();
    expect(screen.getByText("Ya la conozco")).toBeVisible();
    expect(historySchema.parse({ items: [{ ...entry, from_stage_id: stageNew, to_stage_id: stageScreen, skipped: { needs: [] } }] }).items[0]).toMatchObject({ skipped: null });
  });

  it("says who of the team moved them, and why", async () => {
    const entry = { ...automationEntry(), automation: undefined };
    await openHistory({ items: [{ ...entry, team_answer: { decision: "rejected", by_name: "Olga Duarte", reason_code: "location_availability", comment: "Vive lejos" } }] });
    expect(await screen.findByText("Automático: Olga Duarte dijo que no avanza")).toBeVisible();
    expect(screen.getByText("Por ubicación o disponibilidad. «Vive lejos»")).toBeVisible();
    cleanup();
    await openHistory({ items: [{ ...entry, team_answer: { decision: "approved", by_name: "Olga Duarte", reason_code: null, comment: null } }] });
    expect(await screen.findByText("Automático: Olga Duarte dio el visto bueno")).toBeVisible();
    // One that this page cannot read does not take the history away.
    expect(historySchema.parse({ items: [{ ...entry, from_stage_id: stageNew, to_stage_id: stageScreen, team_answer: { decision: "maybe" } }] }).items[0]).toMatchObject({ team_answer: null });
  });

  it("one that this page does not know is only automatic: nobody says that the client did it", async () => {
    await openHistory({ items: [{ ...automationEntry(), automation: null }] });
    expect(await screen.findByText("Automático")).toBeVisible();
    expect(screen.queryByText(/el cliente lo aprobó/)).toBeNull();
  });

  it("person + automation (accepted proposal): shows name and reason", async () => {
    const entry = automationEntry({ actor: { kind: "recruiter" as const, id: "00000000-0000-4000-8000-000000000001", full_name: "Luis López" } });
    await openHistory({ items: [entry] });
    expect(await screen.findByText(/Luis López/)).toBeVisible();
    expect(screen.getByText(/Cumple todo lo obligatorio de la checklist/)).toBeVisible();
  });

  it("each known trigger shows its reason", async () => {
    const triggers: { trigger: Trigger; text: string }[] = [
      { trigger: "answers_wanted", text: "Contestó lo que buscas" },
      { trigger: "test_finished", text: "Terminó la prueba" },
      { trigger: "interview_done", text: "Su entrevista se hizo" },
    ];
    for (const { trigger, text } of triggers) {
      cleanup();
      vi.resetAllMocks();
      vi.mocked(loadParticipationAction).mockResolvedValue({ ok: true, data: detailFixture() });
      await openHistory({ items: [automationEntry({ trigger })] });
      expect(await screen.findByText(text)).toBeVisible();
    }
  });
});

// --- Undo button ---

describe("«Deshacer» button", () => {
  it("appears on a system-moved entry with can_undo=true when the sheet can move", async () => {
    await openHistory({ items: [automationEntry({ can_undo: true })] });
    expect(await screen.findByRole("button", { name: "Deshacer" })).toBeVisible();
  });

  it("does not appear when can_undo is false", async () => {
    await openHistory({ items: [automationEntry({ can_undo: false })] });
    await screen.findByText(/Pasó en automático a/);
    expect(screen.queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument();
  });

  it("does not appear when the sheet is read-only (no onMove)", async () => {
    vi.mocked(loadHistoryAction).mockResolvedValue({ ok: true, data: { items: [automationEntry({ can_undo: true })] } });
    render(<SheetHarness onReload={vi.fn()} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Historial" }));
    await screen.findByText(/Pasó en automático a/);
    expect(screen.queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument();
  });

  it("does not appear when locked", async () => {
    vi.mocked(loadHistoryAction).mockResolvedValue({ ok: true, data: { items: [automationEntry({ can_undo: true })] } });
    render(<SheetHarness onMove={vi.fn()} onReload={vi.fn()} locked />);
    fireEvent.click(await screen.findByRole("tab", { name: "Historial" }));
    await screen.findByText(/Pasó en automático a/);
    expect(screen.queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument();
  });

  it("does not appear when vacancy is finished", async () => {
    vi.mocked(loadHistoryAction).mockResolvedValue({ ok: true, data: { items: [automationEntry({ can_undo: true })] } });
    render(<SheetHarness onMove={vi.fn()} onReload={vi.fn()} finished />);
    fireEvent.click(await screen.findByRole("tab", { name: "Historial" }));
    await screen.findByText(/Pasó en automático a/);
    expect(screen.queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument();
  });

  it("does not appear on a person-moved entry even with can_undo=true", async () => {
    const entry = automationEntry({ can_undo: true, actor: { kind: "recruiter" as const, id: "00000000-0000-4000-8000-000000000001", full_name: "Luis López" } });
    await openHistory({ items: [entry] });
    await screen.findByText(/Luis López/);
    expect(screen.queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument();
  });
});

// --- Undo flow ---

describe("undo flow", () => {
  let onReload: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    onReload = vi.fn();
  });

  async function renderWithUndo(extraProps: Record<string, unknown> = {}) {
    vi.mocked(loadHistoryAction).mockResolvedValue({ ok: true, data: { items: [automationEntry({ can_undo: true })] } });
    render(<SheetHarness onMove={vi.fn()} onReload={onReload} {...extraProps} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Historial" }));
    return screen.findByRole("button", { name: "Deshacer" });
  }

  it("success: reloads board and sheet, shows toast with first name and column", async () => {
    const { undoRunAction } = await import("@/features/automations/actions");
    vi.mocked(undoRunAction).mockResolvedValue({ ok: true, data: null });
    const btn = await renderWithUndo();
    await act(async () => { fireEvent.click(btn); });
    await waitFor(() => expect(undoRunAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onReload).toHaveBeenCalled());
    expect(screen.getByRole("tab", { name: "Historial" })).toHaveFocus();
    const { told } = await import("@/components/feedback/testing");
    await waitFor(() => expect(told.success).toHaveBeenCalledWith(expect.objectContaining({
      title: expect.stringContaining("volvió a"),
      description: "No vuelve a pasar en automático por lo mismo.",
    })));
  });

  it("failure: shows error toast with refusal text", async () => {
    const { undoRunAction } = await import("@/features/automations/actions");
    vi.mocked(undoRunAction).mockResolvedValue({ ok: false, code: "automation_cannot_undo", reference: {} });
    const btn = await renderWithUndo();
    await act(async () => { fireEvent.click(btn); });
    await waitFor(() => expect(undoRunAction).toHaveBeenCalledTimes(1));
    const { told } = await import("@/components/feedback/testing");
    await waitFor(() => expect(told.error).toHaveBeenCalledWith(expect.objectContaining({
      title: "No se pudo deshacer",
    })));
    await waitFor(() => expect(onReload).toHaveBeenCalled());
  });

  it("double press sends only one request", async () => {
    const { undoRunAction } = await import("@/features/automations/actions");
    let resolve!: (v: { ok: true; data: null }) => void;
    vi.mocked(undoRunAction).mockReturnValue(new Promise(r => { resolve = r; }));
    const btn = await renderWithUndo();
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(undoRunAction).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ ok: true, data: null }));
  });
});
