import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { told } from "@/components/feedback/testing";
import type { Template, TemplateList } from "../definition";
import { approval, direct, template } from "../testing";
import { ClientTemplate } from "./client-template";
import { VacancyOrigin } from "./save-as-template";
import { DraftTemplate, NewVacancyTemplate } from "./vacancy-template";
import { whichTemplate, withQuestions } from "./which";

const actions = vi.hoisted(() => ({ loadTemplatesAction: vi.fn(), assignTemplateUseAction: vi.fn(), createTemplateAction: vi.fn(), loadVacancySettingsAction: vi.fn(), changeVacancyTemplateAction: vi.fn(), loadAsTemplateAction: vi.fn() }));
vi.mock("../actions", () => actions);
vi.mock("@/components/feedback/notify", () => import("@/components/feedback/testing"));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const cerro = { id: "cccccccc-0000-4000-8000-000000000001", name: "Cerro Alto" }, norte = { id: "cccccccc-0000-4000-8000-000000000002", name: "Norte" };
const question = { id: "0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c41", type: "open" as const, prompt: "¿Cuándo empiezas?" };
const directo = template(1, { name: "Directo" }), visto = template(2, { name: "Con visto bueno", definition: { ...approval, questions: [question] }, clients: [cerro] }), volumen = template(3, { name: "Volumen", company_default: true });
const list = (over: Partial<TemplateList> = {}): TemplateList => ({ items: [directo, visto, volumen], recommended_id: directo.id, can_edit: true, ...over });
const listed = (over?: Partial<TemplateList>) => actions.loadTemplatesAction.mockResolvedValue({ ok: true, data: list(over) });
const settings = (from: Template | null, can_change = true) => ({ ok: true, data: { template: from && { id: from.id, version: 1, name: from.name }, settings: { schema_version: 1, columns: {}, client: direct.client, interview: direct.interview }, can_change } });
const failed = (code: string) => ({ ok: false, code, reference: {} });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const inside = async (name: string | RegExp) => within(await screen.findByRole("dialog")).getByRole("button", { name });

beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal("PointerEvent", MouseEvent); listed(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("which one", () => {
  it("is the one chosen by hand, else the client's, the company's, the ready one, or none", () => {
    const of = (data: TemplateList, client: string | null, hand?: string) => { const which = whichTemplate(data, client, hand); return which && [which.template.name, which.why]; };
    expect(of(list(), cerro.id, directo.id)).toEqual(["Directo", "hand"]);
    expect(of(list(), cerro.id)).toEqual(["Con visto bueno", "client"]);
    expect(of(list(), norte.id)).toEqual(["Volumen", "company"]);
    expect(of(list({ items: [directo, visto] }), null)).toEqual(["Directo", "ready"]);
    expect(of(list(), norte.id, "gone")).toEqual(["Volumen", "company"]);
    expect(of(list({ items: [], recommended_id: null }), null)).toBeNull();
  });

  it("changes the questions of one for those of another, and never what somebody wrote", () => {
    const a = { id: "a", prompt: "A" }, b = { id: "b", prompt: "B" }, c = { id: "c", prompt: "C" }, mine = { id: "m", prompt: "Mía" };
    expect(withQuestions([], [], [a, b])).toEqual([a, b]);
    expect(withQuestions([a, mine, b], [a, b], [c])).toEqual([c, mine]);
    expect(withQuestions([{ id: "a", prompt: "A, con cambios" }, b], [a, b], [c])).toEqual([c, { id: "a", prompt: "A, con cambios" }]);
    expect(withQuestions([{ id: "a", prompt: "A, con cambios" }], [a], [a, c])).toEqual([{ id: "a", prompt: "A, con cambios" }, c]);
    expect(withQuestions([a], [a], [])).toEqual([]);
  });
});

describe("a new vacancy", () => {
  it("follows its client until somebody chooses one, and says why", async () => {
    const told = vi.fn(), show = (client: typeof cerro | null, gone = 0) => <NewVacancyTemplate client={client} gone={gone} onTemplate={told} />;
    const { rerender } = render(show(null)), user = userEvent.setup();
    expect(await screen.findByRole("heading", { name: "Trabajarán con «Volumen»" })).toBeInTheDocument();
    expect(screen.getByText("Es la de tu empresa")).toBeInTheDocument();
    rerender(show(cerro));
    expect(screen.getByText("Es la que usas con Cerro Alto")).toBeInTheDocument();
    expect(told.mock.lastCall![0].name).toBe("Con visto bueno");
    await user.click(button("Cambiar"));
    expect(await inside("Con visto bueno. La de Cerro Alto")).toHaveAttribute("aria-pressed", "true");
    await user.click(await inside("Directo"));
    rerender(show(norte));
    expect(screen.getByRole("heading", { name: "Trabajarán con «Directo»" })).toBeInTheDocument();
    expect(screen.getByText("La elegiste para esta vacante")).toBeInTheDocument();
    // Somebody archived the chosen one meanwhile: it goes back to the order of always.
    listed({ items: [visto, volumen], recommended_id: null });
    rerender(show(norte, 1));
    expect(await screen.findByRole("heading", { name: "Trabajarán con «Volumen»" })).toBeInTheDocument();
    expect(told.mock.lastCall![0].name).toBe("Volumen");
  });

  it("can go on without the templates, and says what is missing", async () => {
    actions.loadTemplatesAction.mockResolvedValue(failed("uncertain"));
    const chosen = vi.fn();
    render(<NewVacancyTemplate client={null} gone={0} onTemplate={chosen} />);
    expect(await screen.findByText(/pero sin sus preguntas/)).toBeInTheDocument();
    expect(chosen).not.toHaveBeenCalled();
    listed();
    await userEvent.click(button("Reintentar"));
    await waitFor(() => expect(chosen).toHaveBeenCalled());
  });
});

describe("a draft that is saved", () => {
  it("asks before replacing how it is configured", async () => {
    actions.loadVacancySettingsAction.mockResolvedValue(settings(directo));
    const changed = vi.fn(), user = userEvent.setup();
    render(<DraftTemplate vacancy="v" client={cerro} onChanged={changed} />);
    expect(await screen.findByRole("heading", { name: "Trabaja con «Directo»" })).toBeInTheDocument();
    expect(await screen.findByText("Con Cerro Alto usas «Con visto bueno»")).toBeInTheDocument();
    await user.click(button("Cambiar"));
    await user.click(await inside(/^Con visto bueno/));
    const asked = await screen.findByRole("alertdialog", { name: "¿Cambiar a «Con visto bueno»?" });
    expect(asked).toHaveTextContent("Lo que hayas ajustado ahí se pierde.");
    expect(actions.changeVacancyTemplateAction).not.toHaveBeenCalled();
    actions.changeVacancyTemplateAction.mockResolvedValue(settings(visto));
    await user.click(within(asked).getByRole("button", { name: "Cambiar plantilla" }));
    expect(await screen.findByRole("heading", { name: "Trabaja con «Con visto bueno»" })).toBeInTheDocument();
    expect(actions.changeVacancyTemplateAction).toHaveBeenCalledExactlyOnceWith("v", visto.id);
    expect(changed).toHaveBeenCalledExactlyOnceWith(visto, directo);
    expect(told.success).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringContaining("Guarda el borrador") }));
  });

  it("says why it could not, and is not there once it is published", async () => {
    actions.loadVacancySettingsAction.mockResolvedValueOnce(settings(directo)).mockResolvedValue(settings(directo, false));
    actions.changeVacancyTemplateAction.mockResolvedValue(failed("vacancy_already_published"));
    const user = userEvent.setup(), changed = vi.fn(), { container } = render(<DraftTemplate vacancy="v" client={null} onChanged={changed} />);
    await user.click(await screen.findByRole("button", { name: "Cambiar" }));
    await user.click(await inside(/^Volumen/));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cambiar plantilla" }));
    await waitFor(() => expect(told.error).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringContaining("Ya está publicada") })));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(changed).not.toHaveBeenCalled();
  });
});

describe("the one of a client", () => {
  it("is changed by the owner, and can go back to the company's", async () => {
    const user = userEvent.setup();
    render(<ClientTemplate client={norte} />);
    expect(await screen.findByText("La de tu empresa. No tiene una propia")).toBeInTheDocument();
    actions.assignTemplateUseAction.mockResolvedValue({ ok: true, data: null });
    await user.click(button("Cambiar"));
    expect(await inside(/^Sin una propia/)).toHaveTextContent("Usa «Volumen», la de tu empresa");
    await user.click(await inside(/^Directo/));
    expect(await screen.findByText("Sus vacantes nuevas empiezan así")).toBeInTheDocument();
    expect(actions.assignTemplateUseAction).toHaveBeenLastCalledWith(norte.id, directo.id);
    await user.click(button("Cambiar"));
    await user.click(await inside(/^Sin una propia/));
    expect(await screen.findByText("La de tu empresa. No tiene una propia")).toBeInTheDocument();
    expect(actions.assignTemplateUseAction).toHaveBeenLastCalledWith(norte.id, null);
    actions.assignTemplateUseAction.mockRejectedValue(new Error("offline"));
    await user.click(button("Cambiar"));
    await user.click(await inside(/^Directo/));
    await waitFor(() => expect(told.error).toHaveBeenCalled());
    expect(screen.getByText("La de tu empresa. No tiene una propia")).toBeInTheDocument();
  });

  it("is only seen by a recruiter", async () => {
    listed({ can_edit: false });
    render(<ClientTemplate client={cerro} />);
    expect(await screen.findByRole("heading", { name: "Con visto bueno" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("saving one from a vacancy", () => {
  const open = async (client: typeof cerro | null = norte) => {
    actions.loadVacancySettingsAction.mockResolvedValue(settings(directo));
    actions.loadAsTemplateAction.mockResolvedValue({ ok: true, data: { definition: approval } });
    const user = userEvent.setup();
    render(<VacancyOrigin vacancy="v" title="Jefe de Almacén" client={client} />);
    await user.click(await screen.findByRole("button", { name: "Guardar como plantilla" }));
    await screen.findByRole("list", { name: "Su camino" });
    return user;
  };
  const save = () => inside("Guardar plantilla");

  it("proposes a name and its client, says what is kept, and saves once", async () => {
    const user = await open();
    expect(screen.getByRole("textbox", { name: "Nombre" })).toHaveValue("Como trabajamos con Norte");
    expect(screen.getByText("No se guardan el puesto, el sueldo, el equipo ni los candidatos.")).toBeInTheDocument();
    actions.createTemplateAction.mockResolvedValueOnce(failed("process_template_name_taken")).mockResolvedValue({ ok: true, data: { ...directo, name: "Nuestra" } });
    actions.assignTemplateUseAction.mockResolvedValue({ ok: true, data: null });
    await user.click(await save());
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Nombre" })).toHaveAccessibleDescription("Ya tienes una plantilla con ese nombre."));
    expect(actions.assignTemplateUseAction).not.toHaveBeenCalled();
    await user.clear(screen.getByRole("textbox", { name: "Nombre" })); await user.type(screen.getByRole("textbox", { name: "Nombre" }), "Nuestra");
    await user.click(await save());
    await waitFor(() => expect(told.success).toHaveBeenCalledWith(expect.objectContaining({ title: "Guardaste «Nuestra»", description: "Las vacantes nuevas de Norte empiezan así." })));
    const [[first], [second, name, definition]] = actions.createTemplateAction.mock.calls;
    expect([second === first, name, definition]).toEqual([true, "Nuestra", approval]);
    expect(actions.assignTemplateUseAction).toHaveBeenCalledExactlyOnceWith(norte.id, first);
  });

  it("does not give it to the client when it is turned off, and says when that part failed", async () => {
    let user = await open();
    actions.createTemplateAction.mockResolvedValue({ ok: true, data: directo });
    await user.click(screen.getByRole("switch", { name: "Usarla con Norte" }));
    await user.click(await save());
    await waitFor(() => expect(told.success).toHaveBeenCalled());
    expect(actions.assignTemplateUseAction).not.toHaveBeenCalled();
    cleanup();
    user = await open();
    actions.assignTemplateUseAction.mockResolvedValue(failed("uncertain"));
    await user.click(await save());
    await waitFor(() => expect(told.warning).toHaveBeenCalledWith(expect.objectContaining({ description: "Pero no quedó para Norte. Elígela en su ficha, en Clientes." })));
  });

  it("says where the vacancy came from, and only the owner saves it", async () => {
    listed({ can_edit: false });
    actions.loadVacancySettingsAction.mockResolvedValue(settings(directo));
    render(<VacancyOrigin vacancy="v" title="Jefe" client={null} />);
    expect(await screen.findByText("«Directo»")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cambiar" })).toHaveAttribute("href", "/empresa/vacantes/borradores/v#draft-template");
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    actions.loadVacancySettingsAction.mockResolvedValue(settings(directo, false));
    render(<VacancyOrigin vacancy="v" title="Jefe" client={null} />);
    expect(await screen.findByText("«Directo»")).toBeInTheDocument();
    // It opens the template that it came from, and nothing else can be done from here.
    expect(screen.getAllByRole("link").map(link => link.getAttribute("href"))).toEqual([`/empresa/plantillas/${directo.id}`]);
  });
});
