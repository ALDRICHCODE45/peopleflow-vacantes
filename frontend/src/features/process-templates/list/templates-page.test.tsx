import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { told } from "@/components/feedback/testing";
import type { Template, TemplateList } from "../definition";
import { approval, direct, template } from "../testing";
import { TemplatesPage } from "./templates-page";
import { whatText } from "./texts";

const actions = vi.hoisted(() => ({ loadTemplatesAction: vi.fn(), createTemplateAction: vi.fn(), archiveTemplateAction: vi.fn(), assignTemplateUseAction: vi.fn() }));
vi.mock("../actions", () => actions);
vi.mock("@/components/ui/dropdown-menu", async () => (await import("@/components/data-table/test-menu")).menuDouble);
vi.mock("@/components/feedback/notify", () => import("@/components/feedback/testing"));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const client = (id: number, name: string) => ({ id: `cccccccc-0000-4000-8000-00000000000${id}`, name });
const directo = template(1, { name: "Directo", company_default: true }), visto = template(2, { name: "Con visto bueno", definition: approval, clients: [client(1, "Cerro Alto")] }), third = template(3, { name: "Volumen" });
const failed = (code: string) => ({ ok: false, code, reference: {} });
const show = async (items: Template[] = [directo, visto], over: Partial<TemplateList> = {}) => {
  actions.loadTemplatesAction.mockResolvedValue({ ok: true, data: { items, recommended_id: directo.id, can_edit: true, ...over } });
  render(<TemplatesPage />);
  await screen.findByRole("list", { name: "Plantillas" });
  return userEvent.setup();
};
const choose = async (user: ReturnType<typeof userEvent.setup>, name: string, item: string) => { await user.click(screen.getByRole("button", { name: `Acciones de ${name}` })); await user.click(await screen.findByRole("menuitem", { name: item })); };
const card = (name: string) => screen.getByRole("link", { name }).closest("li")!;

beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal("PointerEvent", MouseEvent); Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("the list", () => {
  it("shows each one with its path, who uses it and what stands out", async () => {
    await show([third, { ...visto, clients: [client(1, "Cerro Alto"), client(2, "Norte"), client(3, "Acme"), client(4, "Otro")] }, directo]);
    expect(within(within(card("Con visto bueno")).getByRole("list", { name: "Su camino" })).getAllByRole("listitem").map(step => step.textContent)).toEqual(["Nuevos", "Screening", "Screening OK", "Validación interna", "Visto bueno del cliente", "Entrevista con el cliente", "En proceso", "Placement"]);
    expect(card("Con visto bueno")).toHaveTextContent("La usan Cerro Alto Norte Acme y 1 más");
    expect(within(within(card("Con visto bueno")).getByRole("list", { name: "Lo que incluye" })).getAllByRole("listitem").map(fact => fact.textContent)).toEqual(["Tu cliente tiene 3 días para responder", "3 candidatos en 5 días hábiles"]);
    expect(card("Directo")).toHaveTextContent("Solo las columnas de siempre");
    // The one of the whole agency is first.
    expect(screen.getAllByRole("heading", { level: 2 }).map(name => name.textContent)).toEqual(["Directo", "Con visto bueno", "Volumen"]);
    expect(card("Directo")).toHaveTextContent("La usa toda la agencia");
    expect(card("Volumen")).toHaveTextContent("Todavía no la usa nadie");
    expect(screen.getByRole("link", { name: "Volumen" })).toHaveAttribute("href", `/empresa/plantillas/${third.id}`);
  });

  it("counts one thing as one", () => {
    const one = { ...direct, checklist: [{ id: directo.id, kind: "manual" as const, label: "a", importance: "required" as const, params: {} }], questions: [{ id: directo.id, type: "open" as const, prompt: "a" }], delivery: { candidates: 1, business_days: 1 } };
    expect(whatText(one)).toBe("1 requisito en la checklist · 1 pregunta al postularse · 1 candidato en 1 día hábil");
  });

  it("waits, says that it failed, and tries again", async () => {
    actions.loadTemplatesAction.mockRejectedValueOnce(new Error("offline"));
    render(<TemplatesPage />);
    expect(screen.getByRole("status")).toHaveTextContent("Cargando tus plantillas");
    expect(await screen.findByText("No pudimos cargar tus plantillas")).toBeInTheDocument();
    actions.loadTemplatesAction.mockResolvedValue({ ok: true, data: { items: [directo], recommended_id: null, can_edit: true } });
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("link", { name: "Directo" })).toBeInTheDocument();
  });

  it("lets a recruiter look, and says who changes them", async () => {
    await show([directo, visto], { can_edit: false });
    expect(screen.getByText(/Solo el dueño de la agencia las cambia/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("link", { name: "Directo" })).toBeInTheDocument();
  });
});

describe("a new one", () => {
  const open = async () => { const user = await show(); await user.click(screen.getByRole("button", { name: "Nueva plantilla" })); return user; };
  const send = () => screen.getByRole("button", { name: "Crear y abrir" });

  it("starts from the recommended one or from another, and opens", async () => {
    const user = await open();
    expect(screen.getByRole("radio", { name: "Directo" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Con visto bueno" }));
    await user.type(screen.getByRole("textbox", { name: "Nombre" }), "  Almacén ");
    actions.createTemplateAction.mockResolvedValue({ ok: true, data: third });
    await user.keyboard("{Enter}");
    expect(actions.createTemplateAction).toHaveBeenCalledExactlyOnceWith(expect.any(String), "Almacén", approval);
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/empresa/plantillas/${third.id}`));
  });

  it("says beside the name what is wrong with it, and keeps the same id", async () => {
    const user = await open(), name = screen.getByRole("textbox", { name: "Nombre" });
    await user.click(send());
    expect(name).toHaveAccessibleDescription("Escribe un nombre para la plantilla.");
    expect(actions.createTemplateAction).not.toHaveBeenCalled();
    actions.createTemplateAction.mockResolvedValue(failed("process_template_name_taken"));
    await user.type(name, "directo");
    await user.click(send());
    await waitFor(() => expect(name).toHaveAccessibleDescription("Ya tienes una plantilla con ese nombre."));
    expect(name).toHaveValue("directo");
    actions.createTemplateAction.mockResolvedValue(failed("process_template_limit"));
    await user.type(name, " 2");
    await user.click(send());
    await waitFor(() => expect(told.error).toHaveBeenCalledWith(expect.objectContaining({ description: "Llegaste a 50 plantillas, que es lo más que caben. Archiva una para crear otra." })));
    expect(new Set(actions.createTemplateAction.mock.calls.map(([id]) => id)).size).toBe(1);
  });
});

describe("what is done with one", () => {
  it("duplicates it with a name that is free and fits", async () => {
    const long = template(4, { name: "x".repeat(60) }), copy = template(5, { name: `Copia de ${"x".repeat(51)}` }), user = await show([long, copy]);
    actions.createTemplateAction.mockResolvedValue({ ok: true, data: third });
    await choose(user, long.name, "Duplicar");
    const [, name, definition] = actions.createTemplateAction.mock.calls[0];
    expect([name, name.length, definition]).toEqual([`Copia de ${"x".repeat(49)} 2`, 60, direct]);
    expect(push).toHaveBeenCalledWith(`/empresa/plantillas/${third.id}`);
  });

  it("is the one of the whole agency, one at a time, or stops being it", async () => {
    const user = await show();
    actions.assignTemplateUseAction.mockResolvedValue({ ok: true, data: null });
    await choose(user, "Con visto bueno", "Usarla en toda la agencia");
    expect(actions.assignTemplateUseAction).toHaveBeenLastCalledWith(null, visto.id);
    await waitFor(() => expect(card("Con visto bueno")).toHaveTextContent("La usan toda la agencia Cerro Alto"));
    expect(card("Directo")).toHaveTextContent("Todavía no la usa nadie");
    await choose(user, "Con visto bueno", "Dejar de usarla en toda la agencia");
    expect(actions.assignTemplateUseAction).toHaveBeenLastCalledWith(null, null);
    await waitFor(() => expect(card("Con visto bueno")).toHaveTextContent("La usa Cerro Alto"));
    actions.assignTemplateUseAction.mockResolvedValue(failed("uncertain"));
    await choose(user, "Directo", "Usarla en toda la agencia");
    await waitFor(() => expect(told.error).toHaveBeenCalled());
    expect(card("Directo")).toHaveTextContent("Todavía no la usa nadie");
  });

  it.each([
    ["Con visto bueno", "La usa Cerro Alto. Desde ahora sus vacantes nuevas empiezan con «Directo». Las vacantes que ya tienes no cambian."],
    ["Directo", "La usa toda la agencia. Desde ahora sus vacantes nuevas empiezan solo con las columnas de siempre. Las vacantes que ya tienes no cambian."],
    ["Volumen", "No la usa nadie. Las vacantes que ya tienes no cambian."],
  ])("says before archiving «%s» who stays without it, and with what", async (name, text) => {
    const user = await show([directo, visto, third]);
    await choose(user, name, "Archivar");
    const asked = await screen.findByRole("alertdialog", { name: `¿Archivar «${name}»?` });
    expect(asked).toHaveTextContent(text);
    actions.archiveTemplateAction.mockResolvedValue({ ok: true, data: null });
    await user.click(within(asked).getByRole("button", { name: "Archivar" }));
    await waitFor(() => expect(screen.queryByRole("link", { name })).toBeNull());
    expect(told.success).toHaveBeenCalledWith(expect.objectContaining({ title: `Archivaste «${name}»` }));
  });

  it("stays when it could not be archived", async () => {
    const user = await show();
    actions.archiveTemplateAction.mockRejectedValue(new Error("offline"));
    await choose(user, "Directo", "Archivar");
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Archivar" }));
    await waitFor(() => expect(told.error).toHaveBeenCalledWith(expect.objectContaining({ title: "No se pudo archivar «Directo»" })));
    expect(screen.getByRole("link", { name: "Directo", hidden: true })).toBeInTheDocument();
  });
});
