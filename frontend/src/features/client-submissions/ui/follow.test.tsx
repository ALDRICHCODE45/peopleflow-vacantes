import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boardFixture } from "@/features/pipeline-movement/board-fixture";
import type { Submission } from "../model";
import { submission } from "../testing";

const actions = vi.hoisted(() => ({ loadOverviewAction: vi.fn(), undoAdvanceAction: vi.fn(), loadMessagesAction: vi.fn(), sendMessageAction: vi.fn(), withdrawAction: vi.fn() }));
vi.mock("../actions", () => actions);
const notify = vi.hoisted(() => vi.fn());
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: notify }));

import { SubmissionsProvider } from "../state";
import { ClientStatus, SeenByClient, SendSelection, SendToolbarButton } from "./board-pieces";
import { ClientTab } from "./client-tab";
import { SendHost } from "./send-host";

const board = boardFixture();
const [, waiting, next] = board.stages;
const item = { ...board.participations[0], stage_id: waiting.id, discard: null };
const mine = (over: Partial<Submission> = {}) => submission({ participation_id: item.id, candidate_name: item.candidate.full_name, ...over });
const approved = (over: Partial<Submission> = {}) => mine({ status: "approved", decided_by_name: "Laura Méndez", decided_at: "2027-01-05T16:42:00Z", effective_at: "2027-01-05T16:52:00Z", ...over });
const advanced = { moved: true, from_stage_id: waiting.id, to_stage_id: next.id };
const onMoved = vi.fn();
const overview = (items: Submission[], enabled = true) => ({ ok: true, data: { items, client: { id: item.id, kind: "client", name: "Cerro Alto" }, sending_enabled: enabled } });
const show = (items: Submission[], ui: React.ReactNode, enabled = true) => {
  actions.loadOverviewAction.mockResolvedValue(overview(items, enabled));
  return render(<SubmissionsProvider vacancyId="v">{ui}</SubmissionsProvider>);
};

beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal("PointerEvent", MouseEvent); actions.loadMessagesAction.mockResolvedValue({ ok: true, data: [] }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("the card", () => {
  it.each([
    ["sent", mine(), /Enviado a Laura/], ["undelivered", mine({ recipients: [{ ...mine().recipients[0], undelivered: true }] }), /A Laura no le llegó el correo/], ["seen", mine({ recipients: [{ ...mine().recipients[0], first_viewed_at: "2027-01-05T16:00:00Z" }], first_viewed_at: "2027-01-05T16:00:00Z" }), /Laura lo abrió/],
    ["rejected", mine({ status: "rejected", decided_by_name: "Laura Méndez", decided_at: "2027-01-05T16:42:00Z", decision_reason_code: "wrong_profile" }), /Laura prefiere no avanzar/],
    ["interested", approved({ outcome: { moved: false, reason: "manual" } }), /^Le interesa a Laura$/],
  ])("says where the ball is: %s", async (_, value, text) => {
    const { container } = show([value], <ClientStatus item={item} board={board} />);
    await waitFor(() => expect(container.querySelector("[data-client-status]")?.textContent).toMatch(text));
  });

  it("undoes an advance, and asks the board to read itself again", async () => {
    const user = userEvent.setup();
    const moved = { ...item, stage_id: next.id };
    actions.undoAdvanceAction.mockResolvedValue({ ok: true, data: approved({ outcome: { moved: false, reason: "undone", from_stage_id: next.id, to_stage_id: waiting.id } }) });
    show([approved({ outcome: advanced })], <><ClientStatus item={moved} board={board} /><SendHost vacancyId="v" title="Logística" board={{ ...board, participations: [moved] }} onMoved={onMoved} /></>);
    expect(await screen.findByText("Avanzó solo")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Deshacer el avance/ }));
    await waitFor(() => expect(onMoved).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("button", { name: /Deshacer/ })).toBeNull();
  });

  it("says that the client already saw who went back, with what they said, and undoes it", async () => {
    const user = userEvent.setup(), first = board.stages[0];
    const back = { ...item, stage_id: first.id, seen_by_client: true }, rejected = (outcome: Submission["outcome"]) => mine({ status: "rejected", decided_by_name: "Laura Méndez", decided_at: "2027-01-05T16:42:00Z", effective_at: "2027-01-05T16:52:00Z", decision_reason_code: "wrong_profile", outcome });
    actions.undoAdvanceAction.mockResolvedValue({ ok: true, data: rejected({ moved: false, reason: "undone", from_stage_id: first.id, to_stage_id: waiting.id }) });
    show([rejected({ moved: true, reason: "rejected", from_stage_id: waiting.id, to_stage_id: first.id })], <SeenByClient item={back} board={board} />);
    expect(screen.getByText("Ya lo vio el cliente")).toBeInTheDocument();
    expect(await screen.findByText("Regresó solo")).toBeInTheDocument();
    expect(screen.getByText(/Laura prefiere no avanzar\. El perfil no es lo que busca/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Deshacer el regreso/ }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: expect.stringMatching(/volvió a donde estaba$/) })));
    expect(screen.queryByRole("button", { name: /Deshacer/ })).toBeNull();
  });

  it("marks nobody else, nor whoever is out", () => {
    const { container } = show([], <><SeenByClient item={item} board={board} /><SeenByClient item={{ ...item, seen_by_client: true, discard: { discarded_at: "2027-01-05T16:42:00Z" } as never }} board={board} /></>);
    expect(container.querySelector("[data-seen-by-client]")).toBeNull();
  });

  it("does not offer to undo once somebody moved them on", async () => {
    show([approved({ outcome: advanced })], <ClientStatus item={{ ...item, stage_id: board.stages[0].id }} board={board} />);
    await screen.findByText(/Le interesa a Laura/);
    expect(screen.queryByText("Avanzó solo")).toBeNull();
    expect(screen.queryByRole("button", { name: /Deshacer/ })).toBeNull();
  });

  it("reads the board again, once, when an approval moved a card that was open", async () => {
    show([approved({ outcome: advanced })], <SendHost vacancyId="v" title="Logística" board={{ ...board, participations: [item] }} onMoved={onMoved} />);
    await waitFor(() => expect(onMoved).toHaveBeenCalledTimes(1));
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(actions.loadOverviewAction).toHaveBeenCalledTimes(2));
    expect(onMoved).toHaveBeenCalledTimes(1);
  });
});

describe("while sending is off", () => {
  it("offers nothing on the board", async () => {
    const { container } = show([], <><SendToolbarButton /><SendSelection item={item} board={board} /></>, false);
    await waitFor(() => expect(actions.loadOverviewAction).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the story with the client", () => {
  const tab = (locked = false) => <ClientTab vacancyId="v" item={item} board={board} locked={locked} />;

  it("tells it in order and keeps an answer that could not be sent", async () => {
    const user = userEvent.setup();
    actions.loadMessagesAction.mockResolvedValue({ ok: true, data: [{ id: item.id, author_kind: "client_contact", author_name: "Laura Méndez", body: "¿Puede viajar?", created_at: "2027-01-05T16:40:00Z" }] });
    show([approved({ availability_days: ["2027-01-07"], client_note: "Por la mañana" })], tab());
    await screen.findByText("¿Puede viajar?");
    const steps = within(screen.getByRole("list")).getAllByRole("listitem").map(step => step.textContent);
    expect(steps.map(step => step?.match(/lo envió|pregunta|Le interesa/)?.[0])).toEqual(["lo envió", "pregunta", "Le interesa"]);
    expect(steps[2]).toMatch(/Puede entrevistar: jue 7 ene\..*Por la mañana/);
    actions.sendMessageAction.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const field = screen.getByRole("textbox", { name: "Escríbele a Laura" });
    await user.type(field, "Sí, puede");
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(await screen.findByText(/Tu mensaje sigue aquí/)).toBeInTheDocument();
    expect(field).toHaveValue("Sí, puede");
  });

  it("with a foot for the reply it is a conversation: who wrote each thing, by their name", async () => {
    actions.loadMessagesAction.mockResolvedValue({ ok: true, data: [{ id: "m", author_kind: "recruiter", author_name: "Daniela Ríos", body: "Sí puede viajar", created_at: "2027-01-05T16:30:00Z" }] });
    show([mine({ status: "rejected", decided_by_name: "Laura Méndez", decided_at: "2027-01-05T16:42:00Z", decision_reason_code: "wrong_profile", decision_comment: "Busco a alguien de ventas" })], <ClientTab vacancyId="v" item={item} board={board} locked={false} foot={document.body.appendChild(document.createElement("div"))} />);
    const ours = (await screen.findByText("Sí puede viajar")).closest("li")!, theirs = screen.getByText("Busco a alguien de ventas").closest("li")!;
    expect(within(ours).getByText("Daniela Ríos")).toBeInTheDocument();
    expect(within(theirs).getByText("Laura Méndez")).toBeInTheDocument();
    expect(screen.getAllByText("Busco a alguien de ventas")).toHaveLength(1);
    expect(screen.getByText("Laura prefiere no avanzar").closest("li")).not.toBe(theirs);
  });

  it("asks before taking somebody back, and says what changes", async () => {
    const user = userEvent.setup();
    actions.withdrawAction.mockResolvedValue({ ok: true, data: mine({ status: "withdrawn" }) });
    show([mine()], tab());
    await user.click(await screen.findByRole("button", { name: "Retirar el envío" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Laura deja de ver sus datos en este momento");
    expect(actions.withdrawAction).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Retirar" }));
    expect(await screen.findByText("Se retiró el envío")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Volver a enviar" })).toBeInTheDocument();
  });

  it("only reads on a finished vacancy", async () => {
    show([mine()], tab(true));
    await screen.findByText(/lo envió a Laura/);
    expect(screen.queryByRole("button", { name: /Retirar|Enviar/ })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
