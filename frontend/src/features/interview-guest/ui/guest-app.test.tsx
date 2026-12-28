import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Interview, Wish } from "../model";
import { answered, interview, outsider } from "../testing";
import { GuestApp } from "./guest-app";

const calls = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => { calls.mockReset(); vi.stubGlobal("fetch", calls); window.history.replaceState(null, "", "/entrevista?enlace=L1&respuesta=si"); });
afterEach(() => vi.unstubAllGlobals());

const show = (initial: Interview, wish: Wish = null) => render(<GuestApp link="L1" initial={initial} wish={wish} />);
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const body = (index = 0) => JSON.parse(String(calls.mock.calls[index][1].body));

it("asks one thing and confirms with one tap", async () => {
  calls.mockResolvedValue(Response.json(interview(answered("confirmed"))));
  show(interview(), "si");
  expect(title()).toBe("Renata, ¿puedes el jueves a las 10:30?");
  expect(calls).not.toHaveBeenCalled();
  expect(screen.getByRole("link", { name: "meet.example/renata" })).toHaveAttribute("href", "https://meet.example/renata");
  press("Confirmo");
  await waitFor(() => expect(title()).toBe("Renata, te esperan el jueves"));
  expect([calls.mock.calls[0][0], calls.mock.calls[0][1].method, body()]).toEqual(["/entrevista/api/L1/confirm", "POST", { sequence: 1 }]);
  expect(screen.getByText("Daniela ya sabe que vas. Te lo recordamos un día antes y media hora antes.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Agregar a mi calendario" })).toHaveAttribute("href", "/entrevista/api/L1/calendar");
  // The focus moves right after the title is painted.
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
  // A reload shows the answer instead of asking again.
  expect(window.location.search).toBe("?enlace=L1");
});

it("lets somebody say no without choosing anything", async () => {
  calls.mockResolvedValue(Response.json(interview(answered("declined"))));
  show(interview(), "no");
  expect(title()).toBe("¿Cuándo te queda mejor?");
  press("Avisarle a Daniela");
  await waitFor(() => expect(title()).toBe("Daniela ya sabe que no puedes"));
  expect(body()).toEqual({ sequence: 1, days: [], part: null, note: null, leaves_process: false });
});

it("sends the days, the part of the day and the note, and repeats what was said", async () => {
  calls.mockResolvedValue(Response.json(interview(answered("declined", { days: ["2027-01-08", "2027-01-11"], part: "morning", note: "Trabajo hasta las 6" }))));
  show(interview());
  press("No puedo");
  press("viernes 8 de enero"); press("lunes 11 de enero"); press("miércoles 6 de enero"); press("miércoles 6 de enero"); press("Tarde"); press("Mañana");
  fireEvent.change(screen.getByLabelText(/Algo más/), { target: { value: " Trabajo hasta las 6 " } });
  press("Avisarle a Daniela");
  await screen.findByText("Viernes 8 y lunes 11, por la mañana.");
  expect(body()).toEqual({ sequence: 1, days: ["2027-01-08", "2027-01-11"], part: "morning", note: "Trabajo hasta las 6", leaves_process: false });
  expect(screen.getByText("Trabajo hasta las 6")).toBeInTheDocument();
});

it("keeps what was typed when the answer does not arrive", async () => {
  calls.mockRejectedValue(new TypeError("offline"));
  show(interview(), "no");
  press("viernes 8 de enero");
  press("Avisarle a Daniela");
  expect(await screen.findByRole("alert")).toHaveTextContent("No hay conexión y tu respuesta no se envió.");
  expect(screen.getByRole("button", { name: "viernes 8 de enero" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Avisarle a Daniela" })).toBeEnabled();
});

it("lets the candidate, and only them, leave the process", async () => {
  const { unmount } = show(outsider(), "no");
  expect(screen.queryByRole("button", { name: /Ya no me interesa/ })).toBeNull();
  unmount();
  calls.mockResolvedValue(Response.json(interview(answered("declined", { leaves_process: true }))));
  show(interview(), "no");
  press(/Ya no me interesa/);
  expect(title()).toBe("¿Dejas el proceso de Coordinador de Logística?");
  expect(calls).not.toHaveBeenCalled();
  press("Sí, dejarlo");
  await screen.findByText(/También que ya no quieres seguir/);
  expect(body().leaves_process).toBe(true);
});

it("does not confirm an hour that moved: it shows the new one", async () => {
  calls.mockResolvedValueOnce(Response.json({ code: "interview_changed" }, { status: 409 })).mockResolvedValueOnce(Response.json(interview({ starts_at: "2027-01-08T15:00:00Z", sequence: 2 })));
  show(interview());
  press("Confirmo");
  await waitFor(() => expect(title()).toBe("Renata, ¿puedes el viernes a las 9:00?"));
  expect(screen.getByRole("status")).toHaveTextContent("Cambió mientras no estabas");
  expect(calls.mock.calls[1][0]).toBe("/entrevista/api/L1/now");
});

it("notices a cancellation when they come back to the tab", async () => {
  calls.mockResolvedValue(Response.json(interview({ ...answered("confirmed"), state: "cancelled", can_answer: false, place: null, message: null, others: [], cancel_message: "Se cubrió la vacante" })));
  show(interview(answered("confirmed")));
  expect(title()).toBe("Renata, te esperan el jueves");
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  await waitFor(() => expect(title()).toBe("Se canceló la entrevista"));
  expect(screen.getByText("Se cubrió la vacante")).toBeInTheDocument();
  expect(within(document.body).queryByRole("button", { name: /Confirmo|puedo/ })).toBeNull();
});

it("goes back one screen with the button of the phone", async () => {
  show(interview());
  press("No puedo");
  expect(title()).toBe("¿Cuándo te queda mejor?");
  await act(async () => { window.history.back(); await new Promise(resolve => window.addEventListener("popstate", resolve, { once: true })); });
  expect(title()).toBe("Renata, ¿puedes el jueves a las 10:30?");
});

it("offers to enter only when it is about to start", () => {
  const { unmount } = show(interview(answered("confirmed")));
  expect(screen.queryByRole("button", { name: "Entrar a la videollamada" })).toBeNull();
  unmount();
  show(interview({ can_answer: false, now: "2027-01-07T16:40:00Z" }));
  expect(title()).toBe("Renata, tu entrevista ya empezó");
  expect(screen.getByRole("button", { name: "Entrar a la videollamada" })).toHaveAttribute("href", "https://meet.example/renata");
});

it("never writes the full name of the candidate for somebody from outside", () => {
  show(outsider());
  expect(title()).toBe("Laura, ¿puedes el jueves a las 10:30?");
  expect(screen.getByText("Entrevista con Renata para Coordinador de Logística en Distribuidora Cerro Alto.")).toBeInTheDocument();
});
