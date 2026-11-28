import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { sileo, type SileoOptions } from "sileo";
import { dismissActionResult, dismissStaleResults, ERROR_DURATION_MS, NAVIGATION_GRACE_MS, notifyActionResult } from "./notify";

// Sileo returns the id it was given (`merged.id ?? "sileo-default"`); the mock mirrors that contract.
const echo = vi.hoisted(() => (options: { id?: string }) => options.id ?? "sileo-default");
vi.mock("sileo", () => ({ sileo: {
  success: vi.fn(echo), error: vi.fn(echo), warning: vi.fn(echo), info: vi.fn(echo), dismiss: vi.fn(),
} }));
const idOf = (type: "success" | "error" | "warning" | "info", call = 0) =>
  (vi.mocked(sileo[type]).mock.calls[call][0] as SileoOptions & { id?: string }).id;
// The key → toast map is module state: forget every key between tests.
afterEach(() => { dismissStaleResults(Infinity); cleanup(); vi.clearAllMocks(); vi.useRealTimers(); });
it.each(["success", "error", "warning", "info"] as const)("emits %s with a hidden own icon; only errors last longer, never forever", type => {
  notifyActionResult({ key: `type-${type}`, type, title: "Resultado", description: "Descripción" });
  expect(sileo[type]).toHaveBeenCalledTimes(1);
  const options = vi.mocked(sileo[type]).mock.calls[0][0];
  expect(options).toMatchObject({ title: "Resultado", description: "Descripción" });
  // User (L1): an error toast stayed for more than 10 minutes. Errors get a long but finite life; the rest inherit
  // the 6 s AppToaster default.
  if (type === "error") { expect(options).toHaveProperty("duration", ERROR_DURATION_MS); expect(ERROR_DURATION_MS).toBe(12000); }
  else expect(options).not.toHaveProperty("duration");
  expect(options).not.toHaveProperty("fill");
  expect(options).not.toHaveProperty("position");
  const { container } = render(options.icon as ReactNode);
  expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
});
it("gives every toast its own id derived from its key, so different keys coexist", () => {
  notifyActionResult({key:"replace", type:"success", title:"Uno"});
  notifyActionResult({key:"other", type:"info", title:"Otro"});
  const [replace, other] = [idOf("success"), idOf("info")];
  // Without an id every toast shared Sileo's «sileo-default» slot and replaced (or dismissed) any other key's toast.
  expect(replace).toMatch(/^replace#/);
  expect(other).toMatch(/^other#/);
  expect(replace).not.toBe(other);
  expect(sileo.dismiss).not.toHaveBeenCalled();
});
it("replaces only the matching key and allows explicit dismissal", () => {
  notifyActionResult({key:"replace", type:"success", title:"Uno"});
  notifyActionResult({key:"other", type:"info", title:"Otro"});
  notifyActionResult({key:"replace", type:"error", title:"Dos"});
  expect(sileo.dismiss).toHaveBeenCalledExactlyOnceWith(idOf("success"));
  // A re-emission never reuses the dismissed id: Sileo removes a dismissed id 600 ms later, which would drop the new toast.
  expect(idOf("error")).toMatch(/^replace#/);
  expect(idOf("error")).not.toBe(idOf("success"));
  dismissActionResult("replace");
  expect(sileo.dismiss).toHaveBeenLastCalledWith(idOf("error"));
  dismissActionResult("replace");
  dismissActionResult("unknown");
  expect(sileo.dismiss).toHaveBeenCalledTimes(2);
  expect(sileo.dismiss).not.toHaveBeenCalledWith(idOf("info"));
});
it("dismissing one key never dismisses another key's toast", () => {
  notifyActionResult({key:"key-a", type:"error", title:"A"});
  notifyActionResult({key:"key-b", type:"error", title:"B"});
  dismissActionResult("key-a");
  expect(sileo.dismiss).toHaveBeenCalledExactlyOnceWith(idOf("error", 0));
  expect(sileo.dismiss).not.toHaveBeenCalledWith(idOf("error", 1));
});
it("offers «Cerrar» in Sileo's only button slot when the caller has no shortcut of its own", () => {
  notifyActionResult({key:"close", type:"error", title:"Error"});
  const button = vi.mocked(sileo.error).mock.calls[0][0].button!;
  expect(button.title).toBe("Cerrar");
  button.onClick();
  expect(sileo.dismiss).toHaveBeenCalledExactlyOnceWith(idOf("error"));
  dismissActionResult("close");
  expect(sileo.dismiss).toHaveBeenCalledTimes(1);
});
it("on navigation dismisses only toasts older than the grace window, so a result announced with its own navigation survives", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-28T12:00:00Z"));
  notifyActionResult({key:"stale", type:"error", title:"La vacante está publicada"});
  vi.setSystemTime(Date.now() + NAVIGATION_GRACE_MS + 1);
  notifyActionResult({key:"fresh", type:"success", title:"Cuenta de candidato creada"});
  dismissStaleResults();
  expect(sileo.dismiss).toHaveBeenCalledExactlyOnceWith(idOf("error"));
  dismissStaleResults();
  expect(sileo.dismiss).toHaveBeenCalledTimes(1);
  dismissActionResult("stale");
  expect(sileo.dismiss).toHaveBeenCalledTimes(1);
  vi.setSystemTime(Date.now() + NAVIGATION_GRACE_MS + 1);
  dismissStaleResults();
  expect(sileo.dismiss).toHaveBeenLastCalledWith(idOf("success"));
});
it("appends only HTTP, code and local h23 time to an error description", () => {
  notifyActionResult({key:"reference",type:"error",title:"Error",description:"Tus cambios siguen aquí.",reference:{status:500,code:"internal_error",at:"2026-10-06T17:58:46"}});
  render(vi.mocked(sileo.error).mock.calls[0][0].description as ReactNode);
  expect(screen.getByText("Tus cambios siguen aquí.")).toBeInTheDocument();
  expect(screen.getByText("HTTP 500 · internal_error · 17:58:46")).toHaveClass("text-muted-foreground");
});
it.each([
  [{code:"conflict"}, "conflict"],
  [{status:401}, "HTTP 401"],
  [{at:"invalid"}, ""],
  [{}, ""],
] as const)("omits missing or invalid reference parts: %j", (reference, expected) => {
  notifyActionResult({key:"parts",type:"error",title:"Error",reference});
  const {container} = render(<>{vi.mocked(sileo.error).mock.calls[0][0].description as ReactNode}</>);
  expect(container.textContent).toBe(expected);
});
it.each(["success", "warning", "info"] as const)("never includes references in %s", type => {
  notifyActionResult({key:"no-ref",type,title:"Resultado",description:"Listo",reference:{status:500,code:"internal_error"}});
  expect(vi.mocked(sileo[type]).mock.calls[0][0].description).toBe("Listo");
});
it("maps an optional real callback to the toast shortcut", () => {
  const action = {title:"Reintentar",onClick:vi.fn()};
  notifyActionResult({key:"action",type:"error",title:"Error",action});
  expect(vi.mocked(sileo.error).mock.calls[0][0].button).toEqual(action);
});
