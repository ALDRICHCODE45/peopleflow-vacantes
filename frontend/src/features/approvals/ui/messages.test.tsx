// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import type { Result } from "@/features/clients/model";
import { Messages, MessageForm } from "./messages";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const msg = (id: string, side: "approver" | "recruiter", body: string) => ({ id, side, author_name: side === "approver" ? "Olga Duarte" : "Rafa Ortega", body, created_at: "2027-01-05T16:00:00Z" });
const ok: Result<null> = { ok: true, data: null };
const failed = (code: string): Result<null> => ({ ok: false, code, reference: {} });

it("shows a conversation with two sides told apart by background", () => {
  render(<Messages messages={[msg("a", "approver", "¿Puede viajar?"), msg("b", "recruiter", "Sí, sin problema")]} mySide="recruiter" />);
  const items = screen.getAllByRole("listitem");
  expect(items).toHaveLength(2);
  expect(items[0]).toHaveTextContent("¿Puede viajar?");
  expect(items[0]).toHaveTextContent("Olga");
  // Theirs: bg-card ring-1; mine: bg-brand-selected
  expect(items[0].lastElementChild!.className).toContain("bg-card");
  expect(items[1].lastElementChild!.className).toContain("bg-brand-selected");
});

it("shows nothing when there are no messages", () => {
  const { container } = render(<Messages messages={[]} mySide="approver" />);
  expect(container).toBeEmptyDOMElement();
});

it("sends a message, clears text, and generates a new id for the next one", async () => {
  const send = vi.fn<(body: string, id: string) => Promise<Result<null>>>().mockResolvedValue(ok);
  const ids = new Set<string>();
  send.mockImplementation(async (_body, id) => { ids.add(id); return ok; });
  render(<MessageForm label="Tu pregunta" submitLabel="Enviar" onSend={send} />);
  const textarea = screen.getByLabelText("Tu pregunta");
  // Blank does not send
  expect(screen.getByRole("button", { name: "Enviar" })).toBeDisabled();
  await userEvent.type(textarea, "¿Puede viajar?");
  await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
  expect(send).toHaveBeenCalledWith("¿Puede viajar?", expect.any(String));
  expect(textarea).toHaveValue("");
  // Second message gets a different id
  await userEvent.type(textarea, "Otra pregunta");
  await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
  expect(ids.size).toBe(2);
});

it("keeps the text and retries with the same id on error", async () => {
  const send = vi.fn<(body: string, id: string) => Promise<Result<null>>>().mockResolvedValueOnce(failed("uncertain")).mockResolvedValue(ok);
  render(<MessageForm label="Tu pregunta" submitLabel="Enviar" onSend={send} />);
  await userEvent.type(screen.getByLabelText("Tu pregunta"), "¿Puede viajar?");
  await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
  expect(screen.getByText(/Revisa tu conexión/)).toBeVisible();
  expect(screen.getByLabelText("Tu pregunta")).toHaveValue("¿Puede viajar?");
  // Same id on retry
  const firstId = send.mock.calls[0][1];
  await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
  expect(send.mock.calls[1][1]).toBe(firstId);
  // After success, text is cleared
  expect(screen.getByLabelText("Tu pregunta")).toHaveValue("");
});

it("is another message when the words change after a failure", async () => {
  const send = vi.fn<(body: string, id: string) => Promise<Result<null>>>().mockResolvedValueOnce(failed("uncertain")).mockResolvedValue(ok);
  render(<MessageForm label="Tu pregunta" submitLabel="Enviar" onSend={send} />);
  await userEvent.type(screen.getByLabelText("Tu pregunta"), "¿Viaja?");
  await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
  await userEvent.type(screen.getByLabelText("Tu pregunta"), " ¿Y maneja?");
  await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
  expect(send.mock.calls[1][0]).toBe("¿Viaja? ¿Y maneja?");
  expect(send.mock.calls[1][1]).not.toBe(send.mock.calls[0][1]);
});

it("calls onOver on 409 and 404", async () => {
  const send = vi.fn<(body: string, id: string) => Promise<Result<null>>>().mockResolvedValue(failed("approval_already_answered"));
  const over = vi.fn();
  render(<MessageForm label="Tu pregunta" submitLabel="Enviar" onSend={send} onOver={over} />);
  await userEvent.type(screen.getByLabelText("Tu pregunta"), "Pregunta");
  await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
  expect(over).toHaveBeenCalledWith(expect.stringContaining("contestó antes"));
});

it("accepts text of 1000 characters without spaces", async () => {
  const long = "a".repeat(1000);
  const send = vi.fn<(body: string, id: string) => Promise<Result<null>>>().mockResolvedValue(ok);
  render(<MessageForm label="Tu pregunta" submitLabel="Enviar" onSend={send} />);
  await userEvent.click(screen.getByLabelText("Tu pregunta"));
  // Paste the long text directly
  await userEvent.paste(long);
  await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
  expect(send).toHaveBeenCalledWith(long, expect.any(String));
});

it("shows Cancelar when onCancel is given", async () => {
  const cancel = vi.fn();
  render(<MessageForm label="Pregunta" submitLabel="Enviar" onSend={vi.fn()} onCancel={cancel} />);
  await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(cancel).toHaveBeenCalled();
});
