import { describe, expect, it } from "vitest";
import { firstView, interviewSchema } from "./model";
import { answered, interview, outsider } from "./testing";
import { calling, day, dayAndHour, duration, fullDay, listDays, reminders, subject, webLink, where } from "./words";

const at = (iso: string) => new Date(iso);
const tuesday = at("2027-01-05T18:00:00Z");

describe("days and hours", () => {
  it("says the day as a person does, by the calendar of Mexico", () => {
    // 05:30 UTC of the 6th is still the evening of the 5th there.
    expect(day(at("2027-01-06T05:30:00Z"), tuesday)).toBe("hoy");
    expect(day(at("2027-01-06T15:00:00Z"), tuesday)).toBe("mañana");
    expect(day(at("2027-01-07T16:30:00Z"), tuesday)).toBe("el jueves");
    expect(day(at("2027-01-12T16:30:00Z"), tuesday)).toBe("el martes 12 de enero");
    expect(day(at("2027-01-04T16:30:00Z"), tuesday)).toBe("el lunes 4 de enero");
  });

  it("writes the hour as the emails do", () => {
    expect(dayAndHour(interview(), tuesday)).toBe("el jueves a las 10:30");
    expect(fullDay(interview())).toBe("Jueves 7 de enero, 10:30");
    expect(dayAndHour(interview({ starts_at: "2027-01-07T15:05:00Z" }), tuesday)).toBe("el jueves a las 9:05");
    expect([5, 60, 90, 120].map(duration)).toEqual(["5 minutos", "1 hora", "1 h 30 min", "2 horas"]);
  });

  it("promises only the reminders that will leave", () => {
    expect(reminders(interview(), tuesday)).toBe("Te lo recordamos un día antes y media hora antes.");
    expect(reminders(interview(), at("2027-01-06T15:00:01Z"))).toBe("Te lo recordamos media hora antes.");
    expect(reminders(interview(), at("2027-01-07T16:05:00Z"))).toBe("");
  });

  it("lists the days they can", () => expect(listDays(["2027-01-08", "2027-01-11"])).toBe("viernes 8 y lunes 11"));
});

describe("who and where", () => {
  it("names the interview for each one", () => {
    expect(subject(interview())).toBe("Entrevista para Coordinador de Logística en Distribuidora Cerro Alto.");
    expect(subject(outsider({ client: null }))).toBe("Entrevista con Renata para Coordinador de Logística.");
    expect(calling(interview(), "¿puedes hoy?")).toBe("Renata, ¿puedes hoy?");
    expect(calling(interview({ guest: { kind: "candidate", name: "" } }), "¿puedes hoy?")).toBe("¿Puedes hoy?");
  });

  it("only links to the web", () => {
    for (const text of ["javascript:alert(1)", "data:text/html,x", "Sala 3", "https://a b", "", null]) expect(webLink(text)).toBeNull();
    expect(where(interview()).detail).toBe("meet.example/renata");
    expect(where(interview({ place: null })).detail).toBe("El enlace te llega antes de empezar");
    expect(where(interview({ mode: "in_person", place: "Av. Juárez 10, Centro" }))).toMatchObject({ action: "Cómo llegar", href: "https://www.google.com/maps/search/?api=1&query=Av.%20Ju%C3%A1rez%2010%2C%20Centro" });
    expect(where(interview({ mode: "phone", place: "55 1234 5678" }))).toMatchObject({ detail: "55 1234 5678", href: null });
    expect(where(interview({ mode: "algo nuevo" })).label).toBe("Entrevista");
  });
});

describe("what opens first", () => {
  it.each([
    ["pending", interview(), null, "ask"], ["the «Confirmo» of the email", interview(), "si", "ask"], ["the «No puedo» of the email", interview(), "no", "no"],
    ["confirmed", interview(answered("confirmed")), null, "yes"], ["confirmed, and now cannot", interview(answered("confirmed")), "no", "no"],
    ["declined", interview(answered("declined")), "no", "sent"], ["declined, and now can", interview(answered("declined")), "si", "ask"],
    ["cancelled", interview({ state: "cancelled", can_answer: false }), "si", "closed"],
  ] as const)("%s", (_, view, wish, expected) => expect(firstView(view, wish)).toBe(expected));
});

it("reads an answer with something new in it", () => {
  expect(interviewSchema.parse({ ...interview(), mode: "metaverso", nuevo: 1 }).mode).toBe("metaverso");
  expect(() => interviewSchema.parse({ ...interview(), state: "otro" })).toThrow();
});
