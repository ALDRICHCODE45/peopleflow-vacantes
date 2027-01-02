// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { afterEach, expect, it, vi } from "vitest";
import { told } from "@/components/feedback/testing";
import type { Answerer } from "../model";

const { load, choose } = vi.hoisted(() => ({ load: vi.fn(), choose: vi.fn() }));
vi.mock("../actions", () => ({ loadAnswererAction: load, chooseAnswererAction: choose }));
vi.mock("@/components/feedback/notify", () => import("@/components/feedback/testing"));
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  type Value = { value: string; change: (value: string) => void; disabled?: boolean };
  const Context = React.createContext<Value>({ value: "", change: () => {} });
  return {
    Select: ({ value, onValueChange, disabled, children }: { value: string; onValueChange: Value["change"]; disabled?: boolean; children: React.ReactNode }) => <Context.Provider value={{ value, change: onValueChange, disabled }}>{children}</Context.Provider>,
    SelectTrigger: ({ children, ...props }: React.ComponentProps<"button">) => { const { disabled } = React.useContext(Context); return <button role="combobox" aria-expanded="true" aria-controls="options" disabled={disabled} {...props}>{children}</button>; },
    SelectValue: ({ children }: { children: (value: string) => string }) => { const { value } = React.useContext(Context); return children(value); },
    SelectContent: ({ children }: { children: React.ReactNode }) => <div role="listbox" id="options">{children}</div>,
    SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => { const context = React.useContext(Context); return <button role="option" aria-selected={context.value === value} onClick={() => context.change(value)}>{children}</button>; },
  };
});
import { AnswererCard } from "./answerer-card";

const olga = { id: "o", full_name: "Olga Duarte" }, carlos = { id: "c", full_name: "Carlos Ruiz" };
const data = (over: Partial<Answerer> = {}) => ({ ok: true, data: { version: 3, approver: null, can_answer: false, suggested: null, options: [{ ...carlos, role: "recruiter" }, { ...olga, role: "owner" }], ...over } });
const show = async (readOnly = false) => { await act(async () => { render(<AnswererCard vacancyId="v" readOnly={readOnly} />); }); };
const pick = async (name: RegExp) => { await userEvent.click(await screen.findByRole("option", { name })); };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

it("says that the owners answer when nobody is chosen, and keeps who is", async () => {
  load.mockResolvedValue(data()); choose.mockResolvedValue(data({ version: 4, approver: carlos, can_answer: true }));
  await show();
  expect(screen.getByRole("combobox")).toHaveTextContent("Los dueños");
  await pick(/Carlos Ruiz/);
  expect(choose).toHaveBeenCalledExactlyOnceWith("v", 3, "c");
  expect(screen.getByRole("combobox")).toHaveTextContent("Carlos Ruiz");
  expect(told.success).toHaveBeenCalledWith(expect.objectContaining({ title: "Carlos Ruiz da el visto bueno" }));
  await pick(/Los dueños/);
  expect(choose).toHaveBeenLastCalledWith("v", 4, null);
});

it("offers who it was the last time in one press", async () => {
  load.mockResolvedValue(data({ suggested: olga })); choose.mockResolvedValue(data({ approver: olga, can_answer: true }));
  await show();
  await userEvent.click(screen.getByRole("button", { name: "Elegir otra vez" }));
  expect(choose).toHaveBeenCalledWith("v", 3, "o");
});

it("says who is no longer there, and who answers meanwhile", async () => {
  load.mockResolvedValue(data({ approver: { id: "x", full_name: "Ana Paz" } }));
  await show();
  expect(screen.getByText("Ana Paz ya no puede contestar. Mientras eliges a alguien, contestan los dueños.")).toBeVisible();
  expect(screen.getByRole("combobox")).toHaveTextContent("Ana Paz");
});

it("reads it again when somebody changed it before, and stays as it was when it fails", async () => {
  load.mockResolvedValueOnce(data()).mockResolvedValue(data({ version: 8, approver: olga, can_answer: true }));
  choose.mockResolvedValueOnce({ ok: false, code: "process_settings_changed", reference: {} }).mockRejectedValue(new Error("offline"));
  await show();
  await pick(/Carlos Ruiz/);
  expect(told.warning).toHaveBeenCalled();
  // It is read again: one trip later it says who it is now.
  await vi.waitFor(() => expect(screen.getByRole("combobox")).toHaveTextContent("Olga Duarte"));
  await pick(/Carlos Ruiz/);
  expect(told.error).toHaveBeenCalled();
  expect(screen.getByRole("combobox")).toHaveTextContent("Olga Duarte");
});

it("only shows it in a finished vacancy, and lets try again", async () => {
  load.mockResolvedValueOnce({ ok: false, code: "uncertain", reference: {} }).mockResolvedValue(data({ suggested: olga }));
  await show(true);
  await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(await screen.findByRole("combobox")).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Elegir otra vez" })).toBeNull();
});
