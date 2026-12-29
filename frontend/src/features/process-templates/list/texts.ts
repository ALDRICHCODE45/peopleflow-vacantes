import type { Failure } from "@/features/clients/model";
import type { Definition, Template } from "../definition";
import { ruleOf } from "../automations";
import { PIECE_ICONS } from "../icons";
import { days, many } from "../walk";

const FAILURES: Readonly<Record<string, string>> = {
  process_template_name_taken: "Ya tienes una plantilla con ese nombre.",
  process_template_limit: "Llegaste a 50 plantillas, que es lo más que caben. Archiva una para crear otra.",
  process_template_changed: "Alguien cambió esta plantilla mientras la veías.",
  forbidden: "Solo el dueño de la agencia cambia las plantillas.",
  unauthenticated: "Tu sesión expiró. Inicia sesión para continuar.",
  not_found: "Puede que alguien la haya archivado.",
  uncertain: "No tuvimos respuesta. Revisa tu conexión y vuelve a intentarlo.",
};
export const failureText = (failure: Failure): string => FAILURES[failure.code] ?? "Algo salió mal. Vuelve a intentarlo.";

export type Fact = { piece: keyof typeof PIECE_ICONS; text: string };
const NOTHING = "Solo las columnas de siempre. Lo demás se decide en cada vacante";

/** What stands out of a template, besides its path, each thing with the drawing it has in the map. */
export function factsOf(definition: Definition): Fact[] {
  const { checklist, questions, columns, delivery, client } = definition, alone = columns.filter(column => column.purpose !== "client_approval" && ruleOf(definition, column)?.mode === "auto").length;
  const said: [Fact["piece"], string | false | null][] = [
    ["checklist", checklist.length > 0 && many(checklist.length, "requisito en la checklist", "requisitos en la checklist")],
    ["questions", questions.length > 0 && many(questions.length, "pregunta al postularse", "preguntas al postularse")],
    ["psychometric", columns.some(column => column.psychometric) && "Prueba psicométrica"],
    ["advance", alone > 0 && many(alone, "columna avanza sola", "columnas avanzan solas")],
    ["client", columns.some(column => column.purpose === "client_approval") && `Tu cliente tiene ${days(client.days)} para responder`],
    ["delivered", delivery && `${many(delivery.candidates, "candidato", "candidatos")} en ${days(delivery.business_days, true)}`],
  ];
  return said.flatMap(([piece, text]) => text ? [{ piece, text }] : []);
}

/** The same in one line, or what it means to have nothing. */
export const whatText = (definition: Definition): string => factsOf(definition).map(fact => fact.text).join(" · ") || NOTHING;

/** Who stays without it, and with which one they go on (process-templates-v1 T5). */
export function archiveText(template: Template, templates: Template[], recommendedId: string | null): string {
  const names = [...(template.company_default ? ["toda la agencia"] : []), ...template.clients.map(client => client.name)], rest = templates.filter(one => one.id !== template.id);
  const calm = "Las vacantes que ya tienes no cambian.";
  if (names.length === 0) return `No la usa nadie. ${calm}`;
  const next = rest.find(one => one.company_default) ?? rest.find(one => one.id === recommendedId);
  const who = names.length > 1 ? `${names.slice(0, -1).join(", ")} y ${names.at(-1)}` : names[0];
  return `La ${names.length > 1 ? "usan" : "usa"} ${who}. Desde ahora sus vacantes nuevas empiezan ${next ? `con «${next.name}»` : "solo con las columnas de siempre"}. ${calm}`;
}
