import { z } from "zod";

/** What sets off a rule (automations-v1 §2). The client's yes is told apart: it has no run. */
export const TRIGGERS = ["answers_wanted", "checklist_done", "test_finished", "interview_done"] as const;
export type Trigger = (typeof TRIGGERS)[number];

/** Why somebody moved, or is proposed to, said of them and without a gender. */
export const HAPPENED: Readonly<Record<Trigger, string>> = {
  answers_wanted: "Contestó lo que buscas", checklist_done: "Cumple todo lo obligatorio de la checklist", test_finished: "Terminó la prueba", interview_done: "Su entrevista se hizo",
};

/** In an entry of the history: the rule that moved them. */
export const automationSchema = z.object({ run_id: z.string().uuid(), trigger: z.enum(TRIGGERS), can_undo: z.boolean() });
export type Automation = z.infer<typeof automationSchema>;

/** What goes wrong when answering one, in words. */
export function refusalText(code: string): string {
  switch (code) {
    case "automation_already_solved": return "Alguien se adelantó: ya cambió de columna. Así está ahora.";
    case "stage_needs_pending": return "Todavía no tiene lo que pide su columna. Ábrelo en tu bandeja para ver qué falta.";
    case "automation_cannot_undo": return "Ya pasó algo más después. Muévelo a mano si hace falta.";
    case "not_found": return "Ya no está aquí. Así está ahora.";
    case "vacancy_not_published": return "La vacante ya no está publicada.";
    case "team_access_ended": case "forbidden": return "Ya no tienes acceso a esta vacante.";
    case "unauthenticated": return "Tu sesión expiró. Entra otra vez.";
    default: return "No hubo respuesta. Revisa tu conexión e intenta otra vez.";
  }
}

/** A rule acts ten seconds after what it waited for, and is looked for every five (automations-v1, A5). */
export const RULE_MS = 17_000;
