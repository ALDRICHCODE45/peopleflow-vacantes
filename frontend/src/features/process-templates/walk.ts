import { skippedText } from "@/features/process-locks/model";
import { asks, backOf, needsOf, noStepOf, beforeHiring, ruleOf, WHENS } from "./automations";
import { hasInterview, type Column, type ColumnKey, type Definition } from "./definition";
import type { Portal } from "./model";

/** «Ver el recorrido»: what happens to somebody from beginning to end, told with what the template says today. */
export type Step = { column: number; title: string; detail: string; /** The client answers: their card is what is lit. */ client?: true };

const WHO = "Renata";
export const days = (count: number, business = false) => `${count} ${count === 1 ? "día" : "días"}${business ? (count === 1 ? " hábil" : " hábiles") : ""}`;
export const many = (count: number, one: string, more: string) => `${count} ${count === 1 ? one : more}`;
export const MODE_NAMES: Record<Definition["interview"]["mode"], string> = { video: "Videollamada", in_person: "En persona", phone: "Por teléfono" };
export function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return [hours > 0 && many(hours, "hora", "horas"), rest > 0 && many(rest, "minuto", "minutos")].filter(Boolean).join(" ");
}

/** What the client sees in a send, in words. */
export function clientSees({ client }: Definition): string {
  const parts = [client.cv && "su CV", client.requirements && "qué requisitos cumple"].filter(Boolean);
  return parts.length ? parts.join(" y ") : "su resumen";
}

/** What of their portal is on. The agreements and the documents are not said until they exist. */
export function portalWords({ progress, people, times }: Portal): string {
  const parts = [progress && "cómo va", people && "personas sin sus datos", times && "cuánto ha tardado"].filter(part => part !== false);
  return parts.length ? parts.join(", ").replace(/^./, first => first.toLocaleUpperCase("es-MX")) : "Solo a quienes le presentas";
}

const sentences = (parts: (string | false | null)[]) => parts.filter(Boolean).join(". ");

export function walk(definition: Definition): Step[] {
  return definition.columns.flatMap((column, index): Step[] => {
    const at = { column: index }, needs = needsOf(definition, column), rest = sentences([
      column.psychometric && "PeopleFlow le manda la prueba psicométrica",
      column.checklist && (definition.checklist.length > 0 ? `Revisas ${many(definition.checklist.length, "requisito", "requisitos")}` : "Revisas los requisitos de la vacante"),
      column.max_days !== null && `Si pasa ${days(column.max_days, true)} aquí, aparece en tu bandeja`,
      needs.length > 0 && skippedText({ needs, reason: "" }).replace("Pasó", "No pasa"),
    ]);
    const steps = stepsOf(definition, column, index, at, rest);
    const rule = ruleOf(definition, column), last = steps[steps.length - 1];
    if (rule && rule.when !== "client_approved") last.detail = sentences([last.detail, `${WHENS[rule.when].told}, ${rule.mode === "auto" ? "avanza sola" : "te propone en tu bandeja pasarla"} a «${definition.columns[index + 1].name}»`]);
    if (column.notice && column.key !== "new") steps[0].detail = sentences([steps[0].detail, column.notice.to === "team" ? "Todo el equipo recibe un aviso" : "La persona responsable recibe un aviso"]);
    if (definition.delivered_in !== column.key) return steps;
    const goal = definition.delivery ? `: 1 de ${definition.delivery.candidates}` : "";
    return steps.map((step, place) => place === 0 ? { ...step, detail: sentences([step.detail, `Ya cuenta como entregada${goal}`]) } : step);
  });
}

const WITH_WHOM = { recruiter: "contigo", client: "con tu cliente", both: "contigo y con tu cliente" };
/** The interview of a column goes before whatever else happens there: with it, somebody decides. */
function stepsOf(definition: Definition, column: Column, index: number, at: { column: number }, rest: string): Step[] {
  const own = hasInterview(column, definition);
  if (!own) return usual(definition, column, index, at, rest);
  const detail = `${MODE_NAMES[own.mode]}, ${duration(own.minutes)}. PeopleFlow invita a todos y les recuerda`;
  const alone = !asks(column) && column.purpose !== "client_approval" && !(ONLY.has(column.key)), step = (more: string): Step => ({ ...at, title: `Agendas su entrevista ${WITH_WHOM[own.with]}`, detail: sentences([detail, more]) });
  if (alone) return [step(rest)];
  const others = usual(definition, column, index, at, rest);
  // «Se postula» is always the first thing.
  return column.key === "new" ? [...others, step("")] : [step(""), ...others];
}
/** Where something of its own happens besides the interview. */
const ONLY = new Set<ColumnKey>(["new", "in_process", "placement"]);

function usual(definition: Definition, column: Column, index: number, at: { column: number }, rest: string): Step[] {
  const { client, questions, columns } = definition, back = backOf(definition, column), stays = noStepOf(column), steps = column.steps?.length ? column.steps.join(", ") : "";
  if (column.key === "new") return [{ ...at, title: `${WHO} se postula`, detail: sentences([questions.length > 0 && `Contesta ${many(questions.length, "pregunta", "preguntas")}`, rest]) || "Entra a tu tablero" }];
  if (column.key === "placement") return [{ ...at, title: "¡Contratada!", detail: "La plaza queda cubierta" }];
  if (column.purpose === "client_approval") return [
    { ...at, title: "Se la presentas a tu cliente", detail: sentences([`Ve ${clientSees(definition)}, y tiene ${days(client.days)} para responder`, back ? `Si dice que no, regresa a «${back.name}»` : stays && `Si dice que no, se queda en «${stays}»`, rest]) },
    { ...at, client: true, title: "Tu cliente dice que le interesa", detail: beforeHiring(definition, column.key) ? "Te avisa, y tú confirmas la contratación" : client.auto_advance ? `${WHO} avanza sola a «${columns[index + 1].name}». Lo puedes deshacer` : `Te propone en tu bandeja pasarla a «${columns[index + 1].name}»` },
  ];
  if (column.key === "in_process") return [{ ...at, title: "Cierras los detalles", detail: sentences([steps, rest]) || "La mueves cuando quieras" }];
  if (asks(column)) return [{ ...at, title: "La revisa el encargado", detail: sentences([`Lee tu nota, y tiene ${days(column.approval.days, true)} para responder`, back && `Si dice que no, regresa a «${back.name}»`, beforeHiring(definition, column.key) && "Si dice que sí, tú confirmas la contratación", rest]) }];
  const title = column.key === "screening" ? "Revisas su perfil" : column.key === "screening_ok" ? "Pasa tu primer filtro" : `Llega a «${column.name}»`;
  return [{ ...at, title, detail: sentences([steps, rest]) || "La mueves cuando quieras" }];
}
