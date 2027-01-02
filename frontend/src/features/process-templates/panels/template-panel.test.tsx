import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { definitionSchema, type Definition } from "../definition";
import { problemsOf, setSteps, tidy } from "../edit";
import type { Selection } from "../selection";
import { approval, direct, withColumnInterview } from "../testing";
import { TemplatePanel } from "./template-panel";

vi.mock("@/features/vacancy-checklist/editor/criterion-dialog", () => ({ CriterionFields: ({ draft }: { draft: { kind: string } }) => <p>Campos de {draft.kind}</p> }));
// jsdom has none, and a switch answers with one.
window.PointerEvent ??= MouseEvent as typeof PointerEvent;
afterEach(cleanup);

const ID = (n: number) => `4b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4${n}`;
const manual = (n: number, label: string) => ({ id: ID(n), kind: "manual" as const, label, importance: "required" as const, params: {} });
const auto = { id: ID(1), type: "single_choice_informative" as const, prompt: "¿Tienes auto?", options: [{ id: ID(2), label: "Sí" }, { id: ID(3), label: "No" }] };

/** The panel as the editor shows it; `now` is what the template says at each moment. */
function show(start: Definition, first: Selection, { readOnly = false, tried = false } = {}) {
  const now = { definition: start, selection: first as Selection | null, removed: "" };
  function Editor() {
    const [definition, setDefinition] = useState(start), [selection, setSelection] = useState<Selection | null>(first);
    now.definition = definition; now.selection = selection;
    return <><button type="button">Afuera</button>{selection && <TemplatePanel {...{ definition, selection, readOnly }} problems={tried ? problemsOf("a", definition) : []} onChange={setDefinition} onSelect={setSelection} onRemoveColumn={key => { now.removed = key; }} onClose={() => setSelection(null)} />}</>;
  }
  render(<Editor />);
  return now;
}
const user = () => userEvent.setup();
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const field = (name: string) => screen.getByRole("textbox", { name });

describe("a panel opened from another one", () => {
  it("goes back to it, and only closes with its cross", async () => {
    const now = show(approval, { piece: "column", column: "screening" }), act = user();
    expect(screen.queryByRole("button", { name: /^Regresar a/ })).toBeNull();
    await act.click(screen.getByRole("switch", { name: "Entrevista" }));
    await act.click(button(/^Quién y cómo/));
    expect(screen.getByRole("heading", { level: 2, name: "Entrevista en «Screening»" })).toBeInTheDocument();
    await act.click(button("Regresar a «Screening»"));
    expect(screen.getByRole("heading", { level: 2, name: "Screening" })).toHaveFocus();
    expect(screen.queryByRole("button", { name: /^Regresar a/ })).toBeNull();
    // What is taken away there leaves them where they came from, and not out of everything.
    await act.click(button(/^Quién y cómo/)); await act.click(button("Quitar de esta columna"));
    expect(now.selection).toMatchObject({ piece: "column", column: "screening" });
    expect(screen.getByRole("switch", { name: "Entrevista" })).not.toBeChecked();
  });

  it("goes back one by one, and one opened from the map has nowhere to go back to", async () => {
    const now = show(approval, { piece: "column", column: "own_2" }), act = user();
    await act.click(button(/^Lo que recibe tu cliente/));
    await act.click(button(/^Lo que ve en su portal/));
    await act.click(button("Regresar a «Lo que pasa con tu cliente»"));
    await act.click(button(/^Regresar a «/));
    expect(now.selection).toMatchObject({ piece: "column", column: "own_2" });
    cleanup();
    show(approval, { piece: "client", column: "own_2" });
    expect(screen.queryByRole("button", { name: /^Regresar a/ })).toBeNull();
    await act.click(button("Cerrar"));
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });
});

describe("a column", () => {
  it("is renamed, and a new one waits for its name", async () => {
    const now = show(approval, { piece: "column", column: "own_1", fresh: true }), name = field("Nombre en tu tablero") as HTMLInputElement;
    expect(name).toHaveFocus();
    expect([name.selectionStart, name.selectionEnd]).toEqual([0, name.value.length]);
    await user().keyboard("Panel técnico");
    expect(now.definition.columns[3].name).toBe("Panel técnico");
    expect(screen.getByRole("heading", { level: 2, name: "Panel técnico" })).toBeInTheDocument();
  });

  it("can have any name, and one of the system goes back to its own", async () => {
    const now = show(direct, { piece: "column", column: "screening_ok" }), act = user(), name = field("Nombre en tu tablero");
    expect(name).toHaveAccessibleDescription("Es solo cómo la verás. Ponle el que quieras: nada más depende de él.");
    expect(screen.queryByRole("button", { name: /^Volver a/ })).toBeNull();
    await act.clear(name); await act.type(name, "Scrining ok");
    expect(now.definition.columns[2]).toMatchObject({ key: "screening_ok", name: "Scrining ok" });
    await act.click(button("Volver a «Screening OK»"));
    expect(now.definition.columns[2].name).toBe("Screening OK");
    expect(name).toHaveFocus();
    expect(screen.queryByRole("button", { name: /^Volver a/ })).toBeNull();
  });

  it("says what each one can have", async () => {
    const now = show(direct, { piece: "column", column: "screening" }), act = user();
    expect(screen.getByRole("heading", { level: 2 })).toHaveFocus();
    await act.click(screen.getByRole("switch", { name: "Mandar la prueba psicométrica" }));
    await act.click(screen.getByRole("switch", { name: "Revisar la checklist" }));
    await act.click(screen.getByRole("switch", { name: "Tiempo máximo" }));
    await act.click(button("Más"));
    await act.click(screen.getByRole("switch", { name: "Cuenta como entregado" }));
    expect(now.definition.columns[1]).toMatchObject({ psychometric: true, checklist: true, max_days: 4 });
    expect(now.definition.delivered_in).toBe("screening");
    // It cannot be turned off here: some column always counts.
    expect(screen.queryByRole("switch", { name: "Cuenta como entregado" })).toBeNull();
    await act.click(button(/^Tu entrega/));
    expect(now.selection).toMatchObject({ piece: "delivered", column: "screening" });
  });

  it("does not offer in the first and the last what they cannot have", () => {
    show(direct, { piece: "column", column: "new" });
    expect(screen.getAllByRole("switch").map(one => one.getAttribute("aria-label") ?? one.closest("label")?.textContent ?? "")).toHaveLength(3);
    expect(screen.getByRole("switch", { name: "Entrevista" })).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Revisar la checklist" })).toBeNull();
    cleanup();
    show(direct, { piece: "column", column: "placement" });
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /un lugar/ })).toBeNull();
  });

  it("moves, changes what it is for, and is taken away", async () => {
    const now = show(approval, { piece: "column", column: "own_1" }), act = user();
    await act.click(button("Mover «Validación interna» un lugar antes"));
    expect(now.definition.columns.map(column => column.key).indexOf("own_1")).toBe(2);
    await act.click(button("Otra cosa"));
    expect(now.definition.columns[2]).toMatchObject({ purpose: "other", name: "Columna nueva" });
    await act.click(button("Quitar columna"));
    expect(now.removed).toBe("own_1");
  });

  it("writes the first step in the column itself, whichever it is", async () => {
    const now = show(direct, { piece: "column", column: "screening" }), act = user();
    expect(screen.getByText(/^Todavía no hay pasos/)).toBeVisible();
    await act.type(field("Otro paso"), "No contesta{Enter}");
    expect(now.definition.columns[1].steps).toEqual(["No contesta"]);
  });
});

describe("what is written is never lost", () => {
  it("counts without «Agregar» when the field is left, and when the panel closes", async () => {
    const now = show(direct, { piece: "substates", column: "in_process" }), act = user();
    await act.type(field("Otro paso"), "Oferta");
    await act.click(button("Afuera"));
    expect(now.definition.columns[3].steps).toEqual(["Oferta"]);
    await act.type(field("Otro paso"), "Examen médico{Enter}");
    await act.type(field("Otro paso"), "Primer día");
    await act.click(button("Cerrar"));
    expect(now.definition.columns[3].steps).toEqual(["Oferta", "Examen médico", "Primer día"]);
  });

  it("adds once with the button, and waits for the next", async () => {
    const now = show(direct, { piece: "questions", column: "new" }), act = user();
    await act.type(field("Otra pregunta"), "¿Cuándo empiezas?");
    await act.click(button("Agregar"));
    expect(now.definition.questions).toMatchObject([{ type: "open", prompt: "¿Cuándo empiezas?" }]);
    expect(field("Otra pregunta")).toHaveFocus();
    definitionSchema.parse(now.definition);
  });
});

describe("the lists", () => {
  it("keeps the focus in the row that moves, and gives it to the next one that stays", async () => {
    const now = show(setSteps(direct, "in_process", ["Uno", "Dos", "Tres"]), { piece: "substates", column: "in_process" }), act = user();
    await act.click(button("Bajar Uno"));
    expect(now.definition.columns[3].steps).toEqual(["Dos", "Uno", "Tres"]);
    expect(button("Bajar Uno")).toHaveFocus();
    await act.click(button("Bajar Uno"));
    expect(button("Subir Uno")).toHaveFocus();
    await act.click(button("Quitar Uno"));
    expect(button("Quitar Tres")).toHaveFocus();
    await act.click(button("Quitar Tres"));
    await act.click(button("Quitar Dos"));
    expect(field("Otro paso")).toHaveFocus();
  });

  it("opens one at a time, and the one just written", async () => {
    show({ ...direct, questions: [auto, { id: ID(8), type: "open", prompt: "¿Por qué tú?" }] }, { piece: "questions", column: "new" });
    const act = user(), opened = () => screen.getAllByRole("button", { expanded: true }).map(one => one.textContent);
    expect(screen.queryAllByRole("textbox", { name: "Pregunta" })).toEqual([]);
    await act.click(button(/Por qué tú/));
    await act.click(button(/Tienes auto/));
    expect(opened()).toEqual(["Pregunta 1: ¿Tienes auto?"]);
    await act.type(field("Otra pregunta"), "¿Cuándo empiezas?{Enter}");
    expect(opened()).toEqual(["Pregunta 3: ¿Cuándo empiezas?"]);
    expect(field("Otra pregunta")).toHaveFocus();
  });

  it("asks before taking away a question that the checklist uses", async () => {
    const uses = { id: ID(4), kind: "screening_answer" as const, label: "Tiene auto", importance: "required" as const, params: { question_id: ID(1), accepted_option_ids: [ID(2)] } };
    const now = show({ ...direct, questions: [auto], checklist: [uses, manual(5, "Referencias")] }, { piece: "questions", column: "new" }), act = user();
    // The only one is already open.
    await act.click(button("Quitar ¿Tienes auto?"));
    expect(now.definition.questions).toHaveLength(1);
    const asked = screen.getByRole("alertdialog");
    expect(asked).toHaveTextContent("También se quita de tu checklist «Tiene auto», porque usa esta pregunta.");
    await act.click(within(asked).getByRole("button", { name: "Cancelar" }));
    await act.click(button("Quitar ¿Tienes auto?"));
    await act.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Quitar" }));
    expect([now.definition.questions, now.definition.checklist.map(one => one.label)]).toEqual([[], ["Referencias"]]);
  });

  it("writes answers and marks those that are looked for, one or several", async () => {
    const now = show({ ...direct, questions: [{ id: ID(1), type: "open", prompt: "¿Rolas turnos?" }] }, { piece: "questions", column: "new" }), act = user();
    await act.click(button("Con opciones"));
    expect(problemsOf("a", now.definition)).toMatchObject([{ column: "new", piece: "questions", text: "Escribe al menos dos respuestas." }]);
    await act.type(field("Respuesta 1"), "Sí");
    await act.type(field("Respuesta 2"), "No");
    await act.click(button("Otra respuesta"));
    await act.type(field("Respuesta 3"), "A veces");
    await act.click(screen.getByRole("checkbox", { name: "Buscas A veces" }));
    await act.click(screen.getByRole("checkbox", { name: "Buscas Sí" }));
    const [question] = tidy(now.definition).questions;
    if (question.type !== "single_choice_evaluated") throw new Error(question.type);
    const [yes, , sometimes] = question.options;
    expect([question.correct_option_id, question.other_correct_option_ids]).toEqual([yes.id, [sometimes.id]]);
    // Without its text, the first good one goes away alone.
    const emptied = tidy({ ...now.definition, questions: [{ ...question, options: question.options.map((option, index) => index === 0 ? { ...option, label: " " } : option) }] }).questions[0];
    expect(emptied).toEqual({ id: question.id, type: "single_choice_evaluated", prompt: question.prompt, options: question.options.slice(1), correct_option_id: sometimes.id });
    await act.click(button(/^Pregunta 1/));
    expect(button(/Rolas turnos/)).toHaveTextContent("Buscas «Sí» o «A veces»");
    await act.click(button(/Rolas turnos/));
    await act.click(button("Quitar la respuesta A veces"));
    expect(now.definition.questions[0]).not.toHaveProperty("other_correct_option_ids");
    await act.click(screen.getByRole("checkbox", { name: "Buscas Sí" }));
    expect(now.definition.questions[0].type).toBe("single_choice_informative");
    definitionSchema.parse(tidy(now.definition));
    expect(problemsOf("a", now.definition)).toEqual([]);
  });

  it("changes a requirement where it is, and offers those that are checked alone", async () => {
    const now = show({ ...direct, checklist: [manual(1, "Referencias")] }, { piece: "checklist", column: "screening" }), act = user();
    expect(button(/Referencias/)).toHaveTextContent("Obligatorio. Lo revisas tú");
    await act.click(button(/Referencias/));
    await act.click(button("Deseable"));
    await act.type(field("Requisito"), " laborales");
    expect(now.definition.checklist[0]).toMatchObject({ importance: "desirable", label: "Referencias laborales" });
    await act.click(button(/^Uno que se revisa solo/));
    expect(screen.getByText("Campos de skill")).toBeInTheDocument();
    expect(problemsOf("a", now.definition).map(problem => problem.piece)).toEqual(["checklist"]);
  });

  it("says in its row what has to be finished", () => {
    show(setSteps(direct, "in_process", ["Oferta", "oferta"]), { piece: "substates", column: "in_process" }, { tried: true });
    expect(screen.getByRole("alert")).toHaveTextContent("«oferta» está dos veces.");
  });
});

describe("the numbers", () => {
  it("accept what is written, and go to the nearest limit when it is left", async () => {
    const now = show(approval, { piece: "delivered", column: "own_2" }), act = user(), many = field("Cuántos candidatos, en candidatos");
    await act.clear(many);
    expect(now.definition.delivery?.candidates).toBe(3);
    await act.type(many, "12");
    expect(now.definition.delivery?.candidates).toBe(12);
    await act.clear(many); await act.type(many, "5000"); await act.tab();
    expect([now.definition.delivery?.candidates, (many as HTMLInputElement).value]).toEqual([999, "999"]);
    await act.clear(many); await act.type(many, "x"); await act.tab();
    expect((many as HTMLInputElement).value).toBe("999");
    await act.click(screen.getByRole("switch", { name: "Decir cuántos y para cuándo" }));
    expect(now.definition.delivery).toBeNull();
  });

  it("stops at its limits", async () => {
    show({ ...direct, client: { ...direct.client, days: 60 } }, { piece: "client", column: "in_process" });
    expect(button("Más")).toBeDisabled();
    await user().click(button("Menos"));
    expect(button("Más")).toBeEnabled();
  });
});

describe("the client and the interview", () => {
  it("keeps an empty message as none, and never offers salary nor contact", async () => {
    const now = show({ ...direct, client: { ...direct.client, message: "a" } }, { piece: "client", column: "in_process" }), act = user();
    await act.clear(field("Tu mensaje"));
    await act.click(screen.getByRole("switch", { name: "CV" }));
    await act.click(screen.getByRole("switch", { name: "Avanza solo" }));
    expect(now.definition.client).toEqual({ cv: false, requirements: true, days: 7, auto_advance: false, message: null });
    expect(screen.getAllByRole("switch")).toHaveLength(3);
    expect(screen.getByText(/El sueldo y el contacto no se guardan aquí/)).toBeInTheDocument();
  });

  it("opens what they see in their portal, and writes it only when it is not the usual", async () => {
    const now = show(direct, { piece: "client", column: "in_process" }), act = user();
    await act.click(button(/Lo que ve en su portal/));
    expect(now.selection).toMatchObject({ piece: "portal", column: "in_process" });
    cleanup();
    const portal = show(direct, { piece: "portal", column: "in_process" });
    await act.click(screen.getByRole("switch", { name: "Cuánto ha tardado" }));
    expect(portal.definition.client.portal).toEqual({ progress: true, people: false, agreements: true, documents: true, times: true });
    await act.click(screen.getByRole("switch", { name: "Cuánto ha tardado" }));
    expect(portal.definition).toEqual(direct);
    expect(portal.definition.client).not.toHaveProperty("portal");
  });

  it("has the usual lengths and any other", async () => {
    const now = show(direct, { piece: "interview", column: "in_process" }), act = user();
    await act.click(button("1 hora"));
    await act.click(button("Otra duración"));
    const length = field("Duración, en minutos");
    await act.clear(length); await act.type(length, "50");
    await act.click(button("Por teléfono"));
    expect(now.definition.interview).toEqual({ minutes: 50, mode: "phone", message: null });
  });

  it("shows who interviews in a column interview panel", async () => {
    const now = show(withColumnInterview, { piece: "interview", column: "screening" }), act = user();
    expect(screen.getByText("Quién entrevista")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Entrevista en «Screening»");
    await act.click(button("Tu cliente"));
    expect(now.definition.columns[1].interview?.with).toBe("client");
    await act.click(button("Los dos"));
    expect(now.definition.columns[1].interview?.with).toBe("both");
  });

  it("does not offer twice what is only with the client, and takes it off a template from before", async () => {
    const now = show(approval, { piece: "column", column: "own_3" }), act = user();
    expect(screen.getAllByRole("button", { name: /Tu cliente, videollamada, 45 minutos/i })).toHaveLength(1);
    await act.click(screen.getByRole("switch", { name: "Entrevista" }));
    expect(now.definition.columns[5].purpose).toBe("other");
    expect(screen.queryByRole("button", { name: "Entrevista con el cliente" })).toBeNull();
  });

  it("adds an interview to a column from its toggle and removes it", async () => {
    const now = show(direct, { piece: "column", column: "screening" }), act = user();
    await act.click(screen.getByRole("switch", { name: "Entrevista" }));
    expect(now.definition.columns[1].interview).toEqual({ with: "recruiter", minutes: 20, mode: "phone", message: null });
    await act.click(screen.getByRole("switch", { name: "Entrevista" }));
    expect(now.definition.columns[1].interview).toBeUndefined();
  });
});

it("closes when it is taken away from the column", async () => {
  const now = show({ ...direct, columns: direct.columns.map(column => column.key === "screening" ? { ...column, max_days: 2 } : column) }, { piece: "max_days", column: "screening" });
  await user().click(button("Quitar de esta columna"));
  expect([now.definition.columns[1].max_days, now.selection]).toEqual([null, null]);
});

it("shows a recruiter how it works, without anything to change", () => {
  const full = { ...approval, questions: [auto], checklist: [manual(5, "Referencias")], client: { ...approval.client, message: "Hola" } };
  for (const piece of ["column", "questions", "checklist", "psychometric", "max_days", "substates", "delivered", "client", "portal", "interview"] as const) {
    show(full, { piece, column: "own_2" }, { readOnly: true });
    expect([piece, screen.queryAllByRole("textbox").length + screen.queryAllByRole("switch").length, screen.queryByRole("button", { name: /Quitar|Agregar|Mover/ })]).toEqual([piece, 0, null]);
    cleanup();
  }
});
