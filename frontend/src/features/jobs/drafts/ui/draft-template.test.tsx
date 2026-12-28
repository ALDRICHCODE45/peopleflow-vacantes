import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { told } from "@/components/feedback/testing";
import type { Template } from "@/features/process-templates/definition";
import { direct, template } from "@/features/process-templates/testing";
import { saveDraftV2Action } from "../actions";
import { loadDraftPublicationAction } from "../pipeline/publication-actions";
import { LocalDraftForm } from "./local-draft-form";

vi.setConfig({ testTimeout: 30_000 });
vi.mock("../pipeline/publication-actions", () => ({ loadDraftPublicationAction: vi.fn(), publishDraftAction: vi.fn() }));
vi.mock("../actions", () => ({ saveDraftV2Action: vi.fn() }));
vi.mock("@/features/geo/use-geo-catalog", () => ({ useGeoCatalog: () => ({ countries: { status: "success", data: { items: [{ id: "MX", name: "México" }] }, retry: vi.fn() }, states: { status: "idle", retry: vi.fn() }, municipalities: { status: "idle", retry: vi.fn() } }), useGeoPostalCode: () => ({ status: "idle", retry: vi.fn() }) }));
vi.mock("@/components/feedback/notify", () => import("@/components/feedback/testing"));

/** The pieces have their own tests: here only what the form does with what they say. */
const pieces = vi.hoisted(() => ({ starts: (() => {}) as (template: unknown) => void, changes: (() => {}) as (template: unknown, before: unknown) => void, gone: 0, client: null as unknown }));
vi.mock("@/features/process-templates/pick/vacancy-template", () => ({
  NewVacancyTemplate: ({ onTemplate, gone, client }: { onTemplate: (template: unknown) => void; gone: number; client: unknown }) => { pieces.starts = onTemplate; pieces.gone = gone; pieces.client = client; return <p>Plantilla nueva</p>; },
  DraftTemplate: ({ onChanged }: { onChanged: (template: unknown, before: unknown) => void }) => { pieces.changes = onChanged; return <p>Plantilla del borrador</p>; },
}));

const ID = "123e4567-e89b-42d3-a456-426614174001", QUESTION = (n: number) => `0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4${n}`;
const asks = (id: number, ...prompts: [number, string][]): Template => template(id, { definition: { ...direct, questions: prompts.map(([n, prompt]) => ({ id: QUESTION(n), type: "open", prompt })) } });
const almacen = asks(1, [1, "¿Rolas turnos?"], [2, "¿Tienes licencia?"]), oficina = asks(2, [3, "¿Hablas inglés?"]);
const saved = (version: number) => ({ ok: true as const, draftId: ID, etag: `"v${version}"`, version: String(version), savedAt: "2026-12-28T03:00:00Z" });
const save = () => within(document.querySelector<HTMLElement>("[data-pf-draft-save-actions]")!).getByRole("button", { name: /^Guardar/ });
const sent = () => { const [input] = vi.mocked(saveDraftV2Action).mock.lastCall!; return { template: input.template, prompts: (input.body as { fields: { screening_questions: { prompt: string }[] } }).fields.screening_questions.map(question => question.prompt) }; };
const pick = (template: Template | null) => act(() => pieces.starts(template));

beforeEach(() => {
  vi.resetAllMocks();
  history.replaceState(null, "", "/empresa/vacantes/borradores/nuevo");
  vi.mocked(saveDraftV2Action).mockResolvedValue(saved(1));
  vi.mocked(loadDraftPublicationAction).mockResolvedValue({ ok: true, publication: { status: "draft", publishedAt: null, missing: [] } });
});
afterEach(cleanup);

it("is created with the template that is shown, and with its questions", async () => {
  render(<LocalDraftForm />);
  pick(almacen);
  // Nothing was written by anybody: leaving asks nothing.
  expect(document.querySelector("#draft-location input[role=combobox]")).toHaveValue("México");
  expect(screen.getByText("Borrador sin guardar")).toBeInTheDocument();
  pick(oficina);
  pick(almacen);
  fireEvent.click(save());
  await waitFor(() => expect(sent()).toEqual({ template: almacen.id, prompts: ["¿Rolas turnos?", "¿Tienes licencia?"] }));
  expect(await screen.findByText("Plantilla del borrador")).toBeInTheDocument();
  // Afterwards the draft has its own: the next saves say nothing of it.
  fireEvent.change(document.querySelector("#draft-title")!, { target: { value: "Jefe" } });
  fireEvent.click(save());
  await waitFor(() => expect(saveDraftV2Action).toHaveBeenCalledTimes(2));
  expect(sent().template).toBeUndefined();
});

it("keeps the question that somebody touched when the template changes", async () => {
  render(<LocalDraftForm />);
  pick(almacen);
  fireEvent.click(screen.getByRole("tab", { name: "Preguntas de filtro" }));
  const section = document.querySelector<HTMLElement>('[data-pf-draft-step="4"]')!;
  let field = [...section.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].find(one => one.value === "¿Rolas turnos?");
  if (!field) { fireEvent.click(within(section).getAllByRole("button", { name: /Rolas turnos/ })[0]); field = [...section.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].find(one => one.value === "¿Rolas turnos?"); }
  fireEvent.change(field!, { target: { value: "¿Rolas turnos los domingos?" } });
  pick(oficina);
  fireEvent.click(save());
  await waitFor(() => expect(sent()).toEqual({ template: oficina.id, prompts: ["¿Hablas inglés?", "¿Rolas turnos los domingos?"] }));
});

it("can be saved without a template, and goes back to choosing when it was archived", async () => {
  vi.mocked(saveDraftV2Action).mockResolvedValueOnce({ ok: false, reason: "template_gone", reference: { status: 409, code: "process_template_not_available" } });
  render(<LocalDraftForm />);
  pick(almacen);
  fireEvent.click(save());
  await waitFor(() => expect(pieces.gone).toBe(1));
  expect(told.error).toHaveBeenCalledWith(expect.objectContaining({ title: "Esa plantilla ya no está" }));
  await waitFor(() => expect(document.querySelector("#draft-template")).toHaveFocus());
  pick(null);
  fireEvent.click(save());
  await waitFor(() => expect(saveDraftV2Action).toHaveBeenCalledTimes(2));
  expect(sent()).toEqual({ template: undefined, prompts: [] });
});

it("changes the questions of a saved draft with its template, and asks to save them", async () => {
  render(<LocalDraftForm />);
  pick(almacen);
  fireEvent.click(save());
  await screen.findByText("Plantilla del borrador");
  await screen.findByText(/^Guardado/);
  act(() => pieces.changes(oficina, almacen));
  expect(screen.getByText(/^Cambios sin guardar/)).toBeInTheDocument();
  fireEvent.click(save());
  await waitFor(() => expect(saveDraftV2Action).toHaveBeenCalledTimes(2));
  expect(sent().prompts).toEqual(["¿Hablas inglés?"]);
});
