import { describe, expect, it } from "vitest";
import { answersIn, asks, backOf, backsOf, beforeHiring, drop, dropApproval, setApproval, ruleOf, setBack, setNotice, setRule, sleeps, tidyRules, whensOf } from "./automations";
import type { ColumnKey, Definition } from "./definition";
import { columnOf, fits, give, moveColumn, problemsOf, takeAway, tidy } from "./edit";
import { whatText } from "./list/texts";
import { approval, direct, withColumnInterview } from "./testing";
import { walk } from "./walk";

const of = (definition: Definition, key: ColumnKey) => columnOf(definition, key)!;
const whens = (definition: Definition, key: ColumnKey) => whensOf(definition, of(definition, key));
const evaluated: Definition["questions"] = [{ id: "0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c41", type: "single_choice_evaluated", prompt: "¿Rolas turnos?", correct_option_id: "0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c42", options: [{ id: "0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c42", label: "Sí" }, { id: "0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c43", label: "No" }] }];
const reviewed = give(direct, "checklist", "screening");

describe("when somebody leaves a column alone", () => {
  it("is offered by what the column has", () => {
    expect(whens(direct, "screening")).toEqual([]);
    expect(whens(give(reviewed, "psychometric", "screening"), "screening")).toEqual(["checklist_done", "test_finished"]);
    expect(whens(direct, "new")).toEqual([]);
    expect(whens({ ...direct, questions: evaluated }, "new")).toEqual(["answers_wanted"]);
    expect([whens(approval, "own_2"), whens(approval, "own_3")]).toEqual([["client_approved"], ["interview_done"]]);
    expect(whens(withColumnInterview, "screening")).toEqual(["interview_done"]);
  });

  it("never hires anybody", () => {
    const last = give(direct, "checklist", "in_process");
    expect([whens(last, "in_process"), whens(last, "placement"), beforeHiring(last, "in_process")]).toEqual([[], [], true]);
    expect(setRule(last, "in_process")).toBe(last);
    // Nor when the client says yes: a column just before Placement asks.
    const client = moveColumn({ ...approval, columns: approval.columns.filter(column => column.key !== "own_3") }, "own_2", 5);
    expect(ruleOf(client, of(client, "own_2"))).toBeNull();
  });

  it("proposes until somebody says that it goes alone, and each thing changes without the other", () => {
    const both = give(reviewed, "psychometric", "screening"), one = setRule(both, "screening");
    expect(ruleOf(one, of(one, "screening"))).toEqual({ when: "checklist_done", mode: "propose" });
    const two = setRule(setRule(one, "screening", { mode: "auto" }), "screening", { when: "test_finished" });
    expect(of(two, "screening").advance).toEqual({ when: "test_finished", mode: "auto" });
    expect("advance" in of(drop(two, "advance", "screening"), "screening")).toBe(false);
  });

  it("says the client's yes once, for every send", () => {
    const next = setRule(approval, "own_2", { mode: "propose" });
    expect([next.client.auto_advance, of(next, "own_2").advance, ruleOf(next, of(next, "own_2"))?.mode]).toEqual([false, undefined, "propose"]);
    expect(setRule(next, "own_2", { mode: "auto" }).client.auto_advance).toBe(true);
  });

  it("sleeps while what it waits for is not there, wakes with it, and is not saved asleep", () => {
    const on = setRule(reviewed, "screening", { mode: "auto" }), off = takeAway(on, "checklist", "screening");
    expect([sleeps(on, of(on, "screening")), sleeps(off, of(off, "screening")), ruleOf(off, of(off, "screening"))]).toEqual([false, true, null]);
    expect("advance" in of(tidy(off), "screening")).toBe(false);
    const again = give(off, "checklist", "screening");
    expect(ruleOf(again, of(again, "screening"))).toEqual({ when: "checklist_done", mode: "auto" });
    expect(tidy(again)).toEqual(again);
  });

  it("leaves a template without rules as it always was", () => {
    for (const ready of [direct, approval]) expect(JSON.stringify(tidyRules(ready))).toBe(JSON.stringify(ready));
  });
});

describe("when the client says no", () => {
  const goal = (definition: Definition) => backOf(definition, of(definition, "own_2"))?.key;
  it("asks until a column is chosen, and only an earlier one can be", () => {
    expect([goal(approval), backsOf(approval, of(approval, "own_2")).map(({ key }) => key)]).toEqual([undefined, approval.columns.slice(0, approval.columns.findIndex(({ key }) => key === "own_2")).map(({ key }) => key)]);
    const on = setBack(approval, "own_2");
    expect(of(on, "own_2").on_no).toEqual({ to: "screening" });
    expect(goal(setBack(on, "own_2", "new"))).toBe("new");
    expect(goal(setBack(on, "own_2", "placement"))).toBe("screening");
    expect(drop(on, "on_no", "own_2")).toEqual(approval);
    expect(setBack(approval, "screening", "new")).toBe(approval);
  });

  it("rests while its column is after, and is saved only when it works", () => {
    const on = setBack(approval, "own_2", "screening_ok"), first = moveColumn(on, "own_2", 1);
    expect([goal(first), "on_no" in of(tidy(first), "own_2"), tidy(on)]).toEqual([undefined, false, on]);
    expect(goal(moveColumn(first, "own_2", 4))).toBe("screening_ok");
  });

  it("is told in the walk", () => {
    expect(JSON.stringify(walk(setBack(approval, "own_2")))).toContain("Si dice que no, regresa a «Screening»");
    expect(JSON.stringify(walk(approval))).not.toContain("Si dice que no");
  });
});

describe("whom a column tells", () => {
  it("goes in any column but the first, once", () => {
    expect(fits(direct, "notice", of(direct, "new"))).toBe(false);
    const on = give(direct, "notice", "screening");
    expect(of(on, "screening").notice).toEqual({ to: "responsible", text: "Revisa su perfil" });
    expect(fits(on, "notice", of(on, "screening"))).toBe(false);
  });

  it("has to say what to do", () => {
    const empty = setNotice(direct, "screening", { to: "team", text: "  " });
    expect(problemsOf("a", empty)).toEqual([{ column: "screening", piece: "notice", text: "Escribe qué le toca hacer." }]);
    expect(of(tidy(setNotice(empty, "screening", { text: " Llama hoy " })), "screening").notice).toEqual({ to: "team", text: "Llama hoy" });
  });
});

it("is told in the walk and in the list", () => {
  const all = setNotice(setRule(reviewed, "screening", { mode: "auto" }), "screening_ok", { to: "team" }), said = walk(all).map(step => step.detail);
  expect(said[1]).toBe("Revisas los requisitos de la vacante. Al completar lo obligatorio, avanza sola a «Screening OK»");
  expect(said[2]).toBe("La mueves cuando quieras. Todo el equipo recibe un aviso");
  expect(walk(setRule(all, "screening", { mode: "propose" }))[1].detail).toContain("te propone en tu bandeja pasarla a «Screening OK»");
  expect(walk(setRule(approval, "own_2", { mode: "propose" })).find(step => step.client)?.detail).toBe("Te propone en tu bandeja pasarla a «Entrevista con el cliente»");
  expect(whatText(all)).toBe("1 columna avanza sola");
});

describe("the approval of somebody of the team", () => {
  const asked = setApproval(approval, "own_1"), own = (definition: Definition) => of(definition, "own_1");
  it("asks with what is usual, and keeps what was chosen", () => {
    expect([asks(own(approval)), asks(own(asked))]).toEqual([false, true]);
    expect(own(asked).approval).toEqual({ mode: "auto", days: 2 });
    expect(own(setApproval(setApproval(asked, "own_1", { days: 5 }), "own_1", { mode: "propose" })).approval).toEqual({ mode: "propose", days: 5 });
  });
  it("is what moves them, and its no may take them back", () => {
    expect([ruleOf(asked, own(asked)), whens(asked, "own_1"), answersIn(asked, own(asked))]).toEqual([{ when: "team_approved", mode: "auto" }, ["team_approved"], "approval"]);
    expect(backsOf(asked, own(asked)).map(column => column.key)).toEqual(["new", "screening", "screening_ok"]);
    const back = setBack(asked, "own_1");
    expect(backOf(back, own(back))?.key).toBe("screening");
    // Without anybody to ask there is no no.
    expect(own(dropApproval(back, "own_1"))).toEqual(own(approval));
    expect(backsOf(approval, own(approval))).toEqual([]);
  });
  it("never hires: before Placement a yes only proposes it", () => {
    const last = moveColumn(setApproval({ ...approval, columns: approval.columns.filter(column => !["own_2", "own_3"].includes(column.key)) }, "own_1"), "own_1", 4);
    expect(beforeHiring(last, "own_1")).toBe(true);
    expect(ruleOf(last, own(last))).toBeNull();
    expect(own(tidyRules(last)).approval).toEqual({ mode: "propose", days: 2 });
  });
  it("goes away with what the column is for, and leaves a template without it as it was", () => {
    const other = { ...asked, columns: asked.columns.map(column => column.key === "own_1" ? { ...column, purpose: "other" as const, on_no: { to: "screening" as const } } : column) };
    expect(own(tidyRules(other))).not.toHaveProperty("approval");
    expect(own(tidyRules(other))).not.toHaveProperty("on_no");
    expect(tidyRules(approval)).toEqual(approval);
  });
  it("is told in the walk", () => {
    const back = setBack(asked, "own_1");
    expect(walk(back).find(step => step.title === "La revisa el encargado")?.detail).toBe("Lee tu nota, y tiene 2 días hábiles para responder. Si dice que no, regresa a «Screening». Si dice que sí, avanza sola a «Visto bueno del cliente»");
  });
});
