import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { clock } from "../dates";
import type { Batch } from "../model";
import { group, me, path, vacancy } from "../testing";
import type { Home, VacancyDetail } from "../vacancies";
import { CoveredList, SentGroups, VacancyList, WaitsForYou } from "./vacancy-list";
import { VacancyRoad } from "./vacancy-road";
import { VacancyTimes } from "./vacancy-times";

afterEach(cleanup);
const NOW = new Date("2026-12-28T18:00:00Z"), VACANCY = vacancy().id;
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", S = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const batch = (over: Partial<Batch>): Batch => ({ ...group([]).batch, vacancy_id: VACANCY, ...over });
const waiting = (...batches: Home["waiting"]["batches"]): Home["waiting"] => ({ people: batches.reduce((sum, entry) => sum + entry.people, 0), batches, agreements: 0 });
const one = { id: A, vacancy_title: "Coordinador de Logística", people: 3, due_at: "2027-01-08T18:00:00Z" };

describe("what waits for them", () => {
  it("makes one thing big, with who is in it, and lists the rest", () => {
    render(<WaitsForYou me={me} now={NOW} batches={[batch({ id: A, candidate_names: ["Mariana Torres Vega", "Jorge Luis Castañeda Ruiz"] })]} waiting={waiting(one, { id: B, vacancy_title: "Gerente", people: 1, due_at: "2026-12-20T18:00:00Z" })} />);
    expect(screen.getByRole("heading", { name: "Te esperan 3 personas" })).toBeInTheDocument();
    expect(screen.getByText("Coordinador de Logística. Responde antes del viernes 8 de enero")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Verlas" })).toHaveAttribute("href", `/portal/envios/${A}`);
    const rest = within(screen.getByRole("list", { name: "También te esperan" })).getByRole("link");
    expect(rest).toHaveAttribute("href", `/portal/envios/${B}`);
    expect(rest).toHaveTextContent("1 persona para GerenteSe esperaba tu respuesta el domingo 20 de diciembre");
  });
  it("does not tell somebody who may only look that they are expected", () => {
    render(<WaitsForYou me={{ ...me, can_decide: false }} now={NOW} batches={[]} waiting={waiting({ ...one, people: 1 })} />);
    expect(screen.getByRole("heading", { name: "Hay 1 persona por ver" })).toBeInTheDocument();
    expect(screen.queryByText(/Responde/)).not.toBeInTheDocument();
  });
  it("says when nothing is missing", () => {
    render(<WaitsForYou me={me} now={NOW} batches={[]} waiting={waiting()} />);
    expect(screen.getByRole("heading", { name: "No te falta nada" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("the list", () => {
  it("draws the path of each vacancy, and none when it is not shown", () => {
    render(<VacancyList today="2026-12-28" vacancies={[vacancy({ path: null, hired: null, id: B }), vacancy({ path: path({ searching: 24, with_you: 3 }) })]} />);
    const links = screen.getAllByRole("link");
    expect(links.map(link => link.getAttribute("href"))).toEqual([`/portal/vacantes/${VACANCY}`, `/portal/vacantes/${B}`]);
    expect(within(links[0]).getAllByRole("listitem").map(item => item.textContent)).toEqual(["24Buscando", "0Revisando", "3Contigo", "0Entrevista", "0Contratado"]);
    expect(within(links[1]).queryByRole("list")).not.toBeInTheDocument();
  });
  it("remembers what is covered", () => {
    render(<CoveredList covered={[{ id: A, title: "Jefe de Compras", days: 1 }, { id: B, title: "Analista", days: 26 }]} />);
    expect(screen.getAllByRole("link").map(link => link.textContent)).toEqual(["Jefe de ComprasCubierta en 1 día", "AnalistaCubierta en 26 días"]);
  });
  it("brings back only the sends of that vacancy", () => {
    render(<SentGroups vacancy={VACANCY} batches={[batch({ id: A, total: 3, answered: 1, candidate_names: [] }), batch({ id: B, vacancy_id: B }), batch({ id: S, total: 1, answered: 1, candidate_names: ["Renata Ibarra Solís"] })]} />);
    expect(screen.getAllByRole("link").map(link => link.textContent)).toEqual(["3 candidatosTe faltan 2", "Renata Ibarra SolísYa respondiste"]);
  });
});

const stops = (over: Partial<NonNullable<VacancyDetail["stops"]>> = {}): NonNullable<VacancyDetail["stops"]> => ({ searching: null, reviewing: null, with_you: [], advancing: [], hired: [], ...over });
const person = (over = {}) => ({ submission_id: S, batch_id: A, name: "Mariana Torres Vega", title: "Supervisora", interview_at: null, ...over });

describe("the path of one vacancy", () => {
  const road = (counts: Parameters<typeof path>[0], over: Parameters<typeof stops>[0] = {}, who = me) => render(<VacancyRoad path={path(counts)} stops={stops(over)} me={who} contact="Daniela" />);

  it("opens where they are expected, and each person opens their profile", () => {
    road({ searching: 24, with_you: 1 }, { with_you: [person()] });
    expect(screen.getByRole("button", { name: /Contigo/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "1 persona espera tu respuesta" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Mariana/ })).toHaveAttribute("href", `/portal/envios/${A}?c=${S}`);
    expect(screen.getByRole("button", { name: "Ver y responder" })).toHaveAttribute("href", `/portal/envios/${A}`);
  });
  it("only names whoever was presented to somebody else of their team", () => {
    road({ with_you: 2 }, { with_you: [person({ submission_id: null, batch_id: null }), person({ submission_id: null, batch_id: null, name: "Ana Beltrán" })] });
    expect(screen.getByText("Se las presentamos a alguien más de tu equipo.")).toBeInTheDocument();
    expect(screen.getByText("Ana Beltrán")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
  it("counts people without their data, and says what is known of some", async () => {
    road({ searching: 14, reviewing: 2 }, { searching: [{ title: "Jefe de turno", years: "8-10", skills: ["WMS"] }, { title: null, years: null, skills: [] }] });
    expect(screen.getByRole("heading", { name: "2 personas que estamos conociendo" })).toBeInTheDocument();
    expect(screen.getByText("Te presentamos a quienes pasen nuestra revisión.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Buscando/ }));
    expect(screen.getByRole("heading", { name: "14 personas que encontramos" })).toBeInTheDocument();
    expect(screen.getByText("8 a 10 años. WMS")).toBeInTheDocument();
    expect(screen.getByText("Y 13 más.")).toBeInTheDocument();
  });
  it("says when the interview is, or who proposes it, and counts who was not presented", async () => {
    road({ advancing: 3 }, { advancing: [person({ interview_at: "2027-01-07T16:00:00Z" }), person({ name: "Ana Beltrán", submission_id: B })] });
    expect(screen.getByRole("link", { name: /Mariana/ })).toHaveTextContent(`Jueves 7 de enero, ${clock("2027-01-07T16:00:00Z", Intl.DateTimeFormat().resolvedOptions().timeZone)}`, { normalizeWhitespace: false });
    expect(screen.getByRole("link", { name: /Ana/ })).toHaveTextContent("Daniela te propone la fecha");
    expect(screen.getByText("Y 1 más que todavía no te presentamos.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Contratado/ }));
    expect(screen.getByRole("heading", { name: "Todavía nadie" })).toBeInTheDocument();
  });
  it("does not ask for an answer to somebody who may only look", () => {
    road({ with_you: 1 }, { with_you: [person()] }, { ...me, can_decide: false });
    expect(screen.getByRole("button", { name: "Ver a esta persona" })).toBeInTheDocument();
  });
});

describe("the days", () => {
  it("adds them up, and says nothing the first day", () => {
    const { container, rerender } = render(<VacancyTimes over={false} times={{ ours: 12, yours: 1 }} />);
    expect(screen.getByRole("heading", { name: "Llevamos 13 días" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map(item => item.textContent)).toEqual(["12 días buscando y revisando", "1 día esperando tu respuesta"]);
    rerender(<VacancyTimes over times={{ ours: 0, yours: 0 }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
