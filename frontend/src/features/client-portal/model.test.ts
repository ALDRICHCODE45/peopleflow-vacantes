import { describe, expect, it } from "vitest";
import { calendarDay, clock, sentence, when } from "./dates";
import { givenName, groupPeople, groupProgress, initials, nextWaiting, salaryText, startText, workingDays, yearsText } from "./model";
import { submission } from "./testing";
import { viewOf } from "./view";

const ZONE = "America/Mexico_City";

describe("names", () => {
  it.each([
    ["Mariana Torres Vega", "Mariana", "MT"], ["Jorge Luis Castañeda Ruiz", "Jorge Luis", "JC"], ["Lucía Arredondo", "Lucía", "LA"], ["Cher", "Cher", "C"],
    // A particle means that the family name has started: nobody is called «Óscar de».
    ["Óscar de la Garza Treviño", "Óscar", "ÓG"], ["Regina Cruz de Alba", "Regina", "RC"],
  ])("%s", (full, given, letters) => {
    expect(givenName(full)).toBe(given);
    expect(initials(full)).toBe(letters);
  });
});

describe("who is in a group", () => {
  const four = ["Ana Sofía Beltrán Ruiz", "Jorge Luis Castañeda Ruiz", "Paola Garza Villarreal"];
  it.each([
    [["Ana Sofía Beltrán Ruiz"], 1, "Ana Sofía Beltrán Ruiz"], [four.slice(0, 2), 2, "Ana Sofía y Jorge Luis"], [four, 3, "Ana Sofía, Jorge Luis y Paola"], [four, 12, "Ana Sofía, Jorge Luis y 10 más"], [undefined, 3, ""], [[], 2, ""],
  ])("%j of %d", (candidate_names, total, text) => expect(groupPeople({ candidate_names, total })).toBe(text));
  it.each([
    [four, 3, 0, ""], [four, 3, 1, "Respondiste 1 de 3"], [four, 3, 3, ""], [four, 12, 0, "12 candidatos"], [four, 12, 5, "12 candidatos, respondiste 5"], [undefined, 1, 0, "1 candidato"],
  ])("%j of %d with %d answered", (candidate_names, total, answered, text) => expect(groupProgress({ candidate_names, total, answered })).toBe(text));
});

describe("facts as a person says them", () => {
  it("reads experience, start and pay", () => {
    expect([yearsText("0"), yearsText("1"), yearsText("2.5")]).toEqual(["Sin experiencia previa", "1 año de experiencia", "2.5 años de experiencia"]);
    expect([startText("En 2 semanas"), startText("Inmediata")]).toEqual(["Puede empezar en 2 semanas", "Puede empezar ya"]);
    expect(salaryText({ amount: 3200000, currency: "MXN", period: "monthly" })).toBe("Espera $32,000 al mes");
    expect(salaryText({ amount: 4500050, currency: "USD", period: "annual" })).toBe("Espera $45,000.50 USD al año");
  });

  it("tells time in the reader's zone and never ends a sentence twice", () => {
    const at = "2027-01-07T05:30:00Z"; // still the 6th in Mexico
    expect(calendarDay(new Date(at), ZONE)).toBe("2027-01-06");
    expect(when(at, ZONE, new Date("2027-01-07T05:40:00Z"))).toBe(`hoy, ${clock(at, ZONE)}`);
    expect(when(at, ZONE, new Date("2027-01-07T18:00:00Z"))).toBe(`ayer, ${clock(at, ZONE)}`);
    expect(when(at, ZONE, new Date("2027-02-01T18:00:00Z"))).toBe("el 6 de enero");
    expect(sentence("a las 10:52 a.m.")).toBe("a las 10:52 a.m.");
    expect(sentence("el 6 de enero")).toBe("el 6 de enero.");
  });

  it("offers working days from tomorrow", () => {
    expect(workingDays("2027-01-07", 3)).toEqual(["2027-01-08", "2027-01-11", "2027-01-12"]);
  });
});

describe("where the reader is", () => {
  const items = [submission({ id: "a", status: "approved" }), submission({ id: "b" }), submission({ id: "c", status: "withdrawn" }), submission({ id: "d" })];

  it("goes on with the next person without an answer, around the group once", () => {
    expect(nextWaiting(items)?.id).toBe("b");
    expect(nextWaiting(items, "b")?.id).toBe("d");
    expect(nextWaiting(items, "d")?.id).toBe("b");
    expect(nextWaiting([items[0], items[1]], "b")).toBeUndefined();
  });

  it("reads the page from the address, and has no group page for one person", () => {
    expect(viewOf({ c: "b" }, items)).toEqual({ page: "candidate", id: "b" });
    expect(viewOf({ c: "someone else" }, items)).toEqual({ page: "group" });
    expect(viewOf({ fin: "1" }, items)).toEqual({ page: "done" });
    expect(viewOf({}, [items[1]])).toEqual({ page: "candidate", id: "b" });
  });
});
