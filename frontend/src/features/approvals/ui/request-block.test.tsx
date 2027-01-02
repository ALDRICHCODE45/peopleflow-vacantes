// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { boardFixture } from "@/features/pipeline-movement/board-fixture";
import type { Participation } from "@/features/pipeline-movement/model";

const { ask, sendReply, loadDetail } = vi.hoisted(() => ({ ask: vi.fn(), sendReply: vi.fn(), loadDetail: vi.fn() }));
vi.mock("../actions", () => ({ askApprovalAction: ask, sendParticipationMessageAction: sendReply }));
vi.mock("@/features/pipeline-movement/actions", () => ({ loadParticipationAction: loadDetail }));
import { RequestBlock } from "./request-block";

const AT = "2027-01-06T18:00:00Z", changed = vi.fn();
const approval = (over: object = {}) => ({ id: "a", status: "waiting", answerer_name: "Olga Duarte", note: null, asked_at: AT, due_at: AT, late: false, settled: false, answered_by_name: null, reason_code: null, comment: null, ...over }) as NonNullable<Participation["approval"]>;
function show(over: Partial<Participation> = {}, asks = true, locked = false) {
  const board = boardFixture(), item = { ...board.participations[0], ...over };
  return render(<RequestBlock vacancyId="v" item={item} board={{ ...board, approval_stage_ids: asks ? [item.stage_id] : undefined }} locked={locked} onChanged={changed} />);
}
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const person = (over: object) => ({ ok: true, data: { approval: approval(over) } });
beforeEach(() => { loadDetail.mockResolvedValue(person({})); });
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("is not there where nobody is asked", () => {
  expect(show({}, false).container).toBeEmptyDOMElement();
});

it("says who brought them back and why, with nothing to press", () => {
  show({ team_declined: { approval_id: "a", by_name: "Olga Duarte", reason_code: "other", comment: "Vive lejos" } }, false);
  expect(screen.getByText("Olga dijo que no avanza")).toBeVisible();
  expect(screen.getByText("Otro motivo. «Vive lejos»")).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
});

it("asks by hand for whoever was already there, with a note or without it", async () => {
  ask.mockResolvedValueOnce({ ok: false, code: "uncertain", reference: {} }).mockResolvedValue({ ok: true, data: { id: "a" } });
  show();
  await userEvent.type(screen.getByLabelText("Notas del reclutador"), " Habla inglés ");
  await press("Pedir el visto bueno");
  // What was written stays when it does not arrive.
  expect(screen.getByLabelText("Notas del reclutador")).toHaveValue(" Habla inglés ");
  expect(changed).not.toHaveBeenCalled();
  await press("Pedir el visto bueno");
  expect(ask).toHaveBeenLastCalledWith("v", "person", "Habla inglés");
  expect(changed).toHaveBeenCalledTimes(1);
});

it("says who has it and until when, and the note may change", async () => {
  ask.mockResolvedValue({ ok: true, data: { id: "a" } });
  show({ approval: approval({ note: "Habla inglés" }) });
  expect(screen.getByText("Espera el visto bueno de Olga")).toBeVisible();
  expect(screen.getByText(/Tiene hasta el miércoles 6 de enero/)).toBeVisible();
  await press("Cambiar tu nota");
  await userEvent.type(screen.getByLabelText("Notas del reclutador, para Olga"), " y viaja");
  await press("Guardar nota");
  expect(ask).toHaveBeenCalledWith("v", "person", "Habla inglés y viaja");
});

it.each([
  [{ late: true }, "Espera el visto bueno de Olga", "Ya se pasó de tiempo. También le aparece al dueño."],
  [{ answerer_name: null }, "Espera el visto bueno de los dueños", /Tiene/],
  [{ status: "approved", answered_by_name: "Olga Duarte" }, "Olga dio el visto bueno", "Pasa solo en unos segundos."],
  [{ status: "approved", settled: true, answered_by_name: "Olga Duarte" }, "Olga dio el visto bueno", "Te toca moverlo."],
  [{ status: "rejected", settled: true, answered_by_name: "Olga Duarte", reason_code: "other", comment: "Vive lejos" }, "Olga dijo que no avanza", "Otro motivo. «Vive lejos»"],
])("says how it goes: %o", (over, title, detail) => {
  show({ approval: approval(over) });
  expect(screen.getByText(title)).toBeVisible();
  expect(screen.getByText(detail)).toBeVisible();
});

it("may be asked again after an answer, and nothing changes in a finished vacancy", async () => {
  show({ approval: approval({ status: "rejected", settled: true, answered_by_name: "Olga Duarte" }) });
  await press("Volver a pedirlo");
  expect(screen.getByRole("button", { name: "Pedir el visto bueno" })).toBeVisible();
  cleanup();
  show({ approval: approval() }, true, true);
  expect(screen.queryByRole("button")).toBeNull();
});

const msg = (id: string, side: "approver" | "recruiter", body: string) => ({ id, side, author_name: side === "approver" ? "Olga Duarte" : "Rafa Ortega", body, created_at: AT });

it("shows the question and reply form when a question has no reply", () => {
  show({ approval: approval({ question: true, messages: [msg("m1", "approver", "¿Puede viajar?")] }) });
  expect(screen.getByText("Olga pregunta por Ana")).toBeVisible();
  expect(screen.getByText("«¿Puede viajar?»")).toBeVisible();
  expect(screen.getByLabelText("Tu respuesta")).toBeVisible();
  expect(screen.getByRole("button", { name: "Responder" })).toBeVisible();
});

it("reads what was written before and replies below", () => {
  show({ approval: approval({ question: true, messages: [msg("m1", "approver", "Primera"), msg("m2", "recruiter", "Respuesta"), msg("m3", "approver", "Segunda")] }) });
  expect(screen.getAllByRole("listitem").map(one => one.lastChild!.lastChild!.textContent)).toEqual(["Primera", "Respuesta", "Segunda"]);
  // Said once, not twice.
  expect(screen.queryByText("«Segunda»")).toBeNull();
  expect(screen.getByLabelText("Tu respuesta")).toBeVisible();
});

it("asks for the question when only the board is known, says so while it comes, and lets try again", async () => {
  loadDetail.mockResolvedValueOnce({ ok: false }).mockResolvedValue(person({ question: true, messages: [{ ...msg("m1", "approver", "¿Puede viajar?"), author_name: "Diana Dueña" }] }));
  show({ approval: approval({ question: true }) });
  expect(screen.getByText("Olga pregunta por Ana")).toBeVisible();
  expect(screen.getByText("Un momento…")).toBeVisible();
  expect(await screen.findByText("No pudimos leer la pregunta.")).toBeVisible();
  await press("Reintentar");
  expect(await screen.findByText("«¿Puede viajar?»")).toBeVisible();
  // It was an owner who asked, not the one who was chosen.
  expect(screen.getByText("Diana pregunta por Ana")).toBeVisible();
});

it("keeps the reply, and says why, when it was answered meanwhile", async () => {
  sendReply.mockResolvedValue({ ok: false, code: "approval_already_answered", reference: {}, data: { answered_by_name: "Olga Duarte", decision: "rejected" } });
  show({ approval: approval({ question: true, messages: [msg("m1", "approver", "¿Viaja?")] }) });
  await userEvent.type(screen.getByLabelText("Tu respuesta"), "Sí");
  await press("Responder");
  expect(screen.getByText("Olga Duarte contestó antes: no avanza.")).toBeVisible();
  expect(screen.getByLabelText("Tu respuesta")).toHaveValue("Sí");
  expect(changed).not.toHaveBeenCalled();
});

it("sends a reply and calls onChanged and onReplied", async () => {
  sendReply.mockResolvedValue({ ok: true, data: null });
  const replied = vi.fn();
  const board = boardFixture();
  const item = { ...board.participations[0], approval: approval({ question: true, messages: [msg("m1", "approver", "¿Viaja?")] }) };
  render(<RequestBlock vacancyId="v" item={item} board={{ ...board, approval_stage_ids: [item.stage_id] }} locked={false} onChanged={changed} onReplied={replied} />);
  await userEvent.type(screen.getByLabelText("Tu respuesta"), "Sí, sin problema");
  await userEvent.click(screen.getByRole("button", { name: "Responder" }));
  expect(sendReply).toHaveBeenCalledWith("v", "person", expect.any(String), "Sí, sin problema");
  expect(changed).toHaveBeenCalled();
  expect(replied).toHaveBeenCalled();
});

it.each([["while it waits", {}], ["after the answer", { status: "approved", settled: true, answered_by_name: "Olga Duarte" }]])("keeps what they wrote to be read: %s", async (_, over) => {
  loadDetail.mockResolvedValue(person({ messages: [msg("m1", "approver", "¿Viaja?"), msg("m2", "recruiter", "Claro")] }));
  show({ approval: approval(over) });
  const summary = await screen.findByText("Lo que se preguntaron");
  expect(screen.getByText("Claro")).not.toBeVisible();
  await userEvent.click(summary);
  expect(screen.getByText("Claro")).toBeVisible();
  expect(screen.queryByLabelText("Tu respuesta")).toBeNull();
});

it("works with an old API that does not send question or messages", async () => {
  show({ approval: approval() });
  await waitFor(() => expect(loadDetail).toHaveBeenCalledOnce());
  expect(screen.getByText("Espera el visto bueno de Olga")).toBeVisible();
  expect(screen.queryByText(/pregunta/)).toBeNull();
});
