import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Calendar, Interview } from "../model";
import { guest, interview, waiting } from "../testing";

const api = vi.hoisted(() => ({ loadCalendarAction: vi.fn(), findPeopleAction: vi.fn(), scheduleAction: vi.fn(), changeAction: vi.fn(), cancelAction: vi.fn(), recordAction: vi.fn(), takeBackAction: vi.fn(), nudgeAction: vi.fn() }));
const contacts = vi.hoisted(() => vi.fn());
const settingsAction = vi.hoisted(() => ({ loadVacancySettingsAction: vi.fn() }));
vi.mock("../actions", () => api);
vi.mock("@/features/clients/actions", () => ({ loadContactsAction: contacts }));
vi.mock("@/features/process-templates/actions", () => settingsAction);
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const listeners = new Set<() => void>();
  for (const name of ["pushState", "replaceState"] as const) { const real = window.history[name].bind(window.history); window.history[name] = (...args) => { real(...args); listeners.forEach(tell => tell()); }; }
  window.addEventListener("popstate", () => listeners.forEach(tell => tell()));
  return { usePathname: () => "/empresa/calendario", useSearchParams: () => new URLSearchParams(useSyncExternalStore(tell => { listeners.add(tell); return () => listeners.delete(tell); }, () => window.location.search, () => "")) };
});
import { CalendarPage } from "./calendar-page";

const ME = "00000000-0000-4000-8000-000000000999", LAURA = { id: "00000000-0000-4000-8000-000000000007", full_name: "Laura Méndez", email: "laura@cerroalto.mx", phone: null, can_decide: true, disabled_at: null };
const ok = <T,>(data: T) => ({ ok: true, data }), fail = (code: string, more = {}) => ({ ok: false, code, reference: {}, ...more });
const calendar = (items: Interview[], more: Partial<Calendar> = {}): Calendar => ({ items, to_schedule: [], now: "2027-01-05T17:00:00Z", me: ME, ...more });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

/** Tuesday 5 January 2027, 11:00 in central Mexico. */
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-01-05T17:00:00Z"), toFake: ["Date"] });
  Object.values(api).forEach(action => action.mockReset());
  contacts.mockReset().mockResolvedValue(ok([LAURA]));
  settingsAction.loadVacancySettingsAction.mockResolvedValue(ok({ template: null, settings: { schema_version: 1, columns: {}, client: { cv: true, requirements: true, days: 7, auto_advance: true, message: null }, interview: { minutes: 45, mode: "video", message: null } }, can_change: true }));
  api.findPeopleAction.mockResolvedValue(ok({ items: [] }));
  window.history.replaceState(null, "", "/empresa/calendario");
  screenIs("computer");
  // What jsdom does not measure.
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
  Element.prototype.scrollTo = () => {}; Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
function screenIs(kind: "computer" | "phone") { window.matchMedia = ((query: string) => ({ matches: kind === "computer" && query.includes("min-width"), media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia; }
async function open(items: Interview[], more: Partial<Calendar> = {}) { api.loadCalendarAction.mockResolvedValue(ok(calendar(items, more))); render(<CalendarPage />); await screen.findAllByRole("heading", { level: 2, name: /enero|ene/ }); }

describe("the week", () => {
  it("reads the month with its edges and draws the week of today", async () => {
    await open([interview()]);
    expect(api.loadCalendarAction).toHaveBeenCalledWith("2026-12-28T06:00:00.000Z", "2027-02-08T06:00:00.000Z");
    expect(screen.getByRole("heading", { name: "4 al 8 de enero" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Jueves 7" })).getByRole("button", { name: "Paola Garza Ruiz, jueves 7 de enero, 10:30, con Laura. Confirmada" })).toBeInTheDocument();
    press("Semana siguiente");
    expect([window.location.search, screen.getByRole("heading", { name: "11 al 15 de enero" })]).toEqual(["?dia=2027-01-11", expect.anything()]);
  });

  it.each([["forbidden", "No tienes acceso al calendario"], ["unauthenticated", "Tu sesión expiró"], ["uncertain", "No pudimos cargar tu calendario"]])("explains %s", async (code, title) => {
    api.loadCalendarAction.mockResolvedValue(fail(code));
    render(<CalendarPage />);
    expect(await screen.findByText(title)).toBeInTheDocument();
  });

  it("says when some could not be read", async () => {
    await open([interview()], { unreadable_items: 2 });
    expect(screen.getByText(/Faltan 2 entrevistas en tu calendario/)).toBeInTheDocument();
  });
});

describe("another date", () => {
  it("jumps to any month of any year in the place of the month", async () => {
    await open([interview()]);
    press("Enero de 2027");
    const months = screen.getByRole("group", { name: "Meses de 2027" });
    expect(within(months).getByRole("button", { name: "enero de 2027, este mes" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { code: "ArrowDown" });
    expect(within(months).getByRole("button", { name: "abril de 2027" })).toHaveFocus();
    press("Año siguiente");
    press("agosto de 2028");
    expect(await screen.findByRole("heading", { name: "31 de julio al 4 de agosto de 2028" })).toBeInTheDocument();
    expect(window.location.search).toBe("?dia=2028-08-01");
    expect(screen.getByRole("button", { name: "Agosto de 2028" })).toHaveFocus();
    press("Mes anterior");
    expect(window.location.search).toBe("?dia=2028-07-03");
  });

  it("closes the months with Escape and stops where nobody schedules", async () => {
    await open([interview()]);
    press("Enero de 2027"); press("Año siguiente"); press("Año siguiente");
    expect(screen.getByRole("button", { name: "Año siguiente" })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("button", { name: "marzo de 2029" }), { code: "Escape" });
    expect(screen.queryByRole("group", { name: /Meses de/ })).toBeNull();
    expect(window.location.search).toBe("");
  });
});

describe("one interview", () => {
  const no = interview(1, { guests: [guest("candidate", "Paola Garza Ruiz", "declined", { note: "Viajo a Laredo", can_days: ["2027-01-08"], can_part: "afternoon" }), guest("contact", "Laura Méndez")] });

  it("shows why somebody cannot and moves it on the week, asking first", async () => {
    api.changeAction.mockResolvedValue(ok({ ...no, starts_at: "2027-01-08T17:00:00Z", version: 2, sequence: 2 }));
    await open([no]);
    press(/Paola Garza Ruiz, jueves/);
    expect(screen.getByText("«Viajo a Laredo»")).toBeInTheDocument();
    expect(screen.getByText("Puede el viernes 8, por la tarde.")).toBeInTheDocument();
    press("Buscar otra hora");
    const day = await screen.findByRole("region", { name: "Viernes 8" });
    expect(screen.getByText(/Paola puede viernes 8\./)).toBeInTheDocument();
    vi.spyOn(day, "getBoundingClientRect").mockReturnValue({ left: 0, right: 100, top: 0, bottom: 880, width: 100, height: 880, x: 0, y: 0, toJSON() {} });
    fireEvent.click(day, { clientX: 50, clientY: 240 }); // three hours after 8:00
    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent("¿Mover la entrevista de Paola al viernes 8, 11:00?");
    expect(ask).toHaveTextContent("Le avisamos a Paola y Laura y les pedimos que confirmen otra vez.");
    expect(api.changeAction).not.toHaveBeenCalled();
    press("Mover y avisar");
    await screen.findByText("Listo. La entrevista de Paola es el viernes 8 a las 11:00.");
    expect(api.changeAction.mock.calls[0][2]).toMatchObject({ version: 1, starts_at: "2027-01-08T17:00:00.000Z", duration_minutes: 45, place: "https://meet.example/paola", guests: { contact_ids: [LAURA.id] } });
  });

  it("tells who is told before cancelling, and keeps the reason", async () => {
    api.cancelAction.mockResolvedValue(ok({ ...interview(), status: "cancelled" }));
    await open([interview()]);
    press(/Paola Garza Ruiz, jueves/); press("Cancelarla");
    const dialog = (await screen.findByText("¿Cancelar la entrevista de Paola?")).closest<HTMLElement>("[role=dialog]")!;
    expect(dialog).toHaveTextContent("Le avisamos por correo a Paola y Laura. Paola sigue en el proceso.");
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: " Se cubrió " } });
    api.loadCalendarAction.mockResolvedValue(ok(calendar([])));
    press("Cancelar y avisar");
    await screen.findByText("Cancelaste la entrevista de Paola.");
    expect(api.cancelAction).toHaveBeenCalledWith(interview().vacancy.id, interview().id, 1, "Se cubrió");
    expect(screen.queryByRole("button", { name: /Paola Garza Ruiz/ })).toBeNull();
  });

  it("reminds only who has not answered, and says when they already got one today", async () => {
    api.nudgeAction.mockResolvedValueOnce(fail("already_reminded")).mockResolvedValueOnce(ok(null));
    const missing = interview(1, { guests: [guest("candidate", "Paola Garza Ruiz", "pending"), guest("contact", "Laura Méndez")] });
    await open([missing]);
    press(/Paola Garza Ruiz, jueves/); press("Recordarle");
    expect(await screen.findByText(/Hoy ya recibieron un correo/)).toBeInTheDocument();
    press("Recordarle");
    expect(await screen.findByText("Le recordamos a Paola que confirme.")).toBeInTheDocument();
    expect(api.nudgeAction.mock.calls.map(call => call[2])).toEqual([missing.guests[0].id, missing.guests[0].id]);
  });

  it("asks how it went, moves nobody and can be undone", async () => {
    const past = interview(1, { starts_at: "2027-01-05T15:00:00Z", can: { change: false, cancel: false, outcome: true } });
    api.recordAction.mockResolvedValueOnce(ok({ ...past, outcome: "took_place", version: 2 })).mockResolvedValueOnce(ok({ ...past, version: 3 }));
    await open([past]);
    press(/¿Cómo fue\?/); press(/Se hizo/);
    await screen.findByText("Anotado: la entrevista de Paola se hizo.");
    fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }));
    await waitFor(() => expect(api.recordAction.mock.calls.map(call => call.slice(2))).toEqual([[1, "took_place"], [2, null]]));
  });

  it("starts another date with the same people when it changed", async () => {
    const past = interview(1, { starts_at: "2027-01-05T15:00:00Z", mode: "in_person", place: "Calle 1", can: { change: false, cancel: false, outcome: true } });
    api.recordAction.mockResolvedValue(ok({ ...past, outcome: "to_reschedule", version: 2 }));
    await open([past]);
    press(/¿Cómo fue\?/); press(/Se cambió de fecha/);
    expect(await screen.findByRole("heading", { name: "Entrevista de Paola" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Laura Méndez" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Calle, número y ciudad")).toHaveValue("Calle 1");
  });

  it("lets somebody who is only invited see it and nothing else", async () => {
    await open([interview(1, { mine: false, can: { change: false, cancel: false, outcome: false } })]);
    press(/Paola Garza Ruiz, jueves/);
    expect(screen.getByText("Te invitaron a esta entrevista. La organiza Daniela Ríos.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cancelarla|Cambiar|Recordar/ })).toBeNull();
  });
});

describe("putting a time", () => {
  const scheduled = interview(5, { candidate: { participation_id: waiting().candidate.participation_id, full_name: "Ana Sofía Beltrán Ruiz", active: true } });
  const pickAna = async () => { await open([interview()], { to_schedule: [waiting()] }); press(/Ana Sofía Beltrán Ruiz/); await screen.findByRole("button", { name: "Laura Méndez" }); };

  it("takes three taps when the client gave days, and can be undone", async () => {
    api.scheduleAction.mockResolvedValue(ok(scheduled));
    api.takeBackAction.mockResolvedValue(ok(null));
    await pickAna();
    expect(screen.getByRole("button", { name: "jueves 7 de enero, el cliente puede" })).toHaveAttribute("aria-pressed", "true");
    press("Agendar y avisarles");
    expect(await screen.findByRole("alert")).toHaveTextContent("Elige a qué hora empieza.");
    expect(api.scheduleAction).not.toHaveBeenCalled();
    press("10:30, ocupado");
    expect(screen.getByText("Se encima con Paola Garza Ruiz, de 10:30 a 11:15. Puedes agendarla igual.")).toBeInTheDocument();
    press("Agendar y avisarles");
    await screen.findByText("Ana Sofía, jueves 7 a las 10:30. Los correos salen en 1 minuto.");
    expect(api.scheduleAction.mock.calls[0]).toEqual([waiting().vacancy.id, { id: expect.any(String), participation_id: waiting().candidate.participation_id, starts_at: "2027-01-07T16:30:00.000Z", duration_minutes: 45, mode: "video", place: null, message: null, guests: { contact_ids: [LAURA.id], user_ids: [], others: [] } }]);
    press("Deshacer");
    expect(await screen.findByText("Deshecho. Nadie recibió nada.")).toBeInTheDocument();
  });

  it("takes any minute, any length and anybody with an email", async () => {
    api.scheduleAction.mockResolvedValue(ok(scheduled));
    await pickAna();
    press("Otra hora");
    fireEvent.change(screen.getByLabelText("Empieza a las"), { target: { value: "13:37" } });
    press("Otra duración");
    fireEvent.change(screen.getByLabelText("horas"), { target: { value: "1" } }); fireEvent.change(screen.getByLabelText("minutos"), { target: { value: "5" } });
    expect(screen.getByText("Termina a las 14:42")).toBeInTheDocument();
    press("Otra persona");
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Óscar Leal" } }); fireEvent.change(screen.getByLabelText("Correo"), { target: { value: "oscar" } });
    press("Agregar");
    expect(screen.getByRole("alert")).toHaveTextContent("Revisa el correo");
    fireEvent.change(screen.getByLabelText("Correo"), { target: { value: "Oscar@Cerroalto.mx" } });
    press("Agregar"); press("Tú");
    expect(screen.getByText("Ana Sofía, Laura y Óscar reciben la invitación por correo. Les recordamos un día y media hora antes.")).toBeInTheDocument();
    press("Agendar y avisarles");
    await waitFor(() => expect(api.scheduleAction).toHaveBeenCalled());
    expect(api.scheduleAction.mock.calls[0][1]).toMatchObject({ starts_at: "2027-01-07T19:37:00.000Z", duration_minutes: 65, guests: { user_ids: [ME], others: [{ name: "Óscar Leal", email: "oscar@cerroalto.mx" }] } });
  });

  const write = (name: string, email: string) => { fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: name } }); fireEvent.change(screen.getByLabelText("Correo"), { target: { value: email } }); };

  it("invites whoever is written, also without pressing «Agregar»", async () => {
    api.scheduleAction.mockResolvedValue(ok(scheduled));
    await pickAna();
    press("12:00"); press("Otra persona"); write("Óscar Leal", "Oscar@Cerroalto.mx");
    expect(screen.getByText(/^Ana Sofía, Laura y Óscar reciben la invitación/)).toBeInTheDocument();
    press("Agendar y avisarles");
    await waitFor(() => expect(api.scheduleAction).toHaveBeenCalled());
    expect(api.scheduleAction.mock.calls[0][1].guests.others).toEqual([{ name: "Óscar Leal", email: "oscar@cerroalto.mx" }]);
  });

  it("does not send with somebody half written", async () => {
    api.scheduleAction.mockResolvedValue(ok(scheduled));
    await pickAna();
    press("12:00"); press("Otra persona"); write("Óscar Leal", "");
    press("Agendar y avisarles");
    expect(screen.getByRole("alert")).toHaveTextContent("Revisa el correo");
    expect(api.scheduleAction).not.toHaveBeenCalled();
    write("", "oscar@cerroalto.mx"); press("Agendar y avisarles");
    expect(screen.getByRole("alert")).toHaveTextContent("Escribe su nombre.");
    expect(api.scheduleAction).not.toHaveBeenCalled();
    // Nothing written is nobody.
    write(" ", ""); press("Agendar y avisarles");
    await waitFor(() => expect(api.scheduleAction.mock.calls[0]?.[1].guests.others).toEqual([]));
  });

  it("tries again with the same id when the answer was lost, and keeps what was written", async () => {
    api.scheduleAction.mockResolvedValueOnce(fail("uncertain")).mockResolvedValueOnce(ok(scheduled));
    await pickAna();
    press("12:00"); press("Agendar y avisarles");
    expect(await screen.findByText(/No sabemos si se agendó/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "12:00" })).toHaveAttribute("aria-pressed", "true");
    press("Agendar y avisarles");
    await waitFor(() => expect(api.scheduleAction).toHaveBeenCalledTimes(2));
    expect(api.scheduleAction.mock.calls[0][1].id).toBe(api.scheduleAction.mock.calls[1][1].id);
  });

  it("asks before scheduling somebody who has no email", async () => {
    api.scheduleAction.mockResolvedValueOnce(fail("guest_without_email", { data: { guests: [{ kind: "candidate", name: "Ana Sofía Beltrán Ruiz" }] } })).mockResolvedValueOnce(ok(scheduled));
    await pickAna();
    press("12:00"); press("Agendar y avisarles");
    expect(await screen.findByText("Ana Sofía no tiene correo")).toBeInTheDocument();
    press("Agendar y avisarle yo");
    await waitFor(() => expect(api.scheduleAction.mock.calls[1]?.[1]).toMatchObject({ tell_without_email: true }));
  });

  it("does not lose what was chosen by closing it", async () => {
    await pickAna();
    press("12:00"); press("Cerrar");
    expect(await screen.findByText("¿Descartar lo que elegiste?")).toBeInTheDocument();
    press("Seguir editando");
    expect(screen.getByRole("button", { name: "12:00" })).toHaveAttribute("aria-pressed", "true");
  });

  it("fills untouched fields when vacancy settings arrive", async () => {
    settingsAction.loadVacancySettingsAction.mockResolvedValue(ok({ template: null, settings: { schema_version: 1, columns: {}, client: { cv: true, requirements: true, days: 7, auto_advance: true, message: null }, interview: { minutes: 90, mode: "in_person", message: "Pregunta por Laura" } }, can_change: true }));
    await pickAna();
    expect(await screen.findByRole("button", { name: "1 h 30 min" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "En persona" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("textbox", { name: /Algo que deban saber/ })).toHaveValue("Pregunta por Laura");
  });

  describe("what the column says (column-questions-v1 §3)", () => {
    const STAGE = "00000000-0000-4000-8000-000000000055";
    const says = (own: object) => settingsAction.loadVacancySettingsAction.mockResolvedValue(ok({ template: null, settings: { schema_version: 1, columns: { [STAGE]: { purpose: null, max_days: null, interview: own } }, client: { cv: true, requirements: true, days: 7, auto_advance: true, message: null }, interview: { minutes: 90, mode: "in_person", message: "Lo de todas" } }, can_change: true }));
    const her = (more: object = {}) => ({ to_schedule: [waiting({ reason: "column", client_days: [], stage: { id: STAGE, name: "Screening" }, with: "recruiter", ...more })] });
    const on = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

    it("starts with its length, its way and its message, and with whoever schedules when the recruiter does it", async () => {
      says({ with: "recruiter", minutes: 20, mode: "phone", message: "Te llamo yo" });
      await open([], her());
      expect(screen.getByText("En «Screening» le toca entrevista contigo")).toBeInTheDocument();
      press(/Ana Sofía Beltrán Ruiz/);
      expect(await screen.findByDisplayValue("Te llamo yo")).toBeInTheDocument();
      expect([on("Por teléfono"), on("Tú")]).toEqual(["true", "true"]);
      await waitFor(() => expect(on("Laura Méndez")).toBe("false"));
    });
    it("invites the client, or both", async () => {
      says({ with: "both", minutes: 45, mode: "video", message: null });
      await open([], her({ with: "both" }));
      press(/Ana Sofía Beltrán Ruiz/);
      await waitFor(() => expect([on("Tú"), on("Laura Méndez")]).toEqual(["true", "true"]));
      cleanup();
      says({ with: "client", minutes: 45, mode: "video", message: null });
      await open([], her({ with: "client" }));
      press(/Ana Sofía Beltrán Ruiz/);
      await waitFor(() => expect([on("Tú"), on("Laura Méndez")]).toEqual(["false", "true"]));
    });
    it("never undoes who was already chosen by hand", async () => {
      let resolve!: (value: unknown) => void;
      settingsAction.loadVacancySettingsAction.mockReturnValue(new Promise(done => { resolve = done; }));
      await open([], her({ with: "client" }));
      press(/Ana Sofía Beltrán Ruiz/);
      await waitFor(() => expect(on("Laura Méndez")).toBe("true"));
      press("Laura Méndez"); press("Tú");
      resolve(ok({ template: null, settings: { schema_version: 1, columns: { [STAGE]: { purpose: null, max_days: null, interview: { with: "client", minutes: 20, mode: "phone", message: null } } }, client: { cv: true, requirements: true, days: 7, auto_advance: true, message: null }, interview: { minutes: 90, mode: "in_person", message: null } }, can_change: true }));
      await waitFor(() => expect(on("Por teléfono")).toBe("true"));
      expect([on("Tú"), on("Laura Méndez")]).toEqual(["true", "false"]);
    });
  });

  it("keeps a touched field when settings arrive", async () => {
    let resolve!: (v: unknown) => void;
    settingsAction.loadVacancySettingsAction.mockReturnValue(new Promise(r => { resolve = r; }));
    await pickAna();
    press("1 hora");
    resolve(ok({ template: null, settings: { schema_version: 1, columns: {}, client: { cv: true, requirements: true, days: 7, auto_advance: true, message: null }, interview: { minutes: 90, mode: "in_person", message: "Algo" } }, can_change: true }));
    await waitFor(() => expect(screen.getByRole("button", { name: "En persona" })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByRole("button", { name: "1 hora" })).toHaveAttribute("aria-pressed", "true");
  });

  it("does not show unsaved-changes after settings arrive", async () => {
    settingsAction.loadVacancySettingsAction.mockResolvedValue(ok({ template: null, settings: { schema_version: 1, columns: {}, client: { cv: true, requirements: true, days: 7, auto_advance: true, message: null }, interview: { minutes: 90, mode: "in_person", message: "Algo" } }, can_change: true }));
    await pickAna();
    await waitFor(() => expect(screen.getByRole("button", { name: "1 h 30 min" })).toHaveAttribute("aria-pressed", "true"));
    press("Cerrar");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("does not ask for settings when changing an interview", async () => {
    settingsAction.loadVacancySettingsAction.mockClear();
    await open([interview()]);
    press(/Paola Garza Ruiz, jueves/);
    press("Cambiar el lugar, la duración o quién entra");
    expect(settingsAction.loadVacancySettingsAction).not.toHaveBeenCalled();
  });

  it("shows a quiet failure line and retries settings", async () => {
    settingsAction.loadVacancySettingsAction.mockResolvedValueOnce({ ok: false, code: "uncertain", reference: {} });
    await pickAna();
    expect(await screen.findByText(/No pudimos leer cómo empiezan las entrevistas/)).toBeInTheDocument();
    settingsAction.loadVacancySettingsAction.mockResolvedValueOnce(ok({ template: null, settings: { schema_version: 1, columns: {}, client: { cv: true, requirements: true, days: 7, auto_advance: true, message: null }, interview: { minutes: 90, mode: "video", message: null } }, can_change: true }));
    press("Reintentar");
    await waitFor(() => expect(screen.getByRole("button", { name: "1 h 30 min" })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.queryByText(/No pudimos cargar/)).toBeNull();
  });

  it("finds anybody active, and only the last search counts", async () => {
    let slow: (value: unknown) => void = () => {};
    const person = { vacancy: waiting().vacancy, client: waiting().client, candidate: { participation_id: "00000000-0000-4000-8000-000000003001", full_name: "Hugo Villaseñor Luna", active: true } };
    api.findPeopleAction.mockImplementation((search: string) => search === "hu" ? new Promise(resolve => { slow = resolve; }) : Promise.resolve(ok({ items: search ? [person] : [] })));
    await open([]);
    press("Agendar entrevista");
    const field = await screen.findByLabelText("Buscar por nombre o vacante");
    fireEvent.change(field, { target: { value: "hu" } });
    await waitFor(() => expect(api.findPeopleAction).toHaveBeenCalledWith("hu"));
    fireEvent.change(field, { target: { value: "hugo" } });
    const found = await screen.findByRole("button", { name: /Hugo Villaseñor Luna/ });
    await act(async () => slow(ok({ items: [] })));
    expect(found).toBeInTheDocument();
    fireEvent.click(found);
    expect(await screen.findByRole("heading", { name: "Entrevista de Hugo" })).toBeInTheDocument();
  });
});

describe("somebody added to an interview that is already there", () => {
  const write = async () => {
    await open([interview()]);
    press(/Paola Garza Ruiz, jueves/); press("Cambiar el lugar, la duración o quién entra");
    press("Otra persona");
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Óscar Leal" } }); fireEvent.change(screen.getByLabelText("Correo"), { target: { value: "oscar@gmail.com" } });
  };
  // The user, 2026-12-27: wrote the address, pressed «Guardar el cambio», and it closed without saving nor saying a word.
  it("is saved with «Guardar el cambio», and the form says who gets the email", async () => {
    api.changeAction.mockResolvedValue(ok({ ...interview(), version: 2 }));
    await write();
    expect(screen.getByText("Solo quien agregaste recibe la invitación.")).toBeInTheDocument();
    press("Guardar el cambio");
    await waitFor(() => expect(api.changeAction).toHaveBeenCalledOnce());
    expect(api.changeAction.mock.calls[0][2].guests).toMatchObject({ contact_ids: [LAURA.id], others: [{ name: "Óscar Leal", email: "oscar@gmail.com" }] });
  });
  it("is not thrown away by closing the form", async () => {
    await write();
    press("Cerrar");
    expect(await screen.findByText("¿Descartar lo que elegiste?")).toBeInTheDocument();
  });
});

describe("an interview that somebody else changes meanwhile", () => {
  it("keeps the draft, takes the new version and saves on the second try", async () => {
    const current = { ...interview(), version: 4 };
    api.changeAction.mockResolvedValueOnce(fail("interview_changed", { data: { current } })).mockResolvedValueOnce(ok({ ...current, version: 5 }));
    await open([interview()]);
    press(/Paola Garza Ruiz, jueves/); press("Cambiar el lugar, la duración o quién entra");
    press("1 hora"); press("Guardar el cambio");
    expect(await screen.findByText(/Alguien respondió o la cambió mientras escribías/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1 hora" })).toHaveAttribute("aria-pressed", "true");
    press("Guardar el cambio");
    await waitFor(() => expect(api.changeAction.mock.calls.map(call => call[2].version)).toEqual([1, 4]));
  });
});

describe("on a phone", () => {
  it("shows one day at a time, with the present where it goes", async () => {
    screenIs("phone");
    await open([interview(1, { starts_at: "2027-01-05T15:00:00Z", outcome: "took_place" }), interview(2, { starts_at: "2027-01-05T22:00:00Z", candidate: { ...interview().candidate, full_name: "Raúl Ibarra" } }), interview()]);
    const list = screen.getByRole("region", { name: "Hoy, 5 de enero" });
    expect(within(list).getAllByRole("listitem", { hidden: true }).map(row => row.textContent)).toEqual([expect.stringContaining("Paola"), "Ahora, 11:00", expect.stringContaining("Raúl")]);
    press(/^jueves 7 de enero, con entrevistas/);
    expect(await screen.findByRole("region", { name: "Jueves 7 de enero" })).toHaveTextContent("Videollamada, con Laura");
    press(/^viernes 8 de enero/);
    expect(await screen.findByText("No tienes entrevistas este día.")).toBeInTheDocument();
  });

  it("opens the month from the title, and closes it when a day is chosen", async () => {
    screenIs("phone");
    await open([interview()]);
    press("4 al 10 de enero, ir a otra fecha");
    const sheet = await screen.findByRole("dialog", { name: "Ir a otra fecha" });
    fireEvent.click(within(sheet).getByRole("button", { name: "Enero de 2027" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "marzo de 2027" }));
    expect(sheet).toBeInTheDocument();
    fireEvent.click(await within(sheet).findByRole("button", { name: "miércoles 17 de marzo" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(window.location.search).toBe("?dia=2027-03-17");
  });

  it("changes the hour in the form, because a week does not fit", async () => {
    screenIs("phone");
    window.history.replaceState(null, "", "/empresa/calendario?dia=2027-01-07");
    await open([interview()]);
    press(/Paola Garza Ruiz/);
    fireEvent.click(await screen.findByRole("button", { name: "Cambiar hora" }));
    expect(await screen.findByRole("heading", { name: "Cambiar la entrevista de Paola" })).toBeInTheDocument();
  });
});
