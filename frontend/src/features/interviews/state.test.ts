import { describe, expect, it } from "vitest";
import { clash, hoursOf, place, standing, weekDays, withWhom } from "./state";
import { guest, interview } from "./testing";
import { addDays, addMonths, clock, dayOf, duration, instant, isDay, landing, minuteOf, monday, weekTitle } from "./time";

const now = new Date("2027-01-05T17:00:00Z");
const at = (n: number, day: string, minute: number, minutes = 60) => interview(n, { starts_at: instant(day, minute).toISOString(), duration_minutes: minutes });

describe("the clock of central Mexico", () => {
  it("goes from a day and an hour to the instant and back", () => {
    expect(instant("2027-01-07", 630).toISOString()).toBe("2027-01-07T16:30:00.000Z");
    expect([dayOf(new Date("2027-01-08T05:59:00Z")), minuteOf(new Date("2027-01-08T05:59:00Z"))]).toEqual(["2027-01-07", 1439]);
    expect(instant("2027-01-07", 0).toISOString()).toBe("2027-01-07T06:00:00.000Z");
    // The clocks still changed there in 2022.
    expect(instant("2022-04-03", 600).toISOString()).toBe("2022-04-03T15:00:00.000Z");
    expect(instant("2022-04-02", 600).toISOString()).toBe("2022-04-02T16:00:00.000Z");
  });
  it("counts days and names weeks", () => {
    expect([monday("2027-01-10"), monday("2027-01-04"), addDays("2026-12-31", 1)]).toEqual(["2027-01-04", "2027-01-04", "2027-01-01"]);
    expect(weekTitle("2027-01-04", "2027-01-08", "2027-01-05")).toBe("4 al 8 de enero");
    expect(weekTitle("2026-12-28", "2027-01-01", "2026-12-27")).toBe("28 de diciembre al 1 de enero de 2027");
    expect(["2027-02-30", "x", "", null, "2027-01-07"].map(isDay)).toEqual([false, false, false, false, true]);
    expect([clock(545), clock(1445), duration(45), duration(60), duration(90)]).toEqual(["9:05", "0:05", "45 min", "1 hora", "1 h 30 min"]);
  });
});

it("lands on a month where there is work to see", () => {
  // Today in its own month; else the first working day: August 2027 starts on a Sunday, May on a Saturday.
  expect(["2027-01", "2027-02", "2027-08", "2027-05"].map(month => landing(month, "2027-01-05"))).toEqual(["2027-01-05", "2027-02-01", "2027-08-02", "2027-05-03"]);
  expect([addMonths("2026-12", 1), addMonths("2027-01", -1), addMonths("2027-03", 24)]).toEqual(["2027-01", "2026-12", "2029-03"]);
});

describe("what an interview says at a glance", () => {
  it.each([
    ["everybody comes", interview(), "ok", "Confirmada"],
    ["one is missing", interview(1, { guests: [guest("candidate", "Paola Garza"), guest("contact", "Laura Méndez", "pending")] }), "missing", "Falta Laura"],
    ["two are missing", interview(1, { guests: [guest("candidate", "Paola Garza", "pending"), guest("contact", "Laura Méndez", "pending")] }), "missing", "Sin confirmar"],
    ["somebody cannot, which goes first", interview(1, { guests: [guest("candidate", "Paola Garza", "declined"), guest("contact", "Laura Méndez", "pending")] }), "no", "Paola no puede"],
    ["it ended", interview(1, { starts_at: "2027-01-05T16:00:00Z", guests: [guest("candidate", "Paola Garza", "declined")] }), "ask", "¿Cómo fue?"],
    ["it was told how it went", interview(1, { starts_at: "2027-01-05T16:00:00Z", outcome: "no_show" }), "done", "No llegó"],
    ["it is going on", interview(1, { starts_at: "2027-01-05T16:30:00Z" }), "ok", "Confirmada"],
  ] as const)("%s", (_, item, tone, label) => expect(standing(item, now)).toEqual({ tone, label }));

  it("says with whom", () => {
    expect(withWhom(interview())).toBe("con Laura");
    expect(withWhom(interview(1, { guests: [guest("candidate", "Paola Garza")] }))).toBe("contigo");
    expect(withWhom(interview(1, { guests: [guest("candidate", "Paola Garza"), guest("contact", "Laura Méndez"), guest("member", "Daniela Ríos", "confirmed", { me: true })] }))).toBe("contigo");
    expect(withWhom(interview(1, { mine: false, guests: [guest("candidate", "Paola Garza")] }))).toBe("con Daniela");
    expect(withWhom(interview(1, { guests: [guest("contact", "Laura Méndez"), guest("contact", "Mira Cantú"), guest("other", "Óscar Leal")] }))).toBe("con Laura y 2 más");
  });
});

describe("where it is drawn", () => {
  it("puts side by side only what overlaps", () => {
    const day = "2027-01-07";
    const placed = place([at(4, day, 780), at(1, day, 540, 90), at(2, day, 600, 60), at(3, day, 630, 60), at(5, "2027-01-08", 540)], day);
    expect(placed.map(entry => [entry.interview.id.slice(-1), entry.from, entry.to, entry.lane, entry.lanes])).toEqual([["1", 540, 630, 0, 2], ["2", 600, 660, 1, 2], ["3", 630, 690, 0, 2], ["4", 780, 840, 0, 1]]);
  });
  it("ends at midnight what goes on after it", () => expect(place([at(1, "2027-01-07", 1410, 120)], "2027-01-07")[0]).toMatchObject({ from: 1410, to: 1440 }));
  it("draws the hours of the office, and more only when needed", () => {
    expect(hoursOf([])).toEqual({ from: 480, to: 1140 });
    expect(hoursOf([{ from: 390, to: 420 }, { from: 1150, to: 1210 }])).toEqual({ from: 360, to: 1260 });
  });
  it("shows the weekend only when it matters", () => {
    const week = (items: ReturnType<typeof at>[], today = "2027-01-05") => weekDays("2027-01-04", items, today).length;
    expect([week([]), week([at(1, "2027-01-09", 600)]), week([at(1, "2027-01-10", 600)]), week([], "2027-01-09"), week([], "2027-01-10")]).toEqual([5, 6, 7, 6, 7]);
  });
  it("finds what already takes that time", () => {
    const items = [at(1, "2027-01-07", 600), interview(2, { starts_at: instant("2027-01-07", 700).toISOString(), outcome: "took_place" })];
    expect(clash(items, instant("2027-01-07", 630), 45)?.id).toBe(items[0].id);
    expect(clash(items, instant("2027-01-07", 660), 45)).toBeUndefined();
    expect(clash(items, instant("2027-01-07", 540), 60)).toBeUndefined();
    expect(clash(items, instant("2027-01-07", 630), 45, items[0].id)).toBeUndefined();
  });
});
