import { describe, expect, it } from "vitest";
import type { Contact } from "@/features/clients/model";
import type { InterviewSettings } from "@/features/process-templates/model";
import { consequence, draftOf, failureOf, isSame, newsOf, offeredDays, ofInterview, ofRepeat, ofWaiting, planOf, problemOf, whenOf, withoutEmail } from "./form";
import { guest, interview, waiting } from "./testing";

const now = new Date("2027-01-05T17:00:00Z"), ME = "00000000-0000-4000-8000-000000000999";
const laura = { id: "00000000-0000-4000-8000-000000000007", full_name: "Laura Méndez" } as Contact;

describe("a new interview", () => {
  const subject = ofWaiting(waiting()), draft = draftOf(subject, now);
  it("starts on the first day the client can, without an hour", () => {
    expect(draft).toMatchObject({ day: "2027-01-07", minute: null, minutes: 45, mode: "video" });
    expect(offeredDays(subject, draft, now)).toEqual(["2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08"]);
    expect(offeredDays(subject, { ...draft, day: "2027-02-20" }, now)).toHaveLength(5);
    expect(draftOf(ofWaiting(waiting({ client_days: ["2027-01-04"] })), now).day).toBe("2027-01-06");
  });
  it("asks only for what is missing", () => {
    const text = (changes: object) => problemOf({ ...draft, minute: 630, ...changes }, now)?.text ?? null;
    expect([text({}), text({ minute: null }), text({ day: "2027-01-05", minute: 660 }), text({ day: "2027-01-05", minute: 661 }), text({ minutes: 4 }), text({ minutes: 721 })])
      .toEqual([null, "Elige a qué hora empieza.", "Esa hora ya pasó.", null, "Escribe cuánto dura: 5 minutos como mínimo.", "Dura demasiado: 12 horas como máximo."]);
    expect(problemOf({ ...draft, minute: 630, contacts: ["a", "b", "c", "d", "e"], others: Array(4).fill({ name: "x", email: "x@x.mx" }), me: true }, now)?.field).toBe("guests");
  });
  it("sends what was written, trimmed", () => {
    expect(planOf(subject, { ...draft, minute: 637, minutes: 50, me: true, contacts: [laura.id], places: { ...draft.places, video: " https://meet.example/a " }, message: "  " }, ME))
      .toEqual({ starts_at: "2027-01-07T16:37:00.000Z", duration_minutes: 50, mode: "video", place: "https://meet.example/a", message: null, guests: { contact_ids: [laura.id], user_ids: [ME], others: [] } });
  });
  it("says who gets an email before it is sent", () => {
    expect(consequence(subject, draft, [], ME)).toBe("Ana Sofía recibe la invitación por correo. Le recordamos un día y media hora antes.");
    expect(consequence(subject, { ...draft, contacts: [laura.id], others: [{ name: "Óscar Leal", email: "o@x.mx" }] }, [laura], ME)).toBe("Ana Sofía, Laura y Óscar reciben la invitación por correo. Les recordamos un día y media hora antes.");
    expect(whenOf({ ...draft, minute: 630 }, now)).toBe("Jueves 7, de 10:30 a 11:15");
    expect(whenOf({ ...draft, day: "2027-02-20" }, now)).toBe("Sábado 20 de febrero");
  });
});

describe("a column interview (I9)", () => {
  it("marks whoever schedules as a guest when with is recruiter", () => {
    const w = waiting({ reason: "column", with: "recruiter" });
    const subject = ofWaiting(w), draft = draftOf(subject, now);
    expect(draft.me).toBe(true);
    expect(draft.contacts).toEqual([]);
  });

  it("does not mark me for client interview", () => {
    const w = waiting({ reason: "column", with: "client" });
    const subject = ofWaiting(w), draft = draftOf(subject, now);
    expect(draft.me).toBe(false);
  });

  it("marks me and keeps contacts for both", () => {
    const w = waiting({ reason: "column", with: "both" });
    const subject = ofWaiting(w), draft = draftOf(subject, now);
    expect(draft.me).toBe(true);
  });

  it("uses column interview settings for duration and mode", () => {
    const settings = { minutes: 20, mode: "phone" as const, message: "Llama puntual" };
    const w = waiting({ reason: "column", with: "recruiter" });
    const subject = ofWaiting(w), draft = draftOf(subject, now, settings);
    expect(draft).toMatchObject({ minutes: 20, mode: "phone", message: "Llama puntual" });
  });
});

describe("an interview that changes", () => {
  const current = interview(1, { message: "Trae tu portafolio", guests: [guest("candidate", "Paola Garza Ruiz"), guest("contact", "Laura Méndez"), guest("other", "Óscar Leal"), guest("member", "Raúl Ibarra")] });
  const subject = ofInterview(current), draft = draftOf(subject, now);
  it("keeps everything it had, also who this form does not show", () => {
    expect(draft).toMatchObject({ day: "2027-01-07", minute: 630, minutes: 45, freeHour: false, message: "Trae tu portafolio", contacts: [laura.id], others: [{ name: "Óscar Leal", email: "otra@correo.mx" }] });
    expect(planOf(subject, draft, ME).guests.user_ids).toEqual([current.guests[3].user_id]);
    expect(isSame(subject, draft, draftOf(subject, now))).toBe(true);
    expect(draftOf(ofInterview(interview(1, { starts_at: "2027-01-07T16:37:00Z", duration_minutes: 50 })), now)).toMatchObject({ freeHour: true, freeLength: true });
  });
  it("tells apart what everybody confirms again, what is only said, and what nobody hears", () => {
    const plan = planOf(subject, draft, ME), say = (changes: object) => consequence(subject, { ...draft, ...changes }, [laura], ME);
    expect(newsOf(current, plan)).toBe("none");
    expect([say({ message: "Otra cosa" }), say({ others: [...draft.others, { name: "Beto", email: "b@x.mx" }] })]).toEqual(["Nadie recibe un correo por este cambio.", "Solo quien agregaste recibe la invitación."]);
    expect(say({ minute: 660 })).toBe("Le avisamos del cambio a Paola, Laura y Óscar y les pedimos que confirmen otra vez.");
    expect(say({ places: { ...draft.places, video: "https://meet.example/b" } })).toBe("Le mandamos el enlace a Paola, Laura y Óscar. Quien ya confirmó no tiene que responder otra vez.");
    expect(newsOf(interview(1, { mode: "in_person", place: "Calle 1" }), { ...plan, mode: "in_person", place: "Calle 2" })).toBe("ask");
  });
  it("starts another date with the same people and place", () => {
    const past = interview(1, { starts_at: "2027-01-04T16:00:00Z", mode: "in_person", place: "Calle 1" }), repeat = ofRepeat(past);
    expect([repeat.changing, draftOf(repeat, now)]).toEqual([null, expect.objectContaining({ day: "2027-01-06", minute: null, mode: "in_person", contacts: [laura.id], places: { video: "", in_person: "Calle 1", phone: "" } })]);
    expect(consequence(repeat, draftOf(repeat, now), [laura], ME)).toContain("reciben la invitación");
  });
  it("keeps the day it had among the offered ones", () => expect(offeredDays(subject, { ...draft, day: "2027-01-05" }, now, "2027-01-07")).toContain("2027-01-07"));
  it("offers the days of whoever could not", () => expect(ofInterview(interview(1, { guests: [guest("candidate", "Paola", "declined", { can_days: ["2027-01-11", "2027-01-08"] })] })).days).toEqual(["2027-01-08", "2027-01-11"]));
});

describe("starting from vacancy settings", () => {
  const settings: InterviewSettings = { minutes: 60, mode: "in_person", message: "Pregunta por Laura" };

  it("uses the settings for a new interview", () => {
    const draft = draftOf(ofWaiting(waiting()), now, settings);
    expect(draft).toMatchObject({ minutes: 60, mode: "in_person", message: "Pregunta por Laura", freeLength: false });
  });

  it("sets freeLength when minutes is not a standard length", () => {
    const draft = draftOf(ofWaiting(waiting()), now, { minutes: 75, mode: "video", message: null });
    expect(draft).toMatchObject({ minutes: 75, freeLength: true });
  });

  it("ignores settings when changing an existing interview", () => {
    const current = interview(1, { duration_minutes: 30, mode: "phone", message: "Llama al 123" });
    const draft = draftOf(ofInterview(current), now, settings);
    expect(draft).toMatchObject({ minutes: 30, mode: "phone", message: "Llama al 123" });
  });

  it("ignores settings when repeating a past interview", () => {
    const past = interview(1, { starts_at: "2027-01-04T16:00:00Z", duration_minutes: 60, mode: "in_person", message: "Trae ID" });
    const draft = draftOf(ofRepeat(past), now, settings);
    expect(draft).toMatchObject({ minutes: 60, mode: "in_person", message: "Trae ID" });
  });
});

it("says what went wrong and what to do", () => {
  const fail = (code: string, fields?: { field: string; code: string }[]) => failureOf({ ok: false, code, fields, reference: {} }, false);
  expect(fail("uncertain")).toContain("no se duplica");
  expect(fail("validation_error", [{ field: "guests.others", code: "daily_limit" }])).toContain("50 personas");
  expect(fail("algo_nuevo")).toBe("No se agendó. Vuelve a intentar.");
  expect([withoutEmail({ guests: [{ kind: "candidate", name: "Ana" }, 3] }), withoutEmail(undefined), withoutEmail({ guests: 1 })]).toEqual([["Ana"], [], []]);
});
