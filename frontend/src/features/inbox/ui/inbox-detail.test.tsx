// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { submission } from "@/features/client-submissions/testing";
import type { Submission } from "@/features/client-submissions/model";
import { boardFixture, detailFixture } from "@/features/pipeline-movement/board-fixture";
import type { InboxItem } from "../model";
import { inboxItem } from "../testing";

const board = vi.hoisted(() => vi.fn()), overview = vi.hoisted(() => vi.fn()), messages = vi.hoisted(() => vi.fn()), send = vi.hoisted(() => vi.fn()), discard = vi.hoisted(() => vi.fn()), person = vi.hoisted(() => vi.fn()), contacts = vi.hoisted(() => vi.fn());
vi.mock("@/features/pipeline-movement/actions", () => ({ loadBoardAction: board, loadParticipationAction: person, loadHistoryAction: vi.fn(), moveParticipationAction: vi.fn(), discardParticipationAction: discard, recoverParticipationAction: vi.fn(), setParticipationSubstateAction: vi.fn() }));
vi.mock("@/features/client-submissions/actions", () => ({ loadOverviewAction: overview, loadMessagesAction: messages, sendMessageAction: send, withdrawAction: vi.fn(), undoAdvanceAction: vi.fn() }));
vi.mock("@/features/clients/actions", () => ({ loadContactsAction: contacts }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: vi.fn(), dismissActionResult: vi.fn() }));
vi.mock("@/features/pipeline-movement/use-board-column-order", () => ({ useBoardColumnOrder: (_id: string, board: unknown) => ({ board, busy: false }) }));
vi.mock("@/features/jobs/drafts/pipeline/delivery-actions", () => ({ loadDeliveryStatusAction: vi.fn(async () => ({ ok: false })) }));
vi.mock("@/features/client-submissions/ui/send-host", () => ({ SendHost: () => null }));
vi.mock("@/features/pipeline-movement/candidate-sheet", () => ({ CandidateSheet: ({ item }: { item: { candidate: { full_name: string } } }) => <div role="dialog" aria-label={`Ficha de ${item.candidate.full_name}`} /> }));
vi.mock("@/features/pipeline-movement/candidate-menu", () => ({ CandidateMenu: ({ full }: { full?: boolean }) => <button>{full ? "Mover a…" : "Acciones"}</button> }));
vi.mock("@/features/psychometrics/sheet/state", () => ({ InvitationsProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/features/vacancy-checklist/board/state", () => ({ ChecklistProvider: ({ children }: { children: React.ReactNode }) => children, useBoardChecklist: () => null }));
import { InboxDetail } from "./inbox-detail";

const AT = "2026-10-20T12:00:00Z";
const who = { participation_id: "person", full_name: "Ana Pérez", submission_id: "s1", business_days_in_stage: 8 };
const item = (over: Partial<InboxItem> = {}) => inboxItem({ at: AT, candidates: [who], stage: { id: "new", name: "Entrada" }, ...over });
const sent = (over: Partial<Submission> = {}) => submission({ id: "s1", participation_id: "person", candidate_name: "Ana Pérez", ...over });
const solved = vi.fn(), next = vi.fn();
async function show(shown: InboxItem, submissions: Submission[], following: InboxItem | null = item({ id: "question:22222222-2222-4222-8222-222222222222" })) {
  overview.mockResolvedValue({ ok: true, data: { items: submissions, client: null, sending_enabled: true } });
  await act(async () => { render(<InboxDetail item={shown} busy={false} next={following} onBack={vi.fn()} onNext={next} onSolved={solved} onSnooze={vi.fn()} onBringBack={vi.fn()} />); });
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  board.mockResolvedValue({ ok: true, data: boardFixture() });
  person.mockResolvedValue({ ok: true, data: detailFixture() });
  contacts.mockResolvedValue({ ok: true, data: [{ id: item().contacts[0].contact_id, full_name: "Laura Méndez", email: "laura@cliente.mx", phone: "81 1234 5678", can_decide: true, disabled_at: null }] });
  messages.mockResolvedValue({ ok: true, data: [{ id: "m1", author_kind: "client_contact", author_name: "Laura Méndez", body: "¿Puede viajar?", created_at: AT }] });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("answers a question in place, says it is solved and offers the next one", async () => {
  send.mockResolvedValue({ ok: true, data: { id: "m2", author_kind: "recruiter", author_name: "Daniela Ríos", body: "Sí puede.", created_at: AT } });
  await show(item(), [sent({ has_unanswered_messages: true })]);
  expect(screen.getByText("¿Puede viajar?")).toBeInTheDocument();
  expect(solved).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Sí puede." } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Enviar" })); });
  expect(solved).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: "Posponer" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Siguiente pendiente" }));
  expect(next).toHaveBeenCalled();
});

it("says that somebody else solved it, without anybody touching it", async () => {
  await show(item(), [sent()], null);
  expect(solved).toHaveBeenCalledTimes(1);
  expect(screen.getByText("No te falta nada más")).toBeInTheDocument();
});

it("asks to decide about whoever the client declined, and not to write", async () => {
  await show(item({ kind: "declined" }), [sent({ status: "rejected", decided_at: AT, effective_at: AT, outcome: { moved: false, reason: "rejected" } })]);
  expect(screen.getByRole("button", { name: "Descartar" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Mover a…" })).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).toBeNull();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Descartar" })); });
  expect(screen.getByRole("alertdialog", { name: "¿Descartar a Ana Pérez?" })).toBeInTheDocument();
});

it("says how to reach whoever has not answered, and lists everybody of the send", async () => {
  const more = { ...who, participation_id: "other", full_name: "Jorge Medina", submission_id: "s2" };
  await show(item({ kind: "overdue", candidates: [who, more], candidates_total: 60 }), [sent()]);
  expect(screen.getByRole("link", { name: "Llamar a Laura Méndez" })).toHaveAttribute("href", "tel:8112345678");
  expect(screen.getByRole("link", { name: "Escribir un correo a Laura Méndez" })).toHaveAttribute("href", "mailto:laura%40cliente.mx");
  expect(screen.getByText(/Aquí están los 2 que más llevan esperando, de 60/)).toBeInTheDocument();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ana Pérez" })); });
  expect(screen.getByRole("dialog", { name: "Ficha de Ana Pérez" })).toBeInTheDocument();
});

it("gives what helps to decide about somebody stalled", async () => {
  await show(item({ kind: "stalled", contacts: [], candidates: [{ ...who, submission_id: null }] }), []);
  expect(screen.getByText(/Está en Entrada desde el/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Escribir un correo a Ana Pérez" })).toBeInTheDocument();
  expect(solved).not.toHaveBeenCalled();
});

it("keeps what it knows when the vacancy could not be read, and tries again", async () => {
  board.mockResolvedValueOnce({ ok: false, reason: "no_response", reference: {} });
  await show(item(), [sent({ has_unanswered_messages: true })]);
  expect(screen.getByRole("heading", { name: "Laura pregunta por Ana" })).toBeInTheDocument();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Reintentar" })); });
  expect(await screen.findByText("¿Puede viajar?")).toBeInTheDocument();
});
