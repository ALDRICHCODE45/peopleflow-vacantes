import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boardFixture } from "@/features/pipeline-movement/board-fixture";
import type { Contact, SendBody } from "../model";

const actions = vi.hoisted(() => ({ loadContactsAction: vi.fn(), loadPreviewAction: vi.fn(), createContactAction: vi.fn(), editContactAction: vi.fn(), sendBatchAction: vi.fn() }));
vi.mock("../actions", () => actions);
vi.mock("@/features/clients/actions", () => actions);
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
});
