import { z } from "zod";

/** What somebody must have before they leave a column (docs/contracts/process-locks-v1.md). */
export const NEEDS = ["interview_done", "checklist_done", "test_finished"] as const;
export type NeedKind = (typeof NEEDS)[number];

/** One this page does not know yet is still something that is missing. */
export const needSchema = z.object({ kind: z.string(), met: z.boolean() });
export type Need = z.infer<typeof needSchema>;
/** What a move is refused with: who lacks something, and whether whoever asked may go on anyway. */
export const lockSchema = z.object({ stage_id: z.string().uuid(), stage_name: z.string(), needs: z.array(needSchema).min(1), can_skip: z.boolean() });
export type Lock = z.infer<typeof lockSchema>;
/** What they lacked when somebody moved them anyway, and why. */
export const skippedSchema = z.object({ needs: z.array(z.string()).min(1), reason: z.string() });
export type Skipped = z.infer<typeof skippedSchema>;
export const MAX_REASON = 300;

type Words = { /** In the panel of a column. */ rule: string; rules: string; /** In the window. */ title: string; met: string; missing: string; /** On the card, when it is the only thing. */ short: string; /** After «Pasó sin». */ without: string };
const WORDS: Readonly<Record<NeedKind, Words>> = {
  interview_done: { rule: "La entrevista ya se hizo", rules: "Cuando contestas que sí se hizo", title: "Su entrevista", met: "Ya se hizo", missing: "Todavía no se hace", short: "Falta su entrevista", without: "su entrevista" },
  checklist_done: { rule: "Lo obligatorio de la checklist", rules: "Cumple todo lo que marcaste obligatorio", title: "Lo obligatorio de la checklist", met: "Cumple todo", missing: "Todavía le falta algo", short: "Falta completar su checklist", without: "la checklist completa" },
  test_finished: { rule: "Terminó la prueba", rules: "Sin importar el resultado: ese lo lees tú", title: "La prueba", met: "Ya la terminó", missing: "Todavía no la termina", short: "Falta que termine la prueba", without: "terminar la prueba" },
};
const UNKNOWN: Words = { rule: "Otra cosa", rules: "", title: "Algo más que pide la columna", met: "Listo", missing: "Todavía falta", short: "Falta algo que pide su columna", without: "algo que pedía la columna" };
export const wordsOf = (kind: string): Words => Object.hasOwn(WORDS, kind) ? WORDS[kind as NeedKind] : UNKNOWN;

export const lacking = (needs: readonly Need[] | undefined) => needs?.filter(need => !need.met) ?? [];
/** «Falta su entrevista», «Faltan 2 cosas para pasar». */
export const lacksText = (lacks: readonly Need[]) => lacks.length === 1 ? wordsOf(lacks[0].kind).short : `Faltan ${lacks.length} cosas para pasar`;
/** «Pasó sin su entrevista ni la checklist completa». */
export function skippedText({ needs }: Skipped): string {
  const all = needs.map(kind => wordsOf(kind).without);
  return `Pasó sin ${all.length > 1 ? `${all.slice(0, -1).join(", ")} ni ${all.at(-1)}` : all[0]}`;
}
