import { describe, expect, it } from "vitest";
import { laneOf } from "./lane";
import { deliveriesOf, parseClients, clientsHref, clientsQuery, vacanciesOf } from "./query";
import { BIMBO, clientsReport, figure, MAREA, TEMPLATE, vacancy } from "./testing";
import { against, askedText, change, headline, reasonsOf, reasonText, waited } from "./words";

const say = (clients: Parameters<typeof headline>[0]["clients"], asked = clients.reduce((all, one) => all + one.asked, 0), long = true) => {
  const { before, figure: name, after } = headline({ clients, total: { ...clientsReport().total, asked } }, long);
  return `${before}[${name}]${after}`;
};
const a = (over = {}) => figure(BIMBO, "Bimbo", { asked: 6, ...over }), b = (over = {}) => figure(MAREA, "Marea", over);

describe("the words of the clients report", () => {
  it("say who asks for the most, and who for more or less, without repeating a name", () => {
    expect(say([a({ recent: 5, before: 1 }), b({ recent: 0, before: 3 })])).toBe("[Bimbo] es quien más te pide: 6 de 8 vacantes. Y cada vez más: 5 en los últimos tres meses, antes 1. Marea, cada vez menos: 0, antes 3.");
    expect(say([a(), b({ recent: 4, before: 1 })], 8, false)).toBe("[Bimbo] es quien más te pide: 6 de 8 vacantes. Marea te pide más que antes: 4 en este periodo, antes 1.");
    expect(say([a(), b({ recent: 0, before: 2 })])).toBe("[Bimbo] es quien más te pide: 6 de 8 vacantes. Marea, cada vez menos: 0 en los últimos tres meses, antes 2.");
    expect(say([a({ recent: 3 })])).toBe("[Bimbo] te pidió 6 vacantes.");
    expect(say([a({ recent: 0 })])).toBe("[Bimbo] te pidió 6 vacantes. Pero cada vez menos: 0 en los últimos tres meses, antes 2.");
    expect(say([a({ asked: 2 }), b()])).toBe("Te pidieron [4 vacantes].");
  });
  it("never name who did not say who they are, nor nobody", () => {
    const nobody = { ...a({ asked: 9, recent: 9, before: 0 }), requester: null };
    expect(say([nobody, b()])).toBe("[Marea] te pidió 2 vacantes.");
    expect(say([nobody])).toBe("Publicaste [9 vacantes] sin decir quién las pidió.");
    expect(say([b({ asked: 0 })])).toBe("[Nadie] te pidió vacantes en este periodo.");
  });
  it("tell the change, what it asks for and the days", () => {
    expect([change(a({ recent: 2, before: 2 }), true), change(a({ recent: 4, before: 1 }), true), change(a({ recent: 4, before: 1 }), false), change(a({ recent: 1, before: 1 }), false)])
      .toEqual(["2 en tres meses, igual que antes", "4 en tres meses, antes 1", "1 en el periodo anterior", "Igual que en el periodo anterior"]);
    expect(askedText({ asked: 1, seats: 1, areas: [] })).toBe("1 vacante para 1 puesto.");
    expect(askedText({ asked: 5, seats: 2, areas: ["logistics_transport"] })).toBe("5 vacantes. Para Logística y transporte.");
    expect(askedText({ asked: 5, seats: 9, areas: ["logistics_transport", "technology_systems", "design"] })).toBe("5 vacantes para 9 puestos. Sobre todo Logística y transporte, y Tecnología y sistemas.");
    expect(askedText({ asked: 0, seats: 0, areas: [] })).toBe("No te pidió ninguna en este periodo.");
    expect([against(2.5, 2), against(5, 2), against(1, 2)].map(({ text, tone }) => `${text} ${tone}`)).toEqual(["lo normal same", "3 días más more", "1 día menos less"]);
    expect([waited(0, 3), waited(4, 3), waited(3, 3), waited(4, null), waited(2, 0)].map(({ text, late }) => `${text} ${late}`)).toEqual(["desde hoy false", "hace 4 días, suele tardar 3 true", "hace 3 días false", "hace 4 días false", "hace 2 días, suele tardar menos de uno true"]);
  });
  it("add up why they say no, and who says the first one most", () => {
    const no = (reason: string, answers: number) => ({ total: answers, yes: 0, median_business_days: 1, waiting: 0, days: [], reasons: [{ reason, answers }] });
    expect(reasonsOf([a({ answers: no("wrong_profile", 3) }), b({ answers: no("wrong_profile", 1) })])).toEqual({ total: 4, reasons: [{ reason: "wrong_profile", answers: 4 }], most: `«${reasonText("wrong_profile")}» te lo dice sobre todo Bimbo: 3 de 4.` });
    expect(reasonsOf([a({ answers: no("other", 2) }), b({ answers: no("other", 2) })]).most).toBeNull();
    expect(reasonsOf([a()])).toEqual({ total: 0, reasons: [], most: null });
    expect([reasonText(""), reasonText("new_one")]).toEqual(["Sin decir por qué", "Otro motivo"]);
  });
});

describe("the lanes", () => {
  const x = (instant: number) => (instant - Date.parse("2026-10-01T00:00:00Z")) / 86_400_000, now = Date.parse("2026-12-30T00:00:00Z");
  const from = (day: string, to: string | null, state: "open" | "filled" = to ? "filled" : "open") => vacancy(1, { published_at: `2026-${day}T00:00:00Z`, ended_at: to && `2026-${to}T00:00:00Z`, state });
  it("go from the publication to the close, or until today, and share a row when they do not meet", () => {
    const { lines, height } = laneOf([from("10-01", "10-11"), from("10-06", "10-21"), from("10-16", null)], x, now);
    expect(lines.map(({ x: left, y, width }) => [left, y, width])).toEqual([[0, 4, 10], [5, 13, 15], [15, 4, 75]]);
    expect(height).toBe(23);
  });
  it("are always seen, and get thinner when many live at once", () => {
    expect(laneOf([from("10-01", "10-01")], x, now).lines[0].width).toBe(6);
    const many = laneOf(Array.from({ length: 18 }, () => from("10-01", null)), x, now);
    expect(many.height).toBeLessThan(90);
    expect(many.lines[0].height).toBeLessThan(5);
    expect(laneOf([], x, now)).toEqual({ lines: [], height: 14 });
  });
});

describe("the address", () => {
  const at = (query: string) => parseClients(new URLSearchParams(query));
  it("keeps what was chosen and nothing that does not belong", () => {
    const query = `from=2026-10-01&to=2026-12-31&requester_kind=client&template=${TEMPLATE}&open=${BIMBO}`;
    expect(clientsHref(at(query))).toBe(`/empresa/metricas/clientes?${query}`);
    expect(at(`process_kind=original&who=${BIMBO}&by=level&open=<x>`)).toEqual({});
  });
  it("asks for twelve months unless somebody chose, without who is open", () => {
    expect(clientsQuery(at(`open=${BIMBO}`), "2027-01-01").toString()).toBe("from=2026-02-01&to=2027-01-01");
  });
  it("leads to the same period of one client", () => {
    const period = { from: "2026-02-01", to: "2027-01-01" }, bimbo = { kind: "client", id: BIMBO, name: "Bimbo" } as const;
    expect(deliveriesOf(bimbo, { template: TEMPLATE }, period)).toBe(`/empresa/metricas/entregas?from=2026-02-01&to=2027-01-01&requester_kind=client&requester_id=${BIMBO}&template=${TEMPLATE}`);
    expect(new URL(vacanciesOf(bimbo, {}, period)!, "http://x").searchParams.get("requester_id")).toBe(BIMBO);
  });
});
