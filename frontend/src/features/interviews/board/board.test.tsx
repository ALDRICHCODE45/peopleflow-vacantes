// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { boardFixture } from "@/features/pipeline-movement/board-fixture";
import type { Participation } from "@/features/pipeline-movement/model";
import type { Interview } from "../model";
import { guest, interview, waiting } from "../testing";

const { of, calendar, people, cancel, takeBack, notify } = vi.hoisted(() => ({ of: vi.fn(), calendar: vi.fn(), people: vi.fn(), cancel: vi.fn(), takeBack: vi.fn(), notify: vi.fn() }));
vi.mock("../actions", () => ({ loadOfVacancyAction: of, loadCalendarAction: calendar, findPeopleAction: people, cancelAction: cancel, takeBackAction: takeBack, recordAction: vi.fn(), nudgeAction: vi.fn() }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: notify, dismissActionResult: vi.fn() }));
vi.mock("../ui/schedule-form", () => ({ ScheduleForm: ({ subject, onDone }: { subject: { name: string; days: string[]; client: { name: string } | null }; onDone: (made: Interview, told: boolean) => void }) =>
  <div role="dialog" aria-label={`Agendar a ${subject.name}`}>{subject.client?.name} {subject.days.join(" ")}<button onClick={() => onDone(interview(9, { candidate: { participation_id: "person", full_name: "Ana Pérez", active: true } }), true)}>Listo</button></div> }));
import { CandidateInterview, CardInterview, DiscardInterview } from "./pieces";
import { InterviewHost, useVacancyInterviews, VacancyInterviewsProvider } from "./state";

const ana = (): Participation => boardFixture().participations[0];
const hers = (changes: Partial<Interview> = {}) => interview(1, { candidate: { participation_id: ana().id, full_name: "Ana Pérez", active: true }, starts_at: "2027-01-07T16:30:00Z", ...changes });
const read = (...items: Interview[]) => of.mockResolvedValue({ ok: true, data: { items } });
function Drop() {
  const state = useVacancyInterviews()!, standing = state.toCancel(ana().id);
  return <DiscardInterview interviews={standing} checked={false} onChange={next => state.cancelOnceOut(ana().id, next ? standing : [])} />;
}
const tree = (person: Participation) => <VacancyInterviewsProvider vacancyId="v" participations={[person]}><CardInterview item={person} /><CandidateInterview item={person} /><Drop /><InterviewHost /></VacancyInterviewsProvider>;
async function show(person = ana()) { const view = render(tree(person)); await act(async () => {}); return view; }
const press = (name: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-01-06T18:00:00Z"), toFake: ["Date", "setInterval", "clearInterval"] });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("PointerEvent", MouseEvent); // Base UI reads it; jsdom has none
  read();
  calendar.mockResolvedValue({ ok: true, data: { items: [], to_schedule: [waiting({ candidate: { participation_id: ana().id, full_name: "Ana Pérez" } })], now: "2027-01-06T18:00:00Z", me: guest("member", "x").user_id } });
  people.mockResolvedValue({ ok: true, data: { items: [] } });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("schedules with the days that the client gave, shows it at once and can be undone", async () => {
  await show();
  expect(screen.queryByRole("button", { name: /Ver la entrevista/ })).toBeNull();
  await press("Agendar entrevista");
  expect(screen.getByRole("dialog", { name: "Agendar a Ana Pérez" })).toHaveTextContent("Distribuidora Cerro Alto 2027-01-07 2027-01-08");
  await press("Listo");
  const said = notify.mock.calls.at(-1)![0];
  expect(said).toMatchObject({ type: "success", title: "Entrevista agendada", description: "Ana, jueves 7 a las 10:30. Los correos salen en 1 minuto.", action: { title: "Deshacer" } });
  takeBack.mockResolvedValue({ ok: true, data: null });
  await act(async () => { said.action.onClick(); });
  expect(takeBack).toHaveBeenCalled();
  expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Deshecho", description: "Nadie recibió nada." }));
});

it("still opens the form for somebody the client did not approve, and says when it cannot", async () => {
  calendar.mockResolvedValueOnce({ ok: false, code: "uncertain", reference: {} });
  await show();
  await press("Agendar entrevista");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "error", title: "No se pudo abrir el formulario" }));
  calendar.mockResolvedValueOnce({ ok: true, data: { items: [], to_schedule: [], now: "2027-01-06T18:00:00Z", me: guest("member", "x").user_id } });
  await press("Agendar entrevista");
  expect(screen.getByRole("dialog", { name: "Agendar a Ana Pérez" })).toBeInTheDocument();
});

it("says on the card when it is and what it lacks, and opens it", async () => {
  read(hers({ guests: [guest("candidate", "Ana Pérez"), guest("contact", "Laura Méndez", "pending")] }));
  await show();
  const line = screen.getByRole("button", { name: "Ver la entrevista de Ana Pérez, mañana, 10:30" });
  expect(line).toHaveTextContent("Mañana, 10:30");
  expect(line).toHaveTextContent("Falta Laura");
  expect(screen.queryByRole("button", { name: "Agendar entrevista" })).toBeNull();
  await act(async () => { fireEvent.click(line); });
  expect(screen.getByRole("dialog", { name: "Ana Pérez" })).toBeInTheDocument();
});

it("cancels the interview only once the candidate is out, and says who knows", async () => {
  read(hers());
  cancel.mockResolvedValue({ ok: true, data: hers({ status: "cancelled" }) });
  const view = await show();
  const box = screen.getByRole("checkbox", { name: "Cancelar también su entrevista del jueves 7 a las 10:30" });
  expect(screen.getByText(/te lo recordamos en tu bandeja/)).toBeInTheDocument();
  await act(async () => { fireEvent.click(box); });
  expect(cancel).not.toHaveBeenCalled();
  await act(async () => { view.rerender(tree({ ...ana(), discard: { previous_stage_id: "new" } as never })); });
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(cancel).toHaveBeenCalledWith(hers().vacancy.id, hers().id, 1, null);
  expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ type: "success", title: "Entrevista cancelada", description: "Le avisamos a Paola y Laura." }));
});

it("leaves it standing when nobody asked to cancel it, or when it is over", async () => {
  read(hers());
  const view = await show();
  await act(async () => { view.rerender(tree({ ...ana(), discard: { previous_stage_id: "new" } as never })); });
  expect(cancel).not.toHaveBeenCalled();
  cleanup();
  read(hers({ starts_at: "2027-01-06T16:00:00Z" }));
  await show();
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.getByRole("button", { name: /Ver la entrevista/ })).toHaveTextContent("¿Cómo fue?");
});
