import { REASON_TEXT } from "@/features/client-submissions/model";
import { plural, requesterLabel } from "../model";
import { days } from "../process/words";
import { areaName } from "../delivery/words";
import type { ClientFigure, ClientsReport } from "./model";

/** The words of the clients report. */
/** With fewer answers they are shown, but not compared. */
export const ENOUGH = 4;
/** With more rows than this, the rest waits behind a button; one alone is never hidden. */
export const MOST = 8;
export const firstOf = <T,>(all: readonly T[], whole: boolean, most: number) => whole || all.length <= most + 1 ? all : all.slice(0, most);
/** One more or one less is not «more and more». */
const CHANGE = 2;
export const nameOf = ({ requester }: Pick<ClientFigure, "requester">) => requesterLabel(requester);

/** «Grupo Bimbo es quien más te pide: 23 de 75 vacantes. Liverpool te pide cada vez más…» with the name that matters apart. */
export function headline({ clients, total }: Pick<ClientsReport, "clients" | "total">, long = true): { before: string; figure: string; after: string } {
  const known = clients.filter(({ requester }) => requester !== null), [top, second] = [...known].sort((one, other) => other.asked - one.asked);
  if (!top?.asked) return total.asked ? { before: "Publicaste ", figure: plural(total.asked, "vacante", "vacantes"), after: " sin decir quién las pidió." } : { before: "", figure: "Nadie", after: " te pidió vacantes en este periodo." };
  const ahead = known.length > 1 && top.asked > second.asked;
  const up = [...known].sort((one, other) => other.recent - other.before - one.recent + one.before)[0], down = [...known].sort((one, other) => one.recent - one.before - other.recent + other.before)[0];
  const when = long ? "en los últimos tres meses" : "en este periodo", more: string[] = [];
  if (up.recent - up.before >= CHANGE) more.push(`${up === top && (ahead || known.length === 1) ? "Y" : `${nameOf(up)} te pide`} ${long ? "cada vez más" : "más que antes"}: ${up.recent} ${when}, antes ${up.before}.`);
  if (down.before - down.recent >= CHANGE) more.push(`${down === top && known.length === 1 ? "Pero" : `${nameOf(down)},`} ${long ? "cada vez menos" : "menos que antes"}: ${down.recent}${more.length ? "" : ` ${when}`}, antes ${down.before}.`);
  const first = known.length === 1 ? { before: "", figure: nameOf(top), after: ` te pidió ${plural(top.asked, "vacante", "vacantes")}.` }
    : !ahead ? { before: "Te pidieron ", figure: plural(total.asked, "vacante", "vacantes"), after: "." }
      : { before: "", figure: nameOf(top), after: ` es quien más te pide: ${top.asked} de ${plural(total.asked, "vacante", "vacantes")}.` };
  return { ...first, after: [first.after, ...more].join(" ") };
}
/** «8 en tres meses, antes 4». */
export const change = ({ recent, before }: Pick<ClientFigure, "recent" | "before">, long: boolean) =>
  long ? `${recent} en tres meses, ${recent === before ? "igual que antes" : `antes ${before}`}` : recent === before ? "Igual que en el periodo anterior" : `${before} en el periodo anterior`;
export const openText = (open: number) => open ? plural(open, "abierta", "abiertas") : "sin abiertas";

/** What it asks for, in one line. Seats are told only when its vacancies say them. */
export function askedText({ asked, seats, areas }: Pick<ClientFigure, "asked" | "seats" | "areas">): string {
  if (!asked) return "No te pidió ninguna en este periodo.";
  const names = areas.slice(0, 2).map(areaName);
  return `${plural(asked, "vacante", "vacantes")}${seats >= asked ? ` para ${plural(seats, "puesto", "puestos")}` : ""}.${names.length ? ` ${areas.length > 2 ? "Sobre todo" : "Para"} ${names.join(", y ")}.` : ""}`;
}
export const percent = (part: number, whole: number) => whole ? Math.round(part / whole * 100) : null;
/** Against the usual of everybody; less than a day is not a difference. */
export function against(value: number, usual: number): { text: string; tone: "less" | "more" | "same" } {
  const gap = Math.round((value - usual) * 10) / 10;
  return Math.abs(gap) < 1 ? { text: "lo normal", tone: "same" } : { text: `${plural(Math.abs(gap), "día", "días")} ${gap > 0 ? "más" : "menos"}`, tone: gap > 0 ? "more" : "less" };
}
export const reasonText = (reason: string) => REASON_TEXT[reason] ?? (reason ? "Otro motivo" : "Sin decir por qué");
/** «hace 26 días, suele tardar 5»: only when it already takes longer than usual. */
export function waited(since: number, usual: number | null): { text: string; late: boolean } {
  const late = usual !== null && since - usual >= 1, ago = since === 0 ? "desde hoy" : `hace ${days(since).toLowerCase()}`;
  return { text: late ? `${ago}, suele tardar ${usual === 0 ? "menos de uno" : usual}` : ago, late };
}
/** Why they say no, all together, and who says the first one most. */
export function reasonsOf(clients: readonly ClientFigure[]): { total: number; reasons: { reason: string; answers: number }[]; most: string | null } {
  const sum = new Map<string, number>();
  for (const { answers } of clients) for (const one of answers?.reasons ?? []) sum.set(one.reason, (sum.get(one.reason) ?? 0) + one.answers);
  const reasons = [...sum].map(([reason, answers]) => ({ reason, answers })).sort((one, other) => other.answers - one.answers), total = reasons.reduce((all, { answers }) => all + answers, 0);
  const first = reasons[0], by = clients.map(client => ({ client, times: client.answers?.reasons.find(({ reason }) => reason === first?.reason)?.answers ?? 0 })).filter(({ times }) => times > 0).sort((one, other) => other.times - one.times);
  return { total, reasons, most: first && by.length > 1 && by[0].times >= 3 && by[0].times > by[1].times ? `«${reasonText(first.reason)}» te lo dice sobre todo ${nameOf(by[0].client)}: ${by[0].times} de ${first.answers}.` : null };
}
