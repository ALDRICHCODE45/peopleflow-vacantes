// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { dismissActionResult, told } from "@/components/feedback/testing";
import { ConfigLifecycleProvider } from "@/features/employer-vacancies/vacancy-config/lifecycle";
import type { Lifecycle } from "@/features/vacancy-lifecycle/model";
import type { Portal, VacancyTemplate } from "@/features/process-templates/model";
import type { ClientView, ContactView } from "../model";

const { load, setContact, changeView } = vi.hoisted(() => ({ load: vi.fn(), setContact: vi.fn(), changeView: vi.fn() }));
vi.mock("../actions", () => ({ loadClientViewAction: load, setContactSeesAction: setContact, changeClientViewAction: changeView }));
vi.mock("@/components/feedback/notify", () => import("@/components/feedback/testing"));
import { ClientViewModule } from "./client-view-module";

const id = "aaaaaaaa-0000-4000-8000-000000000001";
const refused = (code: string) => ({ ok: false, code, reference: {} });

const portal = (over: Partial<Portal> = {}): Portal => ({ progress: true, people: false, agreements: true, documents: true, times: false, ...over });
const contact = (over: Partial<ContactView> = {}): ContactView => ({ id: "cccccccc-0000-4000-8000-000000000001", full_name: "Ana López", can_decide: true, sees: true, last_seen_at: "2026-12-20T10:00:00Z", ...over });
const viewer = (over: Partial<ContactView> = {}): ContactView => ({ id: "dddddddd-0000-4000-8000-000000000001", full_name: "Carlos Ruiz", can_decide: false, sees: false, last_seen_at: null, ...over });

function clientData(over: Partial<ClientView> = {}): { ok: true; data: ClientView } {
  return { ok: true, data: { contacts: [contact(), viewer()], view: portal(), version: 1, agreements: [], ...over } };
}

function templateResult(view: Portal, version: number): { ok: true; data: VacancyTemplate } {
  return { ok: true, data: { template: null, settings: { schema_version: 1, columns: {}, client: { cv: true, requirements: true, days: 7, auto_advance: true, message: null, portal: view }, interview: { minutes: 45, mode: "video", message: null } }, can_change: true, version, automations: [] } as unknown as VacancyTemplate };
}

async function show(data?: Partial<ClientView>, process: Lifecycle["process"] = "active") {
  load.mockResolvedValue(clientData(data));
  const lifecycle = { publication: "published", process, version: "1" } as Lifecycle;
  await act(async () => { render(<ConfigLifecycleProvider lifecycle={lifecycle}><ClientViewModule draftId={id} /></ConfigLifecycleProvider>); });
}

beforeEach(() => { vi.stubGlobal("PointerEvent", MouseEvent); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.resetAllMocks(); dismissActionResult.mockClear(); });

it("shows a loading skeleton then the content", async () => {
  let resolve!: (value: unknown) => void;
  load.mockReturnValue(new Promise(r => { resolve = r; }));
  const lifecycle = { publication: "published", process: "active", version: "1" } as Lifecycle;
  const { container } = render(<ConfigLifecycleProvider lifecycle={lifecycle}><ClientViewModule draftId={id} /></ConfigLifecycleProvider>);
  expect(screen.getByRole("status")).toHaveTextContent("Cargando configuración del portal");
  expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull();
  await act(async () => resolve(clientData()));
  expect(screen.getByText("Quién la ve")).toBeVisible();
  expect(screen.getByText("Qué se ve")).toBeVisible();
});

it("shows error with retry", async () => {
  load.mockResolvedValueOnce(refused("no_response"));
  const lifecycle = { publication: "published", process: "active", version: "1" } as Lifecycle;
  await act(async () => { render(<ConfigLifecycleProvider lifecycle={lifecycle}><ClientViewModule draftId={id} /></ConfigLifecycleProvider>); });
  expect(screen.getByRole("button", { name: /Reintentar|Volver a intentar|Intentar de nuevo/i })).toBeVisible();
  load.mockResolvedValueOnce(clientData());
  await act(async () => { screen.getByRole("button", { name: /Reintentar|Volver a intentar|Intentar de nuevo/i }).click(); });
  expect(screen.getByText("Quién la ve")).toBeVisible();
});

it("shows contacts with their words", async () => {
  await show();
  const items = screen.getAllByRole("listitem");
  const anaRow = items.find(li => li.textContent?.includes("Ana López"))!;
  expect(anaRow).toBeTruthy();
  expect(within(anaRow).getByText(/Puede responder/)).toBeVisible();
  expect(within(anaRow).getByText(/Entró/)).toBeVisible();

  const carlosRow = items.find(li => li.textContent?.includes("Carlos Ruiz"))!;
  expect(carlosRow).toBeTruthy();
  expect(within(carlosRow).getByText(/Solo mira/)).toBeVisible();
  expect(within(carlosRow).getByText(/Todavía no entra/)).toBeVisible();
});

it("shows «Su enlace le llega…» for a contact who sees but never entered", async () => {
  await show({ contacts: [contact({ sees: true, last_seen_at: null })] });
  expect(screen.getByText("Su enlace le llega con los candidatos que le mandes.")).toBeVisible();
});

it("turning a contact on sends the request and shows a notice", async () => {
  setContact.mockResolvedValueOnce({ ok: true, data: null });
  await show({ contacts: [viewer()] });
  await userEvent.click(screen.getByRole("switch", { name: /Ve esta vacante, Carlos Ruiz/ }));
  expect(setContact).toHaveBeenCalledWith(id, viewer().id, true);
  expect(told.success).toHaveBeenCalledWith(expect.objectContaining({ title: "Carlos Ruiz ya ve esta vacante" }));
});

it("turning a contact off sends the request and shows the notice with description", async () => {
  setContact.mockResolvedValueOnce({ ok: true, data: null });
  await show({ contacts: [contact()] });
  await userEvent.click(screen.getByRole("switch", { name: /Ve esta vacante, Ana López/ }));
  expect(setContact).toHaveBeenCalledWith(id, contact().id, false);
  expect(told.success).toHaveBeenCalledWith(expect.objectContaining({
    title: "Ana López ya no ve esta vacante",
    description: "Lo que ya le mandaste se queda como está.",
  }));
});

it("a contact toggle failure reverts the switch", async () => {
  setContact.mockRejectedValueOnce(new Error("offline"));
  await show({ contacts: [viewer()] });
  const sw = screen.getByRole("switch", { name: /Ve esta vacante, Carlos Ruiz/ });
  expect(sw).not.toBeChecked();
  await userEvent.click(sw);
  expect(sw).not.toBeChecked();
  expect(told.error).toHaveBeenCalledWith(expect.objectContaining({ title: "No se guardó el cambio" }));
});

it("two quick changes of «Qué se ve» go one after the other, each with the version the one before left", async () => {
  await show();
  let first!: (value: unknown) => void;
  changeView.mockReturnValueOnce(new Promise(r => { first = r; })).mockResolvedValueOnce(templateResult(portal({ times: true }), 3));
  await userEvent.click(screen.getByRole("switch", { name: "Cuánto ha tardado" }));
  await userEvent.click(screen.getByRole("switch", { name: "Cómo va" }));
  expect(changeView).toHaveBeenCalledTimes(1);
  await act(async () => first(templateResult(portal({ times: true }), 2)));
  expect(changeView).toHaveBeenCalledTimes(2);
  expect(changeView.mock.calls[0][1].version).toBe(1);
  expect(changeView.mock.calls[1][1].version).toBe(2);
});

it("a conflict reloads and warns", async () => {
  await show();
  changeView.mockResolvedValueOnce(refused("process_settings_changed"));
  load.mockResolvedValueOnce(clientData({ view: portal({ times: true }), version: 5 }));
  await userEvent.click(screen.getByRole("switch", { name: "Cuánto ha tardado" }));
  await vi.waitFor(() => expect(told.warning).toHaveBeenCalledWith(expect.objectContaining({ title: "Alguien la cambió antes" })));
});

it("a vacancy from before shows the informative notice and all portal switches off", async () => {
  await show({ view: null });
  expect(screen.getByText(/Esta vacante es de antes de este portal/)).toBeVisible();
  for (const name of ["Cómo va", "Personas sin sus datos", "Cuánto ha tardado"]) {
    expect(screen.getByRole("switch", { name })).not.toBeChecked();
  }
});

it("without contacts shows the empty state and keeps «Qué se ve» below", async () => {
  await show({ contacts: [] });
  expect(screen.getByText("Todavía no hay a quién mostrársela")).toBeVisible();
  expect(screen.getByText("Agrega a los contactos de este cliente y elige quién ve esta vacante.")).toBeVisible();
  expect(screen.getByRole("link", { name: "Ir a Clientes" })).toHaveAttribute("href", "/empresa/clientes");
  expect(screen.getByText("Qué se ve")).toBeVisible();
});

it("read only disables all switches and shows the notice", async () => {
  await show(undefined, "finished");
  expect(screen.getByText(/está en solo lectura/)).toBeInTheDocument();
  for (const sw of screen.getAllByRole("switch")) expect(sw).toBeDisabled();
});

it("a change that failed does not travel with the next one", async () => {
  await show();
  let first!: (value: unknown) => void;
  changeView.mockReturnValueOnce(new Promise(r => { first = r; })).mockResolvedValueOnce(templateResult(portal({ progress: false }), 2));
  await userEvent.click(screen.getByRole("switch", { name: "Cuánto ha tardado" }));
  await userEvent.click(screen.getByRole("switch", { name: "Cómo va" }));
  await act(async () => first(refused("uncertain")));
  expect(changeView.mock.calls[1][1]).toEqual({ version: 1, ...portal({ progress: false }) });
  expect(screen.getByRole("switch", { name: "Cuánto ha tardado" })).not.toBeChecked();
  expect(screen.getByRole("switch", { name: "Cómo va" })).not.toBeChecked();
});

it("after a conflict, what was pressed next goes over what the other person left", async () => {
  await show();
  let first!: (value: unknown) => void;
  changeView.mockReturnValueOnce(new Promise(r => { first = r; })).mockResolvedValueOnce(templateResult(portal({ people: true, progress: false }), 6));
  load.mockResolvedValue(clientData({ view: portal({ people: true }), version: 5 }));
  await userEvent.click(screen.getByRole("switch", { name: "Cuánto ha tardado" }));
  await userEvent.click(screen.getByRole("switch", { name: "Cuánto ha tardado" }));
  await act(async () => first(refused("process_settings_changed")));
  expect(changeView.mock.calls[1][1]).toEqual({ version: 5, ...portal({ people: true }) });
});

it("the same person twice arrives in the order it was pressed", async () => {
  await show({ contacts: [viewer()] });
  let first!: (value: unknown) => void;
  setContact.mockReturnValueOnce(new Promise(r => { first = r; })).mockResolvedValueOnce({ ok: true, data: null });
  const sees = screen.getByRole("switch", { name: /Carlos Ruiz/ });
  await userEvent.click(sees);
  await userEvent.click(sees);
  expect(setContact).toHaveBeenCalledTimes(1);
  await act(async () => first({ ok: true, data: null }));
  expect(setContact.mock.calls.map(call => call[2])).toEqual([true, false]);
  expect(sees).not.toBeChecked();
});
