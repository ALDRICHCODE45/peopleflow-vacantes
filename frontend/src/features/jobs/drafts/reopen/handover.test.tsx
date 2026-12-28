import * as React from "react";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { saveDraftV2Action } from "../actions";
import { loadDraftPublicationAction } from "../pipeline/publication-actions";
import { LocalDraftForm } from "../ui/local-draft-form";
import { DraftEditLoader } from "./draft-edit-loader";
import { loadDraftForEditAction } from "./load";

vi.setConfig({ testTimeout: 30_000 });
vi.mock("../pipeline/publication-actions", () => ({ loadDraftPublicationAction: vi.fn(), publishDraftAction: vi.fn() }));
vi.mock("../actions", () => ({ saveDraftV2Action: vi.fn() }));
vi.mock("./load", () => ({ loadDraftForEditAction: vi.fn() }));
vi.mock("@/features/geo/use-geo-catalog", () => ({ useGeoCatalog: () => ({ countries: { status: "success", data: { items: [{ id: "MX", name: "México" }, { id: "CO", name: "Colombia" }] }, retry: vi.fn() }, states: { status: "success", data: { items: [{ id: "09", name: "Ciudad de México" }] } }, municipalities: { status: "success", data: { items: [] } } }), useGeoPostalCode: () => ({ status: "idle" }) }));
vi.mock("@/features/process-templates/pick/vacancy-template", () => ({ NewVacancyTemplate: () => null, DraftTemplate: () => null }));
vi.mock("@/components/feedback/notify", () => import("@/components/feedback/testing"));

const ID = "123e4567-e89b-42d3-a456-426614174001";
const saved = (version: number) => ({ ok: true as const, draftId: ID, etag: `"v${version}"`, version: String(version), savedAt: "2026-12-28T03:00:00Z" });
const save = () => within(document.querySelector<HTMLElement>("[data-pf-draft-save-actions]")!).getByRole("button", { name: /^Guardar borrador$|^Guardar cambios$/ });
const title = () => document.querySelector<HTMLInputElement>("#draft-title")!;
const write = (text: string) => fireEvent.change(title(), { target: { value: text } });
let go: (page: "new" | "draft" | "away") => void;

/** What the router does after the first save: the page of the draft takes the place of «nuevo» by itself. */
function Router() {
  const [page, setPage] = React.useState<"new" | "draft" | "away">("new");
  React.useLayoutEffect(() => { go = setPage; }, []);
  return page === "new" ? <LocalDraftForm key="new" /> : page === "draft" ? <DraftEditLoader key="draft" draftId={ID} /> : <p>Otra página</p>;
}

beforeEach(() => {
  vi.resetAllMocks();
  history.replaceState(null, "", "/empresa/vacantes/borradores/nuevo");
  vi.mocked(loadDraftForEditAction).mockReturnValue(new Promise(() => {}));
  vi.mocked(loadDraftPublicationAction).mockResolvedValue({ ok: true, publication: { status: "draft", publishedAt: null, missing: [] } });
});
afterEach(cleanup);

async function firstSave() {
  vi.mocked(saveDraftV2Action).mockResolvedValueOnce(saved(1));
  render(<Router />);
  write("Jefe");
  fireEvent.click(save());
  await waitFor(() => expect(location.pathname).toBe(`/empresa/vacantes/borradores/${ID}`));
}

it("keeps what is written after the first save, where it was being written", async () => {
  await firstSave();
  title().focus();
  write("Jefe de Almacén");
  title().setSelectionRange(4, 4);
  act(() => go("draft"));
  expect(title()).toHaveValue("Jefe de Almacén");
  expect(title()).toHaveFocus();
  expect(title().selectionStart).toBe(4);
  expect(screen.getByText(/^Cambios sin guardar/)).toBeInTheDocument();
  // The next save goes on from the first one, and never makes another vacancy.
  vi.mocked(saveDraftV2Action).mockResolvedValueOnce(saved(2));
  fireEvent.click(save());
  await waitFor(() => expect(saveDraftV2Action).toHaveBeenCalledTimes(2));
  expect(vi.mocked(saveDraftV2Action).mock.calls[1][0]).toMatchObject({ draftId: ID, etag: '"v1"', body: { fields: { title: "Jefe de Almacén" } } });
});

it("keeps the section, and says that it is saved when nothing was written", async () => {
  await firstSave();
  fireEvent.click(screen.getByRole("tab", { name: "Preguntas de filtro" }));
  act(() => go("draft"));
  expect(screen.getByRole("tab", { name: "Preguntas de filtro" })).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByText(/^Cambios sin guardar/)).toBeNull();
  expect(title()).toHaveValue("Jefe");
});

it("goes on from a save that was on its way", async () => {
  await firstSave();
  let answer!: (value: ReturnType<typeof saved>) => void;
  vi.mocked(saveDraftV2Action).mockReturnValueOnce(new Promise(resolve => { answer = resolve; }));
  write("Jefe de Almacén");
  fireEvent.click(save());
  act(() => go("draft"));
  expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
  await act(async () => { answer(saved(2)); });
  expect(screen.getByText(/^Guardado · versión 2/)).toBeInTheDocument();
  vi.mocked(saveDraftV2Action).mockResolvedValueOnce(saved(3));
  write("Jefe de Almacén y Logística");
  fireEvent.click(save());
  await waitFor(() => expect(saveDraftV2Action).toHaveBeenCalledTimes(3));
  expect(vi.mocked(saveDraftV2Action).mock.calls[2][0]).toMatchObject({ draftId: ID, etag: '"v2"' });
});

it("reads the draft when it is opened from anywhere else", async () => {
  await firstSave();
  write("Lo que dejó sin guardar");
  history.replaceState(null, "", "/empresa/vacantes");
  act(() => go("away"));
  history.replaceState(null, "", `/empresa/vacantes/borradores/${ID}`);
  act(() => go("draft"));
  expect(screen.getByText("Cargando borrador")).toBeInTheDocument();
  expect(loadDraftForEditAction).toHaveBeenCalledWith(ID);
});
