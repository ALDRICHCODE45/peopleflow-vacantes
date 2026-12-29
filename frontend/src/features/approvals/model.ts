import { z } from "zod";
import { REASON_TEXT } from "@/features/client-submissions/model";
import { boardProfileSchema, screeningAnswerSchema, uuidSchema } from "@/features/pipeline-movement/model";
import { criteriaSchema, markSchema } from "@/features/vacancy-checklist/model";

/** The yes or no of somebody of the company (`docs/contracts/column-questions-v1.md` §2). */
const instant = z.string().datetime({ offset: true });
const personSchema = z.object({ id: uuidSchema, full_name: z.string() });

export const answererSchema = z.object({
  version: z.number().int(), approver: personSchema.nullable(), /** False when they left the company, or no longer recruit. */ can_answer: z.boolean(),
  suggested: personSchema.nullable(), options: z.array(personSchema.extend({ role: z.enum(["owner", "recruiter"]) })),
});
export type Answerer = z.infer<typeof answererSchema>;

export const DECISIONS = ["approved", "rejected"] as const;
export type Decision = (typeof DECISIONS)[number];

export const messageSchema = z.object({ id: z.string().uuid(), side: z.enum(["approver", "recruiter"]), author_name: z.string(), body: z.string(), created_at: z.string().datetime({ offset: true }) });
export type Message = z.infer<typeof messageSchema>;

export const readingSchema = z.object({
  id: uuidSchema, status: z.enum(["waiting", ...DECISIONS]),
  vacancy: z.object({ id: uuidSchema, title: z.string(), client_name: z.string().nullable() }), stage_name: z.string(),
  candidate: z.object({
    participation_id: uuidSchema, full_name: z.string(), profile: boardProfileSchema, cv_name: z.string(), screening: z.array(screeningAnswerSchema),
    screening_answers: z.array(z.object({ question_id: uuidSchema, option_id: uuidSchema })), criteria: criteriaSchema, marks: z.array(markSchema),
  }),
  note: z.string().nullable(), asked_by_name: z.string().nullable(), asked_at: instant, due_at: instant, late: z.boolean(),
  answer: z.object({ decision: z.enum(DECISIONS), reason_code: z.string().nullable(), comment: z.string().nullable(), by_name: z.string(), at: instant, acts_at: instant, outcome: z.string().nullable() }).nullable(),
  can_undo: z.boolean(),
  messages: z.array(messageSchema).default([]),
});
export type Reading = z.infer<typeof readingSchema>;
export type Answer = { decision: Decision; reason_code?: string | null; comment?: string | null };

export const MAX_TEXT = 1000;
/** Why somebody does not go on, said by whoever is in charge. The same that a client may say. */
export const REASONS = [
  { value: "lacks_experience", title: "Le falta experiencia" }, { value: "wrong_profile", title: "El perfil no es lo que buscamos" }, { value: "location_availability", title: "Por ubicación o disponibilidad" },
  { value: "already_have_someone", title: "Ya tenemos a alguien más" }, { value: "other", title: "Otro motivo" },
] as const;
/** The reason and what they wrote, in one line. */
export const whyNot = (reason: string | null, comment: string | null) => [REASONS.find(one => one.value === reason)?.title ?? REASON_TEXT[reason ?? ""], comment && `«${comment}»`].filter(Boolean).join(". ");

/** What goes wrong when asking, answering or undoing, in words. */
const beforeSchema = z.object({ answered_by_name: z.string().min(1), decision: z.enum(DECISIONS) });
export function refusal(code: string, data?: unknown): string {
  switch (code) {
    case "approval_already_answered": { const before = beforeSchema.safeParse(data).data; return before ? `${before.answered_by_name} contestó antes: ${before.decision === "approved" ? "sí avanza" : "no avanza"}.` : "Alguien contestó antes."; }
    case "approval_closed": return "Ya cambió de columna. No hace falta que contestes.";
    case "approval_cannot_undo": return "Ya pasó algo más después. Pídele a quien lleva la vacante que lo mueva.";
    case "approval_not_asked": return "En esa columna ya no se pide el visto bueno.";
    case "not_found": return "Ya no te toca contestar esto.";
    case "process_finished": return "La vacante ya terminó.";
    case "forbidden": case "team_access_ended": return "Ya no tienes acceso a esto.";
    case "unauthenticated": return "Tu sesión expiró. Entra otra vez.";
    default: return "No hubo respuesta. Revisa tu conexión e intenta otra vez.";
  }
}
/** Nothing is left to answer: it is over for this person too. */
export const OVER = ["approval_already_answered", "approval_closed", "not_found"];
