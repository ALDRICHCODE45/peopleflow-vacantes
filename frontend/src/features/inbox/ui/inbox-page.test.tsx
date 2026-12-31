// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { candidate, inboxItem, inboxOf } from "../testing";
import type { InboxItem } from "../model";

const { load, snooze, bring, notify } = vi.hoisted(() => ({ load: vi.fn(), snooze: vi.fn(), bring: vi.fn(), notify: vi.fn() }));
vi.mock("../actions", () => ({ loadInboxAction: load, snoozeAction: snooze, bringBackAction: bring, countInboxAction: vi.fn() }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: notify }));
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const listeners = new Set<() => void>();
  for (const name of ["pushState", "replaceState"] as const) { const real = window.history[name].bind(window.history); window.history[name] = (...args) => { real(...args); listeners.forEach(tell => tell()); }; }
  window.addEventListener("popstate", () => listeners.forEach(tell => tell()));
  return { usePathname: () => "/empresa/bandeja", useSearchParams: () => new URLSearchParams(useSyncExternalStore(tell => { listeners.add(tell); return () => listeners.delete(tell); }, () => window.location.search)) };
});
// What is open has its own reading of the vacancy; here only what the page tells it and hears from it.
vi.mock("./inbox-detail", () => ({ InboxDetail: (props: { item: InboxItem; next: InboxItem | null; onBack: () => void; onNext: () => void; onSolved: (item: InboxItem) => void; onSnooze: (item: InboxItem, until: Date) => void; onBringBack: (item: InboxItem) => void }) =>
  <section aria-label="Abierto"><p>{props.item.id}</p><p>sigue: {props.next?.id ?? "nada"}</p>
    <button onClick={props.onBack}>volver</button><button onClick={props.onNext}>siguiente</button><button onClick={() => props.onSolved(props.item)}>resolver</button>
    <button onClick={() => props.onSnooze(props.item, new Date("2027-01-05T15:00:00Z"))}>posponer</button><button onClick={() => props.onBringBack(props.item)}>traer</button></section> }));
import { InboxPage } from "./inbox-page";

const uuid = (digit: number) => candidate(digit, "x").participation_id;
const entry = (digit: number, name: string, over: Partial<InboxItem> = {}) => inboxItem({ id: `question:${uuid(digit)}`, candidates: [candidate(digit, name)], ...over });
const three = [entry(1, "Ana Beltrán"), entry(2, "Mariana Torres"), entry(3, "Paola Garza", { late: true })];
const screenIs = (wide: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("min-width") ? wide : !wide, addEventListener() {}, removeEventListener() {} }));
const opened = () => screen.queryByRole("region", { name: "Abierto" });
async function show(wide = true) { screenIs(wide); await act(async () => { render(<InboxPage />); }); }

beforeEach(() => { window.localStorage.clear(); window.history.replaceState(null, "", "/empresa/bandeja"); load.mockResolvedValue({ ok: true, data: inboxOf(three) }); snooze.mockResolvedValue({ ok: true, data: null }); bring.mockResolvedValue({ ok: true, data: null }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("opens the first one beside the list, and goes to the next one when it is solved", async () => {
  await show();
  expect(opened()).toHaveTextContent(three[0].id);
  load.mockResolvedValue({ ok: true, data: inboxOf(three.slice(1)) });
  await act(async () => { fireEvent.click(screen.getByText("resolver")); });
  // It leaves the list and stays open: nobody loses sight of what they have just done.
  expect(screen.queryByRole("button", { name: "Laura pregunta por Ana" })).toBeNull();
  expect(opened()).toHaveTextContent(three[0].id);
  await act(async () => { fireEvent.click(screen.getByText("siguiente")); });
  expect(opened()).toHaveTextContent(three[1].id);
});

it("puts the late ones first, and names each group by its day", async () => {
  const today = new Date(), at = (days: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - days, 12).toISOString();
  load.mockResolvedValue({ ok: true, data: inboxOf([entry(3, "Paola Garza", { late: true }), entry(1, "Ana Beltrán", { at: at(0) }), entry(2, "Mariana Torres", { at: at(1) }), entry(4, "Iván Robles", { at: at(5) })]) });
  await show();
  const list = screen.getByRole("region", { name: "Pendientes" });
  expect(within(list).getAllByRole("heading").map(heading => heading.textContent)).toEqual(["Por hacer4", "Se están atrasando", "Hoy", "Ayer", "Antes"]);
});

it("reads like mail: who and their client, what happens and the first words", async () => {
  await show();
  const row = screen.getByRole("button", { name: "Laura pregunta por Ana" }).closest("li")!;
  expect(row).toHaveTextContent("Laura Méndez · Cerro Alto");
  expect(row).toHaveTextContent("Pregunta por Ana");
  expect(row).toHaveTextContent("¿Puede viajar a Saltillo?");
  expect(row).toHaveTextContent("Coordinador de Logística");
});

it("counts by type and filters by type and client, both in the address", async () => {
  const client = { id: uuid(8), kind: "client" as const, name: "Cerro Alto", count: 3 };
  load.mockResolvedValue({ ok: true, data: inboxOf(three, { types: { question: 3, decide: 2, delivery: 0, stalled: 1, interview: 0 }, clients: [client] }) });
  window.history.replaceState(null, "", "/empresa/bandeja?vista=done");
  await show();
  const nav = screen.getByRole("navigation", { name: "Vistas, tipos y clientes" });
  expect(within(nav).getByRole("button", { name: "Preguntas del cliente 3" })).not.toHaveAttribute("aria-current");
  expect(within(nav).getByRole("button", { name: "Envíos por revisar" })).toBeVisible();
  // A type is a part of «Por hacer», wherever one was.
  await act(async () => { fireEvent.click(within(nav).getByRole("button", { name: "Te toca decidir 2" })); });
  expect(load).toHaveBeenLastCalledWith({ view: "todo", type: "decide", client: null, search: "", cursor: null });
  await act(async () => { fireEvent.click(within(nav).getByRole("button", { name: "Cerro Alto 3" })); });
  expect(load).toHaveBeenLastCalledWith({ view: "todo", type: "decide", client: client.id, search: "", cursor: null });
  const address = new URLSearchParams(window.location.search);
  expect([address.get("vista"), address.get("tipo"), address.get("cliente")]).toEqual([null, "decide", client.id]);
  expect(screen.getByRole("heading", { name: "Te toca decidir" })).toBeInTheDocument();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Quitar filtro" })); });
  expect(load).toHaveBeenLastCalledWith({ view: "todo", type: null, client: null, search: "", cursor: null });
});

it("searches a moment after the last letter, says when there is nothing and goes back", async () => {
  vi.useFakeTimers();
  try {
    await show();
    load.mockResolvedValue({ ok: true, data: inboxOf([]) });
    const box = screen.getByRole("textbox", { name: "Buscar en la bandeja" });
    fireEvent.change(box, { target: { value: "so" } }); fireEvent.change(box, { target: { value: "sofia " } });
    const before = load.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(load.mock.calls.slice(before).map(call => call[0].search)).toEqual(["sofia"]);
    expect(screen.getByRole("heading", { name: "No encontramos eso aquí" })).toBeInTheDocument();
    load.mockResolvedValue({ ok: true, data: inboxOf(three) });
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Borrar la búsqueda" })[0]); await vi.advanceTimersByTimeAsync(400); });
    expect(box).toHaveValue("");
    expect(load.mock.lastCall![0].search).toBe("");
  } finally { vi.useRealTimers(); }
});

it("remembers that this person hides the column", async () => {
  await show();
  fireEvent.click(screen.getByRole("button", { name: "Ocultar vistas y clientes" }));
  expect(screen.queryByRole("navigation", { name: "Vistas, tipos y clientes" })).toBeNull();
  cleanup();
  await show();
  expect(screen.queryByRole("navigation", { name: "Vistas, tipos y clientes" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Mostrar vistas y clientes" }));
  expect(screen.getByRole("navigation", { name: "Vistas, tipos y clientes" })).toBeInTheDocument();
});

it("on a phone shows the list first, opens one over it and comes back with the button of the browser", async () => {
  await show(false);
  expect(opened()).toBeNull();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Laura pregunta por Mariana" })); });
  expect(opened()).toHaveTextContent(three[1].id);
  expect(window.location.search).toContain(encodeURIComponent(three[1].id));
  await act(async () => { window.history.back(); await new Promise(done => setTimeout(done, 30)); });
  expect(opened()).toBeNull();
});

it("postpones, takes it out and can undo", async () => {
  await show();
  await act(async () => { fireEvent.click(screen.getByText("posponer")); });
  expect(snooze).toHaveBeenCalledWith(three[0].id, "2027-01-05T15:00:00.000Z");
  expect(opened()).toHaveTextContent(three[1].id);
  expect(screen.getByText(/^Vuelve /)).toBeInTheDocument();
  // A toast would cover the actions of the one that opens next.
  expect(notify).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Deshacer" })); });
  expect(bring).toHaveBeenCalledWith(three[0].id);
});

it("says so when it could not be postponed, and leaves it where it was", async () => {
  snooze.mockResolvedValue({ ok: false, code: "uncertain", reference: {} });
  await show();
  await act(async () => { fireEvent.click(screen.getByText("posponer")); });
  expect(notify.mock.calls.at(-1)![0]).toMatchObject({ type: "error", title: "No se pospuso" });
  expect(opened()).toHaveTextContent(three[0].id);
});

it("answers with calm when there is nothing to do, and points to what waits for the client", async () => {
  load.mockResolvedValue({ ok: true, data: inboxOf([], { counts: { todo: 0, waiting: 2, snoozed: 0 } }) });
  await show();
  expect(screen.getByRole("heading", { name: "No te falta nada" })).toBeInTheDocument();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ver lo que espera al cliente (2)" })); });
  expect(load).toHaveBeenLastCalledWith({ view: "waiting", type: null, client: null, search: "", cursor: null });
});

it("reads the following page without repeating what is already there", async () => {
  load.mockImplementation(async ({ cursor }: { cursor?: string | null }) => ({ ok: true, data: cursor ? inboxOf([three[1], three[2]]) : inboxOf([three[0], three[1]], { next_cursor: "c" }) }));
  await show();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ver más" })); });
  await waitFor(() => expect(within(document.body).getAllByRole("button", { name: /^Laura pregunta/ })).toHaveLength(3));
  expect(screen.queryByRole("button", { name: "Ver más" })).toBeNull();
});

it.each([["unauthenticated", "Tu sesión expiró"], ["forbidden", "No tienes acceso a la bandeja"], ["uncertain", "No pudimos cargar tu bandeja"]])("explains %s", async (code, title) => {
  load.mockResolvedValue({ ok: false, code, reference: {} });
  await show();
  expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
});

it("opens the list when the address asks for something that is no longer here", async () => {
  window.history.replaceState(null, "", `/empresa/bandeja?pendiente=question:${uuid(6)}`);
  await show(false);
  expect(opened()).toBeNull();
  expect(window.location.search).toBe("");
});

it("lets this person choose the width of the list: dragging, with the arrows, and back with a double click", async () => {
  vi.stubGlobal("PointerEvent", MouseEvent); // jsdom has no position in its own
  await show();
  const border = () => screen.getByRole("separator", { name: "Ancho de la lista" }), list = () => screen.getByRole("region", { name: "Pendientes" });
  expect(border()).toHaveAttribute("aria-valuenow", "392");
  fireEvent.pointerDown(border(), { button: 0, clientX: 700, pointerId: 1 });
  fireEvent.pointerMove(border(), { clientX: 780, pointerId: 1 });
  expect(list().style.flexBasis).toBe("472px");
  // It is chosen when it is let go, and it has a limit on each side.
  expect(border()).toHaveAttribute("aria-valuenow", "392");
  fireEvent.pointerUp(border(), { clientX: 780, pointerId: 1 });
  expect(border()).toHaveAttribute("aria-valuenow", "472");
  fireEvent.keyDown(border(), { code: "ArrowRight" });
  expect(border()).toHaveAttribute("aria-valuenow", "488");
  fireEvent.keyDown(border(), { code: "End" });
  fireEvent.keyDown(border(), { code: "ArrowRight" });
  expect(border()).toHaveAttribute("aria-valuenow", "640");
  cleanup();
  await show();
  expect(border()).toHaveAttribute("aria-valuenow", "640");
  fireEvent.doubleClick(border());
  expect(border()).toHaveAttribute("aria-valuenow", "392");
  expect(list().style.flexBasis).toBe("392px");
});

it("counts what it could not read, with the rest or alone, and never says that everything is done", async () => {
  load.mockResolvedValue({ ok: true, data: inboxOf(three, { unreadable_items: 1 }) });
  await show();
  const list = screen.getByRole("region", { name: "Pendientes" });
  expect(list).toHaveTextContent("Falta 1 asunto en esta lista: no pudimos leerlo. Búscalo en el tablero de su vacante.");
  expect(within(list).getByRole("button", { name: "Laura pregunta por Ana" })).toBeInTheDocument();
  cleanup();
  load.mockResolvedValue({ ok: true, data: inboxOf([], { unreadable_items: 2 }) });
  await show();
  expect(screen.getByRole("region", { name: "Pendientes" })).toHaveTextContent("Faltan 2 asuntos en esta lista: no pudimos leerlos. Búscalos en el tablero de su vacante.");
  expect(document.querySelector('[data-slot="empty"]')).toBeNull();
  cleanup();
  load.mockResolvedValue({ ok: true, data: inboxOf([]) });
  await show();
  expect(document.querySelector('[data-slot="empty"]')).not.toBeNull(); expect(screen.queryByText(/^Faltan? /)).toBeNull();
});

it("opens what a notice leads to: something that has just come, or that is in another view", async () => {
  await show();
  const late = entry(5, "Diego Salinas"), waits = entry(6, "Eva Ruiz");
  load.mockImplementation(async ({ view }: { view: string }) => ({ ok: true, data: inboxOf(view === "todo" ? [...three, late] : view === "waiting" ? [waits] : []) }));
  await act(async () => { window.history.pushState(null, "", `/empresa/bandeja?pendiente=${encodeURIComponent(late.id)}`); });
  await waitFor(() => expect(opened()).toHaveTextContent(late.id));
  expect(window.location.search).not.toContain("vista");
  await act(async () => { window.history.pushState(null, "", `/empresa/bandeja?pendiente=${encodeURIComponent(waits.id)}`); });
  await waitFor(() => expect(opened()).toHaveTextContent(waits.id));
  expect(window.location.search).toContain("vista=waiting");
});

it("says that it is no longer there, and then opens the first one", async () => {
  await show();
  await act(async () => { window.history.pushState(null, "", `/empresa/bandeja?pendiente=${encodeURIComponent(entry(7, "x").id)}`); });
  await waitFor(() => expect(screen.getByText("Ese pendiente ya no está en tu bandeja")).toBeVisible());
  expect(opened()).toHaveTextContent(three[0].id);
});
