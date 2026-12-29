import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import type * as React from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boardFixture } from "@/features/pipeline-movement/board-fixture";
import type { Contact, SendBody } from "../model";

const actions = vi.hoisted(() => ({ loadContactsAction: vi.fn(), loadPreviewAction: vi.fn(), createContactAction: vi.fn(), editContactAction: vi.fn(), sendBatchAction: vi.fn() }));
const settingsAction = vi.hoisted(() => ({ loadVacancySettingsAction: vi.fn() }));
// Base UI's popup loops on focus in jsdom (see `date-picker-field.test.tsx`): opening, closing and focus are seen in a browser.
vi.mock("@/components/ui/popover", () => ({
  Popover: ({ open, children }: { open: boolean; children: React.ReactNode }) => open ? <>{children}</> : null,
  PopoverContent: ({ children, "aria-label": label }: { children: React.ReactNode; "aria-label": string }) => <div role="dialog" aria-label={label}>{children}</div>,
}));
vi.mock("../actions", () => actions);
vi.mock("@/features/clients/actions", () => actions);
vi.mock("@/features/process-templates/actions", () => settingsAction);
const notify = vi.hoisted(() => vi.fn());
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: notify }));

import { SendDialog } from "./send-dialog";

const board = boardFixture();
const item = { ...board.participations[0], stage_id: board.stages[1].id, discard: null };
const client = { id: "77777777-7777-4777-8777-777777777777", kind: "client" as const, name: "Cerro Alto" };
const laura: Contact = { id: "55555555-5555-4555-8555-555555555555", full_name: "Laura Méndez", email: "laura@cerroalto.mx", phone: null, can_decide: true, disabled_at: null };
const onSent = vi.fn(), onClose = vi.fn();
const show = (over: { client?: typeof client | null } = {}) => render(<SendDialog vacancyId="v" title="Logística" board={board} overview={{ items: [], client, sending_enabled: true, ...over }} items={[item]} criteria={[]} marks={[]} agency="Altavista" recruiter="Daniela Ríos" onClose={onClose} onSent={onSent} />);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("PointerEvent", MouseEvent); // Base UI reads it; jsdom has none
  Element.prototype.scrollIntoView = vi.fn();
  actions.loadContactsAction.mockResolvedValue({ ok: true, data: [laura] });
  actions.loadPreviewAction.mockResolvedValue({ ok: true, data: [] });
  actions.sendBatchAction.mockResolvedValue({ ok: true, data: { batch_id: "b", submissions: [] } });
  settingsAction.loadVacancySettingsAction.mockResolvedValue({ ok: true, data: { template: null, settings: { schema_version: 1, columns: {}, client: { cv: true, requirements: true, days: 7, auto_advance: true, message: null }, interview: { minutes: 45, mode: "video", message: null } }, can_change: true } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const bodies = () => actions.sendBatchAction.mock.calls.map(call => call[1] as SendBody);
const send = () => screen.getByRole("button", { name: /^(Enviar|Reintentar)$/ });
const consent = () => screen.getByRole("checkbox", { name: /sabe que comparto sus datos con Cerro Alto/ });

describe("sending to the client", () => {
  it("sends nothing until the candidate's consent is confirmed, and takes the reader to it", async () => {
    const user = userEvent.setup();
    show();
    await screen.findByRole("checkbox", { name: /Laura Méndez/ });
    await user.click(send());
    expect(await screen.findByText(/Confírmalo para poder enviar/)).toBeInTheDocument();
    await waitFor(() => expect(consent()).toHaveFocus());
    expect(actions.sendBatchAction).not.toHaveBeenCalled();
    await user.click(consent());
    await user.click(send());
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(bodies()[0]).toMatchObject({ client_id: client.id, contact_ids: [laura.id], target_stage_id: board.stages[2].id, consent_basis: "candidate_informed", share: { cv: true, salary: false, contact: false } });
  });

  it("sends from the column of the client without moving anybody", async () => {
    const user = userEvent.setup(), waits = item.stage_id, name = board.stages.find(stage => stage.id === waits)!.name;
    const columns = { [waits]: { purpose: "client_approval", max_days: null } };
    settingsAction.loadVacancySettingsAction.mockResolvedValue({ ok: true, data: { template: null, settings: { schema_version: 1, columns, client: { cv: true, requirements: true, days: 7, auto_advance: true, message: null }, interview: { minutes: 45, mode: "video", message: null } }, can_change: true } });
    show();
    expect(await screen.findByRole("button", { name: new RegExp(`Al enviar, se queda en\\s*${name}`) })).toBeInTheDocument();
    await screen.findByRole("checkbox", { name: /Laura Méndez/ });
    await user.click(consent());
    await user.click(send());
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(bodies()[0].target_stage_id).toBe(waits);
  });

  it("says that what they asked for is not available, instead of nothing, when it could not be read", async () => {
    const user = userEvent.setup();
    render(<SendDialog vacancyId="v" title="Logística" board={board} overview={{ items: [], client, sending_enabled: true }} items={[{ ...item, expected_salary: null, unreadable: ["expected_salary"] }]} criteria={[]} marks={[]} agency="Altavista" recruiter="Daniela Ríos" onClose={onClose} onSent={onSent} />);
    await user.click(await screen.findByRole("switch", { name: /Sueldo que espera/ }));
    expect(await screen.findByLabelText(/Espera ganar al mes/)).toHaveAccessibleDescription("Lo indicó al postularse: no disponible");
  });

  it("repeats the very same send when nobody knows if it arrived", async () => {
    const user = userEvent.setup();
    show();
    await screen.findByRole("checkbox", { name: /Laura Méndez/ });
    await user.click(consent());
    actions.sendBatchAction.mockResolvedValueOnce({ ok: false, code: "uncertain", reference: {} });
    await user.click(send());
    expect(await screen.findByRole("alert")).toHaveTextContent("si ya había llegado, no se manda dos veces");
    expect(onSent).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
    expect(bodies()[1]).toEqual(bodies()[0]);
  });

  it("can be sent again when this device lost its connection halfway", async () => {
    const user = userEvent.setup();
    show();
    await screen.findByRole("checkbox", { name: /Laura Méndez/ });
    await user.click(consent());
    actions.sendBatchAction.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await user.click(send());
    await user.click(await screen.findByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
    expect(bodies()[1]).toEqual(bodies()[0]);
  });

  it("names who stopped it and why, and keeps everything that was written", async () => {
    const user = userEvent.setup();
    show();
    await screen.findByRole("checkbox", { name: /Laura Méndez/ });
    const note = screen.getByLabelText(/Tu nota sobre/);
    await user.type(note, "Su equipo la sigue");
    await user.click(consent());
    actions.sendBatchAction.mockResolvedValueOnce({ ok: false, code: "send_validation_failed", rejected: [{ participation_id: item.id, reason: "submission_open" }], reference: {} });
    await user.click(send());
    expect(await screen.findByText(`${item.candidate.full_name} ya lo tiene este cliente`)).toBeInTheDocument();
    expect(note).toHaveValue("Su equipo la sigue");
  });

  it("does not send without somebody who is being written", async () => {
    const user = userEvent.setup();
    show();
    await screen.findByRole("checkbox", { name: /Laura Méndez/ });
    await user.click(consent());
    await user.click(screen.getByRole("button", { name: "Agregar a alguien de Cerro Alto" }));
    const form = screen.getByRole("group", { name: "Nuevo contacto" });
    await user.type(within(form).getByLabelText("Nombre"), "Roberto");
    await user.click(send());
    expect(await screen.findByText("Guarda a la persona que estás escribiendo, o cancela.")).toBeInTheDocument();
    expect(actions.sendBatchAction).not.toHaveBeenCalled();
    await user.click(within(form).getByRole("button", { name: "Cancelar" }));
    await user.click(send());
    await waitFor(() => expect(bodies()).toHaveLength(1));
  });

  it("adds the first contact without leaving, and chooses them", async () => {
    const user = userEvent.setup();
    actions.loadContactsAction.mockResolvedValue({ ok: true, data: [] });
    actions.createContactAction.mockResolvedValue({ ok: true, data: laura });
    show();
    const form = await screen.findByRole("group", { name: "Nuevo contacto" });
    await user.type(within(form).getByLabelText("Nombre"), "Laura Méndez");
    await user.type(within(form).getByLabelText("Correo"), "laura");
    await user.click(within(form).getByRole("button", { name: "Agregar" }));
    expect(within(form).getByText("Escribe un correo válido")).toBeInTheDocument();
    expect(actions.createContactAction).not.toHaveBeenCalled();
    await user.type(within(form).getByLabelText("Correo"), "@cerroalto.mx{Enter}");
    expect(await screen.findByRole("checkbox", { name: /Laura Méndez/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: "Tu mensaje" })).toHaveValue(`Laura, te presento a ${item.candidate.full_name.split(" ")[0]} para Logística.`);
  });

  it("takes back the confirmation when the pay is added: it needs another permission", async () => {
    const user = userEvent.setup();
    show();
    await screen.findByRole("checkbox", { name: /Laura Méndez/ });
    await user.click(consent());
    await user.click(screen.getByRole("switch", { name: /Sueldo que espera/ }));
    expect(screen.getByRole("checkbox", { name: /me dio permiso por escrito/ })).not.toBeChecked();
  });

  it("shows the client's own page and does not answer for them", async () => {
    const user = userEvent.setup();
    show();
    const preview = await screen.findByRole("region", { name: /lo que verá Laura/ });
    await user.type(screen.getByLabelText(/Tu nota sobre/), "Su equipo la sigue");
    expect(within(preview).getByText("Su equipo la sigue")).toBeInTheDocument();
    await user.click(within(preview).getByRole("button", { name: "Me interesa" }));
    expect(within(preview).getByRole("status")).toHaveTextContent("Es una vista previa. Aquí responde Laura.");
  });

  it("says that the preview is incomplete when their data did not load, and loads it again", async () => {
    const user = userEvent.setup();
    actions.loadPreviewAction.mockResolvedValueOnce({ ok: false, code: "uncertain", reference: {} });
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Esta vista está incompleta. No pudimos cargar todos sus datos.");
    actions.loadPreviewAction.mockResolvedValueOnce({ ok: true, data: [{ participation_id: item.id, disclosed: { full_name: item.candidate.full_name, professional_title: "Jefa de Tráfico" }, has_cv: true }] });
    await user.click(screen.getByRole("button", { name: "Cargar otra vez" }));
    expect(await screen.findByText("Jefa de Tráfico")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says what to fix when the vacancy has no client", () => {
    show({ client: null });
    expect(screen.getByText("Falta decir quién pidió esta vacante")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enviar" })).toBeNull();
  });

  it("names the candidate when their email matches a reviewer and keeps what was written", async () => {
    const user = userEvent.setup();
    show();
    await screen.findByRole("checkbox", { name: /Laura Méndez/ });
    const note = screen.getByLabelText(/Tu nota sobre/);
    await user.type(note, "Referencia directa");
    await user.click(consent());
    actions.sendBatchAction.mockResolvedValueOnce({ ok: false, code: "send_validation_failed", rejected: [{ participation_id: item.id, reason: "own_contact" }], reference: {} });
    await user.click(send());
    expect(await screen.findByText(`${item.candidate.full_name} tiene el mismo correo que una de las personas que revisan. Elige a otra persona o corrige el correo`)).toBeInTheDocument();
    expect(note).toHaveValue("Referencia directa");
  });

  it("lets the recruiter keep the candidate where they are", async () => {
    const user = userEvent.setup();
    const deepBoard = { ...board, stages: [
      { id: "new", kind: "new" as const, name: "Entrada", count: 1 },
      { id: "screen", kind: "screening" as const, name: "Revisión", count: 0 },
      { id: "interview", kind: "custom" as const, name: "Entrevista", count: 0 },
      { id: "eval", kind: "custom" as const, name: "Evaluación", count: 0 },
      { id: "hire", kind: "placement" as const, name: "Contratación", count: 0 },
    ] };
    const deepItem = { ...item, stage_id: "screen" };
    render(<SendDialog vacancyId="v" title="Logística" board={deepBoard} overview={{ items: [], client, sending_enabled: true }} items={[deepItem]} criteria={[]} marks={[]} agency="Altavista" recruiter="Daniela Ríos" onClose={onClose} onSent={onSent} />);
    await screen.findByRole("checkbox", { name: /Laura Méndez/ });
    const advances = screen.getByRole("switch", { name: /Avanza solo cuando Laura apruebe/ });
    expect(advances).toBeChecked();
    expect(advances).toHaveAccessibleName(/Pasa a\s*Evaluación\s*\. Puedes deshacerlo\./);
    await user.click(advances);
    expect(advances).toHaveAccessibleName(/Tú decides cuándo moverlo\./);
    await user.click(consent());
    await user.click(send());
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(bodies()[0].auto_advance).toBe(false);
  });

  it("asks for the answer on a day of their own", async () => {
    const user = userEvent.setup();
    show();
    await screen.findByRole("checkbox", { name: /Laura Méndez/ });
    await user.click(screen.getByRole("button", { name: "Elegir fecha" }));
    const calendar = await screen.findByRole("dialog", { name: "Elegir fecha" });
    const day = (from: number) => { const date = new Date(); date.setDate(date.getDate() + from); return date; };
    const cell = (date: Date) => calendar.querySelector<HTMLButtonElement>(`[data-day="${date.toLocaleDateString()}"], [data-day="${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}"] button`);
    // Neither today nor before.
    expect(cell(day(0)) === null || cell(day(0))!.disabled).toBe(true);
    const tomorrow = cell(day(1))!;
    expect(tomorrow).toBeEnabled();
    await user.click(tomorrow);
    expect(screen.queryByRole("dialog", { name: "Elegir fecha" })).toBeNull();
    // It says the day, and opens again although it is already pressed.
    await user.click(screen.getByRole("button", { name: new RegExp(` ${day(1).getDate()} de `), pressed: true }));
    await user.click(await within(await screen.findByRole("dialog", { name: "Elegir fecha" })).findByRole("button", { pressed: true }).catch(() => cell(day(1))!));
    await user.click(consent());
    await user.click(send());
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(new Date(bodies()[0].due_at as string).toDateString()).toBe(day(1).toDateString());
    expect(bodies()[0]).not.toHaveProperty("auto_advance");
  });

  it("waits for the vacancy settings before showing the form", async () => {
    let resolve!: (v: unknown) => void;
    settingsAction.loadVacancySettingsAction.mockReturnValue(new Promise(r => { resolve = r; }));
    show();
    expect(screen.queryByRole("textbox", { name: "Tu mensaje" })).toBeNull();
    resolve({ ok: true, data: { template: null, settings: { schema_version: 1, columns: {}, client: { cv: true, requirements: true, days: 7, auto_advance: true, message: null }, interview: { minutes: 45, mode: "video", message: null } }, can_change: true } });
    expect(await screen.findByRole("textbox", { name: "Tu mensaje" })).toBeInTheDocument();
  });

  it("says that the day of the template can be another", async () => {
    settingsAction.loadVacancySettingsAction.mockResolvedValue({ ok: true, data: { template: null, can_change: false, settings: { schema_version: 1, columns: {}, interview: { minutes: 45, mode: "video", message: null }, client: { cv: true, requirements: true, days: 3, auto_advance: true, message: null } } } });
    show();
    await userEvent.setup().click(await screen.findByRole("button", { name: /, elegir otra fecha$/, pressed: true }));
    expect(await screen.findByRole("dialog", { name: "Elegir fecha" })).toBeInTheDocument();
  });

  it("shows an error with Reintentar when settings fail, and retries", async () => {
    const user = userEvent.setup();
    settingsAction.loadVacancySettingsAction.mockResolvedValueOnce({ ok: false, code: "uncertain", reference: {} });
    show();
    expect(await screen.findByText(/No pudimos preparar el envío/)).toBeInTheDocument();
    const retry = screen.getByRole("button", { name: "Reintentar" });
    settingsAction.loadVacancySettingsAction.mockResolvedValueOnce({ ok: true, data: { template: null, settings: { schema_version: 1, columns: {}, client: { cv: true, requirements: true, days: 7, auto_advance: true, message: null }, interview: { minutes: 45, mode: "video", message: null } }, can_change: true } });
    await user.click(retry);
    expect(await screen.findByRole("textbox", { name: "Tu mensaje" })).toBeInTheDocument();
  });

  it("uses the settings for the initial draft", async () => {
    settingsAction.loadVacancySettingsAction.mockResolvedValue({ ok: true, data: { template: null, settings: { schema_version: 1, columns: {}, client: { cv: false, requirements: false, days: 3, auto_advance: false, message: "Hola cliente" }, interview: { minutes: 45, mode: "video", message: null } }, can_change: true } });
    show();
    await screen.findByRole("checkbox", { name: /Laura Méndez/ });
    expect(screen.getByRole("switch", { name: /CV/ })).not.toBeChecked();
    expect(screen.getByRole("textbox", { name: "Tu mensaje" })).toHaveValue("Hola cliente");
  });
});
