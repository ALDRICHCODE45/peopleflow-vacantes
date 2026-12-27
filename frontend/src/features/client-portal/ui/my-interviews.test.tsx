// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { answered, interview } from "@/features/interview-guest/testing";
import { mineListSchema, type Mine } from "../interviews";
import { group, me, submission } from "../testing";
import { MyInterviewsHome } from "./my-interviews";
import { PortalApp } from "./portal-app";

const MARIANA = "11111111-1111-4111-8111-111111111111", JORGE = "33333333-3333-4333-8333-333333333333", BATCH = "44444444-4444-4444-8444-444444444444";
const mine = (n = 1, changes: Partial<Mine> = {}): Mine => ({ ...interview({ guest: { kind: "contact", name: "Laura Méndez" }, candidate: "Mariana Torres Vega", others: [] }), id: `00000000-0000-4000-8000-00000000000${n}`, submission_id: MARIANA, batch_id: BATCH, ...changes });
const answers = vi.fn<(path: string, init: RequestInit) => Response | Promise<Response>>();
let stored: Mine[];

beforeEach(() => {
  stored = [mine()];
  answers.mockReset();
  window.history.replaceState(null, "", "/portal/envios/x");
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
  Element.prototype.scrollTo = vi.fn() as never;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const path = url.replace("/portal/api/", "");
    if (init.method === "POST") return answers(path, init);
    if (path === "interviews") return Response.json({ items: stored });
    return Response.json(submission({ id: path.split("/")[1] }));
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const home = () => render(<MyInterviewsHome initial={stored} />);
const press = (name: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
const sent = () => JSON.parse(String(answers.mock.calls.at(-1)![1].body));

it("confirms in one tap, and says it", async () => {
  answers.mockResolvedValue(Response.json(mine(1, answered("confirmed"))));
  home();
  expect(screen.getByRole("heading", { name: "Tu entrevista" })).toBeInTheDocument();
  expect(screen.getByText("Jueves 7 de enero, 10:30")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Mariana Torres Vega/ })).toHaveAttribute("href", `/portal/envios/${BATCH}?c=${MARIANA}`);
  await press("Confirmo");
  expect(answers.mock.calls[0][0]).toBe(`interviews/${mine().id}/confirm`);
  expect(sent()).toEqual({ sequence: 1 });
  expect(screen.getByText("Confirmaste")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Confirmo" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Entrar a la videollamada" })).toBeNull();
});

it("says no without choosing anything, and can say yes after all", async () => {
  answers.mockResolvedValueOnce(Response.json(mine(1, answered("declined"))));
  home();
  await press("No puedo");
  const sheet = await screen.findByRole("dialog", { name: "¿Cuándo te queda mejor?" });
  await act(async () => { fireEvent.click(within(sheet).getByRole("button", { name: "Avisarle a Daniela" })); });
  expect(sent()).toEqual({ sequence: 1, days: [], part: null, note: null, leaves_process: false });
  expect(await screen.findByText("Avisaste que no puedes")).toBeInTheDocument();
  answers.mockResolvedValueOnce(Response.json(mine(1, answered("confirmed"))));
  await act(async () => { fireEvent.click(screen.getByText("Al final sí puedo")); });
  expect(await screen.findByText("Confirmaste")).toBeInTheDocument();
});

it("does not confirm an hour that moved: it shows the new one", async () => {
  answers.mockResolvedValue(Response.json({ code: "interview_changed" }, { status: 409 }));
  home();
  stored = [mine(1, { sequence: 2, starts_at: "2027-01-08T15:00:00Z" })];
  await press("Confirmo");
  expect(await screen.findByText("Viernes 8 de enero, 9:00")).toBeInTheDocument();
  expect(screen.getByText("Cambió hace un momento. Esta es la nueva.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Confirmo" })).toBeEnabled();
});

it("keeps the question when the answer does not arrive", async () => {
  answers.mockRejectedValue(new TypeError("offline"));
  home();
  await press("Confirmo");
  expect(screen.getByRole("alert")).toHaveTextContent("No hay conexión y tu respuesta no se envió.");
  expect(screen.getByRole("button", { name: "Confirmo" })).toBeEnabled();
});

it("offers to enter only when it is about to start, and disappears when it is cancelled", async () => {
  stored = [mine(1, { ...answered("confirmed"), now: "2027-01-07T16:00:00Z" })];
  home();
  expect(screen.getByRole("button", { name: "Entrar a la videollamada" })).toHaveAttribute("href", "https://meet.example/renata");
  stored = [];
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Tu entrevista" })).toBeNull());
});

it("gives a card to what asks for something and a line to the rest", async () => {
  stored = [1, 2, 3, 4, 5].map(n => mine(n, { candidate: `Persona ${n}`, ...(n === 4 ? {} : answered("confirmed")) }));
  home();
  expect(screen.getByRole("heading", { name: "Tus entrevistas" })).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "Confirmo" })).toHaveLength(1);
  expect(screen.getByRole("link", { name: /Persona 4/ })).toBeInTheDocument();
  expect(screen.queryByText("Persona 3")).toBeNull();
  await press(/Persona 1.*Confirmada/);
  expect(screen.getByText("Ya no puedo")).toBeInTheDocument();
  await press("Ver las 5");
  expect(screen.getByText("Persona 5")).toBeInTheDocument();
});

it("goes over the group, opens their profile and is there too", async () => {
  const items = [submission({ id: MARIANA }), submission({ id: JORGE, candidate_name: "Jorge Luis Castañeda Ruiz" })];
  render(<PortalApp initial={group(items)} me={me} start={{ page: "group" }} interviews={stored} />);
  const block = screen.getByRole("region", { name: "Tus entrevistas" });
  await act(async () => { fireEvent.click(within(block).getByRole("button", { name: /Mariana Torres Vega/ })); });
  const profile = await screen.findByRole("region", { name: "Tu entrevista con Mariana" });
  expect(within(profile).getByRole("button", { name: "Confirmo" })).toBeEnabled();
  expect(screen.queryByText(/¿Quieres hablar con/)).toBeNull();
});

it("leaves out what it cannot read, and keeps the rest", () => {
  expect(mineListSchema.parse({ items: [mine(1), { ...mine(2), state: "unheard" }] }).items.map(item => item.id)).toEqual([mine(1).id]);
});
