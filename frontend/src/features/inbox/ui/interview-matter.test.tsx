// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { boardFixture } from "@/features/pipeline-movement/board-fixture";
import type { Participation } from "@/features/pipeline-movement/model";
import type { Interview } from "@/features/interviews/model";
import { guest, interview } from "@/features/interviews/testing";
import type { InboxItem } from "../model";
import { interviewItem, invited } from "../testing";

const { takeBack, calendar, record, change, cancel, nudge, snooze } = vi.hoisted(() => ({ takeBack: vi.fn(), calendar: vi.fn(), record: vi.fn(), change: vi.fn(), cancel: vi.fn(), nudge: vi.fn(), snooze: vi.fn() }));
vi.mock("@/features/interviews/actions", () => ({ loadCalendarAction: calendar, recordAction: record, changeAction: change, cancelAction: cancel, nudgeAction: nudge, scheduleAction: vi.fn(), takeBackAction: takeBack }));
vi.mock("@/features/interviews/ui/schedule-form", () => ({ ScheduleForm: ({ subject, onDone }: { subject: { changing: unknown }; onDone: (made: Interview, told: boolean) => void }) => <div role="dialog" aria-label={subject.changing ? "Cambiar" : "Agendar"}><button onClick={() => onDone(interview(2, { starts_at: "2027-01-08T16:00:00Z" }), true)}>Listo</button></div> }));
vi.mock("@/features/clients/actions", () => ({ loadContactsAction: vi.fn(async () => ({ ok: true, data: [{ id: guest("contact", "Laura Méndez").contact_id, full_name: "Laura Méndez", email: "laura@cliente.mx", phone: "81 1234 5678", can_decide: true, disabled_at: null }] })) }));
vi.mock("@/features/pipeline-movement/actions", () => ({ loadParticipationAction: vi.fn(async () => ({ ok: true, data: { contact: { email: "paola@correo.mx", phone: null } } })) }));
vi.mock("../actions", () => ({ snoozeAction: snooze }));
const { rules } = vi.hoisted(() => ({ rules: vi.fn() }));
vi.mock("@/features/process-templates/actions", () => ({ loadVacancySettingsAction: rules }));
// The menu is walked in the browser: in jsdom it takes too long to open.
vi.mock("./snooze-menu", () => ({ SnoozeMenu: ({ label, onChoose }: { label?: string; onChoose: (until: Date) => void }) => <button onClick={() => onChoose(new Date(Date.now() + 86_400_000))}>{label}</button> }));
import { InterviewMatter } from "./interview-matter";

const settled = vi.fn(), reopened = vi.fn();
const base = (over: Partial<Interview> = {}) => interview(1, { ...over });
const read = (...items: Interview[]) => calendar.mockResolvedValue({ ok: true, data: { items, to_schedule: [], now: "2027-01-07T18:00:00Z", me: guest("member", "x").user_id } });
const itemOf = (kind: InboxItem["kind"], from: Interview): InboxItem => interviewItem(kind, { id: from.id, starts_at: from.starts_at, mode: from.mode, place: from.place, guests: from.guests.map(entry => invited(entry.name, entry.kind, entry.response, { note: entry.note })) });

function Host({ item, solved, person }: { item: InboxItem; solved: boolean; person?: Participation }) {
  return <InterviewMatter item={item} meeting={item.interview!} person={person} head={null} bar={document.getElementById("bar")} solved={solved} decide={<button>Mover a…</button>} onSettled={settled} onReopened={reopened} />;
}
async function show(kind: InboxItem["kind"], from: Interview) {
  read(from);
  const item = itemOf(kind, from);
  const view = render(<Host item={item} solved={false} />, { container: document.body.appendChild(document.createElement("div")) });
  await act(async () => {});
  return { solve: () => act(async () => { view.rerender(<Host item={item} solved />); }) };
}
const press = (name: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });

beforeEach(() => { rules.mockResolvedValue({ ok: true, data: { automations: [] } }); vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); document.body.innerHTML = '<div id="bar"></div>'; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("asks how it went, and answering only offers what comes next", async () => {
  const over = base({ can: { change: false, cancel: false, outcome: true } });
  const { solve } = await show("interview_how", over);
  expect(screen.queryByRole("button", { name: "Mover a…" })).toBeNull();
  record.mockResolvedValue({ ok: true, data: { ...over, outcome: "took_place", version: 2 } });
  await press(/^Se hizo/);
  expect(record).toHaveBeenCalledWith(over.vacancy.id, over.id, 1, "took_place");
  expect(settled).toHaveBeenCalledWith("Ya quedó anotado", { quiet: false });
  await solve();
  expect(screen.getByText(/No tienes que decidir nada ahora/)).toBeInTheDocument();
  for (const name of ["Recordármelo antes", "Agendar otra entrevista", "Mover a…"]) expect(screen.getByRole("button", { name })).toBeEnabled();
  // It can be corrected, and then it asks again.
  record.mockResolvedValue({ ok: true, data: { ...over, version: 3 } });
  await press("Corregir");
  expect(record).toHaveBeenLastCalledWith(over.vacancy.id, over.id, 2, null);
  expect(reopened).toHaveBeenCalled();
});

it("remembers it on the day that was chosen, before the seven days", async () => {
  const over = base({ can: { change: false, cancel: false, outcome: true } });
  record.mockResolvedValue({ ok: true, data: { ...over, outcome: "took_place", version: 2 } });
  snooze.mockResolvedValue({ ok: true, data: null });
  const { solve } = await show("interview_how", over);
  await press(/^Se hizo/); await solve(); await press("Recordármelo antes");
  expect(snooze).toHaveBeenCalledWith(`interview_next:${over.id}`, expect.any(String));
  expect(screen.getByText(/Te lo recordamos mañana a las/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Cambiar el día" })).toBeInTheDocument();
});

it("goes straight to the new date when it changed, and offers one when nobody came", async () => {
  const over = base({ can: { change: false, cancel: false, outcome: true } });
  record.mockResolvedValue({ ok: true, data: { ...over, outcome: "to_reschedule", version: 2 } });
  await show("interview_how", over);
  await press(/^Se cambió/);
  expect(screen.getByRole("dialog", { name: "Agendar" })).toBeInTheDocument();
  expect(settled).toHaveBeenCalledWith("Ya quedó anotado", { quiet: true });
});

it("shows what somebody who cannot come wrote, and looks for another hour", async () => {
  const no = base({ guests: [guest("candidate", "Paola Garza Ruiz", "declined", { note: "Viajo ese día.", can_days: ["2027-01-08"], can_part: "afternoon" }), guest("contact", "Laura Méndez")] });
  await show("interview_declined", no);
  expect(screen.getByText("«Viajo ese día.»")).toBeInTheDocument();
  expect(screen.getByText(/Puede el viernes 8, por la tarde/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Escribir un correo a Paola Garza Ruiz" })).toBeInTheDocument();
  await press("Buscar otra hora");
  expect(screen.getByRole("dialog", { name: "Cambiar" })).toBeInTheDocument();
  expect(settled).not.toHaveBeenCalled();
});

it("reminds only whoever has not answered, and says how to call them", async () => {
  const late = base({ guests: [guest("candidate", "Paola Garza Ruiz"), guest("contact", "Laura Méndez", "pending"), guest("member", "Daniela Ríos", "pending", { me: true })] });
  await show("interview_unconfirmed", late);
  expect(screen.getByText("La organizas")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Llamar a Laura Méndez" })).toHaveAttribute("href", "tel:8112345678");
  nudge.mockResolvedValueOnce({ ok: true, data: null });
  await press("Recordarle");
  expect(nudge).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Le recordamos a Laura. Sale de aquí cuando confirme.")).toBeInTheDocument();
  nudge.mockResolvedValueOnce({ ok: false, code: "already_reminded", reference: {} });
  await press("Recordarle");
  expect(screen.getByText(/Hoy ya recibió un correo/)).toBeInTheDocument();
});

it("takes the link right there, without touching anything else of the interview", async () => {
  const bare = base({ place: null });
  change.mockResolvedValue({ ok: true, data: { ...bare, place: "https://meet.example/nuevo", version: 2 } });
  await show("interview_no_link", bare);
  await press("Guardar el enlace");
  expect(change).not.toHaveBeenCalled();
  expect(screen.getByText("Pega el enlace de la videollamada.")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "Enlace de la videollamada" }), { target: { value: " https://meet.example/nuevo " } });
  await press("Guardar el enlace");
  expect(change).toHaveBeenCalledWith(bare.vacancy.id, bare.id, expect.objectContaining({ version: 1, place: "https://meet.example/nuevo", duration_minutes: 45, starts_at: "2027-01-07T16:30:00.000Z", mode: "video" }));
  expect(settled).toHaveBeenCalledWith("El enlace ya está en la entrevista", undefined);
});

it("cancels the interview of whoever left, after saying who will know", async () => {
  const left = base({ candidate: { ...base().candidate, active: false } });
  cancel.mockResolvedValue({ ok: true, data: { ...left, status: "cancelled", version: 2 } });
  await show("interview_left", left);
  await press("Cancelar la entrevista");
  expect(screen.getByText(/Le avisamos por correo a Paola y Laura/)).toBeInTheDocument();
  await press("Cancelar y avisar");
  expect(settled).toHaveBeenCalledWith("Cancelaste la entrevista de Paola", undefined);
});

it("says it is solved when somebody else did it meanwhile", async () => {
  read(base({ outcome: "took_place" }));
  render(<Host item={itemOf("interview_how", base())} solved={false} />);
  await act(async () => {});
  expect(settled).toHaveBeenCalledWith(null);
});

it("keeps what it knows when the interview could not be read", async () => {
  calendar.mockResolvedValueOnce({ ok: false, code: "uncertain", reference: {} });
  render(<Host item={itemOf("interview_how", base())} solved={false} />);
  await act(async () => {});
  expect(screen.queryByRole("button", { name: /^Se hizo/ })).toBeNull();
  read(base({ can: { change: false, cancel: false, outcome: true } }));
  await press("Reintentar");
  expect(screen.getByRole("button", { name: /^Se hizo/ })).toBeEnabled();
  expect(settled).not.toHaveBeenCalled();
});

it("offers what follows on the day that was asked for, and undoing a new interview asks again", async () => {
  const done = base({ outcome: "took_place" });
  await show("interview_next", done);
  expect(screen.getByText(/pediste que te lo recordáramos/)).toBeInTheDocument();
  await press("Agendar otra entrevista"); await press("Listo");
  expect(settled).toHaveBeenCalledWith("Paola, viernes 8 a las 10:00. Los correos salen en 1 minuto.", { undo: expect.any(Function) });
  takeBack.mockResolvedValueOnce({ ok: false, code: "interview_already_told", reference: {} });
  await act(async () => { settled.mock.calls[0][1].undo(); });
  expect(settled).toHaveBeenLastCalledWith("Ya no se puede deshacer. Si no va, cancélala en el calendario.");
  expect(reopened).not.toHaveBeenCalled();
  takeBack.mockResolvedValueOnce({ ok: true, data: null });
  await act(async () => { settled.mock.calls[0][1].undo(); });
  expect(reopened).toHaveBeenCalledTimes(1);
});

it("says that the vacancy closed, and not that somebody left, when that is why", async () => {
  const from = base(), item = itemOf("interview_left", from);
  read(from);
  render(<Host item={{ ...item, interview: { ...item.interview!, process_finished: true } }} solved={false} />, { container: document.body.appendChild(document.createElement("div")) });
  await act(async () => {});
  expect(screen.getByText(/El proceso de esta vacante finalizó\. Al cancelar la entrevista avisamos/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Cancelar la entrevista" })).toBeEnabled();
});

it("says that they are already out once the rule moved them", async () => {
  const from = base(), item = itemOf("interview_how", from), rule = { stage_id: item.stage!.id, stage_name: "Screening", kind: "advance", when: "interview_done", mode: "auto", enabled: true, applies: true, next_name: "En proceso" };
  rules.mockResolvedValue({ ok: true, data: { automations: [rule] } });
  record.mockResolvedValue({ ok: true, data: { ...from, outcome: "took_place" } });
  read(from);
  const at = (stage: string) => <Host item={item} solved={false} person={{ ...boardFixture().participations[0], stage_id: stage }} />;
  const view = render(at(rule.stage_id), { container: document.body.appendChild(document.createElement("div")) });
  await act(async () => {});
  await press(/^Se hizo/);
  expect(screen.getByText(/^En unos segundos pasa en automático/)).toBeInTheDocument();
  view.rerender(at("another"));
  expect(screen.getByText("Ya salió de «Screening». Queda en su historial, y ahí lo puedes deshacer.")).toBeInTheDocument();
});

it("says what a rule of the vacancy does next, instead of asking to be reminded", async () => {
  const from = base(), stage = itemOf("interview_how", from).stage!, rule = { stage_id: stage.id, kind: "advance", when: "interview_done", enabled: true, applies: true, next_name: "En proceso" };
  for (const [mode, words] of [["propose", /^En unos segundos te proponemos en tu bandeja pasar a \S+ a «En proceso»\.$/], ["auto", /^En unos segundos pasa en automático a «En proceso»\./]] as const) {
    cleanup(); settled.mockClear();
    rules.mockResolvedValue({ ok: true, data: { automations: [{ ...rule, mode }] } });
    record.mockResolvedValue({ ok: true, data: { ...from, outcome: "took_place" } });
    await show("interview_how", from);
    await press(/^Se hizo/);
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Recordármelo antes" })).toBeNull();
    expect(settled).toHaveBeenCalledWith("Ya quedó anotado", { quiet: false, follows: true });
  }
  // One that is off, or about another column, says nothing.
  cleanup(); rules.mockResolvedValue({ ok: true, data: { automations: [{ ...rule, mode: "auto", enabled: false }, { ...rule, mode: "auto", stage_id: "other" }] } });
  await show("interview_how", from); await press(/^Se hizo/);
  expect(screen.getByRole("button", { name: "Recordármelo antes" })).toBeInTheDocument();
});
