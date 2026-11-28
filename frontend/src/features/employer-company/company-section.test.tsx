import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ComponentProps, ReactNode } from "react";
vi.mock("@/components/ui/combobox", async importOriginal => ({
  ...await importOriginal<typeof import("@/components/ui/combobox")>(),
  ComboboxContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ComboboxEmpty: () => null,
}));
// Same controlled adapter as settings-workspace.test: jsdom cannot position Base UI's portaled Select.
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  type Value = { items: { value: string; label: string }[]; value: string | null; onValueChange: (value: string) => void; disabled?: boolean };
  const Context = React.createContext<Value | null>(null);
  function Select(props: Value & { children?: ReactNode }) { return <Context.Provider value={props}>{props.children}</Context.Provider>; }
  function SelectTrigger(props: ComponentProps<"select">) {
    const context = React.useContext(Context)!;
    return <select {...props} disabled={context.disabled} value={context.value ?? ""} onChange={event => context.onValueChange(event.target.value)}><option value="">Selecciona una industria</option>{context.items.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>;
  }
  const Empty = () => null;
  return { Select, SelectTrigger, SelectValue: Empty, SelectContent: Empty, SelectGroup: Empty, SelectItem: Empty };
});
vi.mock("./actions", () => ({ loadCompanyStateAction: vi.fn(), createCompanyAction: vi.fn(), updateCompanyLocationAction: vi.fn() }));
vi.mock("@/features/geo/use-geo-catalog", () => ({
  useGeoCatalog: () => ({ countries: { status: "ready", data: { items: [{ id: "MX", name: "México" }] }, retry: vi.fn() }, states: { status: "ready", data: { items: [{ id: "09", name: "Ciudad de México" }] }, retry: vi.fn() }, municipalities: { status: "ready", data: { items: [{ id: "09014", name: "Benito Juárez" }] }, retry: vi.fn() } }),
  useGeoPostalCode: () => ({ status: "idle" }),
}));
vi.mock("sileo", () => ({ sileo: { success: vi.fn(() => "company-success"), error: vi.fn(() => "company-error"), dismiss: vi.fn() } }));
import { sileo } from "sileo";
import { createCompanyAction, loadCompanyStateAction, updateCompanyLocationAction } from "./actions";
import type { CompanyState, CreateCompanyState } from "./actions";
import { CompanySection } from "./company-section";

// Exercise the feature boundary while keeping upstream transport mocked.
const company = { id: "c", name: "Empresa confirmada", rfc: "ABC123456789", industry_id: "i", status: "pending_verification" as const, location: null, updated_at: "2026-10-20T12:00:00.123456789Z" };
const none: CompanyState = { kind: "none", industries: [{ id: "i", label_es: "Tecnología", label_en: "Technology", sort_order: 2 }, { id: "j", label_es: "Agricultura", label_en: "Agriculture", sort_order: 1 }] };
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
beforeEach(() => {
  vi.resetAllMocks();
  // The location editor picks dialog or bottom sheet by viewport.
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.mocked(loadCompanyStateAction).mockResolvedValue(none);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
async function fill() {
  const user = userEvent.setup();
  await screen.findByLabelText("Nombre de la empresa");
  await user.type(screen.getByLabelText("Nombre de la empresa"), "Empresa nueva");
  await user.type(screen.getByLabelText("RFC"), "abc123456789");
  const options = within(screen.getByRole("combobox", { name: "Industria" })).getAllByRole("option"); expect(options.slice(1).map(o => o.textContent)).toEqual(["Tecnología", "Agricultura"]);
  await user.selectOptions(screen.getByRole("combobox", { name: "Industria" }), "i");
  return user;
}
it.each(["server_error", "no_response", "unrecognized_response"] as const)("shows structured %s create error and only allows reload", async kind => {
  vi.mocked(createCompanyAction).mockResolvedValue({kind, reference:{status:500,code:"internal_error"}} as CreateCompanyState);
  render(<CompanySection />); const user = await fill(); await user.click(screen.getByRole("button", {name:"Crear empresa"}));
  const status = await screen.findByRole("status");
  expect(status).toHaveTextContent("Resultado sin confirmar · ver aviso");
  expect(sileo.error).toHaveBeenLastCalledWith(expect.objectContaining({title:kind === "server_error" ? "El servidor tuvo un problema" : kind === "no_response" ? "No hubo respuesta del servidor" : "No pudimos confirmar el resultado", duration:12000}));
  const {container} = render(<>{vi.mocked(sileo.error).mock.calls[0][0].description}</>);
  expect(container).toHaveTextContent("podría haberse creado");
  expect(container).toHaveTextContent("HTTP 500 · internal_error");
  expect(screen.queryByRole("button", {name:"Crear empresa"})).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", {name:"Reintentar"}));
  expect(await screen.findByRole("button", {name:"Crear empresa"})).toBeVisible();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
it("shows an accessible skeleton with the shape of the identity strip and the rows while the initial load waits", async () => {
  const pending = deferred<CompanyState>(); vi.mocked(loadCompanyStateAction).mockReturnValue(pending.promise);
  const { container } = render(<CompanySection />);
  expect(screen.getByRole("status")).toHaveTextContent("Cargando empresa");
  expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(6);
  // A strip and a group of rows, not the old form: no fields, no card header or footer.
  expect(container.querySelectorAll('[data-slot="field"]')).toHaveLength(0);
  expect(container.querySelectorAll('[data-slot="card-header"], [data-slot="card-footer"]')).toHaveLength(0);
  expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  await act(async () => pending.resolve(none)); expect(await screen.findByLabelText("RFC")).toBeInTheDocument(); expect(sileo.success).not.toHaveBeenCalled();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
it("registers the company in a card titled «Tu empresa» when there is none", async () => {
  render(<CompanySection />);
  expect(await screen.findByRole("heading", { level: 2, name: "Tu empresa" })).toBeInTheDocument();
  expect(screen.getByText("Registra tu empresa para preparar tus procesos de reclutamiento.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Crear empresa" })).toBeInTheDocument();
  expect(screen.queryByText("Tu rol")).not.toBeInTheDocument();
});
it("composes the company creation action in the footer without detaching form submission", async () => {
  render(<CompanySection />);
  const button = await screen.findByRole("button", { name: "Crear empresa" });
  expect(button.closest('[data-slot="card-footer"]')).not.toBeNull();
  expect(button).toHaveAttribute("form", "company-create");
  expect(document.getElementById("company-create")?.closest('[data-slot="card-content"]')).not.toBeNull();
});
it("shows persistent local field validation without calling create", async () => {
  render(<CompanySection />); await screen.findByLabelText("RFC");
  fireEvent.click(screen.getByRole("button", { name: "Crear empresa" }));
  expect(await screen.findByText("Selecciona una industria.")).toBeInTheDocument();
  expect(screen.getByLabelText("RFC")).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByLabelText("Nombre de la empresa")).toHaveAttribute("aria-invalid", "true");
  await waitFor(() => expect(screen.getByLabelText("Nombre de la empresa")).toHaveFocus());
  expect(createCompanyAction).not.toHaveBeenCalled();
});
it("disables pending submit, prevents duplicates, toasts only confirmation and shows summary", async () => {
  const pending = deferred<CreateCompanyState>(); vi.mocked(createCompanyAction).mockReturnValue(pending.promise);
  render(<CompanySection />); const user = await fill(); await user.click(screen.getByRole("button", { name: "Crear empresa" }));
  const button = screen.getByRole("button", { name: "Creando empresa…" }); expect(button).toBeDisabled(); expect(button).toHaveAttribute("aria-busy", "true");
  expect(button.querySelector('[data-slot="spinner"]')).toBeInTheDocument();
  fireEvent.click(button); expect(createCompanyAction).toHaveBeenCalledTimes(1); expect(sileo.success).not.toHaveBeenCalled();
  await act(async () => pending.resolve({ kind: "created", company }));
  expect(await screen.findByText("Empresa confirmada")).toBeInTheDocument(); expect(screen.getByText("En verificación")).toBeInTheDocument();
  expect(screen.getByText("Dueño")).toBeInTheDocument();
  // A registered company is never asked to «Registra tu empresa» again.
  expect(screen.getByRole("region", { name: "Tu empresa" })).toBeInTheDocument(); expect(screen.queryByRole("heading", { name: "Datos de tu empresa" })).not.toBeInTheDocument(); expect(screen.queryByText(/Registra tu empresa/)).not.toBeInTheDocument();
  expect(screen.queryByLabelText("RFC")).not.toBeInTheDocument(); expect(sileo.success).toHaveBeenCalledTimes(1);
});
it.each([
  [{ kind: "forbidden", reference: {} }, "Necesitas una cuenta de reclutador para crear una empresa."],
  [{ kind: "already_exists", reference: {} }, "Ya tienes una empresa o el RFC ya está registrado."],
  [{ kind: "industry_unavailable", reference: {} }, "Esta industria ya no está disponible. Selecciona otra."],
  [{ kind: "invalid", message: "El RFC no es válido.", reference: {} }, "El RFC no es válido."],
] as const)("toasts %j error and retains form status", async (result, message) => {
  vi.mocked(createCompanyAction).mockResolvedValue(result); render(<CompanySection />); const user = await fill(); await user.click(screen.getByRole("button", { name: "Crear empresa" }));
  expect(await screen.findByRole("status")).toHaveTextContent("No se creó · ver aviso");
  const {container} = render(<>{vi.mocked(sileo.error).mock.calls[0][0].description}</>);
  expect(container).toHaveTextContent(message);
  if (result.kind === "invalid") expect(sileo.error).toHaveBeenLastCalledWith(expect.objectContaining({title:"Revisa los datos de la empresa"}));
  expect(screen.getByLabelText("RFC")).toHaveValue("abc123456789"); expect(sileo.success).not.toHaveBeenCalled();
});
it("renders unauthenticated login link on load", async () => {
  vi.mocked(loadCompanyStateAction).mockResolvedValue({ kind: "unauthenticated", reference: {} }); render(<CompanySection />);
  expect(await screen.findByRole("link", { name: "Iniciar sesión" })).toHaveAttribute("href", "/empresa/login");
});
it("renders unauthenticated login link after create", async () => {
  vi.mocked(createCompanyAction).mockResolvedValue({ kind: "unauthenticated", reference: {} }); render(<CompanySection />); const user = await fill(); await user.click(screen.getByRole("button", { name: "Crear empresa" }));
  expect(await screen.findByRole("link", { name: "Iniciar sesión" })).toHaveAttribute("href", "/empresa/login");
  expect(screen.getByRole("link", {name:"Iniciar sesión"})).toHaveAttribute("target", "_blank");
  expect(screen.getByLabelText("RFC")).toHaveValue("abc123456789");
  expect(screen.getByRole("status")).toHaveTextContent("No se creó · ver aviso");
  expect(sileo.error).toHaveBeenLastCalledWith(expect.objectContaining({title:"Tu sesión expiró"}));
});
it("explicit retry only reloads after uncertain create, retaining useful form input", async () => {
  vi.mocked(createCompanyAction).mockResolvedValue({ kind: "no_response", reference: {} }); render(<CompanySection />); const user = await fill(); await user.click(screen.getByRole("button", { name: "Crear empresa" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Resultado sin confirmar · ver aviso");
  expect(screen.queryByRole("button", { name: "Crear empresa" })).not.toBeInTheDocument();
  expect(screen.getByLabelText("RFC")).toHaveValue("abc123456789");
  await user.click(screen.getByRole("button", { name: "Reintentar" })); await waitFor(() => expect(loadCompanyStateAction).toHaveBeenCalledTimes(2));
  expect(createCompanyAction).toHaveBeenCalledTimes(1); expect(sileo.success).not.toHaveBeenCalled();
});
it.each(["server_error", "no_response", "unrecognized_response"] as const)("shows %s load reference with one safe retry", async kind => {
  vi.mocked(loadCompanyStateAction).mockResolvedValueOnce({kind,reference:{status:502,code:"internal_error"}});
  render(<CompanySection />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("No se cargó · ver aviso"));
  expect(screen.getByRole("button", {name:"Reintentar"})).toHaveAttribute("aria-describedby", "company-action-status");
  expect(sileo.error).toHaveBeenCalledTimes(1);
  const {container} = render(<>{vi.mocked(sileo.error).mock.calls[0][0].description}</>);
  expect(container).toHaveTextContent("HTTP 502 · internal_error");
  await userEvent.click(screen.getByRole("button", {name:"Reintentar"}));
  expect(await screen.findByLabelText("RFC")).toBeVisible();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(createCompanyAction).not.toHaveBeenCalled();
});
it("keeps the form and blocks a second create when reconciliation fails", async () => {
  vi.mocked(createCompanyAction).mockResolvedValue({kind:"server_error",reference:{status:500}});
  render(<CompanySection />); const user = await fill(); await user.click(screen.getByRole("button", {name:"Crear empresa"}));
  await screen.findByRole("status");
  vi.mocked(loadCompanyStateAction).mockResolvedValueOnce({kind:"no_response",reference:{}});
  await user.click(screen.getByRole("button", {name:"Reintentar"}));
  await waitFor(() => expect(sileo.error).toHaveBeenCalledTimes(2));
  expect(sileo.error).toHaveBeenLastCalledWith(expect.objectContaining({title:"No hubo respuesta del servidor"}));
  expect(screen.getAllByRole("status")).toHaveLength(1);
  expect(screen.getByLabelText("RFC")).toHaveValue("abc123456789");
  expect(screen.queryByRole("button", {name:"Crear empresa"})).not.toBeInTheDocument();
  expect(createCompanyAction).toHaveBeenCalledTimes(1);
});
it("retries unavailable load explicitly and handles rejected actions", async () => {
  vi.mocked(loadCompanyStateAction).mockRejectedValueOnce(new Error("secret")); render(<CompanySection />);
  await userEvent.click(await screen.findByRole("button", { name: "Reintentar" })); expect(await screen.findByLabelText("RFC")).toBeInTheDocument();
  expect(loadCompanyStateAction).toHaveBeenCalledTimes(2);
});
it.each([["active", "Activa", "success"], ["pending_verification", "En verificación", "review"], ["suspended", "Suspendida", "danger"]] as const)("uses semantic status %s", async (status, label, variant) => {
  vi.mocked(loadCompanyStateAction).mockResolvedValue({ kind: "exists", company: { ...company, status }, role: "recruiter", industryLabel: "Tecnología", canViewTalentBase: true });
  render(<CompanySection />); const badge = await screen.findByText(label); expect(badge).toHaveAttribute("data-variant", variant);
  expect(screen.getByText("Reclutador")).toBeInTheDocument(); expect(screen.queryByRole("button", { name: "Crear empresa" })).not.toBeInTheDocument();
});
it("shows optional location after industry and does not silently select Mexico", async () => {
  vi.mocked(createCompanyAction).mockResolvedValue({ kind: "created", company });
  render(<CompanySection />); const user = await fill();
  expect(screen.getByText("Ubicación")).toBeVisible();
  expect(screen.getByText("Opcional.")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Crear empresa" }));
  expect(createCompanyAction).toHaveBeenCalledWith({ name: "Empresa nueva", rfc: "ABC123456789", industryId: "i", location: null });
});
it("allows only owners to edit, adopts a conflict, and clears with the new token on explicit save", async () => {
  const location = { country: { id: "MX", name: "México" }, state: null, municipality: null, postal_code: null, label: "México" };
  vi.mocked(loadCompanyStateAction).mockResolvedValue({ kind: "exists", company: { ...company, location }, role: "owner", industryLabel: "Tecnología", canViewTalentBase: true });
  const current = { id: company.id, name: company.name, location, updated_at: "2026-10-20T13:00:00.987654321Z" };
  vi.mocked(updateCompanyLocationAction).mockResolvedValueOnce({ kind: "conflict", company: current, reference: { status: 409, code: "conflict" } }).mockResolvedValueOnce({ kind: "updated", company: { ...current, location: null } });
  render(<CompanySection />);
  await userEvent.click(await screen.findByRole("button", { name: "Editar ubicación" }));
  const dialog = screen.getByRole("dialog", { name: "Ubicación de la empresa" });
  expect(dialog).toBeVisible();
  expect(dialog.querySelector('[data-slot="dialog-header"] [data-slot="dialog-title"]')).toHaveTextContent("Ubicación de la empresa");
  expect(dialog.querySelector('[data-slot="dialog-header"] [data-slot="dialog-description"]')).toHaveTextContent("Elige dónde se encuentra tu empresa. Puedes dejarla sin ubicación.");
  expect(dialog.querySelector('[data-slot="field-legend"]')).toHaveClass("sr-only");
  expect(dialog).not.toHaveTextContent("Opcional.");
  expect(dialog.querySelector('[data-slot="dialog-footer"] [data-slot="dialog-close"]')).toHaveTextContent("Cancelar");
  expect(dialog.querySelectorAll('[data-slot="dialog-close"]').length).toBe(2);
  await userEvent.click(screen.getByRole("button", { name: "Quitar ubicación" }));
  await userEvent.click(screen.getByRole("button", { name: "Guardar ubicación" }));
  expect(await screen.findByText("La ubicación cambió. Mostramos la versión actual; revísala antes de guardar.")).toBeVisible();
  expect(updateCompanyLocationAction).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole("button", { name: "Quitar ubicación" }));
  await userEvent.click(screen.getByRole("button", { name: "Guardar ubicación" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(updateCompanyLocationAction).toHaveBeenLastCalledWith({ location: null, updatedAt: current.updated_at });
  expect(screen.getByText("Sin ubicación")).toHaveClass("text-muted-foreground");
  expect(sileo.success).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Ubicación actualizada." }));
});
it("shows a recruiter the location without an edit button", async () => {
  vi.mocked(loadCompanyStateAction).mockResolvedValue({ kind: "exists", company, role: "recruiter", industryLabel: "Tecnología", canViewTalentBase: true });
  render(<CompanySection />);
  expect(await screen.findByText("Sin ubicación")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Editar ubicación" })).not.toBeInTheDocument();
});
it("keeps edits and shows shared per-level error copy after 422", async () => {
  vi.mocked(loadCompanyStateAction).mockResolvedValue({ kind: "exists", company, role: "owner", industryLabel: "Tecnología", canViewTalentBase: true });
  vi.mocked(updateCompanyLocationAction).mockResolvedValue({ kind: "invalid", fields: { location: [{ field: "postal_code", reason: "mismatch" }] }, reference: { status: 422, code: "invalid_location" } });
  render(<CompanySection />);
  await userEvent.click(await screen.findByRole("button", { name: "Editar ubicación" }));
  await userEvent.type(screen.getByRole("combobox", { name: "País" }), "México");
  await userEvent.click(await screen.findByRole("option", { name: "México" }));
  await userEvent.type(screen.getByLabelText("Código postal"), "01000");
  await userEvent.click(screen.getByRole("button", { name: "Guardar ubicación" }));
  expect(await screen.findByText("El código postal no corresponde al municipio.")).toBeVisible();
  expect(screen.getByLabelText("Código postal")).toHaveValue("01000");
  expect(screen.getByLabelText("Código postal")).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByRole("dialog")).toBeVisible();
  expect(sileo.error).toHaveBeenCalled();
  expect(screen.queryByText("No se guardó · ver aviso")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Código postal"), { target: { value: "02000" } });
  expect(screen.queryByText("El código postal no corresponde al municipio.")).not.toBeInTheDocument();
});
it("clears the rejected municipality on selection and submits its code", async () => {
  const location = { country: { id: "MX", name: "México" }, state: { id: "09", name: "Ciudad de México" }, municipality: null, postal_code: null, label: "Ciudad de México" };
  vi.mocked(loadCompanyStateAction).mockResolvedValue({ kind: "exists", company: { ...company, location }, role: "owner", industryLabel: "Tecnología", canViewTalentBase: true });
  vi.mocked(updateCompanyLocationAction).mockResolvedValue({ kind: "invalid", fields: { location: [{ field: "municipality", reason: "required" }] }, reference: { status: 422 } });
  render(<CompanySection />);
  await userEvent.click(await screen.findByRole("button", { name: "Editar ubicación" }));
  await userEvent.click(screen.getByRole("button", { name: "Guardar ubicación" }));
  expect(await screen.findByText("Completa este dato.")).toBeVisible();
  await userEvent.type(screen.getByRole("combobox", { name: "Municipio" }), "Benito");
  await userEvent.click(await screen.findByRole("option", { name: "Benito Juárez" }));
  expect(screen.queryByText("Completa este dato.")).not.toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: "Municipio" })).toHaveAttribute("aria-invalid", "false");
  await userEvent.click(screen.getByRole("button", { name: "Guardar ubicación" }));
  expect(updateCompanyLocationAction).toHaveBeenLastCalledWith({ location: { country: "MX", state: "09", municipality: "09014" }, updatedAt: company.updated_at });
});
it("blocks duplicate saves and reads without repeating an uncertain write", async () => {
  vi.mocked(loadCompanyStateAction).mockResolvedValue({ kind: "exists", company, role: "owner", industryLabel: "Tecnología", canViewTalentBase: true });
  const pending = deferred<Awaited<ReturnType<typeof updateCompanyLocationAction>>>();
  vi.mocked(updateCompanyLocationAction).mockReturnValue(pending.promise);
  render(<CompanySection />);
  await userEvent.click(await screen.findByRole("button", { name: "Editar ubicación" }));
  await userEvent.click(screen.getByRole("button", { name: "Guardar ubicación" }));
  expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
  fireEvent.submit(document.getElementById("company-location-edit")!);
  expect(updateCompanyLocationAction).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve({ kind: "no_response", reference: {} }));
  expect(screen.queryByRole("button", { name: "Guardar ubicación" })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Consultar ubicación" }));
  expect(await screen.findByRole("button", { name: "Guardar ubicación" })).toBeEnabled();
  expect(loadCompanyStateAction).toHaveBeenCalledTimes(2);
  expect(updateCompanyLocationAction).toHaveBeenCalledTimes(1);
});
it("reserves the result line below the create button instead of pushing it", async () => {
  vi.mocked(createCompanyAction).mockResolvedValue({ kind: "already_exists", reference: { status: 409, code: "already_exists" } });
  render(<CompanySection />); const user = await fill();
  const button = screen.getByRole("button", { name: "Crear empresa" });
  const slot = document.querySelector("[data-pf-action-status-slot]");
  expect(slot).toBeEmptyDOMElement();
  expect(button.compareDocumentPosition(slot!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await user.click(button);
  expect(await screen.findByText("No se creó · ver aviso")).toBeInTheDocument();
  expect(screen.getByText("No se creó · ver aviso").closest("[data-pf-action-status-slot]")).toBe(slot);
});
