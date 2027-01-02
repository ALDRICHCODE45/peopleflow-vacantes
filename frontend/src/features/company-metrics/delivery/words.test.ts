import { describe, expect, it } from "vitest";
import { LUCIA, RAFA, delivery, deliveryTime } from "./testing";
import { against, firstShare, headline, kindName, kindOf, leftText, load, namesOf, spoken } from "./words";

const said = (over: Partial<ReturnType<typeof deliveryTime>["trend"]["recent"]>, before = 11, long = true) => {
  const data = deliveryTime(), { after } = headline({ ...data, trend: { recent: { ...data.trend.recent, ...over }, before: { ...data.trend.before, median_business_days: before } } }, undefined, long)!;
  return after;
};
describe("the words of the delivery time", () => {
  it("say how long, and whether it goes up or down", () => {
    expect(headline(deliveryTime())).toEqual({ before: "Tu equipo entrega una vacante en ", figure: "7 días", after: ". Cada vez tarda menos: en los últimos tres meses, 7 días; en los tres anteriores, 11 días." });
    expect(said({ median_business_days: 15 })).toBe(". Últimamente tarda más: en los últimos tres meses, 15 días; en los tres anteriores, 11 días.");
    expect(said({}, 7)).toBe(". Igual que hace tres meses.");
    expect(said({}, 9, false)).toBe(". Tarda menos que antes: en el periodo anterior eran 9 días.");
    expect(said({ deliveries: 2 })).toBe(".");
    expect(headline(deliveryTime(), "Rafa Reclutador")!.before).toBe("Rafa Reclutador entrega una vacante en ");
    expect(headline({ ...deliveryTime(), total: { ...deliveryTime().total, median_business_days: null } })).toBeNull();
  });
  it("compare with everybody, and say when somebody takes the hard ones", () => {
    expect([against(5, 7), against(9.5, 7), against(7, 7), against(7.5, 7), against(8, 7)].map(({ text, tone }) => `${text} ${tone}`)).toEqual(["2 días menos less", "2.5 días más more", "lo normal same", "casi lo normal same", "1 día más more"]);
    expect(load({ deliveries: 1, mostly: null })).toBe("1 entrega");
    expect(load({ deliveries: 13, mostly: "technology_systems" })).toBe("13 entregas, más de Tecnología y sistemas");
  });
  it("name every group, also the one that does not say it", () => {
    expect([kindName("area", { id: "", name: "" }), kindName("level", { id: "semi_senior", name: "" }), kindName("template", { id: "", name: "" }), kindName("requester", { id: "", name: "" }), kindName("requester", { id: "internal_area", name: "" }), kindName("requester", { id: "x", name: "Bimbo" })])
      .toEqual(["Sin área", "Semi-senior", "Sin plantilla", "Sin solicitante", "Área sin especificar", "Bimbo"]);
    const one = delivery(1, { requester: { kind: "client", id: null, name: null }, template: null });
    expect([kindOf("requester", one), kindOf("template", one), kindOf("requester", delivery(1, { requester: null }))]).toEqual(["client", "", ""]);
  });
  it("say where the time goes, when it is due, and whose it is", () => {
    expect([firstShare(7, 10), firstShare(5, 10), firstShare(4, 10), firstShare(1, 10), firstShare(5, 5)].map(text => text.slice(0, 44))).toEqual(["Conseguir al primero se lleva la mayor parte ", "Conseguir al primero se lleva la mitad del t", "Conseguir al primero se lleva casi la mitad ", "El primero llega pronto: lo que más tarda es", "El primero que llega casi siempre completa l"].map(text => text.slice(0, 44)));
    expect([leftText(-3), leftText(0), leftText(1), leftText(4)]).toEqual(["Venció hace 3 días", "Vence hoy", "Le queda 1 día", "Le quedan 4 días"]);
    const { names } = deliveryTime();
    expect([namesOf([LUCIA, RAFA], names), namesOf([], names)]).toEqual(["Lucía Hernández y Rafa Reclutador", "Sin responsable"]);
    expect(spoken(deliveryTime().deliveries[3], names)).toBe("Vacante 4, de Rafa Reclutador: se entregó en 20 días, 4 días tarde");
  });
});
