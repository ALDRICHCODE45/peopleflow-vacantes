import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { notifyActionResult } from "@/components/feedback/notify";
import { loadDeliveryStatusAction, previewDraftDeliveryAction, saveDraftDeliveryAction } from "@/features/jobs/drafts/pipeline/delivery-actions";
import { saveDraftManagementAction } from "@/features/jobs/drafts/pipeline/management-actions";
import type { Lifecycle } from "@/features/vacancy-lifecycle/model";
import { deliveryFixture } from "../delivery-config/test-fixture";
import { managementFixture } from "../management-config/test-fixture";
import { pipelineFixture } from "../stage-config/test-fixture";
import { CommitmentPage, type CommitmentProps } from "./commitment-page";

vi.mock("@/features/jobs/drafts/pipeline/delivery-actions", () => ({ loadDraftDeliveryAction: vi.fn(), saveDraftDeliveryAction: vi.fn(), previewDraftDeliveryAction: vi.fn(), loadDeliveryStatusAction: vi.fn(), renegotiateDraftCommitmentAction: vi.fn() }));
vi.mock("@/features/jobs/drafts/pipeline/management-actions", () => ({ loadDraftManagementAction: vi.fn(), saveDraftManagementAction: vi.fn() }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: vi.fn() }));
vi.mock("@/features/jobs/drafts/ui/draft-leave-guard", () => ({ DraftLeaveGuard: ({ dirty }: { dirty: boolean }) => <i data-testid="guard" data-dirty={dirty} /> }));

const stages = pipelineFixture().stages, reference = { status: 500 };
const live: Lifecycle = { publication: "published", process: "active", version: "1", published_at: "2026-10-16T12:00:00Z", paused_at: null, closed_at: null, close_reason: null, close_reason_note: null, process_finished_at: null, allowed_actions: [] } as Lifecycle;
const delivery = { ...deliveryFixture(), targetQuantity: 2, commitmentDate: "2026-10-21", cutoffStageId: stages[1].id }, management = { ...managementFixture(), hiringHeadcount: 1, requestDate: "2026-10-10", targetCloseDate: "2026-11-30" };
const mount = (props: Partial<CommitmentProps> = {}) => render(<CommitmentPage draftId="123e4567-e89b-42d3-a456-426614174000" delivery={delivery} deliveryEtag={'"d-0"'} stages={stages} management={management} managementEtag={'"m-0"'} {...props} />);
const target = () => screen.getByRole("textbox", { name: "Objetivo de entrega" }), seats = () => screen.getByRole("textbox", { name: "Plazas a cubrir" }), type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const bar = () => screen.queryByRole("region", { name: "Cambios sin guardar" }), save = () => fireEvent.click(screen.getByRole("button", { name: "Guardar" })), told = () => vi.mocked(notifyActionResult).mock.calls.map(([notice]) => notice.title);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(previewDraftDeliveryAction).mockResolvedValue({ ok: false, reason: "vacancy_not_published", reference: {} });
  vi.mocked(loadDeliveryStatusAction).mockResolvedValue({ ok: false, reason: "vacancy_not_published", reference: {} });
  vi.mocked(saveDraftDeliveryAction).mockImplementation(async ({ body }) => ({ ok: true, etag: '"d-1"', delivery: { ...delivery, ...(body as object), version: "1" } }));
  vi.mocked(saveDraftManagementAction).mockImplementation(async ({ body }) => { const version = String(vi.mocked(saveDraftManagementAction).mock.calls.length); return { ok: true, etag: `"m-${version}"`, management: { ...management, ...(body as object), version } }; });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("saves only what changed, each part with its own version, and says it once", async () => {
  mount(); type(seats(), "3"); expect(bar()).toHaveTextContent("1 cambio sin guardar"); save();
  await waitFor(() => expect(bar()).toBeNull()); expect(saveDraftDeliveryAction).not.toHaveBeenCalled(); expect(told()).toEqual(["Solicitud guardada"]);
  type(seats(), "4"); type(target(), "5"); expect(bar()).toHaveTextContent("2 cambios sin guardar"); vi.mocked(notifyActionResult).mockClear(); save();
  await waitFor(() => expect(bar()).toBeNull()); expect(told()).toEqual(["Cambios guardados"]);
  expect(vi.mocked(saveDraftManagementAction).mock.calls[1][0].ifMatch).toBe('"m-1"'); expect(vi.mocked(saveDraftDeliveryAction).mock.calls[0][0].ifMatch).toBe('"d-0"');
});
it("when only one could be saved, says which one was not and leaves only that one, with what is written", async () => {
  vi.mocked(saveDraftDeliveryAction).mockResolvedValue({ ok: false, reason: "version_conflict", reference });
  mount(); type(seats(), "3"); type(target(), "5"); save();
  const card = screen.getByRole("region", { name: "Tu entrega" });
  expect(await within(card).findByRole("button", { name: "Cargar versión actual" })).toBeVisible(); expect(within(screen.getByRole("region", { name: "Lo que te pidieron" })).getByRole("status")).toHaveTextContent("Guardado");
  expect(target()).toHaveValue("5"); expect(seats()).toHaveValue("3"); expect(bar()).toHaveTextContent("1 cambio sin guardar"); expect(told()).not.toContain("Cambios guardados");
});
it("sends nothing while something that is written cannot be sent, and takes to the first one", async () => {
  mount(); type(seats(), "abc"); type(target(), "1000"); save();
  expect(target()).toHaveFocus(); expect(screen.getByText("Usa un número entre 1 y 999.")).toBeVisible(); expect(screen.getByText("Escribe un número entero.")).toBeVisible();
  expect(told()).toEqual([]); expect(screen.getAllByRole("status")).toHaveLength(2); expect(saveDraftDeliveryAction).not.toHaveBeenCalled(); expect(saveDraftManagementAction).not.toHaveBeenCalled(); expect(bar()).toHaveTextContent("2 cambios");
  type(target(), "2"); expect(screen.getAllByRole("status")).toHaveLength(1); save(); expect(seats()).toHaveFocus(); expect(saveDraftManagementAction).not.toHaveBeenCalled();
});
it("discards both, and asks before leaving only while there is something to lose", () => {
  mount(); expect(screen.getByTestId("guard")).toHaveAttribute("data-dirty", "false"); type(seats(), "3"); type(target(), "5"); expect(screen.getByTestId("guard")).toHaveAttribute("data-dirty", "true");
  fireEvent.click(screen.getByRole("button", { name: "Descartar" })); expect(target()).toHaveValue("2"); expect(seats()).toHaveValue("1"); expect(bar()).toBeNull();
});
it("says how many were delivered only when it is known, and never a number of its own", async () => {
  vi.mocked(loadDeliveryStatusAction).mockResolvedValue({ ok: true, status: { state: "pending", delivered: 1, target: 2, cutoff_stage_id: stages[1].id, commitment_date: "2026-10-21", business_days_remaining: 3, fulfillment: null } });
  mount({ lifecycle: live }); expect(await screen.findByText("Llevas 1 de 2")).toBeVisible(); type(target(), "9"); expect(screen.getByText("Llevas 1 de 2")).toBeVisible(); cleanup();
  vi.mocked(loadDeliveryStatusAction).mockRejectedValue(new Error("offline")); mount({ lifecycle: live }); await act(async () => {}); expect(screen.queryByText(/Llevas/)).toBeNull(); cleanup();
  vi.mocked(loadDeliveryStatusAction).mockClear(); mount(); expect(loadDeliveryStatusAction).not.toHaveBeenCalled();
});
it("a delivery already done leaves what was asked for where it was, and still editable", async () => {
  mount({ delivery: { ...delivery, fulfilled: true }, lifecycle: live }); await act(async () => {});
  expect(screen.queryByRole("textbox", { name: "Objetivo de entrega" })).toBeNull(); type(seats(), "2"); save(); await waitFor(() => expect(saveDraftManagementAction).toHaveBeenCalledOnce()); expect(saveDraftDeliveryAction).not.toHaveBeenCalled();
});
it("a finished vacancy is only read: no bar, nothing to touch, and it says why once", () => {
  mount({ lifecycle: { ...live, process: "finished" } }); expect(target()).toBeDisabled(); expect(seats()).toBeDisabled(); expect(bar()).toBeNull(); expect(screen.getAllByText(/está en solo lectura/)).toHaveLength(1);
});
it("reads the dates in order, with how much is left as the board counts it", () => {
  mount(); const dates = within(screen.getByRole("region", { name: "Fechas de la vacante" })).getAllByRole("listitem").map(item => item.textContent);
  expect(dates).toEqual(["10 de octubre de 202610 octTe la pidieron", "21 de octubre de 202621 octEntregas", "30 de noviembre de 202630 novSe cierra", "Hoyfaltan 3 días hábiles"]); cleanup();
  mount({ delivery: { ...delivery, commitmentDate: "2026-10-01" } }); expect(screen.getByText("la entrega ya venció")).toHaveClass("text-status-danger"); cleanup();
  mount({ delivery: { ...delivery, commitmentDate: null }, management: managementFixture() }); expect(screen.getByText(/Todavía no hay fechas/)).toBeVisible();
});
it("counts one by one or by holding, never past its limits nor once more when let go", () => {
  vi.useFakeTimers(); mount(); const more = screen.getByRole("button", { name: "Un candidato más" }), less = screen.getByRole("button", { name: "Un candidato menos" });
  fireEvent.click(more); expect(target()).toHaveValue("3"); fireEvent.click(less); fireEvent.click(less); expect(target()).toHaveValue("1"); expect(less).toBeDisabled(); expect(within(screen.getByRole("region", { name: "Tu entrega" })).getByText(/^Entregas/)).toHaveTextContent(/^Entregascandidato(?!s)/);
  fireEvent.pointerDown(more, { button: 0 }); expect(target()).toHaveValue("2"); act(() => vi.advanceTimersByTime(400 + 90 * 3)); expect(Number((target() as HTMLInputElement).value)).toBeGreaterThan(4);
  const held = (target() as HTMLInputElement).value; fireEvent.pointerUp(window); fireEvent.click(more, { detail: 1 }); act(() => vi.advanceTimersByTime(2000)); expect(target()).toHaveValue(held);
  type(target(), "998"); fireEvent.pointerDown(more, { button: 0 }); act(() => vi.advanceTimersByTime(3000)); expect(target()).toHaveValue("999"); type(target(), "nada"); fireEvent.click(more); expect(target()).toHaveValue("1");
});
