import { SENIORITY_LABELS } from "@/features/candidate/model";
import { PROFESSIONAL_AREA_OPTIONS } from "@/features/jobs/drafts/ui/draft-labels";
import { number, personName, plural, requesterLabel } from "../model";
import { days, WITHOUT_TEMPLATE_NAME } from "../process/words";
import type { Delivery, DeliveryTime, Kind, PersonTime } from "./model";

/** The words of the delivery time. Every figure comes from the same deliveries, the dots of the chart. */
const AREAS = new Map<string, string>(PROFESSIONAL_AREA_OPTIONS.map(({ value, label }) => [value, label]));
export const areaName = (id: string) => AREAS.get(id) ?? (id ? "Otra área" : "Sin área");
const levelName = (id: string) => (SENIORITY_LABELS as Record<string, string>)[id] ?? (id ? "Otro nivel" : "Sin nivel");

/** With fewer it is shown, but not compared. */
export const ENOUGH = 4;
/** A trend needs somebody to have delivered on both sides. */
const ENOUGH_FOR_TREND = 3;
const perVacancy = (value: number) => value === 0 ? "el mismo día" : `en ${plural(value, "día", "días")}`;

/** «Tu equipo entrega una vacante en 12 días. Cada vez tarda menos: …» in its three parts, the figure apart. */
export function headline({ total, trend }: Pick<DeliveryTime, "total" | "trend">, who = "Tu equipo", long = true): { before: string; figure: string; after: string } | null {
  if (total.median_business_days === null) return null;
  const { recent, before } = trend, [now, then] = [recent.median_business_days, before.median_business_days];
  const start = { before: `${who} entrega una vacante ${total.median_business_days === 0 ? "" : "en "}`, figure: total.median_business_days === 0 ? "el mismo día" : plural(total.median_business_days, "día", "días") };
  if (now === null || then === null || recent.deliveries < ENOUGH_FOR_TREND || before.deliveries < ENOUGH_FOR_TREND) return { ...start, after: "." };
  const sides = long ? `en los últimos tres meses, ${days(now).toLowerCase()}; en los tres anteriores, ${days(then).toLowerCase()}` : `en el periodo anterior eran ${days(then).toLowerCase()}`;
  return { ...start, after: now === then ? long ? ". Igual que hace tres meses." : ", igual que en el periodo anterior." : `. ${now < then ? long ? "Cada vez tarda menos" : "Tarda menos que antes" : long ? "Últimamente tarda más" : "Tarda más que antes"}: ${sides}.` };
}

/** Against the usual of all that is shown: «3 días menos». Less than a day is not a difference. */
export function against(median: number, all: number): { text: string; tone: "less" | "more" | "same" } {
  const gap = Math.round((median - all) * 10) / 10;
  if (Math.abs(gap) < 1) return { text: gap === 0 ? "lo normal" : "casi lo normal", tone: "same" };
  return { text: `${plural(Math.abs(gap), "día", "días")} ${gap < 0 ? "menos" : "más"}`, tone: gap < 0 ? "less" : "more" };
}
/** «14 entregas, más de Logística»: who takes the hard vacancies takes longer. */
export const load = ({ deliveries, mostly }: Pick<PersonTime, "deliveries" | "mostly">) => `${plural(deliveries, "entrega", "entregas")}${mostly ? `, más de ${areaName(mostly)}` : ""}`;

export const KIND_LABEL: Record<Kind, string> = { area: "Área", level: "Nivel", template: "Plantilla", requester: "Cliente" };
export function kindName(kind: Kind, { id, name }: { id: string; name: string }): string {
  if (kind === "area") return areaName(id);
  if (kind === "level") return levelName(id);
  if (name.trim()) return name.trim();
  if (kind === "template") return id ? "Plantilla sin nombre" : WITHOUT_TEMPLATE_NAME;
  return requesterLabel(id === "client" || id === "internal_area" ? { kind: id, id: null, name: null } : id ? { kind: "client", id, name: null } : null);
}
/** The same key the API groups by, to find the dots of a row. */
export function kindOf(kind: Kind, { area, level, template, requester }: Delivery): string {
  if (kind === "area") return area;
  if (kind === "level") return level;
  if (kind === "template") return template?.id ?? "";
  return requester ? requester.id ?? requester.kind : "";
}

/** Where the time goes, in one sentence. */
export function firstShare(first: number, all: number): string {
  if (all === 0 || first >= all) return "El primero que llega casi siempre completa la entrega.";
  const share = first / all;
  if (share > 0.6) return "Conseguir al primero se lleva la mayor parte del tiempo.";
  if (share >= 0.4) return `Conseguir al primero se lleva ${share >= 0.5 ? "la mitad" : "casi la mitad"} del tiempo.`;
  return "El primero llega pronto: lo que más tarda es completar los demás.";
}
export const leftText = (left: number) => left < 0 ? `Venció hace ${plural(-left, "día", "días")}` : left === 0 ? "Vence hoy" : `Le ${left === 1 ? "queda" : "quedan"} ${plural(left, "día", "días")}`;

export const vacancyTitle = ({ title }: { title: string | null }) => title?.trim() || "Vacante sin título";
export const namesOf = (ids: readonly string[], names: DeliveryTime["names"]) => ids.length ? ids.map(id => personName(names.find(({ user_id }) => user_id === id) ?? { name: null })).join(" y ") : "Sin responsable";
/** «Jefe de almacén, 9 días», for who cannot see the chart. */
export const spoken = (delivery: Delivery, names: DeliveryTime["names"]) =>
  `${vacancyTitle(delivery.vacancy)}, de ${namesOf(delivery.people, names)}: se entregó ${perVacancy(delivery.business_days)}${delivery.business_days_late === null ? ", a tiempo" : `, ${plural(delivery.business_days_late, "día", "días")} tarde`}`;
export const counted = (count: number) => `${number.format(count)} ${count === 1 ? "vacante entregada" : "vacantes entregadas"}`;
