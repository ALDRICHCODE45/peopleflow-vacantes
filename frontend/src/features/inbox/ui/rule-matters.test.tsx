// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { boardFixture, detailFixture } from "@/features/pipeline-movement/board-fixture";
import { detailOf, rowOf, titleOf } from "../copy";
import { inboxItemSchema, type InboxItem } from "../model";
import { arrivedItem, candidate, proposedItem } from "../testing";

const { board, person, accept, dismiss, finish, overview } = vi.hoisted(() => ({ board: vi.fn(), person: vi.fn(), accept: vi.fn(), dismiss: vi.fn(), finish: vi.fn(), overview: vi.fn() }));
vi.mock("@/features/automations/actions", () => ({ acceptRunAction: accept, dismissRunAction: dismiss, finishArrivalsAction: finish }));
vi.mock("@/features/pipeline-movement/actions", () => ({ loadBoardAction: board, loadParticipationAction: person, loadHistoryAction: vi.fn(), moveParticipationAction: vi.fn(), discardParticipationAction: vi.fn(), recoverParticipationAction: vi.fn(), setParticipationSubstateAction: vi.fn() }));
vi.mock("@/features/client-submissions/actions", () => ({ loadOverviewAction: overview, loadMessagesAction: vi.fn(), sendMessageAction: vi.fn(), withdrawAction: vi.fn(), undoAdvanceAction: vi.fn() }));
vi.mock("@/features/clients/actions", () => ({ loadContactsAction: vi.fn() }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: vi.fn(), dismissActionResult: vi.fn() }));
vi.mock("@/features/pipeline-movement/use-board-column-order", () => ({ useBoardColumnOrder: (_id: string, value: unknown) => ({ board: value, busy: false }) }));
vi.mock("@/features/jobs/drafts/pipeline/delivery-actions", () => ({ loadDeliveryStatusAction: vi.fn(async () => ({ ok: false })) }));
vi.mock("@/features/client-submissions/ui/send-host", () => ({ SendHost: () => null }));
vi.mock("@/features/pipeline-movement/candidate-sheet", () => ({ CandidateSheet: ({ item, tabRequest }: { item: { candidate: { full_name: string } }; tabRequest?: { tab: string } }) => <div role="dialog" aria-label={`Ficha de ${item.candidate.full_name} en ${tabRequest?.tab}`} /> }));
vi.mock("@/features/pipeline-movement/candidate-menu", () => ({ CandidateMenu: ({ full }: { full?: boolean }) => <button>{full ? "Mover a…" : "Acciones"}</button> }));
vi.mock("@/features/psychometrics/sheet/state", () => ({ InvitationsProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/features/vacancy-checklist/board/state", () => ({ ChecklistProvider: ({ children }: { children: React.ReactNode }) => children, useBoardChecklist: () => null }));
import { InboxDetail } from "./inbox-detail";

const AT = "2027-01-04T16:39:00Z", here = { id: "new", name: "Entrada" };
const ana = { participation_id: "person", full_name: "Ana Pérez", submission_id: null, business_days_in_stage: 0 };
const solved = vi.fn(), refused = (code: string) => ({ ok: false, code, reference: {} }), button = (name: string) => screen.getByRole("button", { name });
const standing = (stage_id: string) => { const value = boardFixture(); value.participations[0] = { ...value.participations[0], id: "person", stage_id, moved_at: "2026-10-20T12:00:00Z" }; return { ok: true, data: value }; };
const show = (item: InboxItem) => act(async () => { render(<InboxDetail item={item} busy={false} next={null} onBack={vi.fn()} onNext={vi.fn()} onReplaced={vi.fn()} onSolved={solved} onSnooze={vi.fn()} onBringBack={vi.fn()} onAgain={vi.fn()} />); });
const proposal = () => proposedItem("test_finished", { at: AT, stage: here, candidates: [ana] });

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  board.mockResolvedValue(standing("new"));
  person.mockResolvedValue({ ok: true, data: detailFixture() });
  overview.mockResolvedValue({ ok: true, data: { items: [], client: null, sending_enabled: false } });
  for (const action of [accept, dismiss, finish]) action.mockResolvedValue({ ok: true, data: null });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("says in a row and in a title what is proposed and who arrived", () => {
  expect([titleOf(proposedItem()), detailOf(proposedItem())]).toEqual(["¿Pasas a Paola a «En proceso»?", "Terminó la prueba."]);
  expect(rowOf(proposedItem("checklist_done"))).toEqual({ who: "Paola Garza Ruiz", subject: "¿Pasa a «En proceso»?", words: "Cumple todo lo obligatorio de la checklist." });
  expect([titleOf(arrivedItem()), rowOf(arrivedItem())]).toEqual(["Paola llegó a «Screening»", { who: "Paola Garza Ruiz", subject: "Revisa su perfil", words: "Llegó a «Screening»." }]);
  const three = arrivedItem({ candidates: [candidate(1, "Paola Garza"), candidate(2, "Luis Mata"), candidate(3, "Eva Solís")], candidates_total: 3 });
  expect([titleOf(three), rowOf(three).who, rowOf(three).words]).toEqual(["3 candidatos llegaron a «Screening»", "3 candidatos", "Paola, Luis y Eva. Llegaron a «Screening»."]);
});
it("reads the items of an API that does not know of rules yet", () => {
  const before: Partial<InboxItem> = arrivedItem(); delete before.proposal;
  expect(inboxItemSchema.parse(before).proposal).toBeNull();
  expect(inboxItemSchema.safeParse(proposedItem()).success).toBe(true);
});

it("moves whoever is proposed, once, and shows first what the rule was waiting for", async () => {
  await show(proposal());
  await userEvent.click(button("Ver su resultado"));
  expect(screen.getByRole("dialog", { name: "Ficha de Ana Pérez en psychometrics" })).toBeInTheDocument();
  let done!: (value: unknown) => void;
  accept.mockReturnValueOnce(new Promise(resolve => { done = resolve; }));
  await userEvent.click(button("Sí, pasar")); await userEvent.click(button("Dejar aquí"));
  expect([accept.mock.calls, dismiss.mock.calls]).toEqual([[[proposal().vacancy.id, proposal().proposal!.run_id, undefined]], []]);
  board.mockResolvedValue(standing("screen"));
  await act(async () => done({ ok: true, data: null }));
  expect(screen.getByText("Ana ya está en «En proceso»")).toBeInTheDocument();
  expect(solved).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: "Sí, pasar" })).toBeNull();
});
it("somebody who lacks something is not moved by the yes: it says what, and goes on with a reason", async () => {
  await show(proposal());
  accept.mockResolvedValueOnce({ ok: false, code: "stage_needs_pending", reference: {}, data: { stage_id: "123e4567-e89b-42d3-a456-426614174000", stage_name: "Entrada", needs: [{ kind: "test_finished", met: true }, { kind: "checklist_done", met: false }], can_skip: true } });
  await userEvent.click(button("Sí, pasar"));
  expect(screen.getByRole("alertdialog", { name: "A Ana Pérez le falta 1 cosa para pasar" })).toBeInTheDocument();
  await userEvent.click(button("Revisarla"));
  expect(screen.getByRole("dialog", { name: "Ficha de Ana Pérez en checklist" })).toBeInTheDocument();
  expect(screen.queryByRole("alertdialog")).toBeNull();
  accept.mockResolvedValueOnce({ ok: false, code: "stage_needs_pending", reference: {}, data: { stage_id: "123e4567-e89b-42d3-a456-426614174000", stage_name: "Entrada", needs: [{ kind: "checklist_done", met: false }], can_skip: true } });
  await userEvent.click(button("Sí, pasar")); await userEvent.click(button("Pasar de todos modos"));
  await userEvent.type(screen.getByRole("textbox", { name: "Por qué Ana pasa así" }), "Urge");
  board.mockResolvedValue(standing("screen"));
  await userEvent.click(button("Pasar a «En proceso»"));
  expect(accept).toHaveBeenLastCalledWith(proposal().vacancy.id, proposal().proposal!.run_id, "Urge");
  expect(screen.getByText("Ana ya está en «En proceso»")).toBeInTheDocument();
});
it("says when it happened, also while it is postponed", async () => {
  await show(proposedItem("test_finished", { at: AT, stage: here, candidates: [ana], snoozed_until: "2027-01-09T15:00:00Z" }));
  expect(screen.getByText("El 4 de enero")).toBeInTheDocument();
  expect(screen.queryByText(/^Vuelve/)).toBeNull();
});
it("leaves them where they are, and does not ask again", async () => {
  await show(proposal());
  await userEvent.click(button("Dejar aquí"));
  expect(screen.getByText("Ana se queda en «Entrada». No te lo vuelve a preguntar")).toBeInTheDocument();
  expect(solved).toHaveBeenCalledTimes(1);
});
it("stays when there was no answer, and is over when somebody got there first", async () => {
  await show(proposal());
  accept.mockRejectedValueOnce(new Error("offline"));
  await userEvent.click(button("Sí, pasar"));
  expect(screen.getByText("No hubo respuesta. Revisa tu conexión e intenta otra vez.")).toBeInTheDocument();
  expect(solved).not.toHaveBeenCalled();
  accept.mockResolvedValueOnce(refused("automation_already_solved"));
  await userEvent.click(button("Sí, pasar"));
  expect(screen.getByText("Alguien se adelantó: ya cambió de columna. Así está ahora.")).toBeInTheDocument();
  expect(solved).toHaveBeenCalledTimes(1);
});
it("has nothing to look at when it is about an interview, and is over if they were moved meanwhile", async () => {
  await show(proposedItem("interview_done", { at: AT, stage: here, candidates: [ana] }));
  expect(screen.getByText("Su entrevista se hizo")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Ver su (resultado|checklist)/ })).toBeNull();
  cleanup();
  board.mockResolvedValue(standing("screen"));
  await show(proposal());
  expect(solved).toHaveBeenCalledTimes(1);
});

it("lists those who arrived with what to do, and is done for everybody at once", async () => {
  await show(arrivedItem({ stage: here, candidates: [ana, { ...ana, participation_id: "other", full_name: "Luis Mata", business_days_in_stage: 2 }], candidates_total: 2 }));
  expect(screen.getByRole("heading", { name: "Quiénes llegaron" })).toBeInTheDocument();
  expect([screen.getByText("Revisa su perfil"), screen.getByText("Llegó hoy")]).toHaveLength(2);
  expect(screen.queryByRole("button", { name: "Mover a…" })).toBeNull();
  await userEvent.click(button("Hecho"));
  expect(finish.mock.calls[0][1]).toEqual(["person", "other"]);
  expect(screen.getByText("Quedó hecho")).toBeInTheDocument();
});
it("also lets the only one who arrived be called and moved from here", async () => {
  await show(arrivedItem({ stage: here, candidates: [ana] }));
  expect(button("Mover a…")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /^Escribir un correo a Ana/ })).toBeInTheDocument();
});
