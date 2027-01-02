import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createPortal } from "react-dom";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { told } from "@/components/feedback/testing";
import type { Definition, Template } from "../definition";
import { TemplatePanel } from "../panels/template-panel";
import { insertColumn, setSteps } from "../edit";
import { approval, direct, template } from "../testing";
import { measure, xOf } from "./geometry";
import { TemplateEditor } from "./template-editor";
import { SizeOverrideContext } from "./use-container-size";

vi.mock("@/components/feedback/notify", () => import("@/components/feedback/testing"));
vi.mock("@/features/vacancy-checklist/editor/criterion-dialog", () => ({ CriterionFields: () => null }));

const SIZE = { width: 1140, height: 760 };
beforeEach(() => {
  told.info.mockClear();
  vi.stubGlobal("PointerEvent", MouseEvent);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ ...SIZE, left: 0, top: 0, right: 1140, bottom: 760, x: 0, y: 0, toJSON: () => null });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function show({ definition = approval, readOnly = false, size = SIZE, saves = true, ...more }: { definition?: Definition; readOnly?: boolean; size?: typeof SIZE; saves?: boolean } & Partial<Template> = {}) {
  const onSave = vi.fn(async () => saves);
  render(<SizeOverrideContext.Provider value={size}><TemplateEditor template={template(1, { name: "Volumen", definition, ...more })} readOnly={readOnly} renderPanel={props => <TemplatePanel {...props} />} onSave={onSave} backHref="/empresa/plantillas" /></SizeOverrideContext.Provider>);
  return onSave;
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const panel = () => screen.getByRole("complementary", { name: "Lo que estás cambiando" });
const path = () => [...document.querySelectorAll("[data-open^='column:']")].map(one => one.getAttribute("aria-label"));
const tipped = () => told.info.mock.lastCall![0];
const pointer = (type: string, x: number, y: number, target: EventTarget = window) => act(() => { target.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true })); });

describe("the path", () => {
  it("adds a column in its place, and its name is what comes next", async () => {
    show({ definition: direct });
    await userEvent.click(button("Agregar una columna antes de En proceso"));
    expect(path()).toEqual(["Nuevos", "Screening", "Screening OK", "Columna nueva", "En proceso", "Placement"]);
    expect(within(panel()).getByRole("textbox", { name: "Nombre en tu tablero" })).toHaveFocus();
  });

  it("puts a piece by choosing it and then its place, and explains where it cannot go", async () => {
    show({ definition: direct });
    const user = userEvent.setup();
    await user.click(button("Paso"));
    expect(screen.getByRole("status")).toHaveTextContent("Toca la columna donde va «Paso»");
    await user.click(button("Placement"));
    expect(tipped().title).toBe("A «Placement» llega quien ya se contrató: ahí no hay pasos");
    await user.click(button("En proceso"));
    expect(within(panel()).getByRole("heading", { name: "Pasos de «En proceso»" })).toHaveFocus();
    await user.keyboard("{Escape}");
    await user.click(button("Checklist"));
    await user.keyboard("{Escape}");
    expect(screen.queryByText(/Toca la columna/)).toBeNull();
    await user.click(button("Entrevista"));
    expect(screen.getByRole("status")).toHaveTextContent("Toca la columna donde va «Entrevista»");
    await user.click(button("En proceso"));
    expect(within(panel()).getByRole("heading", { level: 2 })).toHaveTextContent("Entrevista en «En proceso»");
  });

  it("has twelve columns of its own at most", async () => {
    let full = direct; for (let i = 0; i < 12; i++) full = insertColumn(full, 2, "other")!.definition;
    show({ definition: full });
    expect(screen.queryByRole("button", { name: /^Agregar una columna/ })).toBeNull();
    await userEvent.click(button("Columna"));
    expect(tipped().title).toBe("Ya tienes 12 columnas tuyas. Quita una para agregar otra");
  });

  it("takes a column away, says where the delivery counts now, and brings it back", async () => {
    show();
    const user = userEvent.setup();
    await user.click(button("Visto bueno del cliente"));
    await user.click(button("Quitar columna"));
    expect(path()).not.toContain("Visto bueno del cliente");
    const notice = tipped();
    expect([notice.title, notice.description]).toEqual(["Quitaste «Visto bueno del cliente»", "Ahora cuenta como entregado «Entrevista con el cliente»."]);
    expect(button("Entregado en Entrevista con el cliente")).toBeInTheDocument();
    act(() => { notice.action?.onClick(); });
    expect(path()[4]).toBe("Visto bueno del cliente");
    expect(button("Entregado en Visto bueno del cliente")).toBeInTheDocument();
    expect(button("Guardar")).toBeDisabled();
  });
});

describe("dragging", () => {
  const g = measure(SIZE.width, SIZE.height, 5);
  it("drops a piece on a column, and the click that ends it opens nothing else", () => {
    show({ definition: direct });
    const piece = button("Checklist"), x = xOf(g, 1);
    pointer("pointerdown", 500, 720, piece);
    pointer("pointermove", 503, 720);
    expect(button("Screening")).toHaveAttribute("data-on", "false");
    pointer("pointermove", x, g.base);
    expect(button("Screening")).toHaveAttribute("data-on", "true");
    pointer("pointerup", x, g.base);
    fireEvent.click(button("Nuevos"));
    expect(button("Checklist en Screening")).toBeInTheDocument();
    expect(within(panel()).getByRole("heading", { name: "Checklist" })).toBeInTheDocument();
  });

  it("drops a column between two, and lets go outside", () => {
    show({ definition: direct });
    pointer("pointerdown", 500, 720, button("Visto bueno"));
    pointer("pointermove", (xOf(g, 2) + xOf(g, 3)) / 2, g.base);
    pointer("pointerup", (xOf(g, 2) + xOf(g, 3)) / 2, g.base);
    expect(path()[3]).toBe("Visto bueno");
    cleanup();
    show({ definition: direct });
    pointer("pointerdown", 500, 720, button("Visto bueno"));
    pointer("pointermove", 300, 750);
    pointer("pointerup", 300, 750);
    expect(path()).toHaveLength(5);
  });

  it("moves a column while it goes, and Escape leaves it where it was", () => {
    show({ definition: direct });
    pointer("pointerdown", xOf(g, 1), g.base, button("Screening"));
    pointer("pointermove", xOf(g, 3), g.base);
    expect(path()).toEqual(["Nuevos", "Screening OK", "En proceso", "Screening", "Placement"]);
    fireEvent.keyDown(window, { key: "Escape" });
    pointer("pointerup", xOf(g, 3), g.base);
    expect(path()[1]).toBe("Screening");
    pointer("pointerdown", xOf(g, 0), g.base, button("Nuevos"));
    pointer("pointermove", xOf(g, 3), g.base);
    expect(path()[0]).toBe("Nuevos");
  });
});

describe("saving", () => {
  it("takes to what is not finished, says it, and saves what is clean", async () => {
    const onSave = show({ definition: setSteps(direct, "in_process", ["Oferta"]) }), user = userEvent.setup(), name = screen.getByRole("textbox", { name: "Nombre de la plantilla" });
    expect(button("Guardar")).toBeDisabled();
    await user.clear(name);
    await user.click(button("Guardar"));
    expect(name).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent("Ponle nombre a la plantilla.");
    await user.type(name, "  Rápida ");
    await user.click(button("Screening"));
    await user.clear(screen.getByRole("textbox", { name: "Nombre en tu tablero" }));
    await user.keyboard("{Escape}");
    await user.click(button("Guardar"));
    expect(within(panel()).getByRole("alert")).toHaveTextContent("Ponle nombre a la columna.");
    expect(button("Sin nombre, falta algo")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
    await user.type(screen.getByRole("textbox", { name: "Nombre en tu tablero" }), " Filtro ");
    await user.click(button("Guardar"));
    expect(onSave).toHaveBeenCalledExactlyOnceWith("Rápida", expect.objectContaining({ columns: expect.arrayContaining([expect.objectContaining({ key: "screening", name: "Filtro" })]) }));
    await waitFor(() => expect(button("Guardar")).toBeDisabled());
    expect(name).toHaveValue("Rápida");
  });

  it("keeps everything when it could not be saved, and goes back when it is discarded", async () => {
    show({ saves: false });
    const user = userEvent.setup(), name = screen.getByRole("textbox", { name: "Nombre de la plantilla" });
    await user.type(name, " 2");
    await user.click(button("Guardar"));
    await waitFor(() => expect(button("Guardar")).toBeEnabled());
    expect(name).toHaveValue("Volumen 2");
    await user.click(button("Descartar"));
    expect(name).toHaveValue("Volumen");
  });
});

describe("the panel", () => {
  it("opens and closes with the keyboard, and gives the focus back", async () => {
    show();
    const user = userEvent.setup();
    button("3 pasos en En proceso").focus();
    await user.keyboard("{Enter}");
    expect(within(panel()).getByRole("heading", { level: 2 })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(button("3 pasos en En proceso")).toHaveFocus();
  });

  it("opens what the client receives and what follows their yes, also without a column for them", async () => {
    show();
    await userEvent.click(button(/^Lo que recibe tu cliente/));
    expect(within(panel()).getByRole("heading", { name: "Lo que pasa con tu cliente" })).toBeInTheDocument();
    await userEvent.click(button("De Visto bueno del cliente a Entrevista con el cliente. Tu cliente dice que sí: pasa solo"));
    expect(within(panel()).getByRole("heading", { name: "Lo que diga tu cliente" })).toHaveFocus();
    // The client's yes is in every send: it is not taken away, only asked.
    expect(within(panel()).queryByRole("button", { name: /^Quitar/ })).toBeNull();
    await userEvent.click(within(panel()).getByRole("radio", { name: /^Te lo propone/ }));
    expect(button("De Visto bueno del cliente a Entrevista con el cliente. Tu cliente dice que sí: te lo propone")).toBeInTheDocument();
    cleanup();
    show({ definition: direct });
    await userEvent.click(within(screen.getByRole("group", { name: "En todas tus vacantes" })).getByRole("button", { name: /^Entrevistas/ }));
    expect(within(panel()).getByRole("heading", { name: "Cómo son las entrevistas" })).toBeInTheDocument();
  });
});

describe("when the client says no", () => {
  it("is chosen beside their yes, drawn on the map, opened from there, and saved", async () => {
    const onSave = show(), user = userEvent.setup();
    await user.click(button("De Visto bueno del cliente a Entrevista con el cliente. Tu cliente dice que sí: pasa solo"));
    expect(within(panel()).getByRole("radio", { name: /^Se queda y te pregunta/ })).toBeChecked();
    await user.click(within(panel()).getByRole("radio", { name: /^Regresa a otra columna/ }));
    await user.click(within(within(panel()).getByRole("group", { name: "A cuál regresa" })).getByRole("button", { name: "Nuevos" }));
    await user.keyboard("{Escape}");
    await user.click(button("Si tu cliente dice que no, regresa a Nuevos"));
    expect(within(panel()).getByRole("heading", { name: "Lo que diga tu cliente" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.click(button("Guardar"));
    expect(onSave).toHaveBeenCalledOnce();
    expect(JSON.stringify(onSave.mock.lastCall)).toContain('"on_no":{"to":"new"}');
  });

  it("asks again when it is turned off, and a reader only reads it", async () => {
    const back = { ...approval, columns: approval.columns.map(column => column.purpose === "client_approval" ? { ...column, on_no: { to: "screening" as const } } : column) };
    show({ definition: back });
    await userEvent.click(button("Si tu cliente dice que no, regresa a Screening"));
    await userEvent.click(within(panel()).getByRole("radio", { name: /^Se queda y te pregunta/ }));
    expect(screen.queryByRole("button", { name: /^Si tu cliente dice que no/ })).toBeNull();
    cleanup();
    show({ definition: back, readOnly: true });
    await userEvent.click(button("Si tu cliente dice que no, regresa a Screening"));
    expect(within(panel()).getByText("Regresa a «Screening»")).toBeInTheDocument();
    expect(within(panel()).queryByRole("radio")).toBeNull();
  });
});

describe("what happens alone", () => {
  const bolt = "De Screening a Screening OK. Palomeas todo lo obligatorio: te lo propone";
  it("goes on a line that has something to wait for, asks two things, and is saved", async () => {
    const onSave = show({ definition: direct }), user = userEvent.setup();
    const put = async (place: string) => { await user.click(button("Avanza solo")); await user.click(button(place)); };
    await put("Que avance solo de Screening a Screening OK");
    expect(tipped().title).toBe("En «Screening» todavía no hay qué esperar. Agrégale una entrevista, una checklist o una prueba");
    await put("Que avance solo de En proceso a Placement");
    expect(tipped().title).toBe("Contratar siempre lo confirmas tú: nadie llega solo hasta aquí");
    await put("Que avance solo de Nuevos a Screening");
    expect(tipped().title).toBe("Para que avance solo desde «Nuevos», marca la respuesta que buscas en alguna pregunta");
    await user.click(button("Checklist")); await user.click(button("Screening")); await user.keyboard("{Escape}");
    await put("Que avance solo de Screening a Screening OK");
    expect(within(panel()).getAllByRole("radio").map(radio => [(radio as HTMLInputElement).value, (radio as HTMLInputElement).checked])).toEqual([["checklist_done", true], ["auto", false], ["propose", true]]);
    expect(within(panel()).getByText(/PeopleFlow nunca descarta ni contrata a nadie/)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(button(bolt)).toHaveFocus();
    await user.click(button("Guardar"));
    const [, saved] = onSave.mock.lastCall as unknown as [string, Definition];
    expect(saved.columns.map(column => column.advance)).toEqual([undefined, { when: "checklist_done", mode: "propose" }, undefined, undefined, undefined]);
  });

  it("says when it stops, and comes back with what it waited for", async () => {
    const waiting: Definition = { ...direct, columns: direct.columns.map(column => column.key === "screening" ? { ...column, checklist: true, advance: { when: "checklist_done", mode: "propose" } } : column) };
    show({ definition: waiting });
    const user = userEvent.setup();
    await user.click(button("Checklist en Screening")); await user.click(button("Quitar de esta columna"));
    expect(screen.queryByRole("button", { name: bolt })).toBeNull();
    expect(tipped().title).toBe("«Screening» ya no avanza solo: le falta lo que esperaba");
    await user.click(button("Checklist")); await user.click(button("Screening")); await user.keyboard("{Escape}");
    await user.click(button(bolt));
    await user.click(within(panel()).getByRole("button", { name: "Quitar de esta columna" }));
    expect(screen.queryByRole("button", { name: bolt })).toBeNull();
  });

  it("is dropped on a line with the pointer", () => {
    const reviewed: Definition = { ...direct, columns: direct.columns.map(column => column.key === "screening" ? { ...column, checklist: true } : column) };
    show({ definition: reviewed });
    const g = measure(SIZE.width, SIZE.height, 5), half = xOf(g, 1) + g.pitch / 2;
    pointer("pointerdown", 500, 700, button("Avanza solo")); pointer("pointermove", 520, 600); pointer("pointermove", half, g.base); pointer("pointerup", half, g.base);
    expect(button(bolt)).toBeInTheDocument();
  });

  it("tells somebody when a person arrives, and does not save without saying what to do", async () => {
    const onSave = show({ definition: direct }), user = userEvent.setup();
    await user.click(button("Aviso")); await user.click(button("Screening"));
    await user.click(within(panel()).getByRole("button", { name: "Todo su equipo" }));
    const field = within(panel()).getByRole("textbox", { name: "Qué le toca hacer" });
    await user.clear(field); await user.keyboard("{Escape}"); await user.click(button("Guardar"));
    expect(onSave).not.toHaveBeenCalled();
    const again = within(panel()).getByRole("textbox", { name: "Qué le toca hacer" });
    expect(again).toHaveAccessibleDescription("Escribe qué le toca hacer.");
    await user.type(again, "Llama hoy"); await user.click(button("Guardar"));
    const [, saved] = onSave.mock.lastCall as unknown as [string, Definition];
    expect(saved.columns[1].notice).toEqual({ to: "team", text: "Llama hoy" });
  });

  it("is also in the panel of the column, for whoever does not drag", async () => {
    show({ definition: direct });
    const user = userEvent.setup();
    await user.click(button("Screening"));
    expect(within(panel()).queryByRole("switch", { name: "Avanza solo" })).toBeNull();
    expect(within(panel()).getByText("Para que avance solo, agrégale la entrevista, la checklist o la prueba. También puedes pedirlas para dejarlo salir.")).toBeInTheDocument();
    await user.click(within(panel()).getByRole("switch", { name: "Mandar la prueba psicométrica" }));
    await user.click(within(panel()).getByRole("switch", { name: "Avanza solo" }));
    await user.click(within(panel()).getByRole("button", { name: /^Termina la prueba/ }));
    expect(within(panel()).getByText("De «Screening» a «Screening OK»")).toBeInTheDocument();
    await user.click(button("En proceso"));
    expect(within(panel()).getByText("Contratar siempre lo confirmas tú.")).toBeInTheDocument();
  });
});

describe("what is needed to leave a column", () => {
  it("asks only for what the column has, says it on the map, and goes with what it asked for", async () => {
    const onSave = show({ definition: direct }) as unknown as Mock;
    const user = userEvent.setup(), asks = () => within(panel()).queryByRole("region", { name: "Qué hace falta para salir" }), saved = async () => { await user.click(button("Guardar")); return onSave.mock.lastCall![1].columns[1]; };
    await user.click(button("Screening"));
    expect(asks()).toBeNull();
    await user.click(within(panel()).getByRole("switch", { name: "Mandar la prueba psicométrica" }));
    await user.click(within(panel()).getByRole("switch", { name: "Revisar la checklist" }));
    expect(within(asks()!).getAllByRole("switch").map(one => one.getAttribute("aria-checked"))).toEqual(["false", "false", "false"]);
    await user.click(within(asks()!).getByRole("switch", { name: "Terminó la prueba" }));
    await user.click(within(asks()!).getByRole("switch", { name: "Lo obligatorio de la checklist" }));
    expect((await saved()).needs).toEqual(["checklist_done", "test_finished"]);
    expect(within(asks()!).getByText(/^Sin esto nadie pasa\./)).toBeInTheDocument();
    await user.click(button("2 candados en Screening"));
    expect(within(panel()).getByText("De «Screening» a «Screening OK»")).toBeInTheDocument();
    await user.click(within(panel()).getByRole("switch", { name: "Terminó la prueba" }));
    await user.click(button("Candado en Screening"));
    await user.click(within(panel()).getByRole("switch", { name: "Lo obligatorio de la checklist" }));
    expect("needs" in await saved()).toBe(false);
  });
});

describe("the yes of somebody as a lock", () => {
  it("is offered only where somebody is asked", async () => {
    show({ definition: approval });
    const user = userEvent.setup(), names = () => within(within(panel()).getByRole("region", { name: "Qué hace falta para salir" })).getAllByRole("switch").map(one => one.closest("div")!.textContent);
    await user.click(document.querySelector("[data-open='column:own_2']")!);
    expect(names()).toEqual([expect.stringContaining("Tu cliente dijo que sí")]);
    await user.click(document.querySelector("[data-open='column:own_1']")!);
    expect(within(panel()).queryByRole("region", { name: "Qué hace falta para salir" })).toBeNull();
    await user.click(within(panel()).getByRole("switch", { name: "Pedir el visto bueno" }));
    expect(names()).toEqual([expect.stringContaining("El encargado dijo que sí")]);
  });
});

describe("the walk", () => {
  it("goes on alone, waits when it is told, and ends where it began", () => {
    vi.useFakeTimers();
    show({ definition: direct });
    fireEvent.click(button("Ver el recorrido"));
    const walk = screen.getByRole("region", { name: "El recorrido" }), said = () => within(walk).getByRole("status");
    expect(said()).toHaveTextContent("Renata se postula");
    act(() => { vi.advanceTimersByTime(3500); });
    expect(said()).toHaveTextContent("Revisas su perfil");
    fireEvent.click(button("Pausar"));
    act(() => { vi.advanceTimersByTime(9000); });
    expect(said()).toHaveTextContent("Revisas su perfil");
    for (let step = 0; step < 3; step++) fireEvent.click(button("Paso siguiente"));
    expect(said()).toHaveTextContent("¡Contratada!");
    expect(button("Paso siguiente")).toBeDisabled();
    fireEvent.click(button("Verlo otra vez"));
    expect(said()).toHaveTextContent("Renata se postula");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "El recorrido" })).toBeNull();
  });

  it("does not move alone for whoever asked for less motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    show();
    fireEvent.click(button("Ver el recorrido"));
    expect(button("Seguir")).toBeInTheDocument();
  });
});

it("lets a recruiter look at everything, and change nothing", async () => {
  show({ readOnly: true });
  expect(screen.getByText("Solo el dueño de la agencia cambia las plantillas")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Guardar|Descartar|Agregar/ })).toBeNull();
  expect(screen.queryByRole("group", { name: "Piezas" })).toBeNull();
  await userEvent.click(button("Screening"));
  expect(within(panel()).queryByRole("textbox")).toBeNull();
});

it("goes down on a phone, with everything to tap and saving under the thumb", async () => {
  show({ definition: direct, size: { width: 390, height: 700 } });
  expect(screen.getByRole("list", { name: "El camino de un candidato" }).children).toHaveLength(5);
  const user = userEvent.setup();
  await user.click(button("Agregar columna"));
  const sheet = await screen.findByRole("dialog");
  expect(within(sheet).getByRole("textbox", { name: "Nombre en tu tablero" })).toHaveValue("Columna nueva");
  await user.click(within(sheet).getByRole("button", { name: "Cerrar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(button("Guardar")).toBeEnabled();
});

it("says who uses it", () => {
  show({ company_default: true, clients: [1, 2, 3].map(id => ({ id: `aaaaaaaa-0000-4000-8000-00000000000${id}`, name: `Cliente ${id}` })) });
  expect(screen.getByText("La usan toda la agencia, Cliente 1, Cliente 2 y 1 más")).toBeInTheDocument();
});

it("stays open with what is pressed in a menu drawn outside of the map, and closes with the map itself", async () => {
  const outside = document.body.appendChild(document.createElement("div"));
  render(<SizeOverrideContext.Provider value={SIZE}><TemplateEditor template={template(1, { definition: direct })} readOnly={false} onSave={vi.fn()} backHref="/"
    renderPanel={() => <>Panel{createPortal(<div role="option" aria-selected={false}>Idioma</div>, outside)}</>} /></SizeOverrideContext.Provider>);
  await userEvent.click(document.querySelector("[data-open='column:screening']")!);
  await userEvent.click(screen.getByRole("option", { name: "Idioma" }));
  expect(panel()).toHaveAttribute("data-open", "true");
  await userEvent.click(panel().parentElement!);
  expect(document.querySelector("aside")).toHaveAttribute("data-open", "false");
  outside.remove();
});
