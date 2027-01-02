import { hasInterview, OWN_KEYS, type Column, type Definition, type InterviewWith, type Template } from "../definition";
import { beforeHiring, needsOf } from "../automations";
import { stepsOf, type Piece, type Tool } from "../edit";
import { days, many } from "../walk";

const INTERVIEW: Record<InterviewWith, string> = { recruiter: "Entrevista contigo", client: "Entrevista con tu cliente", both: "Entrevista con los dos" };

/** What each thing says next to its icon; `short` with others beside it. */
export function pieceText(definition: Definition, column: Column, piece: Piece, short = false): string {
  switch (piece) {
    case "approval": return "Encargado";
    case "questions": return many(definition.questions.length, "pregunta", "preguntas");
    case "psychometric": return "Prueba";
    case "interview": { const own = hasInterview(column, definition); return own && !short ? INTERVIEW[own.with] : "Entrevista"; }
    case "checklist": return "Checklist";
    case "max_days": return `${short ? "" : "Máx. "}${days(column.max_days ?? 0)}`;
    case "substates": return many(stepsOf(column).length, "paso", "pasos");
    case "needs": { const count = needsOf(definition, column).length; return count === 1 ? "Candado" : `${count} candados`; }
    case "delivered": return "Entregado";
    case "notice": return "Avisa";
  }
}

export const TOOLS: { tool: Tool; text: string }[] = [
  { tool: "column", text: "Columna" }, { tool: "client_approval", text: "Visto bueno" }, { tool: "interview", text: "Entrevista" }, { tool: "checklist", text: "Checklist" },
  { tool: "psychometric", text: "Prueba" }, { tool: "max_days", text: "Tiempo máximo" }, { tool: "substates", text: "Paso" }, { tool: "delivered", text: "Entregado" }, { tool: "advance", text: "Avanza solo" }, { tool: "notice", text: "Aviso" },
];

export const FULL = `Ya tienes ${OWN_KEYS.length} columnas tuyas. Quita una para agregar otra`;
export const HIRING = "Contratar siempre lo confirmas tú: nadie llega solo hasta aquí";
export function refused(tool: Tool, column: Column, definition: Definition): string {
  if (tool === "substates") return "A «Placement» llega quien ya se contrató: ahí no hay pasos";
  if (tool === "advance") return column.key === "placement" || beforeHiring(definition, column.key) ? HIRING : column.key === "new" ? "Para que avance solo desde «Nuevos», marca la respuesta que buscas en alguna pregunta" : `En «${column.name}» todavía no hay qué esperar. Agrégale una entrevista, una checklist o una prueba`;
  if (tool === "interview") return hasInterview(column, definition) ? `«${column.name}» ya tiene su entrevista` : "A «Placement» llega quien ya se contrató";
  return `«${column.name}» ya lo tiene, o ahí no aplica`;
}
export const messageOf = ({ client }: Definition) => client.message ?? "Cada envío sugiere un mensaje con los nombres de las personas.";

export function usersOf({ company_default, clients }: Pick<Template, "company_default" | "clients">): string {
  const names = clients.map(client => client.name);
  const all = [...(company_default ? ["toda la agencia"] : []), ...names.slice(0, 2), ...(names.length > 2 ? [`${names.length - 2} más`] : [])];
  if (all.length === 0) return "Todavía no la usa nadie";
  return `La ${all.length > 1 ? "usan" : "usa"} ${all.length > 1 ? `${all.slice(0, -1).join(", ")} y ${all.at(-1)}` : all[0]}`;
}
