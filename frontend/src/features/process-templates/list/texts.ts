import type { Failure } from "@/features/clients/model";
import type { Definition, Template } from "../definition";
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

/** What stands out of a template, besides its path. */
export function whatText({ checklist, questions, columns, delivery, client }: Definition): string {
  const said = [
    checklist.length > 0 && many(checklist.length, "requisito en la checklist", "requisitos en la checklist"), questions.length > 0 && many(questions.length, "pregunta al postularse", "preguntas al postularse"),
    columns.some(column => column.psychometric) && "Prueba psicométrica", columns.some(column => column.purpose === "client_approval") && `Tu cliente tiene ${days(client.days)} para responder`,
    delivery && `${many(delivery.candidates, "candidato", "candidatos")} en ${days(delivery.business_days, true)}`,
  ].filter(Boolean);
  return said.length ? said.join(" · ") : "Solo las columnas de siempre. Lo demás se decide en cada vacante";
}

/** Who stays without it, and with which one they go on (process-templates-v1 T5). */
export function archiveText(template: Template, templates: Template[], recommendedId: string | null): string {
  const names = [...(template.company_default ? ["toda la agencia"] : []), ...template.clients.map(client => client.name)], rest = templates.filter(one => one.id !== template.id);
  const calm = "Las vacantes que ya tienes no cambian.";
  if (names.length === 0) return `No la usa nadie. ${calm}`;
  const next = rest.find(one => one.company_default) ?? rest.find(one => one.id === recommendedId);
  const who = names.length > 1 ? `${names.slice(0, -1).join(", ")} y ${names.at(-1)}` : names[0];
  return `La ${names.length > 1 ? "usan" : "usa"} ${who}. Desde ahora sus vacantes nuevas empiezan ${next ? `con «${next.name}»` : "solo con las columnas de siempre"}. ${calm}`;
}
