// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { afterEach, expect, it, vi } from "vitest";
import { boardFixture } from "@/features/pipeline-movement/board-fixture";
import type { Participation } from "@/features/pipeline-movement/model";

const { ask } = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock("../actions", () => ({ askApprovalAction: ask }));
import { RequestBlock } from "./request-block";

const AT = "2027-01-06T18:00:00Z", changed = vi.fn();
const approval = (over: object = {}) => ({ id: "a", status: "waiting", answerer_name: "Olga Duarte", note: null, asked_at: AT, due_at: AT, late: false, settled: false, answered_by_name: null, reason_code: null, comment: null, ...over }) as NonNullable<Participation["approval"]>;
function show(over: Partial<Participation> = {}, asks = true, locked = false) {
  const board = boardFixture(), item = { ...board.participations[0], ...over };
  return render(<RequestBlock vacancyId="v" item={item} board={{ ...board, approval_stage_ids: asks ? [item.stage_id] : undefined }} locked={locked} onChanged={changed} />);
}
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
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
  await userEvent.type(screen.getByLabelText("Qué le viste"), " Habla inglés ");
  await press("Pedir el visto bueno");
  // What was written stays when it does not arrive.
  expect(screen.getByLabelText("Qué le viste")).toHaveValue(" Habla inglés ");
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
  await userEvent.type(screen.getByLabelText("Qué le viste, para Olga"), " y viaja");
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
