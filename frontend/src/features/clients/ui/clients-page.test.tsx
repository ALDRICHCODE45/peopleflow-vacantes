import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Client, Contact } from "../model";
import { ClientsPage } from "./clients-page";

const actions = vi.hoisted(() => ({ loadClientsAction: vi.fn(), loadContactsAction: vi.fn(), createContactAction: vi.fn(), editContactAction: vi.fn(), removeContactAction: vi.fn() }));
vi.mock("../actions", () => actions);
vi.mock("@/components/ui/dropdown-menu", async () => (await import("@/components/data-table/test-menu")).menuDouble);
const notify = vi.hoisted(() => vi.fn());
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: notify }));

const id = (n: number) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const client = (n: number, name: string, over: Partial<Client> = {}): Client => ({ id: id(n), name, kind: "client", active_contacts: 1, ...over });
const laura: Contact = { id: id(5), full_name: "Laura Méndez", email: "laura@cerroalto.mx", phone: "81 1234 5678", can_decide: true, disabled_at: null, email_bounced: false, reminders_off: false };
const mira: Contact = { ...laura, id: id(6), full_name: "Mira Cantú", email: "mira@cerroalto.mx", phone: null, can_decide: false, email_bounced: true, reminders_off: true };
const failure = (code: string, over = {}) => ({ ok: false as const, code, reference: {}, ...over });
const show = async (clients: Client[], contacts: Contact[] = [laura]) => {
  actions.loadClientsAction.mockResolvedValue({ ok: true, data: clients });
  actions.loadContactsAction.mockResolvedValue({ ok: true, data: contacts });
  const user = userEvent.setup();
  render(<ClientsPage />);
  await screen.findAllByRole("button", { name: new RegExp(clients[0].name) });
  return user;
};
const menu = async (user: ReturnType<typeof userEvent.setup>, who: string, item: string) => {
  await user.click(await screen.findByRole("button", { name: `Acciones de ${who}` }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
};

beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal("PointerEvent", MouseEvent); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("the list", () => {
  it("keeps clients and internal areas apart, and reads the persons only when somebody looks", async () => {
    const user = await show([client(1, "Distribuidora Cerro Alto", { active_contacts: 2 }), client(2, "Finanzas", { kind: "internal_area", active_contacts: 0 })]);
    expect(within(screen.getByRole("region", { name: "Clientes" })).getByRole("button")).toHaveTextContent("Distribuidora Cerro Alto2 personas");
    expect(within(screen.getByRole("region", { name: "Áreas internas" })).getByRole("button")).toHaveTextContent("FinanzasNadie todavía");
    expect(actions.loadContactsAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /Cerro Alto/ }));
    expect(await screen.findByText("Laura Méndez")).toBeVisible();
    expect(actions.loadContactsAction).toHaveBeenCalledExactlyOnceWith(id(1));
  });

  it("opens the only client by itself and says what the agency should know of each person", async () => {
    await show([client(1, "Cerro Alto", { active_contacts: 2 })], [laura, mira]);
    const rows = await screen.findAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("laura@cerroalto.mx81 1234 5678");
    expect(rows[0]).not.toHaveTextContent(/Solo ve|No le llegan|recordatorios/);
    expect(rows[1]).toHaveTextContent("Solo ve y pregunta");
    expect(rows[1]).toHaveTextContent("No le llegan los correos");
    expect(rows[1]).toHaveTextContent("Pidió no recibir recordatorios");
  });

  it("offers a search only when there are many, without minding accents", async () => {
    const many = ["Cerro Alto", "Café Bruma", "Tres", "Cuatro", "Cinco", "Seis", "Siete", "Ocho"].map((name, index) => client(index + 1, name));
    const user = await show(many);
    await user.type(screen.getByRole("searchbox", { name: "Buscar cliente" }), "cafe");
    expect(screen.getAllByRole("button").map(button => button.textContent)).toEqual([expect.stringContaining("Café Bruma")]);
    await user.type(screen.getByRole("searchbox"), "xx");
    await user.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    expect(screen.getAllByRole("button")).toHaveLength(8);
  });

  it("says where clients come from when there are none, and lets a failure be retried", async () => {
    actions.loadClientsAction.mockResolvedValueOnce(failure("uncertain")).mockResolvedValue({ ok: true, data: [] });
    render(<ClientsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Todavía no hay clientes")).toBeVisible();
    expect(screen.getByRole("link", { name: "Crear una vacante" })).toHaveAttribute("href", "/empresa/vacantes/borradores/nuevo");
  });

  it.each([["unauthenticated", "Tu sesión expiró"], ["forbidden", "No tienes acceso a los clientes"]])("explains %s", async (code, title) => {
    actions.loadClientsAction.mockResolvedValue(failure(code));
    render(<ClientsPage />);
    expect(await screen.findByText(title)).toBeVisible();
  });
});

describe("adding somebody", () => {
  it("starts with the form when there is nobody", async () => {
    const user = await show([client(1, "Cerro Alto", { active_contacts: 0 })], []);
    actions.createContactAction.mockResolvedValue({ ok: true, data: laura });
    const form = await screen.findByRole("group", { name: "Nuevo contacto" });
    expect(within(form).queryByRole("button", { name: "Cancelar" })).toBeNull();
    await user.type(within(form).getByLabelText("Nombre"), " Laura Méndez ");
    await user.type(within(form).getByLabelText("Correo"), "laura@cerroalto.mx");
    await user.type(within(form).getByLabelText("Teléfono (opcional)"), "81 1234 5678{Enter}");
    expect(actions.createContactAction).toHaveBeenCalledExactlyOnceWith(id(1), { full_name: "Laura Méndez", email: "laura@cerroalto.mx", phone: "81 1234 5678", can_decide: true });
    expect(await screen.findByRole("button", { name: "Acciones de Laura Méndez" })).toBeVisible();
    expect(screen.getByRole("button", { name: /Cerro Alto/ })).toHaveTextContent("1 persona");
    await waitFor(() => expect(screen.getByRole("button", { name: "Agregar persona" })).toHaveFocus());
  });

  it("keeps what was written when it is wrong, repeated or could not be saved", async () => {
    const user = await show([client(1, "Cerro Alto")]);
    await user.click(await screen.findByRole("button", { name: "Agregar persona" }));
    const form = screen.getByRole("group", { name: "Nuevo contacto" });
    await waitFor(() => expect(within(form).getByLabelText("Nombre")).toHaveFocus());
    await user.click(within(form).getByRole("button", { name: "Agregar" }));
    expect(within(form).getByText("Escribe su nombre")).toBeVisible();
    await user.type(within(form).getByLabelText("Nombre"), "Laura");
    await user.type(within(form).getByLabelText("Correo"), "laura@cerroalto.mx");
    actions.createContactAction.mockResolvedValueOnce(failure("contact_email_duplicate")).mockResolvedValueOnce(failure("uncertain"));
    await user.click(within(form).getByRole("button", { name: "Agregar" }));
    expect(await within(form).findByText("Ese correo ya está en la lista")).toBeVisible();
    expect(within(form).getByLabelText("Correo")).toHaveFocus();
    await user.click(within(form).getByRole("button", { name: "Agregar" }));
    expect(await within(form).findByText(/No pudimos confirmar que se guardó/)).toBeVisible();
    // Without a connection the call itself fails.
    actions.createContactAction.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await user.click(within(form).getByRole("button", { name: "Agregar" }));
    expect(await within(form).findByRole("button", { name: "Agregar" })).toBeEnabled();
    expect(within(form).getByText(/No pudimos confirmar que se guardó/)).toBeVisible();
    expect(within(form).getByLabelText("Correo")).toHaveValue("laura@cerroalto.mx");
  });
});

describe("correcting and removing", () => {
  it("edits everything but the address, and returns to the same person", async () => {
    const user = await show([client(1, "Cerro Alto")]);
    actions.editContactAction.mockResolvedValue({ ok: true, data: { ...laura, full_name: "Laura Méndez Ríos", phone: null, can_decide: false, email_bounced: undefined, reminders_off: undefined } });
    await menu(user, "Laura Méndez", "Editar datos");
    const form = await screen.findByRole("group", { name: "Editar a Laura Méndez" });
    expect(within(form).getByLabelText("Correo")).toHaveAttribute("readonly");
    await user.clear(within(form).getByLabelText("Teléfono (opcional)"));
    await user.click(within(form).getByRole("switch"));
    await user.click(within(form).getByRole("button", { name: "Guardar" }));
    expect(actions.editContactAction).toHaveBeenCalledExactlyOnceWith(id(1), laura.id, { full_name: "Laura Méndez", phone: null, can_decide: false });
    expect(await screen.findByText("Solo ve y pregunta")).toBeVisible();
    await waitFor(() => expect(screen.getByRole("button", { name: "Acciones de Laura Méndez Ríos" })).toHaveFocus());
  });

  it("notices that somebody else removed them", async () => {
    const user = await show([client(1, "Cerro Alto")]);
    actions.editContactAction.mockResolvedValue(failure("contact_disabled"));
    await menu(user, "Laura Méndez", "Editar datos");
    actions.loadContactsAction.mockResolvedValue({ ok: true, data: [] });
    await user.click(await screen.findByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.queryByText("Laura Méndez")).toBeNull());
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: "Laura ya no está en la lista" }));
  });

  it("asks before removing, says what happens, and keeps them when it fails", async () => {
    const user = await show([client(1, "Cerro Alto", { active_contacts: 2 })], [laura, mira]);
    actions.removeContactAction.mockResolvedValueOnce(failure("uncertain")).mockResolvedValueOnce({ ok: true, data: null });
    await menu(user, "Laura Méndez", "Quitar");
    const dialog = await screen.findByRole("alertdialog", { name: "¿Quitar a Laura?" });
    expect(dialog).toHaveTextContent("Deja de poder entrar en este momento, también con los enlaces que ya tiene. Lo que respondió se conserva.");
    expect(actions.removeContactAction).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "error", title: "No pudimos quitar a Laura" })));
    expect(screen.getByText("Laura Méndez")).toBeInTheDocument();
    actions.loadContactsAction.mockResolvedValue({ ok: true, data: [mira] });
    await user.click(within(dialog).getByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(screen.queryByText("Laura Méndez")).toBeNull());
    await waitFor(() => expect(screen.getByRole("button", { name: /Cerro Alto/ })).toHaveTextContent("1 persona"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Agregar persona" })).toHaveFocus());
  });
});
