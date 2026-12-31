import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { loadDraftManagementAction, saveDraftManagementAction, type DraftManagementActionResult } from "@/features/jobs/drafts/pipeline/management-actions";
import { notifyActionResult } from "@/components/feedback/notify";
import { CommitmentPage } from "./commitment-page";
import { managementFixture } from "../management-config/test-fixture";
import { deliveryFixture } from "../delivery-config/test-fixture";
import { pipelineFixture } from "../stage-config/test-fixture";
vi.mock("@/features/jobs/drafts/pipeline/management-actions", () => ({ loadDraftManagementAction: vi.fn(), saveDraftManagementAction: vi.fn() }));
vi.mock("@/features/jobs/drafts/pipeline/delivery-actions", () => ({ loadDraftDeliveryAction: vi.fn(), saveDraftDeliveryAction: vi.fn(), previewDraftDeliveryAction: vi.fn(), loadDeliveryStatusAction: vi.fn(), renegotiateDraftCommitmentAction: vi.fn() }));
vi.mock("@/features/jobs/drafts/ui/draft-leave-guard", () => ({ DraftLeaveGuard: () => null }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: vi.fn() }));
// Keep the real Calendar; Base UI popup focus restoration loops in jsdom.
vi.mock("@/components/ui/popover", () => {
  const Context = React.createContext<{ open: boolean; change: (value: boolean) => void }>({ open: false, change: () => {} });
  return {
    Popover: ({ open, onOpenChange, children }: { open: boolean; onOpenChange: (value: boolean) => void; children: React.ReactNode }) => <Context.Provider value={{ open, change: onOpenChange }}>{children}</Context.Provider>,
    PopoverTrigger: ({ render }: { render: React.ReactElement<{ onClick?: () => void }> }) => { const context = React.useContext(Context); return React.cloneElement(render, { onClick: () => context.change(true) }); },
    PopoverContent: ({ children }: { children: React.ReactNode }) => React.useContext(Context).open ? <div role="dialog">{children}</div> : null,
  };
});
const draftId = "123e4567-e89b-42d3-a456-426614174000";
/** There is no bar while everything is saved. */
const nothingLeft = () => screen.queryByRole("region", { name: "Cambios sin guardar" }) === null;
const save = () => screen.getByRole("button", { name: "Guardar" });
const headcount = () => screen.getByRole("textbox", { name: "Plazas a cubrir" });
const dateField = () => screen.getByRole("button", { name: "Fecha de solicitud" });
const targetField = () => screen.getByRole("button", { name: "Fecha objetivo de cierre" });
async function pickTarget(user: ReturnType<typeof userEvent.setup>) {
  await user.click(targetField()); const calendar = document.querySelector('[data-slot="calendar"]')!;
  for (let step = 0; step < 2; step++) await user.click(calendar.querySelector(".rdp-button_next") as HTMLButtonElement);
  const day = calendar.querySelector('button[data-day="15/12/2026"]') as HTMLButtonElement; expect(day).toBeEnabled(); await user.click(day);
}
const edit = (value = "5") => fireEvent.change(headcount(), { target: { value } });
const success = (version = "1", quantity: number | null = 5): DraftManagementActionResult => ({ ok: true, management: { ...managementFixture(), version, hiringHeadcount: quantity }, etag: '"management-next"' });
function mount(management = managementFixture()) { return render(<CommitmentPage delivery={deliveryFixture()} deliveryEtag='"d-0"' stages={pipelineFixture().stages} draftId={draftId} management={management} managementEtag={'"management-0"'} />); }
beforeEach(() => { vi.resetAllMocks(); vi.mocked(saveDraftManagementAction).mockResolvedValue(success()); vi.mocked(loadDraftManagementAction).mockResolvedValue(success()); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it("says what was asked for in sentences, each field with its name and its help, and no bar while there is nothing to save", () => {
  mount(); const card = screen.getByRole("region", { name: "Lo que te pidieron" });
  expect(card).toHaveTextContent("Contratar a"); expect(card).toHaveTextContent("te lo pidieron el"); expect(card).toHaveTextContent("y se espera cerrar el"); expect(card).toHaveTextContent("Hace falta para publicar");
  expect(headcount()).toHaveAttribute("type", "text"); expect(headcount()).toHaveAttribute("inputmode", "numeric");
  expect(headcount()).toHaveAccessibleDescription("Cuántas personas hay que contratar (1 a 999). Es independiente del objetivo de entrega.");
  expect(dateField()).toHaveAccessibleDescription("Cuándo te pidieron cubrir esta vacante. Puede ser hoy o una fecha pasada.");
  expect(targetField()).toHaveAccessibleDescription(/^Opcional\. Métricas la usa/);
  expect(nothingLeft()).toBe(true); expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
it("uses server today even when the browser differs, allows past weekends, disables future and caps navigation", async () => {
  vi.spyOn(Date, "now").mockReturnValue(new Date("2030-01-01T12:00:00Z").getTime());
  const user = userEvent.setup(); mount(); await user.click(dateField());
  const calendar = document.querySelector('[data-slot="calendar"]')!; expect(calendar).toHaveClass("[--cell-size:--spacing(10)]");
  const day = (value: string) => calendar.querySelector(`button[data-day="${value}"]`) as HTMLButtonElement;
  expect(day("15/10/2026")).toBeEnabled(); expect(day("11/10/2026")).toBeEnabled(); expect(day("16/10/2026")).toBeEnabled(); expect(day("17/10/2026")).toBeDisabled();
  expect(day("16/10/2026").closest("td")).toHaveClass("rdp-today");
  expect(calendar.querySelector(".rdp-button_next")).toHaveAttribute("aria-disabled", "true");
  await user.click(day("16/10/2026")); expect(dateField()).toHaveTextContent("16 de octubre de 2026"); fireEvent.click(save());
  await waitFor(() => expect(saveDraftManagementAction).toHaveBeenCalledExactlyOnceWith({ draftId, ifMatch: '"management-0"', body: { requestDate: "2026-10-16", hiringHeadcount: null } }));
});
it("displays a stored future date, but opens at the server's month", async () => {
  mount({ ...managementFixture(), requestDate: "2028-01-01" }); expect(dateField()).toHaveTextContent("1 de enero de 2028");
  fireEvent.click(dateField()); // Month/year dropdowns (captionLayout="dropdown"): the opened month is read from their values.
  expect(document.querySelector<HTMLSelectElement>('[data-slot="calendar"] select.rdp-months_dropdown')?.value).toBe("9");
  expect(document.querySelector<HTMLSelectElement>('[data-slot="calendar"] select.rdp-years_dropdown')?.value).toBe("2026");
  edit(); fireEvent.click(save()); await waitFor(() => expect(saveDraftManagementAction).toHaveBeenCalledWith(expect.objectContaining({ body: { requestDate: "2028-01-01", hiringHeadcount: 5 } })));
});
it("can clear a date and discard raw edits", async () => {
  mount({ ...managementFixture(), requestDate: "2026-10-10" }); fireEvent.click(screen.getByRole("button", { name: "Quitar fecha" })); edit("abc");
  fireEvent.click(screen.getByRole("button", { name: "Descartar" })); expect(headcount()).toHaveValue(""); expect(dateField()).toHaveTextContent("10 de octubre de 2026"); expect(nothingLeft()).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Quitar fecha" })); fireEvent.click(save()); await waitFor(() => expect(saveDraftManagementAction).toHaveBeenCalledWith(expect.objectContaining({ body: { requestDate: null, hiringHeadcount: null } })));
});
it.each([["abc", "Escribe un número entero."], ["1.5", "Escribe un número entero."], ["0", "Usa un número entre 1 y 999."], ["1000", "Usa un número entre 1 y 999."]])("validates raw %s inline and focuses the invalid field", (value, message) => {
  mount(); edit(value); fireEvent.blur(headcount()); expect(screen.getByText(message)).toHaveAttribute("data-slot", "field-error"); expect(headcount()).toHaveAttribute("aria-invalid", "true"); expect(headcount()).toHaveAccessibleDescription(expect.stringContaining(message)); fireEvent.click(save()); expect(saveDraftManagementAction).not.toHaveBeenCalled(); expect(headcount()).toHaveFocus();
});
it("uses the server's headcount limit in help and validation", () => {
  mount({ ...managementFixture(), limits: { maxHiringHeadcount: 2 } }); edit("3"); fireEvent.click(save()); expect(screen.getByText("Usa un número entre 1 y 2.")).toBeVisible(); expect(headcount()).toHaveAccessibleDescription(expect.stringContaining("(1 a 2)"));
});
it("sends exact body with ETag, adopts next ETag and never marks subsequent edits saved", async () => {
  mount(); edit(); fireEvent.click(save()); await screen.findByText("Guardado"); expect(notifyActionResult).toHaveBeenCalledWith(expect.objectContaining({ key: "management-save", type: "success", title: "Solicitud guardada" })); expect(nothingLeft()).toBe(true);
  edit("6"); expect(screen.queryByText("Guardado")).not.toBeInTheDocument(); expect(screen.getByRole("region", { name: "Cambios sin guardar" })).toHaveTextContent("1 cambio sin guardar"); fireEvent.click(save()); await waitFor(() => expect(saveDraftManagementAction).toHaveBeenCalledTimes(2)); expect(vi.mocked(saveDraftManagementAction).mock.calls[1][0]).toEqual({ draftId, ifMatch: '"management-next"', body: { requestDate: null, hiringHeadcount: 6 } });
});
it("emits info on a server no-op", async () => { vi.mocked(saveDraftManagementAction).mockResolvedValue(success("0")); mount(); edit(); fireEvent.click(save()); await waitFor(() => expect(notifyActionResult).toHaveBeenCalledWith(expect.objectContaining({ type: "info", title: "No había cambios que guardar" }))); });
it("keeps conflicting edits until an explicit version reload", async () => {
  vi.mocked(saveDraftManagementAction).mockResolvedValue({ ok: false, reason: "version_conflict", reference: { status: 412, code: "version_conflict" } }); vi.mocked(loadDraftManagementAction).mockResolvedValue(success("2", 7));
  mount(); edit(); fireEvent.click(save()); const reload = await screen.findByRole("button", { name: "Cargar versión actual" }); expect(headcount()).toHaveValue("5"); expect(loadDraftManagementAction).not.toHaveBeenCalled(); fireEvent.click(reload); await waitFor(() => expect(headcount()).toHaveValue("7")); expect(nothingLeft()).toBe(true);
});
it.each(["saved", "not_saved", "conflict"] as const)("reconciles uncertain %s without replaying PUT", async outcome => {
  vi.mocked(saveDraftManagementAction).mockResolvedValue({ ok: false, reason: "no_response", reference: {} }); vi.mocked(loadDraftManagementAction).mockResolvedValue(outcome === "saved" ? success() : outcome === "not_saved" ? success("0", null) : success("2", 7));
  mount(); edit(); fireEvent.click(save()); const check = await screen.findByRole("button", { name: "Comprobar" }); expect(headcount()).toHaveValue("5"); expect(loadDraftManagementAction).not.toHaveBeenCalled(); fireEvent.click(check);
  if (outcome === "saved") await waitFor(() => expect(nothingLeft()).toBe(true));
  else if (outcome === "not_saved") { await screen.findByText("No se guardó. Puedes guardar de nuevo; es seguro."); expect(headcount()).toHaveValue("5"); }
  else { await screen.findByRole("button", { name: "Cargar versión actual" }); expect(headcount()).toHaveValue("5"); }
  expect(saveDraftManagementAction).toHaveBeenCalledTimes(1);
});
it("retains edits and recovery if reconciliation GET fails", async () => {
  vi.mocked(saveDraftManagementAction).mockResolvedValue({ ok: false, reason: "server_error", reference: { status: 500 } }); vi.mocked(loadDraftManagementAction).mockRejectedValue(new Error("unsafe")); mount(); edit(); fireEvent.click(save()); fireEvent.click(await screen.findByRole("button", { name: "Comprobar" })); await waitFor(() => expect(loadDraftManagementAction).toHaveBeenCalledTimes(1)); expect(headcount()).toHaveValue("5"); expect(screen.getByRole("button", { name: "Comprobar" })).toBeEnabled();
});
it("keeps published vacancy edits and reports missing labels without retry", async () => {
  vi.mocked(saveDraftManagementAction).mockResolvedValue({ ok: false, reason: "publication_incomplete", missing: ["hiring_headcount_missing", "request_date_missing", "future"], reference: { status: 422, code: "publication_incomplete" } });
  mount({ ...managementFixture(), hiringHeadcount: 5 }); edit(""); fireEvent.click(save());
  const status = await screen.findByRole("status");
  expect(status).toHaveTextContent("No se guardó · faltan datos para una vacante publicada");
  expect(screen.getByRole("region", { name: "Lo que te pidieron" })).toContainElement(status);
  expect(save()).toHaveAttribute("aria-describedby", "management-save-status");
  expect(headcount()).toHaveValue(""); expect(save()).toBeEnabled();
  expect(notifyActionResult).toHaveBeenCalledWith(expect.objectContaining({ key: "management-save", type: "error", title: "La vacante está publicada", description: "No puedes dejarla sin: Plazas a cubrir, Fecha de solicitud, Otro requisito pendiente. Tus cambios siguen aquí.", reference: { status: 422, code: "publication_incomplete", at: expect.any(String) } }));
  expect(vi.mocked(notifyActionResult).mock.calls.at(-1)![0].action).toBeUndefined();
  expect(screen.queryByRole("button", { name: /Reintentar|Comprobar|Cargar versión/ })).not.toBeInTheDocument();
  expect(loadDraftManagementAction).not.toHaveBeenCalled(); expect(saveDraftManagementAction).toHaveBeenCalledTimes(1);
});
it("keeps valid edits when server validation rejects them and includes a safe reference", async () => {
  vi.mocked(saveDraftManagementAction).mockResolvedValue({ ok: false, reason: "validation_error", reference: { status: 400, code: "validation_error" } }); mount(); edit(); fireEvent.click(save()); await screen.findByText("No se guardó · revisa los datos"); expect(headcount()).toHaveValue("5");
  expect(notifyActionResult).toHaveBeenCalledWith(expect.objectContaining({ type: "error", reference: { status: 400, code: "validation_error", at: expect.any(String) } }));
});
it("shows spinner, blocks duplicate writes and preserves pending form", async () => {
  let resolve!: (value: DraftManagementActionResult) => void; vi.mocked(saveDraftManagementAction).mockReturnValue(new Promise(yes => { resolve = yes; })); const { container } = mount(); edit(); fireEvent.click(save());
  const pending = screen.getByRole("button", { name: "Guardando…" }); expect(pending).toBeDisabled(); expect(container.querySelector('[data-slot="spinner"]')).not.toBeNull(); expect(headcount()).toBeDisabled(); expect(dateField()).toBeDisabled(); fireEvent.click(pending); await act(async () => resolve(success())); expect(saveDraftManagementAction).toHaveBeenCalledTimes(1);
});
it.each(["unauthenticated", "company_inactive"] as const)("offers real recovery link for %s", async reason => {
  vi.mocked(saveDraftManagementAction).mockResolvedValue({ ok: false, reason, reference: {} }); mount(); edit(); fireEvent.click(save()); const status = await screen.findByRole("status"); expect(within(status).getByRole("link")).toHaveAttribute("href", reason === "unauthenticated" ? "/empresa/login" : "/empresa/configuracion");
});
it("makes the toast shortcut follow the status link", async () => {
  vi.mocked(saveDraftManagementAction).mockResolvedValue({ ok: false, reason: "unauthenticated", reference: {} }); const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  mount(); edit(); fireEvent.click(save()); await screen.findByRole("status"); vi.mocked(notifyActionResult).mock.calls.at(-1)![0].action!.onClick(); expect(click).toHaveBeenCalledTimes(1); expect(click.mock.contexts[0]).toHaveAttribute("href", "/empresa/login");
});
it("explains the optional target close date and how Métricas uses it", () => {
  mount(); expect(targetField()).toHaveTextContent("Elige una fecha");
  expect(targetField()).toHaveAccessibleDescription("Opcional. Métricas la usa para saber si la vacante cerró en tiempo. Sin esta fecha, la vacante aparece como «Sin objetivo».");
  expect(screen.queryByRole("button", { name: "Quitar fecha objetivo" })).not.toBeInTheDocument();
});
it("sets a target close date, including a future one, and sends it with the other fields", async () => {
  const user = userEvent.setup(); mount(); await pickTarget(user); expect(targetField()).toHaveTextContent("15 de diciembre de 2026");
  fireEvent.click(save());
  await waitFor(() => expect(saveDraftManagementAction).toHaveBeenCalledExactlyOnceWith({ draftId, ifMatch: '"management-0"', body: { requestDate: null, hiringHeadcount: null, targetCloseDate: "2026-12-15" } }));
});
it("clears a stored target close date with null", async () => {
  mount({ ...managementFixture(), targetCloseDate: "2026-12-15" }); expect(targetField()).toHaveTextContent("15 de diciembre de 2026");
  fireEvent.click(screen.getByRole("button", { name: "Quitar fecha objetivo" })); expect(targetField()).toHaveTextContent("Elige una fecha"); fireEvent.click(save());
  await waitFor(() => expect(saveDraftManagementAction).toHaveBeenCalledWith(expect.objectContaining({ body: { requestDate: null, hiringHeadcount: null, targetCloseDate: null } })));
});
it("keeps a stored target close date by omitting it when only the request date is cleared", async () => {
  vi.mocked(saveDraftManagementAction).mockResolvedValue({ ok: true, management: { ...managementFixture(), version: "1", targetCloseDate: "2026-12-15" }, etag: '"management-next"' });
  mount({ ...managementFixture(), requestDate: "2026-10-10", targetCloseDate: "2026-12-15" }); fireEvent.click(screen.getByRole("button", { name: "Quitar fecha" })); fireEvent.click(save());
  await waitFor(() => expect(saveDraftManagementAction).toHaveBeenCalledWith(expect.objectContaining({ body: { requestDate: null, hiringHeadcount: null } })));
  await waitFor(() => expect(nothingLeft()).toBe(true)); expect(targetField()).toHaveTextContent("15 de diciembre de 2026");
});
it("shows the server's invalid_request on the target close date as a field error and keeps the edit", async () => {
  vi.mocked(saveDraftManagementAction).mockResolvedValue({ ok: false, reason: "invalid_request", reference: { status: 400, code: "invalid_request" } });
  const user = userEvent.setup(); mount(); await pickTarget(user); fireEvent.click(save());
  const error = await screen.findByText("No pudimos guardar esta fecha. Elige otra.");
  // Focus moves from an effect after the rejected save renders, so it can trail the error text.
  expect(error).toHaveAttribute("data-slot", "field-error"); expect(targetField()).toHaveAttribute("aria-invalid", "true"); await waitFor(() => expect(targetField()).toHaveFocus());
  expect(targetField()).toHaveTextContent("15 de diciembre de 2026"); expect(save()).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Quitar fecha objetivo" })); expect(screen.queryByText("No pudimos guardar esta fecha. Elige otra.")).not.toBeInTheDocument();
});
it("does not blame the target close date for an invalid_request when it was not sent", async () => {
  vi.mocked(saveDraftManagementAction).mockResolvedValue({ ok: false, reason: "invalid_request", reference: { status: 400, code: "invalid_request" } });
  mount({ ...managementFixture(), targetCloseDate: "2026-12-15" }); edit(); fireEvent.click(save());
  await screen.findByText("No se guardó · revisa los datos"); expect(targetField()).toHaveAttribute("aria-invalid", "false");
});
