import type { Column, Definition, Template } from "../definition";
import type { Piece, Tool } from "../edit";
import { days, many } from "../walk";

/** What each thing says next to its icon. */
export function pieceText(definition: Definition, column: Column, piece: Piece, short = false): string {
  switch (piece) {
    case "questions": return many(definition.questions.length, "pregunta", "preguntas");
    case "psychometric": return "Prueba";
    case "interview": return "Invita y recuerda";
    case "checklist": return "Checklist";
    case "max_days": return `${short ? "" : "Máx. "}${days(column.max_days ?? 0)}`;
    case "substates": return many(definition.substates.length, "paso", "pasos");
    case "delivered": return "Entregado";
  }
}

export const TOOLS: { tool: Tool; text: string }[] = [
  { tool: "column", text: "Columna" }, { tool: "client_approval", text: "Visto bueno" }, { tool: "client_interview", text: "Entrevista" }, { tool: "checklist", text: "Checklist" },
  { tool: "psychometric", text: "Prueba" }, { tool: "max_days", text: "Tiempo máximo" }, { tool: "substates", text: "Paso" }, { tool: "delivered", text: "Entregado" },
];

export const FULL = "Ya tienes tus 3 columnas. Quita una para agregar otra";
export const refused = (tool: Tool, column: Column) => tool === "substates" ? "Los pasos solo van en «En proceso»" : `«${column.name}» ya lo tiene, o ahí no aplica`;
export const messageOf = ({ client }: Definition) => client.message ?? "Cada envío sugiere un mensaje con los nombres de las personas.";

export function usersOf({ company_default, clients }: Pick<Template, "company_default" | "clients">): string {
  const names = clients.map(client => client.name);
  const all = [...(company_default ? ["toda la agencia"] : []), ...names.slice(0, 2), ...(names.length > 2 ? [`${names.length - 2} más`] : [])];
  if (all.length === 0) return "Todavía no la usa nadie";
  return `La ${all.length > 1 ? "usan" : "usa"} ${all.length > 1 ? `${all.slice(0, -1).join(", ")} y ${all.at(-1)}` : all[0]}`;
}
