import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Client, Contact } from "../model";
import { ClientsPage } from "./clients-page";


const actions = vi.hoisted(() => ({
  loadClientsAction: vi.fn(), loadContactsAction: vi.fn(),
  createContactAction: vi.fn(), editContactAction: vi.fn(), removeContactAction: vi.fn(),
  addClientAction: vi.fn(),
}));
vi.mock("../actions", () => actions);
vi.mock("@/features/process-templates/pick/client-template", () => ({ ClientTemplate: ({ client }: { client: { name: string } }) => <p>Plantilla de {client.name}</p> }));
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
  await screen.findByRole("heading", { name: "Clientes y áreas", level: 1 });
  return user;
};

const open = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.click(screen.getByRole("button", { name }));
  return screen.findByRole("dialog", { name });
};
const row = (name: string) => screen.getByRole("button", { name }).closest("li") as HTMLElement;

const menu = async (user: ReturnType<typeof userEvent.setup>, who: string, item: string) => {
  await user.click(await screen.findByRole("button", { name: `Acciones de ${who}` }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
};

beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal("PointerEvent", MouseEvent); Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });


describe("the page", () => {
  it("says what it is for", async () => {
    await show([client(1, "Cerro Alto")]);
    expect(screen.getByText("Para quién reclutas")).toBeVisible();
    expect(screen.getByText("Aquí guardas a quienes revisan a tus candidatos. Les llega un correo y responden sin crear una cuenta.")).toBeVisible();
  });

  it("sums up the list, and only stands out when somebody is missing", async () => {
    const metric = (label: string) => screen.getByRole("group", { name: label });
    await show([client(1, "Cerro Alto", { active_contacts: 5 }), client(2, "Finanzas", { kind: "internal_area", active_contacts: 0 }), client(3, "Otra", { active_contacts: 2 })]);
    expect(metric("Clientes y áreas")).toHaveTextContent("3");
    expect(metric("Personas que revisan")).toHaveTextContent("7");
    expect(metric("Falta agregar a alguien")).toHaveTextContent("1no puede recibir candidatos");
    cleanup();
    await show([client(1, "Cerro Alto")]);
    expect(metric("Falta agregar a alguien")).toHaveTextContent("0todos pueden recibir");
  });

  it("explains the three steps when there is nobody, and starts them", async () => {
    const user = await show([]);
    expect(screen.getByText("Todavía no hay clientes")).toBeVisible();
    expect(screen.getAllByRole("listitem").map(item => item.textContent)).toEqual([
      "1Agrega a tu clienteO al área de tu empresa que pide gente.", "2Di quién revisaSu nombre y su correo, nada más.", "3Envía candidatosDesde el tablero de una vacante. Responden con un toque."]);
    await user.click(screen.getByRole("button", { name: "Agregar cliente" }));
    expect(await screen.findByRole("dialog", { name: "Agregar cliente" })).toBeVisible();
  });
});

describe("coming from a report", () => {
  afterEach(() => window.history.replaceState(null, "", "/empresa/clientes"));
  it("opens the client of the address, and nothing when it is not there", async () => {
    const all = [client(1, "Cerro Alto"), client(2, "Café Bruma")];
    window.history.replaceState(null, "", `/empresa/clientes?cliente=${all[1].id}`);
    await show(all);
    expect(await screen.findByRole("dialog", { name: /Café Bruma/ })).toBeVisible();
    cleanup();
    window.history.replaceState(null, "", "/empresa/clientes?cliente=otro");
    await show(all);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the list", () => {
  const both = [client(1, "Cerro Alto", { active_contacts: 2 }), client(2, "Finanzas", { kind: "internal_area", active_contacts: 0 })];
  const names = () => screen.getAllByRole("listitem").map(item => within(item).getAllByRole("button")[0].textContent);

  it("keeps clients and internal areas apart, with how many of each", async () => {
    const user = await show(both);
    expect(screen.getAllByRole("tab").map(tab => tab.textContent)).toEqual(["Todos2", "Clientes1", "Áreas internas1"]);
    expect(names()).toEqual(["Cerro Alto", "Finanzas"]);
    await user.click(screen.getByRole("tab", { name: /^Clientes/ }));
    expect(names()).toEqual(["Cerro Alto"]);
    await user.click(screen.getByRole("tab", { name: /Áreas/ }));
    expect(names()).toEqual(["Finanzas"]);
  });

  it("offers to add what an empty tab is missing", async () => {
    const user = await show([both[0]]);
    await user.click(screen.getByRole("tab", { name: /Áreas/ }));
    expect(screen.getByText("No hay áreas internas")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Agregar área interna" }));
    const dialog = await screen.findByRole("dialog", { name: "Agregar cliente" });
    expect(within(dialog).getByRole("button", { name: "Área interna" })).toHaveAttribute("aria-pressed", "true");
  });

  it("finds by name without minding accents, and says when there is nothing", async () => {
    const user = await show([client(1, "Café Bruma"), client(2, "Cerro Alto")]);
    const search = screen.getByRole("searchbox", { name: "Buscar cliente o área" });
    await user.type(search, "cafe");
    expect(names()).toEqual(["Café Bruma"]);
    await user.type(search, "x");
    expect(screen.getByText("Nadie se llama como «cafex» aquí.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    expect(names()).toEqual(["Café Bruma", "Cerro Alto"]);
  });

  it("says who looks at the candidates, and offers to add somebody only where nobody does", async () => {
    await show(both);
    expect(row("Cerro Alto")).toHaveTextContent("2 personas revisan");
    expect(within(row("Cerro Alto")).queryByRole("button", { name: /Agregar persona/ })).toBeNull();
    expect(row("Finanzas")).toHaveTextContent("Nadie recibe candidatos todavía");
    expect(within(row("Finanzas")).getByRole("button", { name: "Agregar persona a Finanzas" })).toHaveTextContent("Agregar persona");
  });
});

describe("one client", () => {
  it("opens with the keyboard and gives the focus back to its row", async () => {
    const user = await show([client(1, "Cerro Alto")]);
    screen.getByRole("button", { name: "Cerro Alto" }).focus();
    await user.keyboard("{Enter}");
    const sheet = await screen.findByRole("dialog", { name: "Cerro Alto" });
    expect(await within(sheet).findByText("Laura Méndez")).toBeVisible();
    await user.click(within(sheet).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(screen.getByRole("button", { name: "Cerro Alto" })).toHaveFocus());
  });

  it("says what the agency should know of each person", async () => {
    const sheet = await open(await show([client(1, "Cerro Alto", { active_contacts: 2 })], [laura, mira]), "Cerro Alto");
    const item = (await within(sheet).findByText("Mira Cantú")).closest("li") as HTMLElement;
    expect(item).toHaveTextContent("Solo ve y pregunta");
    expect(item).toHaveTextContent("No le llegan los correos. Confirma su dirección: si está mal, quita a esta persona y agrégala con la correcta.");
    expect(item).toHaveTextContent("Pidió no recibir recordatorios. Los envíos nuevos sí le llegan.");
    expect(within(sheet).getByText("Laura Méndez").closest("li")).toHaveTextContent("Laura Méndezlaura@cerroalto.mx81 1234 5678");
  });

  it("always offers to add somebody, and opens the form only when asked", async () => {
    const user = await show([client(1, "Cerro Alto", { active_contacts: 0 })], []);
    const sheet = await open(user, "Cerro Alto");
    expect(within(sheet).getByRole("heading", { name: "¿Quién revisa a los candidatos?" })).toBeVisible();
    expect(within(sheet).getByRole("button", { name: "Agregar persona" }).closest("[data-slot=sheet-footer]")).not.toBeNull();
    expect(within(sheet).queryByRole("textbox")).toBeNull();
    await user.click(within(sheet).getByRole("button", { name: "Agregar persona" }));
    expect(within(sheet).getByLabelText("Nombre")).toHaveFocus();
    // The panel does one thing at a time, and its actions never leave the foot.
    expect(within(sheet).queryByRole("button", { name: "Agregar persona" })).toBeNull();
    for (const name of ["Cancelar", "Agregar"]) expect(within(sheet).getByRole("button", { name }).closest("[data-slot=sheet-footer]")).not.toBeNull();
    await user.click(within(sheet).getByRole("button", { name: "Cancelar" }));
    expect(within(sheet).getByRole("button", { name: "Agregar persona" })).toHaveFocus();
  });

  it("asks before losing what was written", async () => {
    const user = await show([client(1, "Cerro Alto", { active_contacts: 0 })], []);
    await user.click(screen.getByRole("button", { name: "Agregar persona a Cerro Alto" }));
    const sheet = await screen.findByRole("dialog", { name: "Cerro Alto" });
    await user.type(within(sheet).getByLabelText("Nombre"), "Ana");
    await user.click(within(sheet).getByRole("button", { name: "Cerrar" }));
    await user.click(within(await screen.findByRole("alertdialog", { name: "¿Descartar lo que escribiste?" })).getByRole("button", { name: "Seguir editando" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(within(sheet).getByLabelText("Nombre")).toHaveValue("Ana");
    await user.click(within(sheet).getByRole("button", { name: "Cerrar" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Descartar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("lets a failed list of persons be loaded again", async () => {
    const user = await show([client(1, "Cerro Alto")]);
    actions.loadContactsAction.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const sheet = await open(user, "Cerro Alto");
    expect(await within(sheet).findByText("No pudimos cargar a las personas")).toBeVisible();
    await user.click(within(sheet).getByRole("button", { name: "Reintentar" }));
    expect(await within(sheet).findByText("Laura Méndez")).toBeVisible();
  });
});

describe("adding somebody", () => {
  const ready = async () => {
    const user = await show([client(1, "Cerro Alto", { active_contacts: 0 })], []);
    await user.click(screen.getByRole("button", { name: "Agregar persona a Cerro Alto" }));
    const sheet = await screen.findByRole("dialog", { name: "Cerro Alto" });
    await waitFor(() => expect(within(sheet).getByLabelText("Nombre")).toHaveFocus());
    return { user, sheet };
  };

  it("says so, updates the row and gives the focus back", async () => {
    const { user, sheet } = await ready();
    actions.createContactAction.mockResolvedValue({ ok: true, data: laura });
    await user.type(within(sheet).getByLabelText("Nombre"), "Laura Méndez");
    await user.type(within(sheet).getByLabelText("Correo"), "laura@cerroalto.mx{Enter}");
    expect(await within(sheet).findByText("laura@cerroalto.mx")).toBeVisible();
    expect(actions.createContactAction).toHaveBeenCalledExactlyOnceWith(id(1), { full_name: "Laura Méndez", email: "laura@cerroalto.mx", phone: null, can_decide: true });
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Agregaste a Laura", description: "Ya puedes elegir a esta persona al enviar candidatos." }));
    expect(within(sheet).getByRole("button", { name: "Agregar persona" })).toHaveFocus();
    await user.keyboard("{Escape}");
    // Its «Agregar persona» is gone, so the focus lands on the row.
    await waitFor(() => expect(screen.getByRole("button", { name: "Cerro Alto" })).toHaveFocus());
    expect(row("Cerro Alto")).toHaveTextContent("1 persona revisa");
  });

  it("keeps what was written when it is wrong, repeated or could not be saved", async () => {
    const { user, sheet } = await ready();
    const add = within(sheet).getByRole("button", { name: "Agregar" });
    await user.click(add);
    expect(within(sheet).getByText("Escribe su nombre")).toBeVisible();
    await user.type(within(sheet).getByLabelText("Nombre"), "Laura");
    await user.type(within(sheet).getByLabelText("Correo"), "laura@cerroalto.mx");
    actions.createContactAction.mockResolvedValueOnce(failure("contact_email_duplicate"));
    await user.click(add);
    expect(await within(sheet).findByText("Ese correo ya está en la lista")).toBeVisible();
    actions.createContactAction.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await user.click(add);
    expect(await within(sheet).findByText(/No pudimos confirmar que se guardó/)).toBeVisible();
    expect(add).toBeEnabled();
    expect(within(sheet).getByLabelText("Correo")).toHaveValue("laura@cerroalto.mx");
  });
});

describe("correcting and removing", () => {
  it("corrects everything but the address, and keeps what is known of it", async () => {
    const user = await show([client(1, "Cerro Alto")], [mira]);
    const sheet = await open(user, "Cerro Alto");
    actions.editContactAction.mockResolvedValue({ ok: true, data: { ...mira, can_decide: true, email_bounced: undefined, reminders_off: undefined } });
    await menu(user, "Mira Cantú", "Editar datos");
    const form = await within(sheet).findByRole("group", { name: "Editar a Mira Cantú" });
    expect(within(form).getByLabelText("Correo")).toHaveAttribute("readonly");
    await user.click(within(form).getByRole("switch"));
    await user.click(within(sheet).getByRole("button", { name: "Guardar" }));
    expect(actions.editContactAction).toHaveBeenCalledExactlyOnceWith(id(1), mira.id, { full_name: "Mira Cantú", phone: null, can_decide: true });
    await waitFor(() => expect(within(sheet).queryByText("Solo ve y pregunta")).toBeNull());
    expect(within(sheet).getByText(/No le llegan los correos/)).toBeVisible();
    expect(within(sheet).getByRole("button", { name: "Acciones de Mira Cantú" })).toHaveFocus();
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Cambios guardados" }));
  });

  it("notices that somebody else removed them", async () => {
    const user = await show([client(1, "Cerro Alto")]);
    const sheet = await open(user, "Cerro Alto");
    actions.editContactAction.mockResolvedValue(failure("contact_disabled"));
    await menu(user, "Laura Méndez", "Editar datos");
    actions.loadContactsAction.mockResolvedValue({ ok: true, data: [] });
    await user.click(await within(sheet).findByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(within(sheet).queryByText("Laura Méndez")).toBeNull());
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: "Laura ya no está en la lista", description: "Alguien de tu equipo quitó a esta persona." }));
  });

  it("asks before removing, says what happens, and keeps them when it fails", async () => {
    const user = await show([client(1, "Cerro Alto", { active_contacts: 2 })], [laura, mira]);
    const sheet = await open(user, "Cerro Alto");
    actions.removeContactAction.mockResolvedValueOnce(failure("uncertain")).mockResolvedValueOnce({ ok: true, data: null });
    await menu(user, "Laura Méndez", "Quitar");
    const dialog = await screen.findByRole("alertdialog", { name: "¿Quitar a Laura?" });
    expect(dialog).toHaveTextContent("Deja de poder entrar en este momento, también con los enlaces que ya tiene. Lo que respondió se conserva.");
    expect(actions.removeContactAction).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "error", title: "No pudimos quitar a Laura", description: "Vuelve a intentarlo. Mientras tanto sigue teniendo acceso." })));
    expect(within(sheet).getByText("Laura Méndez")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(within(sheet).queryByText("Laura Méndez")).toBeNull());
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Laura ya no tiene acceso" }));
  });
});

describe("adding a client", () => {
  const dialogOf = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(screen.getByRole("button", { name: "Agregar cliente" }));
    const dialog = await screen.findByRole("dialog", { name: "Agregar cliente" });
    if (name) await user.type(within(dialog).getByLabelText("Nombre"), name);
    return dialog;
  };

  it("puts it in its place and goes on with its first person", async () => {
    const user = await show([client(2, "Zinc"), client(1, "Cerro Alto")]);
    await user.click(screen.getByRole("tab", { name: /^Clientes/ }));
    actions.addClientAction.mockResolvedValue({ ok: true, data: client(9, "Finanzas", { kind: "internal_area", active_contacts: 0 }) });
    actions.loadContactsAction.mockResolvedValue({ ok: true, data: [] });
    const dialog = await dialogOf(user, "  Finanzas ");
    await user.click(within(dialog).getByRole("button", { name: "Área interna" }));
    await user.click(within(dialog).getByRole("button", { name: "Continuar" }));
    expect(actions.addClientAction).toHaveBeenCalledExactlyOnceWith("internal_area", "Finanzas");
    const sheet = await screen.findByRole("dialog", { name: "Finanzas" });
    expect(within(sheet).getByRole("group", { name: "Nuevo contacto" })).toBeVisible();
    await user.click(within(sheet).getByRole("button", { name: "Cancelar" }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getAllByRole("listitem").map(item => within(item).getAllByRole("button")[0].textContent)).toEqual(["Cerro Alto", "Finanzas", "Zinc"]);
  });

  it.each([
    ["already_exists", "Ya tienes un cliente con ese nombre"], ["invalid_name", "Escribe un nombre de hasta 160 caracteres"],
    ["company_not_active", "Tu empresa no puede agregar clientes por ahora. Revisa su estado en Configuración."],
    ["no_response", "No pudimos confirmar que se guardó. Revisa tu conexión y vuelve a intentar."],
  ])("keeps the name and explains %s", async (code, text) => {
    const user = await show([client(1, "Cerro Alto")]);
    actions.addClientAction.mockResolvedValue(failure(code));
    const dialog = await dialogOf(user, "Cerro Alto{Enter}");
    expect(await within(dialog).findByText(text)).toBeVisible();
    expect(within(dialog).getByLabelText("Nombre")).toHaveValue("Cerro Alto");
  });

  it("does not stay busy without a connection", async () => {
    const user = await show([client(1, "Cerro Alto")]);
    actions.addClientAction.mockRejectedValue(new TypeError("Failed to fetch"));
    const dialog = await dialogOf(user, "Otra{Enter}");
    expect(await within(dialog).findByText(/No pudimos confirmar/)).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Continuar" })).toBeEnabled();
  });
});

describe("when the list does not load", () => {
  it("can be tried again", async () => {
    actions.loadClientsAction.mockResolvedValueOnce(failure("uncertain")).mockResolvedValue({ ok: true, data: [] });
    render(<ClientsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Todavía no hay clientes")).toBeVisible();
  });

  it.each([["unauthenticated", "Tu sesión expiró"], ["forbidden", "No tienes acceso a los clientes"]])("explains %s and offers nothing that cannot be done", async (code, title) => {
    actions.loadClientsAction.mockResolvedValue(failure(code));
    render(<ClientsPage />);
    expect(await screen.findByText(title)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Agregar cliente" })).toBeNull();
  });
});
