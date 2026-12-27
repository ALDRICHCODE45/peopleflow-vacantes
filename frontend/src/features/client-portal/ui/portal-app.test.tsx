import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Submission } from "../model";
import { group, me, submission } from "../testing";
import { PortalApp } from "./portal-app";

/** The portal against a small server in memory: what is stored decides what is shown. */
const MARIANA = "11111111-1111-4111-8111-111111111111", JORGE = "33333333-3333-4333-8333-333333333333";
let stored: Submission[];
let fail: { code: string; status: number } | "offline" | null;
const bodies: { path: string; body: Record<string, unknown> }[] = [];

const answerWith = (id: string, over: Partial<Submission>) => { stored = stored.map(item => item.id === id ? { ...item, ...over } : item); };
beforeEach(() => {
  stored = [submission({ id: MARIANA }), submission({ id: JORGE, candidate_name: "Jorge Luis Castañeda Ruiz" })];
  fail = null;
  bodies.length = 0;
  window.history.replaceState(null, "", "/portal/envios/x");
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("PointerEvent", MouseEvent); // Base UI radios read it; jsdom has none
  Element.prototype.scrollTo = vi.fn() as never;
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const path = url.replace("/portal/api/", "");
    if (init.method !== "GET") {
      bodies.push({ path, body: JSON.parse(String(init.body)) as Record<string, unknown> });
      if (fail === "offline") throw new TypeError("Failed to fetch");
      if (fail) return Response.json({ code: fail.code }, { status: fail.status });
    }
    const [kind, id, action] = path.split("/");
    if (kind === "batches") return Response.json(group(stored));
    if (action === "answer") {
      const decision = bodies.at(-1)!.body.decision as "approved" | "rejected";
      answerWith(id, { status: decision, decided_by: "Laura Méndez", decided_by_me: true, can_change: true, decided_at: "2099-01-05T16:42:00Z", effective_at: "2099-01-05T16:52:00Z" });
    }
    return Response.json(stored.find(item => item.id === id));
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const draw = (over: Partial<typeof me> = {}) => render(<PortalApp initial={group(stored)} me={{ ...me, ...over }} start={{ page: "candidate", id: MARIANA }} />);
/** With the address that the server drew it from. */
const show = (over: Partial<typeof me> = {}) => { window.history.replaceState(null, "", `/portal/envios/x?c=${MARIANA}`); return draw(over); };
const button = (name: string | RegExp) => screen.findByRole("button", { name });

describe("answering", () => {
  it("says it is stored only once it is, offers the next person and keeps the reader's place", async () => {
    const user = userEvent.setup();
    show();
    await user.click(await button("Me interesa"));
    expect(await screen.findByText(/^Te interesa Mariana$/, { selector: "span:not([class*=sr-only])" })).toBeInTheDocument();
    expect(bodies).toEqual([{ path: `submissions/${MARIANA}/answer`, body: { decision: "approved" } }]);
    await waitFor(() => expect(screen.getByRole("button", { name: /Ver a Jorge Luis/ })).toHaveFocus());
    expect(screen.getByRole("button", { name: "Cambiar" })).toBeInTheDocument();
  });

  it("asks why before a rejection, and a failed one is retried with the same reason", async () => {
    const user = userEvent.setup();
    show();
    await user.click(await button("No avanzar"));
    const sheet = await screen.findByRole("dialog", { name: /Por qué no avanza Mariana/ });
    await user.click(within(sheet).getByRole("button", { name: "Enviar respuesta" }));
    expect(within(sheet).getByRole("alert")).toHaveTextContent("Elige un motivo para continuar");
    expect(bodies).toEqual([]);
    await user.click(within(sheet).getByRole("radio", { name: "El perfil no es lo que busco" }));
    await user.type(within(sheet).getByRole("textbox"), "Busco WMS");
    fail = "offline";
    await user.click(within(sheet).getByRole("button", { name: "Enviar respuesta" }));
    expect(await screen.findByText(/No hay conexión y tu respuesta no se envió/)).toBeInTheDocument();
    expect(screen.queryByText("Mariana no avanza")).toBeNull();
    fail = null;
    await user.click(await button("Reintentar"));
    await screen.findAllByText("Mariana no avanza");
    const wanted = { path: `submissions/${MARIANA}/answer`, body: { decision: "rejected", reason_code: "wrong_profile", comment: "Busco WMS" } };
    expect(bodies).toEqual([wanted, wanted]);
  });

  it("names who answered first, and the button does not look like writing to them", async () => {
    const user = userEvent.setup();
    show();
    const mine = await button("Me interesa");
    answerWith(MARIANA, { status: "rejected", decided_by: "Roberto Salas", decided_by_me: false, can_change: false, decided_at: "2099-01-05T16:42:00Z" });
    fail = { code: "already_decided", status: 409 };
    await user.click(mine);
    expect(await screen.findByText(/Roberto decidió no avanzar con Mariana/)).toHaveTextContent("Respondió un momento antes que tú");
    expect(screen.queryByRole("button", { name: "Cambiar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Preguntar" })).toBeInTheDocument();
  });

  it("explains that the recruiter took somebody back", async () => {
    const user = userEvent.setup();
    show();
    const mine = await button("Me interesa");
    answerWith(MARIANA, { status: "withdrawn", withdrawn_at: "2099-01-05T16:42:00Z", recruiter_note: null, checklist: [] });
    fail = { code: "submission_withdrawn", status: 409 };
    await user.click(mine);
    expect(await screen.findByRole("heading", { name: "Mariana ya no está disponible" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Me interesa" })).toBeNull();
  });

  it("changing costs nothing until another answer is chosen", async () => {
    const user = userEvent.setup();
    show();
    await user.click(await button("Me interesa"));
    await user.click(await button("Cambiar"));
    await user.click(await button("Dejarla así"));
    expect(await button("Cambiar")).toBeInTheDocument();
    expect(bodies).toHaveLength(1);
  });

  it("lets someone who only looks ask, never answer", async () => {
    show({ can_decide: false });
    expect(await screen.findByText(/La respuesta la da otra persona de tu equipo/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Me interesa" })).toBeNull();
  });
});

describe("asking", () => {
  it("keeps the question when it could not be sent", async () => {
    const user = userEvent.setup();
    show();
    await user.click(await button(/Preguntarle a Daniela/));
    const sheet = await screen.findByRole("dialog", { name: "Pregúntale a Daniela" });
    await user.click(within(sheet).getByRole("button", { name: "¿Puede viajar?" }));
    fail = "offline";
    await user.click(within(sheet).getByRole("button", { name: "Enviar pregunta" }));
    expect(await within(sheet).findByRole("alert")).toHaveTextContent("tu pregunta no se envió");
    expect(within(sheet).getByRole("textbox", { name: "Tu pregunta" })).toHaveValue("¿Puede viajar?");
  });

  it("says in the group about whom the recruiter wrote, until the client writes back", () => {
    const from = (author_kind: "recruiter" | "client_contact", author_name: string) => ({ author_kind, author_name, mine: author_kind !== "recruiter", body: "…", created_at: "2099-01-05T16:42:00Z" });
    const text = (messages: Submission["messages"]) => {
      stored = [submission({ id: MARIANA, messages }), submission({ id: JORGE, candidate_name: "Jorge Luis Castañeda Ruiz" })];
      const view = render(<PortalApp initial={group(stored)} me={me} start={{ page: "group" }} />);
      const rows = within(view.container).getAllByRole("button").map(row => row.textContent);
      view.unmount();
      return rows;
    };
    const question = from("client_contact", "Laura Méndez"), reply = from("recruiter", "Pablo Ibarra");
    expect(text([question, reply]).filter(row => row?.includes("Pablo te respondió"))).toEqual([expect.stringContaining("Mariana")]);
    expect(text([reply]).filter(row => row?.includes("Pablo te escribió"))).toHaveLength(1);
    expect(text([question, reply, question]).some(row => /respondió|escribió/.test(row ?? ""))).toBe(false);
  });
});

describe("moving around", () => {
  it("puts the person in the address, and the phone's back button returns to the group", async () => {
    const user = userEvent.setup();
    render(<PortalApp initial={group(stored)} me={me} start={{ page: "group" }} />);
    await user.click(await button("Empezar con Mariana"));
    expect(window.location.search).toBe(`?c=${MARIANA}`);
    expect(screen.getByRole("heading", { level: 1, name: "Mariana Torres Vega" })).toHaveFocus();
    act(() => window.history.back());
    await waitFor(() => expect(window.location.search).toBe(""));
    await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: "Mariana Torres Vega" })).toBeNull());
  });
});

it("shows the place of the address when somebody went back before the page was listening", async () => {
  // Drawn by the server with a candidate open; by the time it listens, the address is the group's.
  draw();
  await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: /2 candidatos para/ })).toHaveFocus());
});
