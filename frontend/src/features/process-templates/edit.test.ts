import { describe, expect, it } from "vitest";
import { definitionSchema, type Definition } from "./definition";
import { canMove, fits, give, hanging, insertColumn, isSame, loose, moveColumn, problemsOf, removeColumn, renameColumn, setPurpose, takeAway } from "./edit";
import { approval, direct } from "./testing";
import { duration, walk } from "./walk";

const keys = (definition: Definition) => definition.columns.map(column => column.key).join(" ");
const names = (definition: Definition) => definition.columns.map(column => column.name);

describe("the columns of a template", () => {
  it("accepts the two ready ones as they come", () => {
    for (const one of [direct, approval]) expect(definitionSchema.parse(one)).toEqual(one);
  });

  it("adds up to three, never first nor last, each with a name of its own", () => {
    const first = insertColumn(direct, 0, "client_interview")!;
    expect([first.key, keys(first.definition)]).toEqual(["own_1", "new own_1 screening screening_ok in_process placement"]);
    const second = insertColumn(first.definition, 99, "client_interview")!;
    expect(names(second.definition)).toEqual(["Nuevos", "Entrevista", "Screening", "Screening OK", "En proceso", "Entrevista 2", "Placement"]);
    const third = insertColumn(second.definition, 3, "other")!;
    expect(insertColumn(third.definition, 3, "other")).toBeNull();
    // A key that was freed is used again.
    expect(insertColumn(removeColumn(third.definition, "own_1").definition, 1, "other")?.key).toBe("own_1");
    expect(names(direct)).toEqual(["Nuevos", "Screening", "Screening OK", "En proceso", "Placement"]);
  });

  it("moves everything but the first and the last", () => {
    expect(keys(moveColumn(direct, "in_process", 1))).toBe("new in_process screening screening_ok placement");
    expect(keys(moveColumn(direct, "screening", 99))).toBe("new screening_ok in_process screening placement");
    expect([moveColumn(direct, "new", 2), moveColumn(direct, "placement", 1), moveColumn(direct, "screening", 0)]).toEqual([direct, direct, direct]);
    expect([canMove(direct, "screening", -1), canMove(direct, "screening", 1), canMove(direct, "in_process", 1), canMove(direct, "new", 1)]).toEqual([false, true, false, false]);
  });

  it("always counts some column as delivered", () => {
    const gone = removeColumn(approval, "own_2");
    expect([gone.delivered, gone.definition.delivered_in]).toEqual(["Entrevista con el cliente", "own_3"]);
    const last = moveColumn({ ...approval, delivered_in: "own_3" }, "own_3", 6);
    expect(removeColumn(last, "own_3")).toMatchObject({ delivered: "En proceso", definition: { delivered_in: "in_process" } });
    expect(removeColumn(approval, "own_1")).toMatchObject({ delivered: null, definition: { delivered_in: "own_2" } });
    expect(removeColumn(approval, "screening").definition).toBe(approval);
  });

  it("changes the name with the purpose only when nobody wrote it", () => {
    const { definition } = insertColumn(direct, 2, "other")!;
    expect(names(setPurpose(definition, "own_1", "client_approval"))[2]).toBe("Visto bueno");
    expect(names(setPurpose(renameColumn(definition, "own_1", "Panel técnico"), "own_1", "client_approval"))[2]).toBe("Panel técnico");
    expect(setPurpose(direct, "screening", "other")).toBe(direct);
  });
});

describe("what a column has", () => {
  it("offers each thing only where it can be", () => {
    const where = (tool: Parameters<typeof fits>[1]) => direct.columns.filter(column => fits(direct, tool, column)).map(column => column.key).join(" ");
    expect(where("checklist")).toBe("screening screening_ok in_process");
    expect(where("psychometric")).toBe("new screening screening_ok in_process");
    expect(where("max_days")).toBe("new screening screening_ok in_process");
    expect(where("substates")).toBe("in_process");
    expect(where("delivered")).toBe("screening screening_ok placement");
    expect(where("column")).toBe("");
  });

  it("puts it and takes it away", () => {
    const full = give(give(give(direct, "checklist", "screening"), "max_days", "screening"), "psychometric", "screening");
    expect(hanging(full, full.columns[1])).toEqual({ above: ["psychometric"], below: ["checklist", "max_days"] });
    expect(isSame(takeAway(takeAway(takeAway(full, "checklist", "screening"), "max_days", "screening"), "psychometric", "screening"), direct)).toBe(true);
    expect(give(direct, "checklist", "new")).toBe(direct);
    expect(hanging(give(direct, "delivered", "screening"), direct.columns[1]).below).toEqual(["delivered"]);
  });

  it("keeps the send and the interview at hand when no column is about them", () => {
    expect([loose(direct), loose(approval)]).toEqual([{ client: true, interview: true }, { client: false, interview: false }]);
  });
});

describe("what is wrong before saving", () => {
  const wrong = (name: string, definition: Definition) => problemsOf(name, definition).map(problem => `${problem.column}: ${problem.text}`);
  it("says it next to each name", () => {
    expect(wrong("Volumen", approval)).toEqual([]);
    expect(wrong(" ", renameColumn(direct, "screening", "  "))).toEqual(["null: Ponle nombre a la plantilla.", "screening: Ponle nombre a la columna."]);
    expect(wrong("a", renameColumn(direct, "screening", " SCREENING  ok "))).toEqual(["screening_ok: Ya hay una columna que se llama «SCREENING ok»."]);
    expect(wrong("a", renameColumn(direct, "screening", "descartados"))[0]).toContain("«Descartados» ya lo usa tu tablero");
    expect(wrong("a", renameColumn(direct, "screening", "x".repeat(41)))).toEqual(["screening: Usa 40 letras como máximo."]);
    expect(wrong("a", renameColumn(direct, "screening", "x".repeat(40)))).toEqual([]);
  });

  it("knows when nothing changed", () => {
    expect(isSame(direct, { ...direct, client: { message: null, auto_advance: true, days: 7, requirements: true, cv: true } })).toBe(true);
    expect(isSame(direct, renameColumn(direct, "new", "Otra"))).toBe(false);
    expect(isSame([], {})).toBe(false);
  });
});

describe("the walk", () => {
  it("tells what the template says", () => {
    const steps = walk(give(give(approval, "max_days", "screening"), "checklist", "own_1"));
    expect(steps.map(step => step.title)).toEqual(["Renata se postula", "Revisas su perfil", "Pasa tu primer filtro", "Llega a «Validación interna»", "Se la presentas a tu cliente", "Tu cliente dice que le interesa", "Agendas su entrevista", "Cierras los detalles", "¡Contratada!"]);
    expect(steps[1].detail).toBe("Si pasa 3 días hábiles aquí, aparece en tu bandeja");
    expect(steps[4].detail).toBe("Ve su CV y qué requisitos cumple, y tiene 3 días para responder. Ya cuenta como entregada: 1 de 3");
    expect(steps[5]).toMatchObject({ column: 4, client: true, detail: "Renata avanza sola a «Entrevista con el cliente». Lo puedes deshacer" });
    expect(walk({ ...approval, client: { ...approval.client, auto_advance: false, cv: false, requirements: false } })[4].detail).toContain("Ve su resumen");
    expect(walk(direct).map(step => step.detail)).toEqual(["Entra a tu tablero", "La mueves cuando quieras", "La mueves cuando quieras", "La mueves cuando quieras. Ya cuenta como entregada", "La plaza queda cubierta"]);
  });

  it("says how long in words", () => {
    expect([5, 45, 60, 61, 90, 120, 720].map(duration)).toEqual(["5 minutos", "45 minutos", "1 hora", "1 hora 1 minuto", "1 hora 30 minutos", "2 horas", "12 horas"]);
  });
});
