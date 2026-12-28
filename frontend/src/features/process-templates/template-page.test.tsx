import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { told } from "@/components/feedback/testing";
import { SizeOverrideContext } from "./map/use-container-size";
import { TemplatePage } from "./template-page";
import { template } from "./testing";

const actions = vi.hoisted(() => ({ loadTemplatesAction: vi.fn(), changeTemplateAction: vi.fn() }));
vi.mock("./actions", () => actions);
vi.mock("@/components/feedback/notify", () => import("@/components/feedback/testing"));
vi.mock("@/features/vacancy-checklist/editor/criterion-dialog", () => ({ CriterionFields: () => null }));

const mine = template(1, { name: "Volumen", version: 4 }), list = (one = mine) => ({ ok: true, data: { items: [one], recommended_id: null, can_edit: true } });
const show = (id = mine.id) => render(<SizeOverrideContext.Provider value={{ width: 1140, height: 760 }}><TemplatePage id={id} /></SizeOverrideContext.Provider>);
const failed = (code: string) => ({ ok: false, code, reference: {} });
const name = () => screen.findByRole("textbox", { name: "Nombre de la plantilla" });
const save = () => screen.getByRole("button", { name: "Guardar" });

beforeEach(() => { vi.resetAllMocks(); actions.loadTemplatesAction.mockResolvedValue(list()); vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("saves with the version it has, and the next time with the new one", async () => {
  show();
  const user = userEvent.setup(), field = await name();
  actions.changeTemplateAction.mockResolvedValueOnce({ ok: true, data: { ...mine, name: "Volumen 2", version: 5 } }).mockResolvedValueOnce({ ok: true, data: { ...mine, name: "Volumen 23", version: 6 } });
  await user.type(field, " 2"); await user.click(save());
  await waitFor(() => expect(told.success).toHaveBeenCalledWith(expect.objectContaining({ title: "Guardaste «Volumen 2»" })));
  await user.type(field, "3"); await user.click(save());
  await waitFor(() => expect(actions.changeTemplateAction).toHaveBeenCalledTimes(2));
  expect(actions.changeTemplateAction.mock.calls.map(([id, version, title]) => [id, version, title])).toEqual([[mine.id, 4, "Volumen 2"], [mine.id, 5, "Volumen 23"]]);
});

it("says beside the name that it is taken, until it changes", async () => {
  show();
  const user = userEvent.setup(), field = await name();
  actions.changeTemplateAction.mockResolvedValue(failed("process_template_name_taken"));
  await user.type(field, " 2"); await user.click(save());
  await waitFor(() => expect(field).toHaveAccessibleDescription("Ya tienes una plantilla con ese nombre."));
  await waitFor(() => expect(field).toHaveFocus());
  await user.type(field, "3");
  expect(screen.queryByText("Ya tienes una plantilla con ese nombre.")).toBeNull();
});

it("asks whose stays when somebody else saved it meanwhile", async () => {
  show();
  const user = userEvent.setup(), field = await name();
  actions.loadTemplatesAction.mockResolvedValue(list({ ...mine, version: 9 }));
  actions.changeTemplateAction.mockResolvedValueOnce(failed("process_template_changed"));
  await user.type(field, " 2"); await user.click(save());
  await user.click(within(await screen.findByRole("alertdialog", { name: "Alguien más guardó esta plantilla" })).getByRole("button", { name: "Todavía no" }));
  await waitFor(() => expect(save()).toBeEnabled());
  expect([(field as HTMLInputElement).value, actions.changeTemplateAction.mock.calls.length]).toEqual(["Volumen 2", 1]);
  actions.changeTemplateAction.mockResolvedValueOnce(failed("process_template_changed")).mockResolvedValueOnce({ ok: true, data: { ...mine, name: "Volumen 2", version: 10 } });
  await user.click(save());
  await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Guardar la mía" }));
  await waitFor(() => expect(told.success).toHaveBeenCalled());
  expect(actions.changeTemplateAction.mock.lastCall?.[1]).toBe(9);
});

it("keeps what is written without connection", async () => {
  show();
  const user = userEvent.setup(), field = await name();
  actions.changeTemplateAction.mockRejectedValue(new Error("offline"));
  await user.type(field, " 2"); await user.click(save());
  await waitFor(() => expect(told.error).toHaveBeenCalledWith(expect.objectContaining({ description: "No tuvimos respuesta. Revisa tu conexión y vuelve a intentarlo. Lo que escribiste sigue aquí." })));
  expect(field).toHaveValue("Volumen 2");
  expect(save()).toBeEnabled();
});

it("says when it is not there any more, or could not be opened", async () => {
  show("aaaaaaaa-0000-4000-8000-000000000099");
  expect(await screen.findByText("Esta plantilla ya no está")).toBeInTheDocument();
  cleanup();
  actions.loadTemplatesAction.mockResolvedValue(failed("uncertain"));
  show();
  expect(await screen.findByText("No pudimos abrir la plantilla")).toBeInTheDocument();
});
