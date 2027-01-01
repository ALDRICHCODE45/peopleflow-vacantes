import { describe, expect, it, vi } from "vitest";
import { setNoStep } from "./automations";
import { definitionSchema, toWire, type Definition } from "./definition";
import { canMove, columnOf, dropInterview, fits, give, hanging, hasInterview, insertColumn, isSame, loose, moveColumn, ownLeft, problemsOf, removeColumn, renameColumn, setInterview, setPurpose, setSpace, setSteps, takeAway, tidy } from "./edit";
import { approval, direct, withColumnInterview } from "./testing";
import { duration, walk } from "./walk";

const keys = (definition: Definition) => definition.columns.map(column => column.key).join(" ");
const names = (definition: Definition) => definition.columns.map(column => column.name);

describe("the columns of a template", () => {
  it("accepts the two ready ones as they come", () => {
    for (const one of [direct, approval]) expect(definitionSchema.parse(one)).toEqual(one);
  });

  it("adds them never first nor last, each with a name of its own", () => {
    const first = insertColumn(direct, 0, "client_interview")!;
    expect([first.key, keys(first.definition)]).toEqual(["own_1", "new own_1 screening screening_ok in_process placement"]);
    const second = insertColumn(first.definition, 99, "client_interview")!;
    expect(names(second.definition)).toEqual(["Nuevos", "Entrevista", "Screening", "Screening OK", "En proceso", "Entrevista 2", "Placement"]);
    const third = insertColumn(second.definition, 3, "other")!;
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
    expect(where("substates")).toBe("new screening screening_ok in_process");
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
    expect(loose(withColumnInterview)).toEqual({ client: true, interview: false });
  });

  it("puts an interview on a column, not on placement (I1)", () => {
    const where = (tool: Parameters<typeof fits>[1]) => direct.columns.filter(column => fits(direct, tool, column)).map(column => column.key).join(" ");
    expect(where("interview")).toBe("new screening screening_ok in_process");
    const on = give(direct, "interview", "screening");
    expect(on.columns[1].interview).toEqual({ with: "recruiter", minutes: 20, mode: "phone", message: null });
    expect(hanging(on, on.columns[1]).above).toContain("interview");
    expect(fits(on, "interview", on.columns[1])).toBe(false);
  });

  it("reads a client_interview column without interview as an interview with the client (I3)", () => {
    const ci = hasInterview(approval.columns[5], approval);
    expect(ci).toEqual({ with: "client", minutes: 45, mode: "video", message: null });
    expect(hasInterview(approval.columns[1], approval)).toBeNull();
  });

  it("changes and removes the one of a template from before, without touching the others (I3)", () => {
    const changed = setInterview(approval, "own_3", { with: "both" });
    expect(changed.columns[5].interview).toEqual({ with: "both", minutes: 45, mode: "video", message: null });
    expect(changed.interview).toEqual(approval.interview);
    const off = dropInterview(approval, "own_3");
    expect(off.columns[5]).toMatchObject({ purpose: "other", name: "Entrevista con el cliente" });
    expect(hasInterview(off.columns[5], off)).toBeNull();
    expect(off.columns.toSpliced(5, 1)).toEqual(approval.columns.toSpliced(5, 1));
  });

  it("tells both things in a column with an interview and the approval of the team", () => {
    const both = give({ ...approval, columns: approval.columns.map((one, index) => index === 3 ? { ...one, approval: { mode: "auto" as const, days: 2 } } : one) }, "interview", "own_1");
    expect(walk(both).filter(step => step.column === 3).map(step => step.title)).toEqual(["Agendas su entrevista contigo", "La revisa el encargado"]);
    expect(walk(give(direct, "interview", "new")).filter(step => step.column === 0).map(step => step.title)).toEqual(["Renata se postula", "Agendas su entrevista contigo"]);
  });

  it("changes and removes a column interview", () => {
    const on = give(direct, "interview", "screening");
    const changed = setInterview(on, "screening", { with: "both", minutes: 30 });
    expect(changed.columns[1].interview).toEqual({ with: "both", minutes: 30, mode: "phone", message: null });
    const off = dropInterview(changed, "screening");
    expect(off.columns[1].interview).toBeUndefined();
    expect(hasInterview(off.columns[1], off)).toBeNull();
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
    expect(steps.map(step => step.title)).toEqual(["Renata se postula", "Revisas su perfil", "Pasa tu primer filtro", "Llega a «Validación interna»", "Se la presentas a tu cliente", "Tu cliente dice que le interesa", "Agendas su entrevista con tu cliente", "Cierras los detalles", "¡Contratada!"]);
    expect(steps[1].detail).toBe("Si pasa 3 días hábiles aquí, aparece en tu bandeja");
    expect(steps[4].detail).toBe("Ve su CV y qué requisitos cumple, y tiene 3 días para responder. Ya cuenta como entregada: 1 de 3");
    expect(steps[5]).toMatchObject({ column: 4, client: true, detail: "Renata avanza sola a «Entrevista con el cliente». Lo puedes deshacer" });
    expect(walk({ ...approval, client: { ...approval.client, auto_advance: false, cv: false, requirements: false } })[4].detail).toContain("Ve su resumen");
    expect(walk(direct).map(step => step.detail)).toEqual(["Entra a tu tablero", "La mueves cuando quieras", "La mueves cuando quieras", "La mueves cuando quieras. Ya cuenta como entregada", "La plaza queda cubierta"]);
  });

  it("describes a column interview in the walk", () => {
    const steps = walk(withColumnInterview);
    expect(steps[1].title).toBe("Agendas su entrevista contigo");
    const both = { ...withColumnInterview, columns: withColumnInterview.columns.map(c => c.key === "screening" ? { ...c, interview: { with: "both" as const, minutes: 45, mode: "video" as const, message: null } } : c) };
    expect(walk(both)[1].title).toBe("Agendas su entrevista contigo y con tu cliente");
  });

  it("says how long in words", () => {
    expect([5, 45, 60, 61, 90, 120, 720].map(duration)).toEqual(["5 minutos", "45 minutos", "1 hora", "1 hora 1 minuto", "1 hora 30 minutos", "2 horas", "12 horas"]);
  });
});

it("opens whichever of its files a page asks for first", async () => {
  for (const load of [() => import("./definition"), () => import("./model"), () => import("./walk"), () => import("./edit")]) { vi.resetModules(); await expect(load()).resolves.toBeTruthy(); }
});

describe("steps", () => {
  const approving = insertColumn(direct, 3, "client_approval")!, mine = approving.key, of = (definition: Definition, key = mine) => columnOf(definition, key)!;
  it("go in any column but the last, and one from before is read as the steps of «En proceso»", () => {
    expect(direct.columns.map(column => fits(direct, "substates", column))).toEqual([true, true, true, true, false]);
    const [first, screening, ok, working, last] = direct.columns, own = Array.from({ length: 12 }, (_, i) => ({ ...screening, key: `own_${i + 1}`, name: `Propia ${i + 1}`, purpose: "other" }));
    const read = definitionSchema.parse({ ...direct, columns: [first, { ...screening, steps: ["No contesta"], space: 120 }, ok, working, ...own, last], substates: ["Oferta"] });
    expect(read.columns).toHaveLength(17); expect(read).not.toHaveProperty("substates"); expect(read.columns[3].steps).toEqual(["Oferta"]); expect(read.columns[1]).toMatchObject({ steps: ["No contesta"], space: 120 });
    expect(toWire(read).substates).toEqual([]);
  });
  it("the client's no may leave them in one: it follows its new name, and goes away with it", () => {
    const one = setNoStep(setSteps(approving.definition, mine, ["Lo piensa", "Después"]), mine, "Lo piensa");
    expect(of(one).on_no).toEqual({ step: "Lo piensa" });
    expect(of(setSteps(one, mine, ["Lo está pensando", "Después"])).on_no).toEqual({ step: "Lo está pensando" });
    expect(of(setSteps(one, mine, ["Después", "Lo piensa"])).on_no).toEqual({ step: "Lo piensa" });
    expect(of(setSteps(one, mine, ["Después"]))).not.toHaveProperty("on_no"); expect(of(setSteps(one, mine, []))).not.toHaveProperty("steps");
    // Without any it is given one, and only the client's no has it.
    expect(of(setNoStep(approving.definition, mine))).toMatchObject({ steps: ["Lo quiere más adelante"], on_no: { step: "Lo quiere más adelante" } });
    expect(setNoStep(direct, "screening").columns).toEqual(direct.columns);
  });
  it("are saved clean, and the no with them", () => {
    const written = setNoStep(setSteps(approving.definition, mine, ["  Lo   piensa ", ""]), mine, "  Lo   piensa ");
    expect(of(tidy(written))).toMatchObject({ steps: ["Lo piensa"], on_no: { step: "Lo piensa" } });
    expect(of(tidy(setPurpose(written, mine, "other")))).not.toHaveProperty("on_no");
    expect(problemsOf("a", setSteps(direct, "screening", ["Uno", "UNO"]))).toMatchObject([{ column: "screening", piece: "substates", id: "UNO" }]);
    // The same name in two columns is two steps.
    expect(problemsOf("a", setSteps(setSteps(direct, "screening", ["Uno"]), "in_process", ["Uno"]))).toEqual([]);
  });
});

describe("the room between two columns", () => {
  it("goes in tens up to its limit, never before the first, and none is not written", () => {
    const wide = setSpace(direct, "screening", 123); expect(columnOf(wide, "screening")!.space).toBe(120); expect(columnOf(setSpace(wide, "screening", 9999), "screening")!.space).toBe(400);
    expect(setSpace(wide, "screening", 3)).toEqual(direct); expect(setSpace(direct, "new", 50)).toBe(direct);
  });
  it("up to twelve own columns", () => {
    let all = direct; for (let i = 0; i < 12; i++) all = insertColumn(all, 2, "other")!.definition;
    expect([all.columns.length, ownLeft(all), insertColumn(all, 2, "other")]).toEqual([17, 0, null]);
  });
});
