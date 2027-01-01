import { describe, expect, it } from "vitest";
import { column, interviews, keyOf, pieces, report } from "./testing";
import { fateOf, headline, isSlow, limitText, piecesOf, reasonLabel, underHeadline } from "./words";

describe("the words of the report", () => {
  it("says where people stop, or that nothing does", () => {
    const quiet = { ...report().total, slowest: null };
    expect(headline(report())).toEqual({ before: "Donde más se detiene tu gente es en ", strong: "Entrevista", after: ": tarda 6 días y tu límite es de 4." });
    expect(headline({ total: quiet, columns: [column({ stalled: 1 })] }).before).toBe("En general tu gente avanza dentro de tus límites, pero hoy hay 1 persona detenida.");
    expect(headline({ total: quiet, columns: [column({ moved_on: 3 })] }).before).toBe("Tu gente avanza dentro de tus límites.");
    expect(headline({ total: quiet, columns: [column({ moved_on: 0, left: 0 })] }).before).toContain("apenas empieza");
  });
  it("counts who entered and who was hired, in singular too", () => {
    const total = { vacancies: 1, people: 212, hired: 8, median_business_days_to_hire: 27, slowest: null };
    expect(underHeadline(total)).toBe("212 personas entraron y 8 se contrataron. De que entran a que se contratan pasan 27 días hábiles.");
    expect(underHeadline({ ...total, people: 1, hired: 0, median_business_days_to_hire: null })).toBe("1 persona entró y ninguna se ha contratado.");
    expect(underHeadline({ ...total, hired: 1, median_business_days_to_hire: 0 })).toBe("212 personas entraron y 1 se contrató.");
  });
  it("is slow only past the limit, and the last column never is", () => {
    const limit = { min: 4, max: 4 };
    expect(isSlow({ kind: "custom", median_business_days: 6, limit })).toBe(true);
    expect(isSlow({ kind: "custom", median_business_days: 4, limit })).toBe(false);
    expect(isSlow({ kind: "custom", median_business_days: null, limit })).toBe(false);
    expect(isSlow({ kind: "placement", median_business_days: 40, limit: { min: 0, max: 0 } })).toBe(false);
    expect([limitText({ min: 1, max: 1 }), limitText({ min: 2, max: 7 })]).toEqual(["1 día", "2 a 7 días"]);
  });
  it("tells what happened with everybody: it adds up to who arrived", () => {
    const fate = fateOf(column({ arrived: 74, moved_on: 46, moved_back: 2, left: 17, here: 8, ended: 1, key: keyOf(2) }));
    expect(fate.map(({ what, value }) => [what, value])).toEqual([["moved_on", 46], ["moved_back", 2], ["left", 17], ["here", 8], ["ended", 1]]);
    expect(fate.reduce((sum, { value }) => sum + value, 0)).toBe(74);
  });
  it("names the reasons, and never an unknown one by its code", () => {
    expect(reasonLabel({ group: "recruiter", key: "salary_expectation" })).toBe("Expectativa salarial");
    expect(reasonLabel({ group: "candidate", key: "other" })).toBe("Otro motivo del candidato");
    expect(reasonLabel({ group: "", key: "" })).toBe("Sin motivo anotado");
  });
});

describe("what was configured", () => {
  it("gives each piece its figures, and leaves out what is zero", () => {
    const all = piecesOf({ pieces: pieces({ interviews, automations: [{ when: "interview_done", configured: true, moved: 0, undone: 0, proposed: 50, accepted: 44, dismissed: 6, waiting: 0 }] }) }, "Visto bueno");
    expect(all.map(({ title, short }) => [title, short])).toEqual([["Entrevista con tu equipo", "55 de 63"], ["Te propone pasarlas a Visto bueno", "44 de 50"]]);
    expect(all[0].rows.map(({ label, value }) => `${label} ${value}`)).toEqual(["Se hicieron 55", "No llegaron 5", "Por venir 3"]);
    expect(all[0].notes).toEqual(["Entre que llegan aquí y se agenda su entrevista pasan 4 días."]);
  });
  it("says how long each client takes, who passed alone and what came after a no", () => {
    const client = {
      configured: true, asked: 35, approved: 22, rejected: 7, waiting: 5, withdrawn: 1, moved_alone: 1, median_business_days_to_answer: 5, after_no: { moved_on: 0, moved_back: 3, left: 4, here: 0 },
      by_client: [{ name: "Grupo Bimbo", answered: 20, median_business_days: 3 }, { name: "Liverpool", answered: 9, median_business_days: 0 }, { name: null, answered: 1, median_business_days: 2 }],
    };
    expect(piecesOf({ pieces: pieces({ client }) })[0].notes).toEqual([
      "Grupo Bimbo contesta en 3 días. Liverpool contesta el mismo día.", "1 pasó sola a la siguiente columna.", "Después del no, 3 volvieron a una columna anterior y 4 salieron del proceso.",
    ]);
    expect(piecesOf({ pieces: pieces({ client: { ...client, moved_alone: 0, rejected: 0, after_no: { moved_on: 0, moved_back: 0, left: 0, here: 0 }, by_client: [] } }) })[0].notes).toEqual(["Tu cliente contesta en 5 días."]);
  });
  it("shows what is on although nothing happened with it yet", () => {
    const all = piecesOf({ pieces: pieces({
      tests: { configured: true, sent: 0, finished: 0, waiting: 0, cancelled: 0, median_business_days_to_finish: null },
      automations: [{ when: "test_finished", configured: true, moved: 0, undone: 0, proposed: 0, accepted: 0, dismissed: 0, waiting: 0 }],
    }) });
    expect(all.map(({ title, short, rows }) => [title, short, rows.length])).toEqual([["Evaluación", "Evaluación", 0], ["Automatización", "Automática", 0]]);
    expect(all[1].notes).toEqual(["Está encendida, pero todavía no le ha tocado a nadie."]);
  });
  it("tells apart what passed alone from what was undone", () => {
    const [one] = piecesOf({ pieces: pieces({ automations: [{ when: "checklist_done", configured: true, moved: 61, undone: 3, proposed: 0, accepted: 0, dismissed: 0, waiting: 0 }] }) }, "Entrevista");
    expect([one.title, one.short, ...one.rows.map(({ value }) => value)]).toEqual(["Pasan solas a Entrevista", "61 solas", 58, 3]);
  });
});
