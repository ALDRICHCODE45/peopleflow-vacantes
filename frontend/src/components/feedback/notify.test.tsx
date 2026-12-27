import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { connectToastHost, dismissActionResult, dismissStaleResults, DURATION_MS, ERROR_DURATION_MS, NAVIGATION_GRACE_MS, notifyActionResult, toasts } from "./notify";

const add = vi.spyOn(toasts, "add"), close = vi.spyOn(toasts, "close");
const last = () => add.mock.lastCall![0];
let leave = () => {};
beforeEach(() => { leave = connectToastHost(); });
// What was given is module state: forget every key between tests.
afterEach(() => { dismissStaleResults(Infinity); leave(); vi.clearAllMocks(); vi.useRealTimers(); });

it.each([["success", 6_000], ["warning", 6_000], ["info", 6_000], ["error", 12_000]] as const)("gives a %s %i ms, never for ever", (type, timeout) => {
  notifyActionResult({ key: "a", type, title: "Resultado", description: "Descripción", person: "Renata Íñiguez" });
  expect(last()).toMatchObject({ id: "a", type, title: "Resultado", description: "Descripción", timeout, data: { person: "Renata Íñiguez" } });
  expect([DURATION_MS, ERROR_DURATION_MS]).toEqual([6_000, 12_000]);
});

it("changes the notice of the same key and forgets what the last one had", () => {
  notifyActionResult({ key: "a", type: "error", title: "No se guardó", description: "Vuelve a intentar.", reference: { status: 500 }, person: "Ana", action: { title: "Reintentar", onClick: vi.fn() } });
  notifyActionResult({ key: "a", type: "success", title: "Guardado" });
  expect(close).not.toHaveBeenCalled();
  // The manager merges over the notice that is there: what is not said has to be said empty.
  expect(Object.keys(last())).toEqual(expect.arrayContaining(["description", "timeout", "data"]));
  expect(last()).toMatchObject({ id: "a", description: undefined, timeout: 6_000, data: { action: undefined, person: undefined, reference: undefined } });
});

it("dismisses only the notice it is asked for, once", () => {
  notifyActionResult({ key: "a", type: "error", title: "A" });
  notifyActionResult({ key: "b", type: "error", title: "B" });
  dismissActionResult("a"); dismissActionResult("a"); dismissActionResult("unknown");
  expect(close).toHaveBeenCalledExactlyOnceWith("a");
});

it("on navigation dismisses only what is older than the grace window", () => {
  vi.useFakeTimers();
  notifyActionResult({ key: "stale", type: "error", title: "La vacante está publicada" });
  vi.setSystemTime(Date.now() + NAVIGATION_GRACE_MS + 1);
  notifyActionResult({ key: "fresh", type: "success", title: "Cuenta de candidato creada" });
  dismissStaleResults();
  expect(close).toHaveBeenCalledExactlyOnceWith("stale");
});

it("keeps what is given before the host is there, except what was dismissed", () => {
  leave();
  notifyActionResult({ key: "a", type: "success", title: "Uno" });
  notifyActionResult({ key: "a", type: "success", title: "Dos" });
  notifyActionResult({ key: "b", type: "success", title: "Quitado" });
  dismissActionResult("b");
  expect(add).not.toHaveBeenCalled();
  leave = connectToastHost();
  expect(add.mock.calls.map(([notice]) => notice.title)).toEqual(["Dos"]);
});

it.each([
  [{ status: 500, code: "internal_error", at: "2026-10-06T17:58:46" }, "HTTP 500 · internal_error · 17:58:46"],
  [{ code: "conflict" }, "conflict"], [{ status: 401 }, "HTTP 401"], [{ code: "conflict", at: "invalid" }, "conflict"], [{ at: "2026-10-06T17:58:46" }, undefined], [{}, undefined],
] as const)("says the reference of an error with what it has: %j", (reference, line) => {
  notifyActionResult({ key: "a", type: "error", title: "Error", reference });
  expect(last().data?.reference).toBe(line);
});
it.each(["success", "warning", "info"] as const)("never says a reference in %s", type => {
  notifyActionResult({ key: "a", type, title: "Listo", reference: { status: 500, code: "internal_error" } });
  expect(last().data?.reference).toBeUndefined();
});
