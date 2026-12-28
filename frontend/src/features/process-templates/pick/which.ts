import type { Template, TemplateList } from "../definition";
import { isSame } from "../edit";

/** Why a vacancy starts with one: chosen by hand, else the client's, else the company's, else the ready one (process-templates-v1 T5). */
export type Why = "hand" | "client" | "company" | "ready";
export type Which = { template: Template; why: Why };

export const isOf = (template: Template, client: string | null) => client !== null && template.clients.some(one => one.id === client);

export function whichTemplate({ items, recommended_id }: TemplateList, client: string | null, hand: string | null = null): Which | null {
  const tries: [Why, Template | undefined][] = [["hand", hand ? items.find(one => one.id === hand) : undefined], ["client", items.find(one => isOf(one, client))], ["company", items.find(one => one.company_default)], ["ready", items.find(one => one.id === recommended_id)]];
  for (const [why, template] of tries) if (template) return { template, why };
  return null;
}

/**
 * The questions of the form when its template changes: those of the one before leave and the new ones enter. What somebody
 * wrote or touched stays, always.
 */
export function withQuestions<T extends { id: string }>(written: T[], before: T[], after: T[]): T[] {
  const mine = written.filter(row => !before.some(one => one.id === row.id && isSame(one, row)));
  return [...after.map(one => mine.find(row => row.id === one.id) ?? one), ...mine.filter(row => !after.some(one => one.id === row.id))];
}
