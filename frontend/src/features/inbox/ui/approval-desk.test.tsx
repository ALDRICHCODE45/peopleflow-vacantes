// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import type { Reading } from "@/features/approvals/model";
import { approvalItem } from "../testing";

const { load, answer, undo } = vi.hoisted(() => ({ load: vi.fn(), answer: vi.fn(), undo: vi.fn() }));
vi.mock("@/features/approvals/actions", () => ({ loadApprovalAction: load, answerApprovalAction: answer, undoApprovalAction: undo, askApprovalAction: vi.fn() }));
vi.mock("@/features/pipeline-movement/actions", () => ({ loadBoardAction: vi.fn(() => { throw new Error("whoever answers does not open the vacancy"); }) }));
vi.mock("@/features/languages/use-language-catalog", () => ({ useLanguageCatalog: () => ({ data: null }) }));
vi.mock("@/components/feedback/notify", () => import("@/components/feedback/testing"));
import { InboxDetail } from "./inbox-detail";

const item = approvalItem(), next = approvalItem("approval", { id: "approval:77777777-7777-4777-8777-777777777777" }), AT = "2027-01-05T16:00:00Z";
const none = { location: null, skills: [], years_of_experience: null, seniority: null, education: { highest_completed: null, in_progress: null }, languages: [] };
const reading = (over: Partial<Reading> = {}, candidate: object = {}) => ({ ok: true, data: {
  id: item.approval!.id, status: "waiting", vacancy: { id: item.vacancy.id, title: item.vacancy.title, client_name: "Cerro Alto" }, stage_name: "Validación interna", note: "Llevó un almacén con SAP", asked_by_name: "Rafa Ortega",
  asked_at: AT, due_at: AT, late: false, answer: null, can_undo: false,
  candidate: { participation_id: item.candidates[0].participation_id, full_name: "Mariana Torres Vega", profile: none, cv_name: "cv.pdf", screening: [], screening_answers: [], criteria: [], marks: [], ...candidate }, ...over,
} as unknown as Reading });
const said = (decision: "approved" | "rejected", over: object = {}): Partial<Reading> => ({ status: decision, can_undo: true, answer: { decision, reason_code: null, comment: null, by_name: "Olga Duarte", at: AT, acts_at: AT, outcome: null, ...over } });
const failed = (code: string, data?: object) => ({ ok: false, code, reference: {}, data }), ok = { ok: true, data: null };
const solved = vi.fn(), replaced = vi.fn(), onNext = vi.fn();
const press = async (name: string | RegExp) => { await userEvent.click(screen.getByRole("button", { name })); };
async function show(shown = item) { await act(async () => { render(<InboxDetail item={shown} busy={false} next={next} onBack={vi.fn()} onNext={onNext} onSolved={solved} onReplaced={replaced} onSnooze={vi.fn()} onBringBack={vi.fn()} onAgain={vi.fn()} />); }); }

beforeEach(() => { vi.stubGlobal("PointerEvent", MouseEvent); vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); Element.prototype.scrollIntoView = vi.fn(); load.mockResolvedValue(reading()); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

it("shows what helps to decide, without the vacancy, and says yes at once", async () => {
  load.mockResolvedValueOnce(reading({}, { screening: [{ question_id: "q", type: "open", prompt: "¿Cuánto esperas ganar?", answer: { text: "Veinte mil" } }] })).mockResolvedValue(reading(said("approved")));
  answer.mockResolvedValue(ok);
  await show();
  expect(screen.getByText("Llevó un almacén con SAP")).toBeVisible();
  expect(screen.getByText("Lo que le vio Rafa")).toBeVisible();
  expect(screen.getByText("Veinte mil")).toBeVisible();
  expect(screen.getByRole("link", { name: "Ver su CV" })).toHaveAttribute("href", `/api/company/approvals/${item.approval!.id}/cv`);
  expect(screen.queryByRole("link", { name: item.vacancy.title })).toBeNull();
  // Six rows of nothing help nobody.
  expect(screen.queryByText("Sin dato")).toBeNull();
  await press("Sí, avanza");
  expect(answer).toHaveBeenCalledExactlyOnceWith(item.approval!.id, { decision: "approved" });
  expect(solved).toHaveBeenCalledWith(item);
  expect(screen.getByText("Le diste el visto bueno a Mariana")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Sí, avanza" })).toBeNull();
  await press(/Siguiente pendiente/);
  expect(onNext).toHaveBeenCalled();
});

it("asks why before a no, and sends what was written", async () => {
  answer.mockResolvedValue(ok);
  await show();
  await press("No avanza");
  expect(screen.getByRole("button", { name: "No avanza" })).toBeDisabled();
  expect(answer).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("radio", { name: "Por ubicación o disponibilidad" }));
  await userEvent.type(screen.getByLabelText("Algo más (opcional)"), "  Vive lejos ");
  // Changing their mind keeps what they had written.
  await press("Cancelar"); await press("No avanza");
  expect(screen.getByLabelText("Algo más (opcional)")).toHaveValue("  Vive lejos ");
  await press("No avanza");
  expect(answer).toHaveBeenCalledExactlyOnceWith(item.approval!.id, { decision: "rejected", reason_code: "location_availability", comment: "Vive lejos" });
  expect(screen.getByText("Dijiste que Mariana no avanza")).toBeVisible();
});

it("keeps everything when the answer does not arrive", async () => {
  answer.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(ok);
  await show();
  await press("Sí, avanza");
  expect(screen.getByText(/Revisa tu conexión/)).toBeVisible();
  expect(solved).not.toHaveBeenCalled();
  await press("Sí, avanza");
  expect(solved).toHaveBeenCalledTimes(1);
});

it("says who answered before, and asks for nothing else", async () => {
  answer.mockResolvedValue(failed("approval_already_answered", { answered_by_name: "Olga Duarte", decision: "rejected" }));
  await show();
  await press("Sí, avanza");
  expect(screen.getByText("Olga Duarte contestó antes: no avanza.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
});

it("undoes, also from «Hechos», and opens what is asked again", async () => {
  const done = approvalItem("approval", { done: { at: AT, by_name: "Olga Duarte", result: "rejected" } }), again = "66666666-6666-4666-8666-666666666666";
  load.mockResolvedValue(reading(said("rejected", { reason_code: "other", comment: "Vive lejos" })));
  undo.mockResolvedValueOnce(failed("approval_cannot_undo")).mockResolvedValue({ ok: true, data: { asked_id: again } });
  await show(done);
  expect(screen.getByText(/Otro motivo\. «Vive lejos»/)).toBeVisible();
  await press("Deshacer");
  // There is no foot there: it is said beside the button.
  expect(screen.getByText(/Ya pasó algo más después/)).toBeVisible();
  expect(replaced).not.toHaveBeenCalled();
  await press("Deshacer");
  expect(replaced).toHaveBeenCalledWith({ ...done, id: `approval:${again}`, approval: { id: again }, done: null, snoozed_until: null });
});

it("says that it was undone when nobody is asked any more", async () => {
  load.mockResolvedValue(reading(said("approved"))); undo.mockResolvedValue({ ok: true, data: { asked_id: null } });
  await show();
  await press("Deshacer");
  expect(screen.getByText("Se deshizo tu respuesta")).toBeVisible();
  expect(replaced).not.toHaveBeenCalled();
});

it("tells when they left the column, and lets try again when it could not be read", async () => {
  load.mockResolvedValue(failed("approval_closed"));
  await show();
  expect(screen.getByText("Mariana ya no espera tu respuesta")).toBeVisible();
  cleanup();
  load.mockResolvedValueOnce(failed("uncertain")).mockResolvedValue(reading());
  await show();
  await press("Reintentar");
  expect(await screen.findByText("Llevó un almacén con SAP")).toBeVisible();
});
