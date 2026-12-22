import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { LocalDraftForm } from "./local-draft-form";
import { saveDraftV2Action } from "../actions";
import { loadDraftPublicationAction } from "../pipeline/publication-actions";
import { createDraftModel } from "../model";
import { loadCompanyStateAction, type CompanyState } from "@/features/employer-company/actions";
vi.mock("@/features/employer-company/actions", () => ({ loadCompanyStateAction: vi.fn() }));
vi.mock("../actions", () => ({ saveDraftV2Action: vi.fn() }));
vi.mock("../pipeline/publication-actions", () => ({ loadDraftPublicationAction: vi.fn(), publishDraftAction: vi.fn() }));
vi.mock("../requesters/actions", () => ({ searchRequestersAction: vi.fn(async () => ({ ok: true, items: [], nextCursor: null })), createRequesterAction: vi.fn() }));
vi.mock("sileo", () => ({ sileo: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() } }));
vi.mock("@/features/geo/use-geo-catalog", () => ({ useGeoCatalog: () => ({ countries: { status: "success", data: { items: [] } }, states: { status: "success", data: { items: [] } }, municipalities: { status: "success", data: { items: [] } } }), useGeoPostalCode: () => ({ status: "idle" }) }));
const nav = (name: string) => within(screen.getByRole("tablist", { name: "Secciones de la vacante" })).getByRole("tab", { name });
const save = () => screen.getByRole("button", { name: /^Guardar (borrador|cambios)$/ });
beforeEach(() => {
  vi.mocked(loadCompanyStateAction).mockResolvedValue({ kind: "no_response", reference: {} });
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  vi.mocked(saveDraftV2Action).mockResolvedValue({ ok: true, draftId: "saved", etag: '"v1"', version: "1", savedAt: "2026-10-06T03:00:00Z" });
  vi.mocked(loadDraftPublicationAction).mockResolvedValue({ ok: true, publication: { status: "draft", publishedAt: null, missing: [] } });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });
it("freely navigates while keeping the same mounted input and its value", () => {
  render(<LocalDraftForm />);
  const title = screen.getByRole("textbox", { name: "Título" });
  fireEvent.change(title, { target: { value: "Mi oportunidad" } });
  fireEvent.click(nav("Preguntas de filtro"));
  expect(title).toBeInTheDocument(); expect(title).not.toBeVisible();
  expect(screen.getByText("4 de 5")).toBeVisible();
  fireEvent.click(nav("Información básica"));
  expect(screen.getByRole("textbox", { name: "Título" })).toBe(title);
  expect(title).toHaveValue("Mi oportunidad");
});
it("keeps all navigation labels on one line with room for icons and indicators", () => {
  render(<LocalDraftForm />);
  const navigation = screen.getByRole("tablist", { name: "Secciones de la vacante" });
  expect(navigation).toHaveAttribute("data-slot", "tabs-list");
  expect(navigation).toHaveAttribute("aria-orientation", "vertical");
  expect(navigation.parentElement).toHaveClass("overflow-x-auto");
  expect(navigation.closest('[data-slot="tabs"]')).toHaveClass("lg:grid-cols-[320px_minmax(0,1fr)]");
  for (const button of within(navigation).getAllByRole("tab")) {
    expect(button).toHaveAttribute("data-slot", "tabs-trigger");
    expect(button).toHaveClass("whitespace-nowrap");
    expect(button).not.toHaveClass("lg:whitespace-normal");
    expect(button.querySelector("span")).toHaveClass("whitespace-nowrap");
    // User: «se ve muy pequeno … las tabs para cambiar de seccion»: comfortable rows like v0.
    expect(button).toHaveClass("min-h-11", "justify-start", "data-active:bg-primary/10", "data-active:text-primary");
  }
  expect(navigation).toHaveClass("bg-transparent", "h-auto");
  expect(nav("Revisión y publicación").querySelector('[data-slot="badge"]')).toHaveTextContent("8");
});
it("uses horizontal scrolling tabs on mobile without remounting inputs", () => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  const { container } = render(<LocalDraftForm />);
  const list = screen.getByRole("tablist", { name: "Secciones de la vacante" });
  // Horizontal is the implicit ARIA default; Base UI omits the attribute.
  expect(list).not.toHaveAttribute("aria-orientation", "vertical");
  expect(list).toHaveAttribute("data-orientation", "horizontal");
  expect(list.parentElement).toHaveClass("overflow-x-auto");
  expect(container.querySelectorAll('[data-slot="tabs-content"]')).toHaveLength(5);
  const input = screen.getByRole("textbox", { name: "Título" });
  fireEvent.click(nav("Revisión y publicación"));
  expect(input).toBeInTheDocument();
  expect(input).not.toBeVisible();
  expect(nav("Revisión y publicación")).toHaveAttribute("aria-selected", "true");
});
it("keeps vertical arrow navigation focus in the tabs and connects each panel", async () => {
  render(<LocalDraftForm />);
  const first = nav("Información básica");
  const second = nav("Descripción y perfil");
  act(() => first.focus());
  fireEvent.keyDown(first, { key: "ArrowDown" });
  await waitFor(() => expect(second).toHaveFocus());
  expect(second).toHaveAttribute("aria-selected", "true");
  expect(document.getElementById(second.getAttribute("aria-controls")!)).toHaveAttribute("data-slot", "tabs-content");
});
it("counts readiness rather than visited sections and discloses unknown server requirements", () => {
  render(<LocalDraftForm />);
  const progress = screen.getByRole("progressbar", { name: "Lista para publicar" });
  const before = progress.getAttribute("aria-valuenow");
  fireEvent.click(nav("Revisión y publicación"));
  expect(progress).toHaveAttribute("aria-valuenow", before);
  fireEvent.click(nav("Información básica"));
  fireEvent.change(screen.getByRole("textbox", { name: "Título" }), { target: { value: "Backend" } });
  expect(Number(progress.getAttribute("aria-valuenow"))).toBeGreaterThan(Number(before));
  expect(screen.getByText("La solicitud y la entrega se suman al progreso cuando guardas el borrador.")).toBeVisible();
  expect(nav("Información básica")).not.toHaveAttribute("data-complete", "true");
});
// axe color-contrast: the Field used to paint text-destructive (#e7000b) on the #f2eff7 input (4.19:1); the shared Field now uses status-danger, so the title needs no override.
it("renders an invalid title without a call-site colour override (the shared Field owns the status-danger text)", () => {
  render(<LocalDraftForm />);
  const title = screen.getByRole("textbox", { name: "Título" });
  fireEvent.change(title, { target: { value: "x".repeat(201) } });
  fireEvent.click(nav("Compensación y beneficios")); fireEvent.click(save());
  expect(title).toHaveAttribute("aria-invalid", "true");
  expect(title.className).not.toMatch(/text-(status-danger|destructive)/u);
  expect(title.closest("[data-slot=field]")).toHaveClass("data-[invalid=true]:text-status-danger");
});
it("saves from any section and routes invalid values to the first field", async () => {
  render(<LocalDraftForm />);
  const title = screen.getByRole("textbox", { name: "Título" });
  fireEvent.change(title, { target: { value: "x".repeat(201) } });
  fireEvent.click(nav("Compensación y beneficios")); fireEvent.click(save());
  await waitFor(() => expect(title).toHaveFocus());
  expect(title).toHaveAttribute("aria-invalid", "true");
  expect(saveDraftV2Action).not.toHaveBeenCalled();
  fireEvent.change(title, { target: { value: "Backend" } });
  fireEvent.click(nav("Preguntas de filtro")); fireEvent.click(save());
  await waitFor(() => expect(saveDraftV2Action).toHaveBeenCalledOnce());
});
// Audit A3 (design/ui-audit/README.md #5, WCAG 2.4.11): the sticky save bar never covers the field that has focus.
it("scrolls a focused field out from under the sticky save bar, and leaves visible fields and the bar's own buttons alone", () => {
  const { container } = render(<LocalDraftForm />);
  const footer = container.querySelector<HTMLElement>("[data-pf-draft-save-bar]")!;
  const title = screen.getByRole("textbox", { name: "Título" });
  const rect = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 390, width: 390, x: 0, y: top, toJSON() {} }) as DOMRect;
  vi.spyOn(footer, "getBoundingClientRect").mockReturnValue(rect(704, 124));
  const scroll = vi.fn();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scroll });
  try {
    // The bar reserves its own height below every field, so «nearest» lands the field above it.
    expect(container.querySelector("form")!.style.getPropertyValue("--pf-draft-bar-space")).not.toBe("");
    const covered = vi.spyOn(title, "getBoundingClientRect").mockReturnValue(rect(774, 40));
    act(() => title.focus());
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.instances[0]).toBe(title);
    expect(scroll).toHaveBeenCalledWith({ block: "nearest" });
    title.blur(); scroll.mockClear();
    covered.mockReturnValue(rect(400, 40));
    act(() => title.focus());
    expect(scroll).not.toHaveBeenCalled();
    act(() => within(footer).getByRole("button", { name: "Guardar borrador" }).focus());
    expect(scroll).not.toHaveBeenCalled();
  } finally {
    delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  }
});
it("keeps explicit save status and publish controls in the sticky bar", async () => {
  const { container } = render(<LocalDraftForm />);
  const footer = container.querySelector('[data-pf-draft-save-bar]')!;
  expect(footer).toHaveClass("sticky", "bottom-4", "w-full", "pb-[env(safe-area-inset-bottom)]");
  expect(footer).not.toHaveClass("border-t");
  const card = footer.querySelector('[data-slot="card"]')!;
  expect(card).toHaveClass("rounded-xl", "bg-card/95", "backdrop-blur", "ring-1", "ring-foreground/10", "shadow-sm");
  expect(card.querySelector('[data-slot="card-content"] [data-pf-action-bar]')).not.toBeNull();
  expect(footer.querySelector('[data-pf-draft-save-actions]')).toHaveClass("flex-row", "flex-wrap", "w-full"); // compact on phones: the two actions share one row, and wrap when large text does not fit (360 px at 115 %)
  expect(container.querySelector('[data-pf-local-draft-notice]')).toBeNull();
  expect(footer).toHaveTextContent("Sin guardado automático");
  fireEvent.change(screen.getByRole("textbox", { name: "Título" }), { target: { value: "Backend" } });
  expect(footer).toHaveTextContent("Cambios sin guardar");
  fireEvent.click(within(footer as HTMLElement).getByRole("button", { name: "Publicar vacante" }));
  expect(footer).not.toHaveTextContent("Guarda los cambios antes de publicar");
  fireEvent.click(within(await screen.findByRole("dialog", { name: "Guarda los cambios antes de publicar" })).getByRole("button", { name: "Guardar borrador" }));
  await waitFor(() => expect(footer).toHaveTextContent("Guardado · versión 1"));
});
it.each(["Vista previa", "Revisar vista previa pública"])("opens %s in the shared public detail dialog and restores focus", async opener => {
  const model = createDraftModel(); model.requesterName = "Cliente secreto";
  model.fields.compensation = { mode: "fixed", amount: "987654.32", min: null, max: null, currency: "MXN", pay_period: "monthly", basis: "gross", public_visible: false };
  const { container } = render(<LocalDraftForm initialModel={model} initialScreeningQuestionsV2={[]} />);
  expect(container.querySelector('[data-pf-live-preview]')).toBeNull();
  expect(screen.queryByText("Así la verán")).toBeNull();
  expect(screen.queryByText("Ver vacante completa")).toBeNull();
  if (opener === "Revisar vista previa pública") fireEvent.click(nav("Revisión y publicación"));
  const trigger = screen.getByRole("button", { name: opener });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = await screen.findByRole("dialog", { name: "Vista previa pública" });
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  expect(document.querySelector('[data-slot="dialog-overlay"]')).toBeInTheDocument();
  expect(dialog).toHaveAttribute("data-slot", "dialog-content");
  expect(dialog).toHaveClass("h-dvh", "max-w-full", "sm:max-w-[min(64rem,calc(100vw-2rem))]");
  expect(dialog.querySelectorAll(".overflow-y-auto")).toHaveLength(1);
  expect(dialog.querySelector('[data-slot="draft-preview-body"]')).toHaveClass("min-h-0", "flex-1", "overflow-y-auto");
  expect(dialog.querySelector('[data-slot="dialog-header"] [data-slot="dialog-title"]')).not.toBeNull();
  expect(within(dialog).getAllByText("Vista previa pública")).toHaveLength(1);
  expect(dialog.querySelector('[data-slot="card"]')).toBeNull();
  expect(dialog.querySelector('[data-slot="public-job-detail"]')).toBeInTheDocument();
  expect(within(dialog).getByRole("heading", { name: "La vacante de un vistazo" })).toBeVisible();
  expect(within(dialog).getByRole("button", { name: "Disponible al publicar" })).toBeDisabled();
  expect(dialog.querySelector('[data-slot="dialog-footer"]')).toHaveTextContent("Solo tú puedes ver esta vista previa. Aún no está publicada.");
  expect(dialog.querySelector('[data-slot="dialog-footer"] svg')).toHaveAttribute("aria-hidden", "true");
  expect(dialog).toHaveTextContent("Salario no publicado");
  expect(dialog).not.toHaveTextContent("Cliente secreto"); expect(dialog).not.toHaveTextContent("987654");
  expect(dialog.querySelector('[data-pf-draft-internal]')).toBeNull();
  fireEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));
  await waitFor(() => expect(trigger).toHaveFocus());
});
it("loads the real company once on opening, with skeletons then real-name initials in the public detail", async () => {
  let resolve!: (value: CompanyState) => void;
  vi.mocked(loadCompanyStateAction).mockReturnValue(new Promise(done => { resolve = done; }));
  render(<LocalDraftForm />);
  expect(loadCompanyStateAction).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Vista previa" }));
  const dialog = await screen.findByRole("dialog", { name: "Vista previa pública" });
  expect(loadCompanyStateAction).toHaveBeenCalledTimes(1);
  expect(within(dialog).getByRole("status")).toHaveTextContent("Cargando empresa");
  expect(dialog.querySelector('[data-slot="skeleton"]')).toBeInTheDocument();
  expect(dialog.querySelector('[data-slot="avatar-fallback"]')).toBeNull();
  expect(dialog).not.toHaveTextContent("Empresa no disponible");
  await act(async () => resolve({ kind: "exists", company: { id: "company", name: "Acme Talento", rfc: "RFC", industry_id: "tech", status: "active", location: null, updated_at: "2026-10-20T00:00:00Z" }, role: "owner", industryLabel: "Tecnología", canViewTalentBase: true }));
  expect(within(dialog).getAllByText(/Acme Talento/)).toHaveLength(3);
  expect(dialog.querySelector('[data-slot="avatar-fallback"]')).toHaveTextContent("AT");
  expect(dialog.querySelector('[data-slot="skeleton"]')).toBeNull();
  expect(dialog).not.toHaveTextContent("Empresa no disponible");
  fireEvent.focus(window);
  expect(loadCompanyStateAction).toHaveBeenCalledTimes(1);
});
it.each(["unavailable", "rejected"])("omits company-dependent lines after a %s company read without automatic retry", async failure => {
  if (failure === "rejected") vi.mocked(loadCompanyStateAction).mockRejectedValue(new Error("offline"));
  render(<LocalDraftForm />);
  fireEvent.click(screen.getByRole("button", { name: "Vista previa" }));
  const dialog = await screen.findByRole("dialog", { name: "Vista previa pública" });
  await waitFor(() => expect(dialog.querySelector('[data-slot="skeleton"]')).toBeNull());
  expect(dialog).not.toHaveTextContent("Empresa no disponible");
  expect(dialog).not.toHaveTextContent("Da el siguiente paso en tu carrera con");
  expect(dialog.querySelector('[data-slot="avatar"]')).toBeNull();
  expect(dialog.querySelector('[data-public-company-footer]')).toBeNull();
  expect(within(dialog).getByRole("heading", { name: "La vacante de un vistazo" })).toBeVisible();
  expect(loadCompanyStateAction).toHaveBeenCalledTimes(1);
});
it("opens publication from the editor with its own backdrop", async () => {
  render(<LocalDraftForm initialIdentity={{ draftId: "saved", etag: '"v1"' }} />);
  fireEvent.change(screen.getByRole("textbox", { name: "Título" }), { target: { value: "Backend" } });
  fireEvent.click(screen.getByRole("button", { name: "Publicar vacante" }));
  await screen.findByRole("dialog", { name: "Guarda los cambios antes de publicar" });
  expect(document.querySelector('[data-slot="dialog-overlay"]')).toBeInTheDocument();
});
it("opens publication from the review section with its own backdrop (not nested in the preview Sheet)", async () => {
  // Base UI skips the Backdrop of a dialog with any parent dialog root (open or closed).
  render(<LocalDraftForm initialIdentity={{ draftId: "saved", etag: '"v1"' }} />);
  fireEvent.change(screen.getByRole("textbox", { name: "Título" }), { target: { value: "Backend" } });
  fireEvent.click(screen.getByRole("tab", { name: "Revisión y publicación" }));
  fireEvent.click(screen.getByRole("button", { name: "Revisar y publicar" }));
  await screen.findByRole("dialog", { name: "Guarda los cambios antes de publicar" });
  expect(document.querySelector('[data-slot="dialog-overlay"]')).toBeInTheDocument();
});
it("confirms ordinary in-app links without intercepting same-page anchors or new tabs", async () => {
  const follow = vi.fn();
  render(<><a href="/empresa/vacantes" onClick={event => { event.preventDefault(); follow(); }}>Volver</a><a href="/empresa/vacantes" target="_blank" onClick={event => event.preventDefault()}>Otra pestaña</a><a href="#draft-location">Ubicación</a><LocalDraftForm /></>);
  fireEvent.change(screen.getByRole("textbox", { name: "Título" }), { target: { value: "Backend" } });
  fireEvent.click(screen.getByRole("link", { name: "Ubicación" }));
  fireEvent.click(screen.getByRole("link", { name: "Otra pestaña" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: "Volver" }));
  // User: «salga un dialog advirtiendo que tiene datos sin guardar y dos acciones de continuar, o salir de todos modos».
  const dialog = await screen.findByRole("alertdialog", { name: "Tienes cambios sin guardar" });
  expect(document.querySelector('[data-slot="alert-dialog-overlay"]')).toBeInTheDocument();
  expect(dialog).toHaveTextContent("Si sales ahora, perderás los cambios que no guardaste.");
  expect(within(dialog).getByRole("button", { name: "Salir de todos modos" })).toHaveClass("text-destructive");
  fireEvent.click(within(dialog).getByRole("button", { name: "Continuar editando" }));
  expect(screen.getByRole("textbox", { name: "Título" })).toHaveValue("Backend");
  expect(follow).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("link", { name: "Volver" }));
  fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Salir de todos modos" }));
  expect(follow).toHaveBeenCalledOnce();
});
it("blocks unload only with unsaved edits and removes the guard after saving", async () => {
  render(<LocalDraftForm />);
  const unload = () => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e; };
  expect(unload().defaultPrevented).toBe(false);
  fireEvent.change(screen.getByRole("textbox", { name: "Título" }), { target: { value: "Backend" } });
  expect(unload().defaultPrevented).toBe(true);
  fireEvent.click(save()); await waitFor(() => expect(save()).toHaveTextContent("Guardar cambios"));
  expect(unload().defaultPrevented).toBe(false);
});
const visibleSalary = () => { const model = createDraftModel(); model.fields.compensation = { ...model.fields.compensation, public_visible: true }; return model; };
it("A-F5: «mostrar salario» without bruto/neto blocks saving with the exact error on the basis field and marks its step", async () => {
  vi.stubGlobal("PointerEvent", MouseEvent); // Base UI's switch reads it on click; jsdom has none
  // Routing focus to the invalid Select trigger makes Base UI's floating layer spin for ~40 s in jsdom (it cannot settle positioning, §13.7); focus is not what this test checks.
  const focus = vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(() => undefined);
  try { await a5BasisRequired(); } finally { focus.mockRestore(); }
}, 20_000);
async function a5BasisRequired() {
  render(<LocalDraftForm initialModel={visibleSalary()} initialScreeningQuestionsV2={[]} />);
  fireEvent.click(nav("Información básica"));
  fireEvent.click(save());
  const error = await screen.findByText("Elige si el monto es bruto o neto para mostrarlo");
  expect(error).toBeVisible();
  expect(document.getElementById("draft-compensation-basis")).toHaveAttribute("aria-invalid", "true");
  expect(saveDraftV2Action).not.toHaveBeenCalled();
  // A-F13: the step carries an error marker (and no tick); correcting the choice clears it.
  // The marker is announced through the tab's own name, not through an icon label the name would override.
  expect(nav("Compensación y beneficios, hay errores por corregir")).toHaveAttribute("data-invalid", "true");
  fireEvent.click(document.getElementById("draft-compensation-visible")!);
  expect(nav("Compensación y beneficios")).not.toHaveAttribute("data-invalid");
  expect(screen.queryByRole("tab", { name: /hay errores por corregir/ })).toBeNull();
  fireEvent.click(save());
  await waitFor(() => expect(saveDraftV2Action).toHaveBeenCalledOnce());
}
it("A-F5: the public preview says the salary will not be shown while a required piece is missing", async () => {
  vi.stubGlobal("PointerEvent", MouseEvent); // Base UI's switch reads it on click; jsdom has none
  render(<LocalDraftForm />);
  fireEvent.click(nav("Compensación y beneficios"));
  fireEvent.click(document.getElementById("draft-compensation-visible")!);
  fireEvent.click(screen.getByRole("button", { name: "Vista previa" }));
  const dialog = await screen.findByRole("dialog", { name: "Vista previa pública" });
  expect(within(dialog).getByRole("note")).toHaveTextContent("El salario no se mostrará: falta el modo de compensación y si el monto es bruto o neto.");
});
it("A-F13: a tick shows only for a complete, error-free step; an invalid step shows the error marker instead", async () => {
  render(<LocalDraftForm />);
  fireEvent.change(screen.getByRole("textbox", { name: "Título" }), { target: { value: "x".repeat(201) } });
  fireEvent.click(save());
  await waitFor(() => expect(nav("Información básica, hay errores por corregir")).toHaveAttribute("data-invalid", "true"));
  expect(nav("Información básica, hay errores por corregir")).toHaveAttribute("data-complete", "false");
  expect(screen.queryByRole("tab", { name: /completo/ })).toBeNull();
});
it("A-F20: on phones the tabs scroll sideways with a fade on the edge and the save actions share one row", () => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  const { container } = render(<LocalDraftForm />);
  expect(screen.getByRole("tablist", { name: "Secciones de la vacante" }).parentElement).toHaveClass("overflow-x-auto", "max-lg:[mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]");
  const actions = container.querySelector("[data-pf-draft-save-actions]")!;
  expect(actions).toHaveClass("flex-row", "max-sm:[&>*]:flex-1");
  expect(container.querySelector("[data-pf-draft-save-bar]")!.textContent).toContain("Sin guardado automático");
  expect(Array.from(container.querySelector("[data-pf-draft-save-bar]")!.querySelectorAll("p")).find(p => p.textContent === "Sin guardado automático")).toHaveClass("max-sm:hidden");
});
it("A-F13: a step with its requirements met announces «completo» in its tab name, once, with the tick hidden from assistive tech", () => {
  const model = createDraftModel();
  model.fields.description = { schema_version: 1, document: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Buscamos talento" }] }] } } as never;
  render(<LocalDraftForm initialModel={model} initialScreeningQuestionsV2={[]} />);
  const tab = nav("Descripción y perfil, completo");
  expect(tab).toHaveAttribute("data-complete", "true");
  expect(tab.querySelector("svg:not([aria-hidden=true])")).toBeNull();
  expect(screen.getAllByRole("tab", { name: /completo/ })).toEqual([tab]);
});
