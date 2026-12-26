// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { candidate, inboxItem, inboxOf } from "../testing";
import type { InboxItem } from "../model";

const load = vi.hoisted(() => vi.fn()), snooze = vi.hoisted(() => vi.fn()), bring = vi.hoisted(() => vi.fn()), notify = vi.hoisted(() => vi.fn());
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

beforeEach(() => { window.history.replaceState(null, "", "/empresa/bandeja"); load.mockResolvedValue({ ok: true, data: inboxOf(three) }); snooze.mockResolvedValue({ ok: true, data: null }); bring.mockResolvedValue({ ok: true, data: null }); });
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

it("keeps the late ones under their own name", async () => {
  await show();
  expect(screen.getAllByRole("heading", { level: 2 }).map(heading => heading.textContent)).toEqual(["Lo más reciente", "Se están atrasando"]);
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
  expect(load).toHaveBeenLastCalledWith({ view: "waiting", client: null, cursor: null });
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
